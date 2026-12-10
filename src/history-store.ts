import { Pool } from "pg";
import type { ConversationMessage } from "./agent.js";

export class HistoryStore {
  private readonly pool = new Pool();

  async initialize(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id BIGSERIAL PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS history_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  async load(): Promise<ConversationMessage[]> {
    const result = await this.pool.query(
      "SELECT role, content FROM messages ORDER BY id",
    );
    return result.rows.map((row) => ({
      role: row.role as ConversationMessage["role"],
      content: String(row.content),
    }));
  }

  async append(messages: ConversationMessage[]): Promise<void> {
    if (messages.length === 0) return;

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      for (const message of messages) {
        await client.query(
          "INSERT INTO messages (role, content) VALUES ($1, $2)",
          [message.role, message.content],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async clear(): Promise<void> {
    await this.pool.query("DELETE FROM messages");
  }

  async importOnce(
    migrationName: string,
    messages: ConversationMessage[],
  ): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await client.query(
        "SELECT 1 FROM history_migrations WHERE name = $1",
        [migrationName],
      );
      if (existing.rowCount) {
        await client.query("ROLLBACK");
        return false;
      }

      for (const message of messages) {
        await client.query(
          "INSERT INTO messages (role, content) VALUES ($1, $2)",
          [message.role, message.content],
        );
      }
      await client.query(
        "INSERT INTO history_migrations (name) VALUES ($1)",
        [migrationName],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

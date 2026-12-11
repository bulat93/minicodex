import { Pool } from "pg";
import type { PoolClient } from "pg";
import type { ConversationMessage } from "./agent.js";

const createMessagesTable = `
  CREATE TABLE IF NOT EXISTS messages (
    id BIGSERIAL PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

const createMigrationsTable = `
  CREATE TABLE IF NOT EXISTS history_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

const selectMessages = "SELECT role, content FROM messages ORDER BY id";

function toConversationMessage(row: { role: unknown; content: unknown }): ConversationMessage {
  if (row.role !== "user" && row.role !== "assistant") {
    throw new Error(`В таблице messages найдена неизвестная роль: ${String(row.role)}`);
  }
  return { role: row.role, content: String(row.content) };
}

export class HistoryStore {
  constructor(private readonly pool: Pool = new Pool()) {}

  async initialize(): Promise<void> {
    await this.pool.query(createMessagesTable);
    await this.pool.query(createMigrationsTable);
  }

  async load(): Promise<ConversationMessage[]> {
    const result = await this.pool.query(selectMessages);
    return result.rows.map(toConversationMessage);
  }

  async append(messages: ConversationMessage[]): Promise<void> {
    if (messages.length === 0) return;

    await this.withTransaction((client) => this.insertMessages(client, messages));
  }

  async clear(): Promise<void> {
    await this.pool.query("DELETE FROM messages");
  }

  async importOnce(
    migrationName: string,
    messages: ConversationMessage[],
  ): Promise<boolean> {
    return this.withTransaction(async (client) => {
      const marker = await client.query(
        "INSERT INTO history_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING name",
        [migrationName],
      );
      if (!marker.rowCount) return false;

      await this.insertMessages(client, messages);
      return true;
    });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private async withTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await run(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /** Inserts the batch in one statement instead of one round-trip per message. */
  private async insertMessages(
    client: PoolClient,
    messages: ConversationMessage[],
  ): Promise<void> {
    if (messages.length === 0) return;

    const placeholders = messages.map((_, index) => `($${index * 2 + 1}, $${index * 2 + 2})`);
    const values = messages.flatMap((message) => [message.role, message.content]);
    await client.query(
      `INSERT INTO messages (role, content) VALUES ${placeholders.join(", ")}`,
      values,
    );
  }
}

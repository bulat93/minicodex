import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import test, { after, before } from "node:test";
import { HistoryStore } from "../src/history-store.js";

const postgresEnvironment = ["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"] as const;
const originalPostgresEnvironment = new Map(
  postgresEnvironment.map((name) => [name, process.env[name]]),
);
let stopPostgres: (() => Promise<void>) | undefined;

before(async () => {
  const container = await new PostgreSqlContainer("postgres:17-alpine")
    .withDatabase("minicodex_test")
    .withUsername("minicodex")
    .withPassword("test-password")
    .start();

  process.env.PGHOST = container.getHost();
  process.env.PGPORT = String(container.getPort());
  process.env.PGDATABASE = container.getDatabase();
  process.env.PGUSER = container.getUsername();
  process.env.PGPASSWORD = container.getPassword();
  stopPostgres = () => container.stop();
});

after(async () => {
  await stopPostgres?.();
  for (const name of postgresEnvironment) {
    const value = originalPostgresEnvironment.get(name);
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

async function removeTestMessages(contents: string[]) {
  const pool = new Pool();
  try {
    await pool.query("DELETE FROM messages WHERE content = ANY($1::text[])", [contents]);
  } finally {
    await pool.end();
  }
}

test("persists messages in PostgreSQL", async () => {
  const marker = `test-${randomUUID()}`;
  const expected = [
    { role: "user" as const, content: `${marker}-question` },
    { role: "assistant" as const, content: `${marker}-answer` },
  ];
  const store = new HistoryStore();

  try {
    await store.initialize();
    await store.append(expected);
    const stored = (await store.load()).filter((message) =>
      message.content.startsWith(marker),
    );
    assert.deepEqual(stored, expected);
  } finally {
    await store.close();
    await removeTestMessages(expected.map((message) => message.content));
  }
});

test("imports SQLite history only once", async () => {
  const directory = await mkdtemp(join(tmpdir(), "minicodex-sqlite-migration-"));
  const sqlitePath = join(directory, "history.sqlite");
  const marker = `migration-${randomUUID()}`;
  const expected = [
    { role: "user" as const, content: `${marker}-question` },
    { role: "assistant" as const, content: `${marker}-answer` },
  ];
  const sqlite = new DatabaseSync(sqlitePath);
  sqlite.exec(
    "CREATE TABLE messages (id INTEGER PRIMARY KEY, role TEXT, content TEXT)",
  );
  const insert = sqlite.prepare("INSERT INTO messages (role, content) VALUES (?, ?)");
  for (const message of expected) insert.run(message.role, message.content);
  sqlite.close();

  const store = new HistoryStore();
  const migrationName = `test-${marker}`;
  try {
    await store.initialize();
    assert.equal(await store.importOnce(migrationName, expected), true);
    assert.equal(await store.importOnce(migrationName, expected), false);
    const stored = (await store.load()).filter((message) =>
      message.content.startsWith(marker),
    );
    assert.deepEqual(stored, expected);
  } finally {
    await store.close();
    await removeTestMessages(expected.map((message) => message.content));
    await rm(directory, { recursive: true, force: true });
  }
});

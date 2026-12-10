import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { HistoryStore } from "../src/history-store.js";
import type { ConversationMessage } from "../src/agent.js";

const sqlitePath = join(process.cwd(), ".minicodex", "history.sqlite");
const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
let messages: ConversationMessage[];

try {
  messages = sqlite
    .prepare("SELECT role, content FROM messages ORDER BY id")
    .all()
    .map((row) => {
      if (
        (row.role !== "user" && row.role !== "assistant") ||
        typeof row.content !== "string"
      ) {
        throw new Error("В SQLite найдена запись истории неверного формата.");
      }
      return { role: row.role, content: row.content };
    });
} finally {
  sqlite.close();
}

const historyStore = new HistoryStore();
try {
  await historyStore.initialize();
  const imported = await historyStore.importOnce("sqlite-history-v1", messages);
  console.log(
    imported
      ? `Перенесено сообщений: ${messages.length}`
      : "Эта SQLite-история уже переносилась; повторный импорт пропущен.",
  );
} finally {
  await historyStore.close();
}

import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { AgentSession } from "./agent.js";
import { handleInput } from "./commands.js";
import { HistoryStore } from "./history-store.js";
import { streamMessageFromApi } from "./message-api-client.js";
import { isReadlineAbortError, printStartupBanner, startWaitingIndicator } from "./terminal.js";

const historyStore = new HistoryStore();
await historyStore.initialize();
const agent = new AgentSession(await historyStore.load());
const terminal = createInterface({ input: stdin, output: stdout });

printStartupBanner(agent.getHistory().length);

// Closing the interface cancels the pending question; the loop handles it below.
terminal.on("SIGINT", () => terminal.close());

try {
  while (true) {
    let input: string;
    try {
      input = await terminal.question("> ");
    } catch (error) {
      if (isReadlineAbortError(error)) {
        console.log("\nПока!");
        break;
      }
      throw error;
    }

    const result = handleInput(input);
    if (result.kind === "help") {
      console.log("Команды: /help — помощь, /history — показать историю, /clear — очистить историю, /exit — выход");
      continue;
    }
    if (result.kind === "exit") {
      console.log("Пока!");
      break;
    }
    if (result.kind === "history") {
      const history = agent.getHistory();
      if (history.length === 0) {
        console.log("История пока пуста.");
      } else {
        for (const message of history) {
          console.log(`${message.role === "user" ? "Ты" : "MiniCodex"}: ${message.content}`);
        }
      }
      continue;
    }
    if (result.kind === "clear") {
      agent.clearHistory();
      await historyStore.clear();
      console.log("История очищена.");
      continue;
    }

    const previousMessageCount = agent.getHistory().length;
    const stopWaiting = startWaitingIndicator();
    let streamedText = false;
    try {
      const reply = await streamMessageFromApi(input, (text) => {
        if (!streamedText) {
          stopWaiting();
          streamedText = true;
        }
        stdout.write(text);
      });
      stopWaiting();
      if (streamedText) stdout.write("\n");
      const response = agent.recordExchange(input, reply);
      if (response) {
        await historyStore.append(agent.getHistory().slice(previousMessageCount));
      }
    } catch (error) {
      stopWaiting();
      if (streamedText) stdout.write("\n");
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Ошибка обработки сообщения: ${message}`);
    }
  }
} finally {
  terminal.close();
  await historyStore.close();
}

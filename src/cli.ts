import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import type { AgentSession } from "./agent.js";
import { handleInput } from "./commands.js";
import type { HistoryStore } from "./history-store.js";
import { streamMessageFromApi } from "./message-api-client.js";
import {
  isReadlineAbortError,
  printHelp,
  printHistory,
  printStartupBanner,
  startWaitingIndicator,
} from "./terminal.js";

/**
 * Runs the interactive command loop until the user exits.
 * Dependencies are injected so the loop stays testable.
 */
export async function runCli(agent: AgentSession, historyStore: HistoryStore): Promise<void> {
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
        if (!isReadlineAbortError(error)) throw error;
        console.log("\nПока!");
        break;
      }

      const result = handleInput(input);
      switch (result.kind) {
        case "help":
          printHelp();
          break;
        case "exit":
          console.log("Пока!");
          return;
        case "history":
          printHistory(agent.getHistory());
          break;
        case "clear":
          agent.clearHistory();
          await historyStore.clear();
          console.log("История очищена.");
          break;
        case "input":
          await replyTo(input, agent, historyStore);
          break;
        default: {
          // Exhaustiveness guard: a new CommandKind fails the build until handled here.
          const unhandled: never = result;
          throw new Error(`Неизвестный тип команды: ${JSON.stringify(unhandled)}`);
        }
      }
    }
  } finally {
    terminal.close();
  }
}

async function replyTo(
  input: string,
  agent: AgentSession,
  historyStore: HistoryStore,
): Promise<void> {
  const stopWaiting = startWaitingIndicator();
  let streamedText = false;

  try {
    const reply = await streamMessageFromApi(input, agent.getHistory(), (text) => {
      if (!streamedText) {
        stopWaiting();
        streamedText = true;
      }
      stdout.write(text);
    });

    stopWaiting();
    if (streamedText) stdout.write("\n");

    const exchange = agent.recordExchange(input, reply);
    if (exchange) {
      await historyStore.append([exchange.user, exchange.assistant]);
    }
  } catch (error) {
    stopWaiting();
    if (streamedText) stdout.write("\n");
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Ошибка обработки сообщения: ${message}`);
  }
}
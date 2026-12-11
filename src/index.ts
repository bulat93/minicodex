import { AgentSession } from "./agent.js";
import { runCli } from "./cli.js";
import { HistoryStore } from "./history-store.js";

const historyStore = new HistoryStore();
await historyStore.initialize();

try {
  const agent = new AgentSession(await historyStore.load());
  await runCli(agent, historyStore);
} finally {
  await historyStore.close();
}

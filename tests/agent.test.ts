import assert from "node:assert/strict";
import test from "node:test";
import { AgentSession } from "../src/agent.js";

test("sends only the current message and stores replies locally", async () => {
  const agent = new AgentSession([{ role: "user", content: "Старое сообщение" }]);

  assert.deepEqual(agent.recordExchange("Новый вопрос", "Ответ на: Новый вопрос"), {
    user: { role: "user", content: "Новый вопрос" },
    assistant: { role: "assistant", content: "Ответ на: Новый вопрос" },
  });

  assert.deepEqual(agent.getHistory(), [
    { role: "user", content: "Старое сообщение" },
    { role: "user", content: "Новый вопрос" },
    { role: "assistant", content: "Ответ на: Новый вопрос" },
  ]);
});

test("ignores blank input and blank replies", () => {
  const agent = new AgentSession();

  assert.equal(agent.recordExchange("  \t", "ответ"), undefined);
  assert.equal(agent.recordExchange("вопрос", "  \t"), undefined);
  assert.deepEqual(agent.getHistory(), []);
});

test("history snapshots cannot mutate the session", () => {
  const agent = new AgentSession();
  agent.recordExchange("Проверка", "Ответ");
  const history = agent.getHistory();
  history[0]!.content = "изменено снаружи";

  assert.equal(agent.getHistory()[0]?.content, "Проверка");
});

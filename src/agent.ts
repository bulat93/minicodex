export type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

export class AgentSession {
  private readonly messages: ConversationMessage[];

  constructor(
    initialHistory: ConversationMessage[] = [],
  ) {
    this.messages = initialHistory.map((message) => ({ ...message }));
  }

  recordExchange(input: string, answer: string): ConversationMessage | undefined {
    const content = input.trim();
    const reply = answer.trim();
    if (!content || !reply) return undefined;

    this.messages.push({ role: "user", content });
    const response: ConversationMessage = { role: "assistant", content: reply };
    this.messages.push(response);
    return response;
  }

  getHistory(): ConversationMessage[] {
    return this.messages.map((message) => ({ ...message }));
  }

  clearHistory(): void {
    this.messages.length = 0;
  }
}

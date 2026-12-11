export type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

/** The two messages produced by one user turn, exactly as they were stored. */
export type Exchange = {
  user: ConversationMessage;
  assistant: ConversationMessage;
};

export class AgentSession {
  private readonly messages: ConversationMessage[];

  constructor(
    initialHistory: ConversationMessage[] = [],
  ) {
    this.messages = initialHistory.map((message) => ({ ...message }));
  }

  recordExchange(input: string, answer: string): Exchange | undefined {
    const content = input.trim();
    const reply = answer.trim();
    if (!content || !reply) return undefined;

    const user: ConversationMessage = { role: "user", content };
    const assistant: ConversationMessage = { role: "assistant", content: reply };
    this.messages.push(user, assistant);
    return { user, assistant };
  }

  getHistory(): ConversationMessage[] {
    return this.messages.map((message) => ({ ...message }));
  }

  clearHistory(): void {
    this.messages.length = 0;
  }
}

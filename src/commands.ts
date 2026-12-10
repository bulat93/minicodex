export type CommandResult =
  | { kind: "help" }
  | { kind: "exit" }
  | { kind: "history" }
  | { kind: "clear" }
  | { kind: "input" };

export function handleInput(input: string): CommandResult {
  const text = input.trim();

  if (text === "/help") return { kind: "help" };
  if (text === "/exit") return { kind: "exit" };
  if (text === "/history") return { kind: "history" };
  if (text === "/clear") return { kind: "clear" };

  return { kind: "input" };
}

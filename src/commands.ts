// Single source of truth for the slash commands: both parsing and the help text derive from here.
export const COMMANDS = [
  { name: "/help", description: "помощь" },
  { name: "/history", description: "показать историю" },
  { name: "/clear", description: "очистить историю" },
  { name: "/exit", description: "выход" },
] as const;

export type CommandName = (typeof COMMANDS)[number]["name"];

export type CommandKind = "help" | "history" | "clear" | "exit";

export type CommandResult = { kind: CommandKind } | { kind: "input" };

const commandKinds: Record<CommandName, CommandKind> = {
  "/help": "help",
  "/history": "history",
  "/clear": "clear",
  "/exit": "exit",
};

function isCommandName(text: string): text is CommandName {
  return Object.hasOwn(commandKinds, text);
}

export function handleInput(input: string): CommandResult {
  const text = input.trim();
  return isCommandName(text) ? { kind: commandKinds[text] } : { kind: "input" };
}

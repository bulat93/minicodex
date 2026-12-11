import { stdout } from "node:process";
import type { ConversationMessage } from "./agent.js";
import { COMMANDS } from "./commands.js";

const banner = [
  "  ╭──────────────────────────────────────────────────────────╮",
  "  │                                                          │",
  "  │   ███╗   ███╗██╗███╗   ██╗██╗ ██████╗ ██████╗ ██████╗   │",
  "  │   ████╗ ████║██║████╗  ██║██║██╔════╝██╔═══██╗██╔══██╗  │",
  "  │   ██╔████╔██║██║██╔██╗ ██║██║██║     ██║   ██║██║  ██║  │",
  "  │   ██║╚██╔╝██║██║██║╚██╗██║██║██║     ██║   ██║██║  ██║  │",
  "  │   ██║ ╚═╝ ██║██║██║ ╚████║██║╚██████╗╚██████╔╝██████╔╝  │",
  "  │   ╚═╝     ╚═╝╚═╝╚═╝  ╚═══╝╚═╝ ╚═════╝ ╚═════╝ ╚═════╝   │",
  "  │                                                          │",
  "  │              твой помощник уже на связи                 │",
  "  ╰──────────────────────────────────────────────────────────╯",
].join("\n");

function supportsColor(): boolean {
  return Boolean(stdout.isTTY) && process.env.NO_COLOR === undefined;
}

/** One place that renders a command, so the banner and `/help` cannot drift apart. */
function formatCommand(command: (typeof COMMANDS)[number]): string {
  return `${command.name} — ${command.description}`;
}

export function printStartupBanner(historyCount = 0): void {
  const art = supportsColor() ? `\u001b[96m${banner}\u001b[0m` : banner;

  console.log(art);
  console.log(`  ${COMMANDS.map(formatCommand).join("    ")}`);
  if (historyCount > 0) {
    console.log(`  Загружено сообщений: ${historyCount}`);
  }
  console.log();
}

export function printHelp(): void {
  const commands = COMMANDS.map(formatCommand).join(", ");
  console.log(`Команды: ${commands}`);
}

export function printHistory(history: ConversationMessage[]): void {
  if (history.length === 0) {
    console.log("История пока пуста.");
    return;
  }

  for (const message of history) {
    console.log(`${message.role === "user" ? "Ты" : "MiniCodex"}: ${message.content}`);
  }
}

export function startWaitingIndicator(): () => void {
  if (!stdout.isTTY) {
    return () => {};
  }

  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const useColor = process.env.NO_COLOR === undefined;
  let frame = 0;
  const render = () => {
    const icon = frames[frame % frames.length] ?? "·";
    const label = "Думаю над ответом…";
    stdout.write(`\r${useColor ? "\u001b[96m" : ""}${icon} ${label}${useColor ? "\u001b[0m" : ""}`);
    frame += 1;
  };

  render();
  const timer = setInterval(render, 90);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    stdout.write("\r\u001b[2K");
  };
}

export function isReadlineAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

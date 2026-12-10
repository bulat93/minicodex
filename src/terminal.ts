import { stdout } from "node:process";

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

export function printStartupBanner(historyCount = 0): void {
  const useColor = Boolean(stdout.isTTY) && process.env.NO_COLOR === undefined;
  const art = useColor ? `\u001b[96m${banner}\u001b[0m` : banner;

  console.log(art);
  console.log("  /help — команды    /history — история    /exit — выход");
  if (historyCount > 0) {
    console.log(`  Загружено сообщений: ${historyCount}`);
  }
  console.log();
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
  return () => {
    clearInterval(timer);
    stdout.write("\r\u001b[2K");
  };
}

export function isReadlineAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

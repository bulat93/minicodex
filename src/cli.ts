import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const terminal = createInterface({ input: process.stdin, output: process.stdout });

console.log("MiniCodex запущен. Введи /help для списка команд.");

while (true) {
    const input = (await terminal.question("> ")).trim();

    if (input === "/exit") {
        console.log("Пока!");
        break;
    }

    if (input === "/help") {
        console.log("Команды: /help — помощь, /exit — выход");
        continue;
    }

    if (input) {
        console.log(`Получено: ${input}`);
    }

}

terminal.close();
import type { ConversationMessage } from "./agent.js";

export type { ConversationMessage };

const defaultMessageApiUrl = "http://127.0.0.1:8080";

/** Aborts the request when the API stays silent for longer than this. */
const defaultIdleTimeoutMs = 120_000;

type RawEvent = { type?: unknown; text?: unknown; error?: unknown };

export type StreamUpdate =
  | { kind: "delta"; text: string }
  | { kind: "done" }
  | { kind: "error"; message: string };

/** Parses one Server-Sent Events frame; returns undefined when it carries no usable event. */
export function parseStreamFrame(frame: string): StreamUpdate | undefined {
  const data = frame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n");
  if (!data) return undefined;

  let event: RawEvent;
  try {
    event = JSON.parse(data) as RawEvent;
  } catch {
    throw new Error("Message API прислал некорректное событие потока.");
  }

  if (event.type === "delta" && typeof event.text === "string") {
    return { kind: "delta", text: event.text };
  }
  if (event.type === "error") {
    return {
      kind: "error",
      message: typeof event.error === "string" ? event.error : "Ошибка потокового ответа.",
    };
  }
  if (event.type === "done") {
    return { kind: "done" };
  }
  return undefined;
}

function abortReason(signal: AbortSignal): Error {
  const { reason } = signal;
  return reason instanceof Error ? reason : new Error("Запрос к Message API прерван.");
}

async function openEventStream(
  baseUrl: string,
  message: string,
  history: ConversationMessage[],
  signal: AbortSignal,
): Promise<NonNullable<Response["body"]>> {
  let response: Response;

  try {
    response = await fetch(new URL("/messages", baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
      },
      body: JSON.stringify({ message, history }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw abortReason(signal);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Не удалось подключиться к ${baseUrl}: ${reason}`);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => undefined) as { error?: unknown } | undefined;
    const reason = typeof payload?.error === "string" ? payload.error : `HTTP ${response.status}`;
    throw new Error(`Message API вернул ошибку: ${reason}`);
  }
  if (!response.body) {
    throw new Error("Message API не вернул поток ответа.");
  }
  return response.body;
}

export async function streamMessageFromApi(
  message: string,
  history: ConversationMessage[],
  onText: (text: string) => void,
  baseUrl = process.env.MESSAGE_API_URL?.trim() || defaultMessageApiUrl,
  idleTimeoutMs = defaultIdleTimeoutMs,
): Promise<string> {
  const controller = new AbortController();
  let idleTimer: NodeJS.Timeout | undefined;

  // Re-armed on every chunk: long generations survive, a stalled stream does not hang the CLI.
  const armIdleTimeout = (): void => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const seconds = Math.round(idleTimeoutMs / 1000);
      controller.abort(new Error(`Message API не присылал данные дольше ${seconds} с.`));
    }, idleTimeoutMs);
    idleTimer.unref();
  };

  try {
    armIdleTimeout();
    const reader = (
      await openEventStream(baseUrl, message, history, controller.signal)
    ).getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    let reply = "";
    let completed = false;

    while (true) {
      armIdleTimeout();
      const { value, done } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value, { stream: true });

      let boundary = buffered.indexOf("\n\n");
      while (boundary !== -1) {
        const frame = buffered.slice(0, boundary);
        buffered = buffered.slice(boundary + 2);
        const update = parseStreamFrame(frame);
        if (update?.kind === "delta") {
          reply += update.text;
          onText(update.text);
        } else if (update?.kind === "error") {
          throw new Error(update.message);
        } else if (update?.kind === "done") {
          completed = true;
        }
        if (completed) return reply;
        boundary = buffered.indexOf("\n\n");
      }
    }

    if (!completed || !reply.trim()) {
      throw new Error("Поток ответа завершился до получения полного ответа.");
    }
    return reply;
  } finally {
    clearTimeout(idleTimer);
    controller.abort();
  }
}

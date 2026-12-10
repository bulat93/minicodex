const defaultMessageApiUrl = "http://127.0.0.1:8080";

export async function streamMessageFromApi(
  message: string,
  onText: (text: string) => void,
): Promise<string> {
  const baseUrl = process.env.MESSAGE_API_URL?.trim() || defaultMessageApiUrl;
  let response: Response;

  try {
    response = await fetch(new URL("/messages", baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
      },
      body: JSON.stringify({ message }),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`не удалось подключиться к ${baseUrl}: ${reason}`);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => undefined) as { error?: unknown } | undefined;
    const reason = typeof payload?.error === "string" ? payload.error : `HTTP ${response.status}`;
    throw new Error(`Message API вернул ошибку: ${reason}`);
  }
  if (!response.body) {
    throw new Error("Message API не вернул поток ответа.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  let reply = "";
  let completed = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffered += decoder.decode(value, { stream: true });

    let boundary = buffered.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = buffered.slice(0, boundary);
      buffered = buffered.slice(boundary + 2);
      const data = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) {
        let event: { type?: unknown; text?: unknown; error?: unknown };
        try {
          event = JSON.parse(data) as typeof event;
        } catch {
          throw new Error("Message API прислал некорректное событие потока.");
        }
        if (event.type === "delta" && typeof event.text === "string") {
          reply += event.text;
          onText(event.text);
        } else if (event.type === "error") {
          throw new Error(typeof event.error === "string" ? event.error : "Ошибка потокового ответа.");
        } else if (event.type === "done") {
          completed = true;
        }
      }
      if (completed) return reply;
      boundary = buffered.indexOf("\n\n");
    }
  }

  if (!completed || !reply.trim()) {
    throw new Error("Поток ответа завершился до получения полного ответа.");
  }
  return reply;
}

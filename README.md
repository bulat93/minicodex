# MiniCodex

A small TypeScript CLI for learning how coding agents work. Conversation history is stored in PostgreSQL; a Python agent runtime calls DeepSeek to generate replies.

## Start PostgreSQL

Copy `.env.example` to `.env` if you do not already have `.env`, then start Docker Desktop and run:

```bash
docker compose up -d --wait
```

## Configure DeepSeek

Add your DeepSeek API key to `.env`:

```dotenv
DEEPSEEK_API_KEY=your_key_here
```

The default model is `deepseek-flash`; override it with `DEEPSEEK_MODEL` if needed. Keep `.env` private and never commit or paste the key into chat.

## Run MiniCodex

Install the Node.js dependencies:

```bash
npm install
```

Start the Python agent runtime in one terminal:

```bash
npm run agent-runtime
```

Start the Rust Message API in another terminal (`npm run api`), then start the CLI:

```bash
npm run dev
```

Use `/help` for commands, `/history` to view saved messages, `/clear` to clear them, and `/exit` to quit. The CLI sends the conversation history and new message to the Rust Message API. The API forwards both to the Python agent runtime, which includes the history when requesting a reply from DeepSeek. Text is streamed from DeepSeek to the CLI as Server-Sent Events (SSE) through the Python runtime and Rust API. The runtime listens on `127.0.0.1:8090` by default; set `AGENT_RUNTIME_HOST` and `AGENT_RUNTIME_PORT` to change its bind address. Set `AGENT_RUNTIME_ADDR` for the Rust API if the runtime uses a different address.

The runtime exposes `list_files`, `read_file`, and `edit_file` tools to DeepSeek. They work only under `AGENT_PROJECT_ROOT`; if unset, the runtime uses the directory from which it was started. They skip common generated/dependency directories and `.env` secrets, and reject symlinks. File reads are limited to 100 KB and 20,000 characters. `edit_file` replaces one exact text fragment only when it occurs once, and limits the resulting file to 100 KB. Set the project root explicitly when starting the runtime from somewhere else:

```bash
AGENT_PROJECT_ROOT=/path/to/project npm run agent-runtime
```

## Run the Rust Message API

The standalone Rust service accepts JSON messages, forwards them to the Python agent runtime, and streams generated text back to the CLI. It listens on `127.0.0.1:8080` by default; set `MESSAGE_API_ADDR` to change the address. The CLI connects only to this service; set `MESSAGE_API_URL` in `.env` if it uses a different address.

```bash
npm run api
```

Keep this running in one terminal alongside the Python agent runtime; run `npm run dev` in a third terminal. The Rust service logs the HTTP status and duration in its terminal.

Check it with `GET /health` or send a message with `POST /messages`:

```bash
curl -N -X POST http://127.0.0.1:8080/messages \
  -H 'content-type: application/json' \
  -d '{"message":"Привет"}'
```

The request body must contain a non-empty `message` string and may include `history`, an array of `{ "role": "user" | "assistant", "content": string }` messages. Use `curl -N` to disable buffering and see SSE events as they arrive. Each event has JSON data: `{"type":"delta","text":"..."}` while text is generated, followed by `{"type":"done"}`. Errors before streaming starts are returned as `502 Bad Gateway`; errors during a stream arrive as an event with `type: "error"`. The API logs each request's method, path, status, and duration to the terminal, without logging its message text.

## Move the previous SQLite history

The existing `.minicodex/history.sqlite` file is kept as a backup. After PostgreSQL is running, import it once:

```bash
npm run migrate:sqlite
```

The import is recorded in PostgreSQL and will not be duplicated if the command is run again.

## Run tests

Run `npm test`. The PostgreSQL integration tests start a temporary PostgreSQL 17 container with Testcontainers and remove it when they finish. A Docker-compatible container runtime must be available; there is no need to start the Compose database manually for tests.

## Inspect the database

```bash
docker compose exec postgres psql -U minicodex -d minicodex
```

Then run:

```sql
SELECT id, role, content, created_at FROM messages ORDER BY id;
```

Exit `psql` with `\\q`.

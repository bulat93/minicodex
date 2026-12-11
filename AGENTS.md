# Repository Guidelines

## Project Structure & Module Organization

MiniCodex is a small TypeScript CLI backed by two local services. Application source lives in `src/`: `index.ts` starts the app, `cli.ts` runs the interactive command loop, `message-api-client.ts` consumes the Server-Sent Events stream, `agent.ts` keeps the in-memory conversation, `commands.ts` implements slash commands, and `terminal.ts` and `history-store.ts` isolate terminal and PostgreSQL behavior. The Rust Message API is in `message-api/`; the Python agent runtime and its DeepSeek adapter live in `agent-runtime/server.py`. Tests live separately in `tests/`; test files use the `*.test.ts` suffix. The SQLite import utility is in `scripts/`; Docker PostgreSQL configuration is in `compose.yaml`. TypeScript build output goes to `dist/`.

## Build, Test, and Development Commands

- `npm install` installs dependencies.
- `docker compose up -d --wait` starts PostgreSQL for local use.
- `npm run dev` runs the CLI from TypeScript (loads `.env`).
- `npm test` runs the Node test suite through `tsx`; PostgreSQL integration tests start a temporary database with Testcontainers, so a Docker-compatible runtime must be available.
- `npm run build` type-checks and emits JavaScript and declarations into `dist/`.
- `npm run typecheck` type-checks `src/` without emitting anything.
- `npm start` runs the compiled app; build first.
- `npm run migrate:sqlite` imports the previous `.minicodex/history.sqlite` into PostgreSQL; the migration is idempotent.

## Coding Style & Naming Conventions

Use TypeScript ES modules, two-space indentation, and the strict compiler settings in `tsconfig.json`. Prefer small modules with clear responsibilities and explicit types at module boundaries. Name source files in kebab-case where appropriate, classes/types in `PascalCase`, and functions/variables in `camelCase`. Keep tests under `tests/` and use descriptive `*.test.ts` names. No formatter or linter is configured; match the surrounding code.

## Testing Guidelines

Tests use Node's built-in test runner and assertions, invoked by `npm test`. Add or update the matching test file under `tests/` when changing behavior, and cover command parsing, agent behavior, storage, terminal interaction, or provider handling at the relevant module boundary. PostgreSQL integration tests launch a disposable PostgreSQL container through Testcontainers; a Docker-compatible runtime must be available, but no Compose service or `.env` configuration is needed. Avoid real API calls by testing through injected or mocked dependencies where available. No coverage threshold is configured.

## Commit & Pull Request Guidelines

Git history is unavailable in this checkout, so no established commit format could be verified. Use concise imperative subjects (for example, `Add history pagination`). Pull requests should explain the user-visible change, note configuration or migration impact, and include test/build results. Add terminal screenshots only when they clarify a CLI behavior change.

## Security & Configuration

Copy `.env.example` to `.env` and keep API keys and database credentials out of source control, logs, and examples. The CLI sends the stored conversation history with every new message, so keep secrets out of conversations that end up in PostgreSQL. Keep local database data and the SQLite backup out of commits.

# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Cursor, Copilot, etc.) working in this repository. See each component's `README.md` for user-facing setup instructions.

## Project Overview

Meridian is a personal life timeline visualization system. It is a monorepo with five components:

- `backend/` — Go gRPC/REST server
- `web-timeline/` — Vanilla JS web frontend
- `mcp/` — TypeScript MCP server
- `android/` — Android app (Kotlin/Compose)
- `proto/` — Shared protobuf definitions (source of truth for all API contracts)

## Setup

### Proto Code Generation (required before building anything)

```bash
./generate.sh          # runs buf generate from proto/, outputs to backend/gen/go/ and mcp/proto-gen/
```

Generated code is gitignored and never committed. Re-run after any `.proto` change and before building `backend/` or `mcp/`.

### Proto Lint and Format (required after editing any `.proto` file)

```bash
buf lint proto           # checks style rules (enum zero values, field naming, etc.)
buf format --diff proto  # shows formatting diff; add --write to apply in place
```

Fix all reported issues before committing.

## Build & Test Commands

### Backend (Go)

```bash
cd backend
make build             # GOWORK=off go build -o bin/meridiand ./cmd/meridiand
make test              # GOWORK=off go test ./...
make generate          # runs buf generate (same as ./generate.sh)

# Run a single test
GOWORK=off go test ./internal/api/grpc/ -run TestEventCRUD -v

# Run the server (requires config.yaml)
./bin/meridiand -config config.yaml
```

### Frontend (web-timeline)

```bash
cd web-timeline
npm install
npm run serve          # serves on http://localhost:3000 using mock fixture (no backend needed)
npm run lint           # ESLint (config in eslint.config.js)
npm test               # Vitest unit tests
npm run test:e2e       # Playwright integration tests
npm run check-icons    # verify all referenced SVG icons exist
```

### MCP Server

```bash
cd mcp
npm install
npm run build          # regenerates protobuf TS bindings, then tsc
npm run lint           # ESLint with type-aware rules; run build first
npm test               # Vitest unit tests
# Requires BACKEND_GRPC_URL and BEARER_TOKEN environment variables
```

### Android

```bash
cd android
./gradlew assembleDebug
```

Proto/gRPC codegen runs automatically as part of the Gradle build: the `protobuf` Gradle plugin is pointed at the monorepo `proto/` directory and generates Java-lite + gRPC Kotlin stubs — no separate `buf generate` step is needed for Android.

## Architecture Notes

### Dual API Pattern

The backend runs two separate servers:
- **REST API (`:8080`)** — read-only, public-facing, JWT-scoped visibility. Unauthenticated callers see only `visibility = "public"` events; JWT roles (`friends`, `family`, `owner`) progressively unlock higher visibility tiers. No write operations. Routes are registered in `backend/internal/api/rest/server.go`; handlers live alongside it in `timeline.go`, `events.go`, and `lines.go`.
- **gRPC API (`:9090`)** — write-capable, bearer-token auth (bcrypt hashed in config), used by CLI tools, importers, the MCP server, and the Android app. Service definition is in `proto/meridian/v1/timeline.proto`; handlers live in `backend/internal/api/grpc/` (`timeline.go`, `photos.go`, `merge.go`). Proto↔domain conversions are centralized in `backend/internal/api/grpc/mapping.go`.

### Line Family System

Timeline "lines" are not hardcoded — they are fully defined in `config.yaml` under `line_families`. Each family has:
- `id`, `label`, `base_color_hsl`, `side` (left/right/center)
- `on_end`: `merge` (curves back to parent), `terminate`, or `never`
- `spawn_behavior`: `per_event` (new branch per span), `single_line` (all events on one lane), or `secondary_spine` (parallel full-height line)
- `parent_family_id`: optional; causes branches to depart from another family's lane instead of the main spine

### Event Merging

When the same real-world event appears in multiple sources (e.g., Garmin + Strava for a run):
- One DB row is **canonical** (`canonical_id IS NULL`); others point to it via `canonical_id`
- Field resolution uses **source priority** from config (`source_priority` array); `manual` always wins regardless
- Auto-merge triggers on same date + same activity type
- REST API returns only canonical rows

### Database

SQLite with `SetMaxOpenConns(1)` (single-threaded). Migration SQL files live in `backend/internal/db/migrations/` and are embedded via `//go:embed migrations/*.sql` + `iofs` source driver. They run automatically on `db.Open()` via golang-migrate — never create tables inline in Go, always add a new `*.up.sql` file. There is no standalone `migrate` Makefile target or `cmd/migrate` binary; auto-run on startup is intentional. Foreign key constraints are enabled explicitly.

### Metadata

Each event family stores family-specific data as a JSON string in the `metadata` column (TEXT in DB). The proto API exposes typed metadata messages (one per family) via a `oneof metadata` field on `Event`, `CreateEventRequest`, and `UpdateEventRequest`. Domain typed structs live in `backend/internal/domain/metadata.go`. Use the generic helpers `domain.ParseMetadata[T]` and `domain.SetMetadata[T]` everywhere — never do ad-hoc `json.Unmarshal`/`json.Marshal` on event metadata in handler or enricher code. Do not add typed metadata fields to DB columns. When adding a new family's metadata schema: add a struct to `domain/metadata.go`, add a proto message to `timeline.proto`, add it to the `oneof metadata` in all three request/response messages, and add the proto↔domain conversion in `mapping.go`.

### Proto as Single Source of Truth

All API contracts live in `proto/meridian/v1/timeline.proto`. Generated code is gitignored; always run `./generate.sh` after changing `.proto` files, and regenerate any hand-written client bindings that mirror proto fields (e.g. the Zod schemas in `mcp/src/tools/`).

**Enum rule**: Use proto enums (not string fields) for any field whose valid values form a closed, known set. This applies everywhere in the proto — top-level message fields, nested metadata message fields, anywhere. A string field with a comment listing valid values (e.g. `// one of: foo, bar`) is wrong; define an enum instead. Enum naming convention: `ENUM_NAME_VALUE` with `ENUM_NAME_UNSPECIFIED = 0` as the zero value. All proto↔domain conversion helpers (including enum mappings) live in `backend/internal/api/grpc/mapping.go`.

### Frontend Architecture

`web-timeline/` is vanilla JavaScript with no framework. The data pipeline is:
1. **`api.js`** — fetch REST, normalize, generate birthday events, resolve flights to parent trips
2. **`main.js`** — lane assignment, Y position computation (dates → pixels), card sheet management
3. **`timeline.js`** — virtualized SVG rendering; only elements within viewport ± buffer are in the DOM

Zoom levels (Day/Month/Year) trigger `buildRenderObjects()` re-computation with aggregation — no re-fetch. The zoom function aggregates point events per (family_id, year-month) at ZOOM_MONTH and drops them entirely at ZOOM_YEAR.

**Styling**: all CSS and color choices in `web-timeline/` must support both light and dark mode. Use CSS variables (or equivalent) to define colors and ensure all components are styled appropriately in both themes.

### Backend Tests

gRPC integration tests use **in-memory SQLite** (`file:<name>?mode=memory&cache=shared`) and an in-process **`bufconn`** listener — no real network, no mocks of the database. The `domain.Enricher` interface is mocked via a lightweight `mockEnricher` struct defined in the test file. See `backend/internal/api/grpc/grpc_test.go` for the `newTestEnv` helper pattern to follow when adding new tests.

### Configuration

Backend config is loaded from a YAML file via Viper. See `backend/config.yaml.example` for the full schema including line family definitions, write token hashes, JWT secret, enrichment API keys (ISBNdb, TMDB), and S3 settings.

## Code Style & Conventions

- **Go logging**: use `go.uber.org/zap` everywhere in backend Go code. Never use `log` or `slog`.
- **Android Gradle**: all `android/` Gradle files use Kotlin DSL (`.gradle.kts`), not Groovy (`.gradle`).
- **Avoid premature abstraction**: don't add features, config knobs, or helper layers beyond what a task requires.
- **Icons**: when referencing a new `mdi:*` icon in `web-timeline/`, copy the SVG from `node_modules/@mdi/svg/svg/` into the repo and run `npm run check-icons` before committing.

## PR / Commit Instructions

- Work on a branch and merge through a GitHub pull request. `main` is protected: PRs are squash-merged only, the branch must be up to date, and the `CI` check must pass.
- The PR title and body become the commit message on `main`. Keep subjects short, imperative, and capitalized.
- Ask for explicit approval before running `git commit`. Present a summary of changes and wait for confirmation.
- Never commit agent memory or local agent config (`memory/`, `MEMORY.md`, `.claude/`, `CLAUDE.local.md`) or `.env` files. They are gitignored, and CI fails if any are tracked. Durable project knowledge belongs in this file or `docs/`.
- `AGENTS.md` is the source of truth for agent guidance; `CLAUDE.md` only imports it.
- CI is one workflow (`.github/workflows/ci.yml`) that runs only the components a PR touches, then reports a single `CI` check. When adding a job, add it to that job's `needs`. Don't add `on.paths` filters: a skipped workflow never reports its required check.
- For backend changes, run `make check` in `backend/` before pushing. For MCP, `npm run build && npm run lint && npm test`. For web-timeline, `npm run lint && npm test && npm run test:e2e`. For Android, `./gradlew assembleDebug testDebugUnitTest lintDebug`.
- After any `.proto` change, run `buf lint proto` and `buf format --diff proto` and fix all issues — even if you are not the one who authored the proto change.
- A pre-commit hook (`scripts/pre-commit`) validates proto files, checks icons, and conditionally runs backend/MCP/web-timeline tests and builds depending on which paths changed. Install it with:

  ```bash
  ln -sf ../../scripts/pre-commit .git/hooks/pre-commit
  ```

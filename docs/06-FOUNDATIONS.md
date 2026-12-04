# Phase 0 foundation scaffold

Shipped 2026-12-04. This is the monorepo/bootstrap slice, not all of Phase 0.

## Included

- pnpm workspaces and Turborepo: React/Vite/TypeScript/Tailwind web, Fastify/TypeScript API, shared schemas, four worker skeletons.
- Canonical Timeline, Track, Clip, text, filter, transition, version, TimelineOp and AiEditRun types inferred from strict Zod schemas. All 14 operation variants from master §4 are covered.
- Structural validation plus a context validator for references and timeline bounds. No operation reducer, AI execution, FFmpeg compiler or edit endpoint yet.
- Clerk sign-in and verified server sessions. Missing keys disable project routes with 503; there is no development auth bypass.
- Owner-scoped project create/list/get, an initial immutable JSONB timeline version created atomically, and an empty editor shell. Project ownership comes from the verified session, never the request body.
- Drizzle ORM with a versioned SQL migration for projects and timeline_versions. Clerk user IDs are stored as owner_id/created_by; no duplicate auth system.
- Postgres 16, Redis 7 and MinIO with persistent Docker volumes and health checks. Optional web/API containers.
- GitHub Actions: frozen install, typecheck, lint, unit/component tests and web production build.

## Local setup

Prerequisites: Node >=22.12, pnpm (packageManager pins 10.24.0), Docker Desktop with Linux containers and Compose v2.20+.

1. Copy .env.example to .env only if .env does not already exist. The example intentionally contains key names and empty values only.
2. Set VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY from the same Clerk development application. CLERK_PUBLISHABLE_KEY is optional when the VITE key is present. Configure email/Google sign-in in Clerk.
3. Run docker compose up -d from the repository root.
4. Run pnpm install, then pnpm db:migrate, then pnpm dev.
5. Open http://localhost:3000, sign in, name a project, select Create project. The empty editor opens. Back to projects lists persisted projects.

On Windows with restricted PowerShell execution policies, use pnpm.cmd instead of pnpm.

The API listens on :4000; GET /health reports process liveness (not database readiness). Vite forwards /api to it.
Local database default: postgres://forgecut:forgecut@localhost:5433/forgecut. Set DATABASE_URL to override.
Redis: localhost:6379. MinIO API: localhost:9000; console: localhost:9001. Local-only credentials are in infra/docker-compose.yml.
Blank optional environment variables use development defaults. Existing .env files are never overwritten.

For containers instead of host pnpm dev: docker compose --profile app up --build -d.
The API container applies migrations before starting. Do not run the app profile and host dev servers simultaneously on the same ports.
Stop services with docker compose down; named volumes preserve data.

## Scope and document reconciliation

The request's “no UI yet” is interpreted as no product/editor functionality; the explicitly requested acceptance path requires only Clerk sign-in, a project form/list and an empty shell.
Master §7 lists API/web/workers in Compose; tech stack §4 starts infrastructure before host dev processes. The default Compose services are infrastructure; the app profile adds web/API. Worker containers are deferred until there are handlers.
Master Phase 0 also lists project CRUD, an operation reducer, S3 bucket/CORS, sockets and staging deployment. Those are not claimed complete by this scaffold. Only create/list/get are implemented; update/delete remain future work.
Seed media/transcripts are not included because upload and media processing are outside this request.
No originals, proxies, provider calls, uploads, playback, export or AI commands run.

Confirmed providers: Clerk; R2 (MinIO local); Deepgram; Gemini Flash via AI Studio; Pexels; Vercel + Fly.io.
ADR-004 names GEMINI_API_KEY while the tech-stack generic list names LLM_API_KEY. Both names are reserved in .env.example; no provider consumes either yet. Future Gemini integration should use GEMINI_API_KEY.
Drizzle was selected from the master’s permitted ORM alternatives because this slice needs explicit SQL migrations and typed JSONB.

## Verification

Run pnpm typecheck, pnpm lint, pnpm test and pnpm build.
Tests exercise shared validation, API auth/owner boundaries using a test-only identity adapter, and the project form → empty editor using a mocked Clerk session/API.
These tests do not prove real Clerk login or database persistence. Real acceptance requires configured Clerk keys and a running Docker engine.


MinIO image note: the upstream community image is no longer published on Docker Hub. infra/Dockerfile.minio builds the pinned RELEASE.2025-10-15T17-29-55Z source release using Go 1.24, following https://github.com/minio/minio#source-only-distribution. The first Compose run includes a source build and can take several minutes. This remains local MinIO; production storage remains R2.


Postgres uses host port 5433 by default (container port remains 5432), avoiding this machine's unavailable 5432 binding. POSTGRES_PORT overrides the local port in Compose and the API default URL; DATABASE_URL takes priority.

Database verification: pnpm db:migrate and pnpm --filter @forgecut/api test:db passed against local Postgres 16. The integration test verifies create/read/list, owner isolation and the initial timeline snapshot, and removes only its own test project. CI includes a Postgres service and runs the same migration/integration test.


Verification observed: workspace typecheck and lint passed; seven unit/component tests passed; production web build passed; web :3000 and API /health returned 200; unauthenticated /api/projects returned 401. Google sign-in was confirmed manually by the user because browser automation was unavailable.


### Clock troubleshooting
Clerk rejects tokens if the host clock is wrong. During local verification, session-token-nbf corresponded to Windows being approximately 99 seconds behind Clerk with Windows Time stopped. Use Windows Settings > Time & language > Date & time > Sync now (administrator assistance may be needed), then refresh the app. Do not disable JWT time validation or broaden token tolerance to mask clock skew.


### Final acceptance (2026-12-04)
- docker compose up -d --wait succeeded; Postgres 16, Redis 7 and MinIO all reported healthy.
- pnpm dev started web on :3000 and API on :4000.
- pnpm typecheck, pnpm lint, pnpm test (7 tests) and pnpm build passed.
- Local Postgres migration and test:db integration passed.
- User confirmed Google login, project creation and the rendered empty editor after synchronizing Windows time.
- Browser verification was manual because the browser-control tool timed out. CI workflow is authored; no remote GitHub run or deployment is claimed.


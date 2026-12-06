# Tech Stack

> Companion to `00-MASTER.md`. Pin versions in Phase 0 and record them here. "Why" matters more than the name — if you swap a tool, update the Why and the Alternatives row so the next agent knows what was traded away.

---

## 1. Stack at a Glance

| Layer | Choice (MVP) | Version to pin in Phase 0 |
|---|---|---|
| Frontend | React + TypeScript + Vite | React 18+, TS 5.x |
| Styling | Tailwind CSS + shadcn-style primitives | Tailwind 3.x |
| Timeline state | Zustand (+ Immer) | Zustand 4/5 |
| Preview | HTML5 `<video>` + Canvas overlay (proxy) | — |
| Realtime client | Socket.io-client | Socket.io 4.x |
| Upload client | Hand-rolled S3 multipart + IndexedDB resume | — |
| Backend API | Fastify + TypeScript | Fastify 4/5 |
| Validation | Zod (shared with frontend) | Zod 3.x |
| Database | PostgreSQL 16 + JSONB | PG 16 |
| ORM / migrations | Drizzle (ADR-007) | — |
| Queue / cache | Redis 7 + BullMQ | BullMQ 5.x |
| Realtime server | Socket.io (Redis adapter) | Socket.io 4.x |
| Storage | Cloudflare R2 (S3-compatible) — S3 as fallback | — |
| Media processing | FFmpeg 6/7 (static build in worker image) | FFmpeg 6.x |
| Transcription | Deepgram (primary) / OpenAI Whisper API (fallback) | — |
| Vision LLM | **Gemini Flash via Google AI Studio — free tier (initial build)** | — |
| Planner LLM | Same provider (Gemini Flash), JSON mode + Zod validation | — |
| Stock B-roll | Pixabay API | — |
| Auth | Clerk (ADR-001) | — |
| Billing | Stripe | — |
| Hosting — web | Vercel | — |
| Hosting — API + workers | Fly.io (ADR-006) | — |
| Monorepo | Turborepo + pnpm workspaces | — |
| CI/CD | GitHub Actions | — |
| Observability | Sentry + structured logs (pino) | — |

---

## 2. Why Each Choice

### Frontend — React + TypeScript + Vite + Tailwind + Zustand
- **React + TS:** the hiring pool, the ecosystem (video/timeline libraries), and type-safety across the timeline schema. Vite for fast dev + HMR.
- **Tailwind:** fast, consistent dark editor UI; design tokens in one config. shadcn-style primitives (Radix-based) for accessible dialogs, menus, sliders — don't hand-roll them.
- **Zustand:** timeline state is a single store with undo/redo history and fine-grained selectors. Redux is heavier; Context re-renders too much at 500 clips. Zustand + Immer keeps the op reducer pure and testable.
- **Preview — `<video>` + Canvas (MVP):** simplest correct preview. Canvas draws captions/graphics over the proxy video; `<video>` handles decoding. Remotion/PixiJS are Phase 3 options *only if* Canvas preview can't hit the smoothness target — don't add them in MVP.
- **Socket.io-client:** rooms per project, auto-reconnect, progress events. Matches the server choice.

### Backend — Fastify + TypeScript
- Fastify over Express: built-in schema validation, ~2× throughput on upload-metadata APIs, good TypeScript support, plugin ecosystem. Express is fine too — if the team knows Express deeply, record that as an ADR and use Express; don't switch mid-project.
- **Zod:** one schema package (`packages/shared`) validates Timeline Ops on both client and server. The LLM's JSON is validated by the same Zod schemas — this is the safety net for AI edits.
- **REST + Socket.io (not GraphQL, not tRPC for MVP):** upload/part-url flows and job progress are simpler to reason about in REST + events; tRPC is a good alternative if the team is all-TypeScript and wants end-to-end types — record the choice in Phase 0.

### Database — PostgreSQL + JSONB (single DB, no Mongo in MVP)
- Projects, users, versions, exports are relational; the timeline itself is a JSON document. Postgres JSONB gives both in one system: transactions for version creation, `GIN` indexes on JSONB for transcript search, and no second database to operate.
- **Why not Mongo (spec allowed it):** two databases in MVP doubles backups, authz logic, and local setup. Revisit only if transcript/scene search outgrows Postgres (`pg_trgm` + a `transcript_words` table covers MVP search).
- **Prisma vs Drizzle:** pick one in Phase 0. Prisma = faster to start, great migrations; Drizzle = closer to SQL, lighter. Either is fine — don't use both.

### Queues & Caching — Redis + BullMQ
- BullMQ on Redis is the standard for this shape: separate queues (`ingest`, `index`, `ai-plan`, `render`), priorities, retries with backoff, job progress, rate limiting, and a dashboard (Bull Board) for ops. One Redis also serves Socket.io adapter + rate-limit + cache.
- **Queue rules:** `render` concurrency = worker count, per-user limit 1; `index` chunks 10-min segments; all jobs idempotent (`jobId = type:entity:version`).

### Storage — Cloudflare R2 (S3-compatible)
- S3 API (presigned multipart works identically), zero egress fees — video egress is the silent cost killer. AWS S3 is the fallback if R2 has a feature gap (e.g. a specific region). Keys and multipart flow are identical either way, so swapping is a config change, not a rewrite.
- Local dev: MinIO (S3-compatible) in Docker Compose.

### Media — FFmpeg in worker containers
- FFmpeg is the only sane choice for the render engine: `filter_complex` for trim/concat/overlay/drawtext/LUT/volume in one graph, `loudnorm` for audio, `lut3d` for grades. Workers run in isolated containers (one job per container slot), static FFmpeg 6/7 build, no system FFmpeg dependency drift.
- **ffprobe** for metadata; **thumbnail sprite** via `fps` + `tile` filters; **waveform** via `aformat` + peaks extraction (or `audiowaveform` binary).

### AI Layer
| Task | Choice | Why |
|---|---|---|
| Speech-to-text | **Deepgram** (primary), Whisper API (fallback) | Deepgram: fast, accurate word timestamps, good price. Whisper: cheaper, slightly slower. Pick by measuring WER on the creator's own footage in Phase 2. |
| Vision / scene tagging | **Gemini Flash (free tier, Google AI Studio)** | Keyframes in, JSON tags out. Free tier needs no card and gives free input/output on Flash models — ideal until the product works. Caveat: free-tier data may be used to improve Google's models, so use only your own test footage until you switch to paid. Swap to GPT-4o later by changing one provider + key; the Timeline Ops contract does not change. |
| Planner (prompt → ops) | Same LLM provider (Gemini Flash), **JSON mode**, Zod-validated | One provider = one key, one bill ($0 on the free tier). JSON mode + Zod + max 2 retries is the correctness layer — the model never emits FFmpeg. |
| Stock B-roll | Pixabay API | Pexels fallback while new Pexels key issuance is paused (ADR-005). |
| Generative image | (Phase 3 stretch) provider's image model | Only if stock search can't cover a topic; keep as Could. |

### Auth, Billing, Hosting
- **Auth — Clerk or Supabase Auth:** don't build auth. Clerk = fastest UI + orgs (good for Phase 4 teams); Supabase Auth = cheaper + pairs with Postgres if you later use Supabase. Pick one in Phase 0.
- **Billing — Stripe:** subscriptions + metered render minutes. Standard.
- **Hosting — Vercel (web) + Fly.io (API + workers):** Vercel for the React app (preview deploys per PR); Fly.io for Fastify + BullMQ workers (cheap machines, scale-to-zero for workers, volumes if needed). Render is an acceptable single-vendor alternative — pick one, record it.
- **Monorepo — Turborepo + pnpm:** `apps/web`, `apps/api`, `packages/shared`, `workers/*` share the timeline types and Zod schemas. This sharing is load-bearing — without it, client and server drift.

### DevOps & Quality
- **Docker Compose (local):** Postgres, Redis, MinIO, API, web, workers — one `docker compose up` runs the whole system.
- **CI (GitHub Actions):** typecheck, lint, unit tests (op reducer, FFmpeg compiler, upload resume), golden-timeline render tests.
- **Observability:** Sentry (errors), pino structured logs with `jobId`/`projectId` on every line, Bull Board for queues, a `/health` endpoint per service.
- **Testing:** Vitest (unit), Playwright (editor E2E: upload → trim → export on a fixture video), FFmpeg golden files (5 timelines).

---

## 3. Alternatives Considered (and when to switch)

| Instead of… | Alternative | Switch if… |
|---|---|---|
| Fastify | Express / NestJS | Team knows it deeply; NestJS if the API grows past ~50 routes and needs modules |
| Postgres+JSONB | MongoDB | Transcript search becomes the bottleneck and a document store measurably wins |
| Zustand | Redux Toolkit | Timeline state needs time-travel debugging across many editors (unlikely in MVP) |
| Canvas preview | Remotion / PixiJS | Canvas can't hold 60fps with captions + overlays at 500 clips |
| Deepgram | Whisper API / self-hosted Whisper | Cost at scale, or offline/privacy requirement |
| R2 | AWS S3 | A region/feature R2 lacks is required |
| Fly.io | Render / ECS | Team prefers managed containers, or Fly.io pricing changes |
| Clerk | Supabase Auth / Auth0 | Cost, or Supabase is chosen as the data platform |

---

## 4. Local Development Setup (Phase 0 target)

```bash
# Prerequisites: Node 22.12+, pnpm 10.24.0, Docker Compose 2.20+
git clone <repo> && cd forge-cut
cp .env.example .env        # if absent; fill Clerk keys for this foundation
docker compose up -d        # postgres, redis, minio
pnpm install && pnpm db:migrate && pnpm dev    # web :3000, api :4000; workers are skeletons
# Seed/media fixtures are deferred; create an empty project through the signed-in app.
```

**Environment variables (never commit real values):** `DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `DEEPGRAM_API_KEY`, `LLM_API_KEY`, `CLERK_SECRET_KEY`, `STRIPE_SECRET_KEY`, `PIXABAY_API_KEY`, `PEXELS_API_KEY`, `SOCKET_SECRET`.

---

## 5. Cost Notes (rough, for planning — verify in Phase 0)
- Biggest costs: LLM vision calls (per keyframe — sample keyframes, don't send every frame), transcription (per minute), render compute (per minute of output), storage + egress (R2 mitigates egress).
- Guardrails: cap keyframes per asset (e.g. 1 per scene, max 60), cap transcript to project assets, render timeout 30 min, proxy-first everywhere.
- Free tier must be metered server-side (storage, render minutes, exports/month) — see `02-FUNCTIONALITIES.md` F-090–F-092.

## 6. Foundation implementation (2026-12-04)
See [06-FOUNDATIONS.md](06-FOUNDATIONS.md) for the shipped scope and exact setup. Dependency versions are pinned in package manifests and pnpm-lock.yaml. TypeScript 5.9.3, Tailwind 3.4.18, Zod 3.25.76, Drizzle 0.44.7 and pnpm 10.24.0 are selected. Confirmed providers supersede the historical choice prompts above: Clerk, R2, Deepgram, Gemini Flash (AI Studio), Pixabay with Pexels fallback, Vercel + Fly.io. Drizzle is the single ORM. Default Compose starts infrastructure; the app profile adds web/API.

## Upload/ingest dependencies
BullMQ 5.65.1, Socket.io 4.8.1, AWS S3 SDK 3.958.0, idb 8.0.3 and hash-wasm 4.12.0 are pinned. packages/backend contains server-only DB/storage/queue utilities shared by API and ingest. See [07-UPLOAD-INGEST.md](07-UPLOAD-INGEST.md) for runtime setup and verification.

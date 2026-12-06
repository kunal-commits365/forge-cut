# AI-Native Video Creation & Editing Platform — MASTER FILE

> **Read this file first. It is the single source of truth for every agent (Codex, Muse, human dev) working on this project.**
> If a decision in another file conflicts with this file, this file wins — update the other file, not this one, unless the user approves the change.
> Last updated: 2026-12-04 | Status: Design v1.0 — foundation scaffold shipped; see 06-FOUNDATIONS.md

---

## 1. Product Identity

| Field | Value |
|---|---|
| Working name | **ForgeCut** (codename — replaceable, do not hard-code brand into APIs) |
| Product | AI-Native Video Creation & Editing Platform |
| Tagline | *Describe the edit. Keep the timeline.* |
| Primary use | Short-form video: Reels / Shorts / TikTok (9:16, 15–90s) |
| Secondary use | Long-form: YouTube, podcasts, talking-head (16:9, up to 3h raw) |
| Users | Solo creators, creator teams, editors, agencies, SMEs |
| Core promise | Natural-language AI editing that outputs a **non-destructive, editable multi-track timeline** — never a black-box rendered file. The user can always tweak cuts, captions, B-roll and pacing before export. |
| Anti-promise | No destructive edits. No hidden rendering. No losing the original footage. |

### 1.1 The one-sentence test
> A creator uploads raw footage, types *"Cut the silences, add Hormozi-style captions, insert B-roll when I talk about scaling databases, warm cinematic grade"*, gets a timeline they can drag, split and undo — then exports in 1080p/4K.

If a feature breaks that sentence, it is out of scope for MVP.

### 1.2 Personas
1. **Solo creator (primary)** — shoots on phone, edits alone, wants speed. Needs: 1-click AI edit, captions, export to phone.
2. **Editor / freelancer** — works for clients, needs precision, version history, client review links.
3. **Team / agency (Phase 3+)** — shared projects, comments, roles, brand kits, approval flow.

---

## 2. Core Principles (non-negotiable)

1. **Non-destructive always.** Original assets are immutable. Every edit is a Timeline Operation on a JSON AST. Rendering is a pure function: `render(timeline, assets) -> mp4`.
2. **AI proposes, human disposes.** AI output is a *draft timeline version* + a list of operations with reasons. User can accept / reject per-operation, undo, or revert.
3. **Proxy for editing, original for export.** Edit with 720p proxies + waveform + thumbnails. Export with originals. Never block editing on a 4K file.
4. **Async by default.** Upload, transcription, vision indexing, proxy generation, rendering are jobs, never blocking API calls. UI shows progress via WebSocket.
5. **Deterministic timeline ops.** AI returns structured JSON (`CUT_RANGE`, `INSERT_BROLL`, …), validated by Zod, applied by a pure reducer. No free-text FFmpeg commands from the LLM.
6. **500+ clips must stay smooth.** Timeline state in Zustand + virtualised track rendering + canvas preview. No re-render of the whole timeline on every scrub.
7. **Failures are visible and resumable.** Uploads resume, jobs retry with backoff, renders can be re-queued from the same timeline version.

---

## 3. End-to-End System Architecture

### 3.1 High-level diagram (Mermaid)

```mermaid
flowchart TB
  subgraph Client["Browser — React + TS"]
    U[Upload Manager\ntus / S3 multipart]
    E[Timeline Editor\nZustand + Canvas preview]
    T[Transcript Panel]
    A[AI Prompt Panel]
    WS[Socket.io client]
  end

  subgraph Edge["API Layer"]
    API[API Gateway\nFastify + TS\nAuth, rate-limit, validation]
    WS_S[Socket.io Server\nrooms: project:{id}]
    PRE[Presigned URL Service\nS3 multipart init/complete]
  end

  subgraph Data["Data"]
    PG[(PostgreSQL\nprojects, users, versions\n+ JSONB timeline)]
    MG[(MongoDB — optional\ntranscripts, scene index\n*see §3.5 decision*)]
    RD[(Redis\nBullMQ queues, cache,\njob progress, locks)]
    S3[(S3 / R2\noriginals, proxies,\nthumbs, waveforms, exports)]
  end

  subgraph Workers["BullMQ Workers — separate containers"]
    IDX[Indexing Worker\nffprobe, thumbs, waveform,\nWhisper/Deepgram, vision]
    PRX[Proxy Worker\n720p proxy, sprites]
    REN[Render Worker\nFFmpeg filter_complex\nisolated, GPU optional]
    AIW[AI Planner Worker\nLLM -> Timeline Ops JSON]
  end

  U --> PRE --> S3
  E --> API
  A --> API --> AIW
  API --> PG
  API --> RD
  IDX --> S3
  IDX --> PG
  PRX --> S3
  REN --> S3
  WS_S --> WS
  RD --> IDX & PRX & REN & AIW
  IDX -.->|progress| WS_S
  REN -.->|progress| WS_S
```

### 3.2 Request / job flow — the 5 pipelines

| # | Pipeline | Trigger | Queue | Worker does | Output |
|---|---|---|---|---|---|
| P1 | **Upload** | User selects file | — (direct to S3) | Client chunks 8–16 MB, `CreateMultipartUpload` → presigned part URLs → `CompleteMultipartUpload` → API confirms | `Asset` row: `status=uploaded`, S3 key, size, checksum |
| P2 | **Ingest / Proxy** | Asset confirmed | `ingest` | ffprobe metadata, 720p H.264 proxy, thumbnail sprite (10×10), waveform JSON (peaks), poster frame | `Asset.status=indexed`, proxy URL, sprite, waveform |
| P3 | **Indexing** | Ingest done | `index` | Whisper/Deepgram word-level transcript, silence detection, scene cut detection, keyframes → Vision LLM tags (scene, speaker, objects, mood) | `Transcript` (words[]), `Scene[]`, `Silence[]`, searchable index |
| P4 | **AI Edit** | User prompt + style ref | `ai-plan` | Planner LLM (structured JSON) reads transcript + scenes + current timeline → Timeline Ops → validator → applies as new `TimelineVersion` (draft) | `TimelineVersion` + `AiEditRun` (ops, rationale, confidence) |
| P5 | **Render / Export** | User clicks Export | `render` | Timeline → FFmpeg `filter_complex` compiler → render at 1080p/4K → upload export → signed URL | `Export` row, progress 0–100% via WS, downloadable MP4 |

**Queue design (BullMQ + Redis):**
- Separate queues per pipeline: `ingest`, `index`, `ai-plan`, `render` (+ `proxy` inside ingest for MVP). Separate queues = separate concurrency, priorities, and rate limits.
- `render` is the expensive queue: concurrency = # workers, max 1 job per user at a time (fairness), priority = paid > free, timeout 30 min, retries 2 with exponential backoff.
- `index` for 3h footage: chunk audio into 10-min segments, transcribe in parallel, merge by offset. Never one 3h job that can time out.
- Job progress: worker calls `job.updateProgress({pct, stage, eta})` → Redis pub/sub → Socket.io room `project:{id}` → UI progress bar. No polling.
- Idempotency: every job has `jobId = {type}:{entityId}:{version}` so a retry / duplicate click does not double-render.

### 3.3 Upload — resumable multipart (exact contract)

```
1. POST /api/assets/init-upload { projectId, filename, size, mime, checksum? }
   -> { assetId, uploadId, key, partSize: 8MB, partCount }
2. POST /api/assets/:id/part-urls { uploadId, partNumbers: [1..n] }
   -> { urls: [{ partNumber, url, expiresIn: 900 }] }   // presigned PUT, 15 min
3. Client PUTs each part directly to S3 (parallel 3–4, retry per part, resume from
   GET /api/assets/:id/parts -> already-uploaded part numbers)
4. POST /api/assets/:id/complete { uploadId, parts: [{partNumber, etag}] }
   -> S3 CompleteMultipartUpload -> Asset.status = uploaded -> enqueue ingest
5. POST /api/assets/:id/abort  (cleanup on cancel)
```
- Client library: `tus-js-client` **or** hand-rolled S3 multipart (preferred for MVP — fewer moving parts, full control). Store upload state in IndexedDB so a page refresh resumes.
- Limits MVP: 5 GB per file, 10 files per project, MP4/MOV/WebM/MKV, max 3h duration. Validate mime + extension server-side on complete.
- Storage: S3-compatible (AWS S3 in prod, Cloudflare R2 to save egress — see Tech Stack file). Keys: `projects/{projectId}/originals/{assetId}/{filename}`, `proxies/{assetId}.mp4`, `thumbs/{assetId}/sprite.jpg`, `exports/{projectId}/{versionId}.mp4`.

### 3.4 Frontend architecture

```
apps/web (React + Vite + TS)
  src/
    features/
      editor/      Timeline store (Zustand), tracks, clips, playhead, selection
      upload/      Multipart uploader, IndexedDB resume, progress
      transcript/  Word-click-to-seek, search, silence highlighting
      ai/          Prompt panel, op review (accept/reject), style presets
      export/      Render queue UI, progress, download
      projects/    Dashboard, list, sharing
    components/    Design-system primitives (shadcn-style, Tailwind)
    lib/           api client, socket client, ffmpeg-timeline compiler (client preview only)
    workers/       Web Worker: waveform render, timeline diff (off main thread)
  Preview: <video> + Canvas overlay for captions/graphics (MVP)
           Remotion / PixiJS only if Canvas preview proves insufficient (Phase 3)
```

**Timeline state (Zustand):**
- Store holds `Timeline` (see §4), `playheadMs`, `selectedClipIds`, `history: {past[], future[]}` for undo/redo (max 100 snapshots, snapshot = timeline JSON, debounced 500ms).
- All mutations go through a pure `applyOperation(timeline, op) -> timeline` reducer — the same reducer the AI planner uses server-side. One code path, no drift.
- Rendering: tracks virtualised; only visible clips mounted; playhead via `requestAnimationFrame`, not React state per frame.

### 3.5 Data decisions (decide once, don't revisit in MVP)

| Decision | Choice for MVP | Why / note |
|---|---|---|
| Primary DB | **PostgreSQL + JSONB** | Timeline is JSON, but projects/users/billing/versions need relations + transactions. JSONB gives both. |
| MongoDB? | **No — defer.** | Spec suggested Mongo OR Postgres+JSONB. Pick Postgres only. Adding Mongo in MVP doubles ops. Transcript/scene index lives in Postgres JSONB + `pg_trgm` / a `transcript_words` table for search. Revisit if transcript search becomes a bottleneck. |
| Cache / Queue | **Redis + BullMQ** | Queues, job progress, rate-limit, Socket.io adapter. |
| Storage | **S3-compatible (R2 preferred, S3 fallback)** | Presigned multipart, cheap egress on R2. |
| Auth | Clerk (confirmed; ADR-001) | Don't build auth. |
| Realtime | Socket.io (rooms per project) | Progress + collaborative presence later. |
| API | Fastify + TypeScript (not Express) | Faster, built-in validation (Zod/TypeBox), better for high-throughput upload APIs. |

### 3.6 Security & multi-tenancy
- Every row has `ownerId` / `workspaceId`; every API checks `project.ownerId === user.id` (or workspace membership). S3 keys are never guessable — signed URLs only, 15-min expiry for parts, 1h for playback.
- No LLM prompt ever contains a signed URL or another user's data. Timeline ops are validated before apply — unknown op type / out-of-range time = rejected, logged.
- Uploads: signed, size-capped, mime-checked, virus-scan hook (ClamAV worker, Phase 2+ — stub the hook in MVP).
- Exports: watermark on free tier (Phase 2), signed download URL, expiry 24h.

### 3.7 Scale targets & how we hit them
- **500+ clips smooth:** virtualised tracks, memoised clip components, Zustand selectors (subscribe to only your track), preview at proxy resolution, Web Worker for waveform/diff.
- **3h footage indexing:** chunked transcription (10-min segments, parallel), scene detection on proxy (not original), job checkpointing (resume from last segment).
- **Render P95 queue wait:** separate `render` queue, per-user concurrency 1, autoscale workers on queue depth (HPA / Fly.io machines), progress streaming so a long render never looks hung.
- **Cost guardrails:** proxy-first everything, R2 egress, render timeout + max resolution by plan, job TTL.

---

## 4. Non-Destructive Timeline JSON Schema

**Core idea:** `Timeline` is the source of truth. `TimelineVersion` is an immutable snapshot. `TimelineOperation` is the only way to change it. Rendering compiles `Timeline` → FFmpeg.

### 4.1 Top-level types (TypeScript — canonical, copy into `packages/shared`)

```ts
type TrackType = 'video' | 'audio' | 'caption' | 'overlay' | 'music';

interface Timeline {
  id: string;                 // timeline id (= projectId for MVP, 1 timeline/project)
  version: number;            // increments on every committed change
  name: string;
  durationMs: number;         // computed: max end of all clips
  fps: 30 | 60;               // project fps
  width: number; height: number; // 1080x1920 (9:16) | 1920x1080 (16:9)
  aspectRatio: '9:16' | '16:9' | '1:1';
  tracks: Track[];
  createdAt: string; updatedAt: string;
}

interface Track {
  id: string;
  type: TrackType;
  name: string;               // "Video 1", "Music", "Captions"
  order: number;              // z-order / stacking
  locked: boolean;
  muted: boolean;             // audio tracks
  visible: boolean;           // video/overlay/caption tracks
  clips: Clip[];
}

interface Clip {
  id: string;
  trackId: string;
  assetId: string | null;     // null for generated clips (text, colour, shape)
  name: string;
  // Timeline placement (ms, absolute on the timeline)
  startMs: number;            // where it starts on the timeline
  endMs: number;              // startMs + durationMs
  // Source mapping (non-destructive trim)
  sourceStartMs: number;      // in-point in the source asset
  sourceEndMs: number;        // out-point in the source asset
  speed: number;              // 1 = normal, 0.5 slow-mo, 2 = 2x
  volume: number;             // 0–1, audio clips
  // Visual
  opacity: number;            // 0–1
  transform?: { x: number; y: number; scale: number; rotation: number };
  filter?: Filter;            // LUT / grade, see below
  transitionIn?: Transition; transitionOut?: Transition;
  // Type-specific payload — exactly one is set
  kind: 'video' | 'audio' | 'text' | 'image' | 'shape';
  text?: TextClip;            // captions / titles
  // Provenance — how did this clip get here?
  origin: 'upload' | 'ai' | 'user' | 'generated';
  aiOpId?: string;            // link back to the AI operation that created it
}

interface TextClip {
  text: string;
  styleId: string;            // 'hormozi' | 'minimal' | 'karaoke' | 'custom'
  fontFamily: string; fontSize: number; fontWeight: number;
  color: string; highlightColor?: string; // word-by-word highlight
  position: 'bottom' | 'center' | 'top';
  wordTimings?: WordTiming[]; // for karaoke / word sync
  animation?: 'pop' | 'fade' | 'slide-up' | 'none';
}
interface WordTiming { word: string; startMs: number; endMs: number; }

interface Filter { type: 'lut' | 'preset'; id: string; intensity: number; /* 0–1 */ }
interface Transition { type: 'fade' | 'cross-dissolve' | 'wipe' | 'none'; durationMs: number; }

interface TimelineVersion {
  id: string;
  projectId: string;
  timelineId: string;
  versionNumber: number;
  timeline: Timeline;         // full snapshot (JSONB) — simple, correct, fast enough for MVP
  label: string;              // "AI edit: cut silences + captions" | "Manual trim"
  source: 'user' | 'ai' | 'system';
  aiRunId?: string;
  createdAt: string; createdBy: string;
}
```

**Versioning rule:** every committed change (user edit batch or AI run) creates a new `TimelineVersion`. Undo/redo in the editor is client-side history; *Revert* = load an old `TimelineVersion` as the new head (never delete old versions). Cap: keep last 50 versions per project (archive older to S3).

### 4.2 Timeline Operations — the AI's only language (JSON AST)

```ts
type TimelineOp =
  | { type: 'CUT_RANGE';      trackId: string; startMs: number; endMs: number; reason?: string }
  | { type: 'SPLIT_CLIP';     clipId: string; atMs: number }
  | { type: 'TRIM_CLIP';      clipId: string; newStartMs?: number; newEndMs?: number }
  | { type: 'DELETE_CLIP';    clipId: string }
  | { type: 'MOVE_CLIP';      clipId: string; toTrackId: string; toStartMs: number }
  | { type: 'INSERT_BROLL';   trackId: string; atMs: number; durationMs: number;
      assetId: string; sourceStartMs: number; reason: string }
  | { type: 'ADD_CAPTION_LAYER'; trackId: string; styleId: string;
      source: 'transcript'; wordSync: boolean }
  | { type: 'ADD_TEXT_CLIP';  trackId: string; startMs: number; endMs: number; text: TextClip }
  | { type: 'APPLY_LUT_FILTER'; clipId?: string; trackId?: string; filterId: string; intensity: number }
  | { type: 'DUCK_AUDIO';     trackId: string; startMs: number; endMs: number; duckTo: number }
  | { type: 'SET_VOLUME';     clipId: string; volume: number }
  | { type: 'SET_SPEED';      clipId: string; speed: number }
  | { type: 'ADD_MUSIC';      trackId: string; assetId: string; startMs: number; volume: number; duckUnderSpeech: boolean }
  | { type: 'REMOVE_SILENCE'; trackId: string; thresholdDb: number; minSilenceMs: number; paddingMs: number };

interface AiEditRun {
  id: string; projectId: string;
  prompt: string; styleRef?: string;
  ops: TimelineOp[];          // validated, in order
  rationale: string[];        // one line per op, shown in UI for review
  confidence: number;         // 0–1, per run
  status: 'proposed' | 'applied' | 'partially-applied' | 'rejected';
  createdAt: string;
}
```

**Validation (server + shared package):** Zod schema for every op; reject if `startMs < 0`, `endMs > durationMs`, `clipId` unknown, `assetId` not in project, or `type` unknown. Apply ops sequentially in a transaction; if op #k fails, roll back the whole run and return the error + the failing op — never a half-applied AI edit.

**Example — the prompt in §1:**
```json
{
  "prompt": "Cut all awkward silences, add dynamic Hormozi-style captions, insert B-roll when I talk about scaling databases, and apply a warm cinematic color grade",
  "ops": [
    { "type": "REMOVE_SILENCE", "trackId": "video-1", "thresholdDb": -40, "minSilenceMs": 700, "paddingMs": 150 },
    { "type": "ADD_CAPTION_LAYER", "trackId": "caption-1", "styleId": "hormozi", "source": "transcript", "wordSync": true },
    { "type": "INSERT_BROLL", "trackId": "video-2", "atMs": 12400, "durationMs": 5200, "assetId": "broll-db-01", "sourceStartMs": 0, "reason": "Transcript: 'scaling databases'" },
    { "type": "APPLY_LUT_FILTER", "trackId": "video-1", "filterId": "warm-cinematic", "intensity": 0.7 }
  ]
}
```
A full worked example lives in `04-TIMELINE-SCHEMA.json`.

### 4.3 Supporting data models (PostgreSQL)

```sql
-- users / workspaces: via auth provider (Clerk/Supabase) + local profile row
projects(id, owner_id, workspace_id, title, aspect_ratio, fps, status,
         created_at, updated_at)
assets(id, project_id, kind: video|audio|image, filename, mime, size_bytes,
       duration_ms, width, height, fps, codec,
       s3_key_original, s3_key_proxy, s3_key_thumb_sprite, waveform_json,
       status: uploading|uploaded|indexing|indexed|failed, error)
transcripts(id, asset_id, provider: whisper|deepgram, language,
            words jsonb, -- [{w, start_ms, end_ms, conf}]
            segments jsonb, full_text, status)
scenes(id, asset_id, start_ms, end_ms, keyframe_s3_key,
       tags jsonb, description, speaker_label)
silences(id, asset_id, start_ms, end_ms, duration_ms)
timeline_versions(id, project_id, version_number, timeline jsonb,
                  label, source, ai_run_id, created_by, created_at)
ai_runs(id, project_id, prompt, style_ref, ops jsonb, rationale jsonb,
        confidence, status, created_at)
exports(id, project_id, timeline_version_id, resolution, format,
        s3_key, status: queued|rendering|done|failed, progress,
        error, created_at)
-- indexes: projects(owner_id), assets(project_id), timeline_versions(project_id, version_number desc)
```

---

## 5. Phased Build Roadmap

**Rule: each phase ships end-to-end and is demoable. No phase starts until the previous one is usable.**

### Phase 0 — Foundations (Week 0, 3–5 days)
- [ ] Monorepo: `apps/web`, `apps/api`, `packages/shared` (Timeline types + Zod + op reducer — shared by client & server), `workers/`
- [ ] Auth, project CRUD, Postgres + Redis (Docker Compose for local), S3 bucket + CORS, Socket.io skeleton
- [ ] CI: typecheck, lint, test. Deploy staging (Vercel + Fly.io/Render).
- **Exit criteria:** login → create project → see empty editor. No video yet.

### Phase 1 — Upload + Proxy + Basic Timeline (Weeks 1–3) ⭐ MVP core
- [ ] Resumable S3 multipart upload (init/part-urls/complete/resume), progress UI, IndexedDB resume
- [ ] Ingest worker: ffprobe, 720p proxy, poster, thumbnail sprite, waveform
- [ ] Timeline editor v1: 2 video tracks + 1 audio track, add clip from library, trim, split, drag, delete, playhead + scrub, Canvas/<video> preview (proxy), undo/redo (Zustand history)
- [ ] Save/load timeline (autosave debounced → new TimelineVersion on explicit Save / every 30s)
- **Exit criteria:** upload a 500 MB file, interrupt it, resume it, see proxy in timeline, trim + split, play preview smoothly.

### Phase 2 — Transcripts + Export (Weeks 4–6)
- [ ] Index worker: Whisper/Deepgram word-level transcript, silence detection, scene cuts on proxy
- [ ] Transcript panel: click word → seek, search, silence highlighted, transcript-based select → cut
- [ ] Render worker: Timeline → FFmpeg `filter_complex` compiler (trim, concat, overlay text via drawtext/subtitles, volume, LUT via `lut3d`), progress via WS, export 1080p MP4, download link
- [ ] Export queue UI + history
- **Exit criteria:** upload talking-head video → transcript appears → cut from transcript → export a correct 1080p MP4 with the cuts applied.

### Phase 3 — AI Planner + Captions + B-Roll + Versions (Weeks 7–10)
- [ ] AI Planner: prompt → structured Timeline Ops (LLM with JSON mode + Zod validation + retry on invalid JSON), op review UI (accept/reject per op, rationale shown), apply as new version
- [ ] Caption engine: word-synced captions from transcript, Hormozi/minimal/karaoke styles, style presets
- [ ] B-roll: stock library search (Pixabay primary, Pexels fallback) + generative image (Phase 3 stretch), INSERT_BROLL by transcript keyword
- [ ] Version history UI: list, preview, revert, compare (diff summary: "+3 cuts, +1 B-roll")
- [ ] Audio: ducking, loudness normalisation (`loudnorm`), music track
- [ ] Colour: LUT presets (warm cinematic, cool, BW), intensity slider
- **Exit criteria:** the §1 prompt, end-to-end, produces an editable timeline the user can tweak and export — with per-op accept/reject.

### Phase 4 — Polish, Teams & Scale (Weeks 11+ — post-MVP)
- [ ] Collaboration: comments on timeline timecodes, shared workspaces, roles
- [ ] Brand kits, templates, auto-reframe (9:16 from 16:9 with face tracking)
- [ ] Long-form: 3h chunked indexing, chapter detection
- [ ] Billing (Stripe), free-tier limits, watermark, render concurrency by plan
- [ ] Observability: Sentry, job metrics (P95 queue wait), cost dashboard per render

### Roadmap risks & mitigations
| Risk | Mitigation |
|---|---|
| FFmpeg graph bugs (silent wrong output) | Golden-file tests: 5 timelines → expected durations/hashes; preview the compiled command in dev |
| LLM returns invalid ops | Zod validation + max 2 retries + fallback: return error, never apply partial ops |
| 3h transcription cost/timeout | Chunked 10-min segments, parallel, checkpointed |
| Timeline jank at 500 clips | Virtualisation + Web Worker + proxy-only preview (measure with a 500-clip stress fixture) |
| S3 egress cost | R2, proxy-first, signed URLs with short expiry |

---

## 6. API Surface (MVP — draft, expand in Tech Stack file)

```
Auth: Bearer JWT (Clerk/Supabase)
POST /api/projects                    create project
GET  /api/projects                    list mine
GET  /api/projects/:id                + latest timeline
POST /api/projects/:id/timeline/versions   save version { timeline, label }
GET  /api/projects/:id/timeline/versions   list versions
POST /api/projects/:id/timeline/revert { versionId }

POST /api/assets/init-upload          { projectId, filename, size, mime }
POST /api/assets/:id/part-urls        { uploadId, partNumbers[] }
POST /api/assets/:id/complete         { uploadId, parts[] }
GET  /api/assets/:id/parts            already-uploaded parts (resume)
GET  /api/projects/:id/assets         list assets + status
GET  /api/assets/:id/transcript       words + segments
GET  /api/assets/:id/scenes

POST /api/projects/:id/ai-edit        { prompt, styleRef? } -> { aiRunId, ops, rationale } (async: 202 + WS)
POST /api/projects/:id/ai-edit/:runId/apply   { acceptedOpIds[] } -> new TimelineVersion
POST /api/projects/:id/export         { timelineVersionId, resolution } -> { exportId } (202 + WS)
GET  /api/projects/:id/exports        list + status + downloadUrl

WS:  socket.io, room project:{id}
  events: job:progress { jobId, type, pct, stage }, render:progress, index:done, ai:done, export:done
```

---

## 7. Folder Structure (target — create this in Phase 0)

```
forge-cut/
  apps/
    web/                  # React + Vite + TS + Tailwind + Zustand
      src/features/{editor,upload,transcript,ai,export,projects}/
      src/components/ src/lib/ src/workers/
    api/                  # Fastify + TS
      src/routes/ src/services/ src/queues/ src/sockets/ src/db/
  packages/
    shared/               # Timeline types, Zod schemas, op reducer, FFmpeg compiler (pure)
      src/timeline.ts src/ops.ts src/ffmpeg.ts
  workers/
    ingest/ index/ render/ ai-plan/   # BullMQ workers (or one workers/ app with job handlers)
  infra/
    docker-compose.yml    # postgres, redis, minio (local S3), api, web, workers
    terraform/            # prod: bucket, DB, Redis, Fly.io/ECS
  docs/
    00-MASTER.md  01-DESIGN-SCREENS.md  02-FUNCTIONALITIES.md  03-TECH-STACK.md
    04-TIMELINE-SCHEMA.json  decisions/  # ADRs for Postgres-vs-Mongo, Fastify-vs-Express, etc.
  .github/workflows/      # CI
```

---

## 8. Definition of Done (for the whole MVP, Phases 1–3)
- [ ] Upload 1 GB, interrupt at 50%, resume, completes correctly (checksum matches).
- [ ] 500-clip timeline scrolls/scrubs at 60fps on a mid laptop (proxy preview).
- [ ] Transcript word-click seeks within 100ms; silence removal works from transcript.
- [ ] AI prompt → ops → review → apply → export, with at least 1 op rejectable without breaking the timeline.
- [ ] Export matches the timeline preview (same cuts, captions, grade) — verified on 5 golden timelines.
- [ ] Revert to any earlier version restores the exact timeline.
- [ ] No PII / signed URLs leak into LLM prompts or logs.

---

## 9. Confirmed Decisions (ADRs in repository `decisions/`)
1. Auth: Clerk — confirmed; see decisions/ADR-001-auth-clerk.md.
2. Storage: R2 — confirmed; MinIO for local development.
3. Transcription: Deepgram — confirmed.
4. Vision/planner LLM: Gemini Flash via Google AI Studio free tier — confirmed.
5. Stock B-roll: Pixabay primary, Pexels fallback. See [ADR-005](../decisions/ADR-005-broll-pexels.md).
6. Hosting: Vercel (web) + Fly.io (API + workers) — confirmed.

---

## 10. How to Use This File With Codex / Other Agents
- Paste this file (or link it) as the first context in every new agent session: *"Follow `00-MASTER.md`. Do not contradict it. If you need to change a decision, propose it and wait."*
- Give agents one phase / one feature at a time (see `02-FUNCTIONALITIES.md` for the backlog). Never ask for "the whole app" in one prompt.
- After each feature, ask the agent to update the relevant doc file with what actually shipped (not what was planned).

### Foundation implementation status (2026-12-04)
Monorepo, shared Timeline/Zod contracts, Clerk login, owner-scoped project create/list/get, initial timeline persistence, empty shell, local infrastructure and CI are implemented. See [06-FOUNDATIONS.md](06-FOUNDATIONS.md) for setup, verification and explicit deferrals. Phase 0 remains partially complete; reducer, sockets, bucket setup and deployment are not shipped.

### Upload/ingest implementation note
See [07-UPLOAD-INGEST.md](07-UPLOAD-INGEST.md). The logical ingest:{assetId}:1 job identity is encoded as ingest-{assetId}-1 for BullMQ, whose custom IDs cannot contain colons. Server-only database, storage and queue utilities live in packages/backend; packages/shared remains browser-safe. No timeline editing, transcription, AI or export behavior is added in this slice.

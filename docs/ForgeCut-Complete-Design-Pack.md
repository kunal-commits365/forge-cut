# ForgeCut — Complete Design Pack (All Documents in One)

Generated: 2026-12-04 | UI direction: Obsidian Pro | LLM: Gemini Flash (free tier) | Source files: 00-MASTER.md, 01-DESIGN-SCREENS.md, 02-FUNCTIONALITIES.md, 03-TECH-STACK.md, 04-TIMELINE-SCHEMA.json, 05-CODEX-GUIDE.md, decisions/ADR-001..006

---


<!-- ============ BEGIN README.md ============ -->

# ForgeCut — AI-Native Video Creation & Editing Platform

Design pack v1.0 — 2026-12-04. No code yet; this is the context pack to hand to Codex / any coding agent.

## How to use these files

**Start every agent session with `00-MASTER.md`.** It is the single source of truth. The other files expand it — they never contradict it.

| File | What it is | Hand it to an agent when… |
|---|---|---|
| [00-MASTER.md](00-MASTER.md) | Product vision, principles, end-to-end architecture, Timeline JSON schema, data models, phased roadmap, folder structure | Starting any work; resolving a conflict |
| [01-DESIGN-SCREENS.md](01-DESIGN-SCREENS.md) | All 14 screens: layout, components, states, interactions, build order | Building UI / a specific screen |
| [02-FUNCTIONALITIES.md](02-FUNCTIONALITIES.md) | Functional + non-functional requirements with IDs (F-xxx / N-xxx), priorities, acceptance criteria, user stories, out-of-scope | Writing tickets, scoping a phase, checking done-ness |
| [03-TECH-STACK.md](03-TECH-STACK.md) | Every technology choice, why, alternatives, local setup, cost notes | Setting up the repo, picking a library, swapping a tool |
| [04-TIMELINE-SCHEMA.json](04-TIMELINE-SCHEMA.json) | Worked Timeline + AI-run example for the §1 prompt | Implementing the timeline types, op reducer, or FFmpeg compiler |
| [05-CODEX-GUIDE.md](05-CODEX-GUIDE.md) | How to build it with Codex: 7 steps, ready-to-paste prompts per phase, verification checklist | Starting to code — read this first |

## The product in one line

Upload raw footage → describe the edit in plain English → get a non-destructive, editable multi-track timeline → tweak it → export with FFmpeg.

## Phases

- **Phase 0** — Foundations (auth, monorepo, DB, staging)
- **Phase 1** — Resumable S3 upload + proxy generation + basic timeline
- **Phase 2** — Whisper/Deepgram transcripts + FFmpeg export worker
- **Phase 3** — AI natural-language planner + captions + B-roll + version history
- **Phase 4** — Teams, templates, billing, scale

## Key decisions already made (don't re-litigate without an ADR)

- Non-destructive timeline JSON is the source of truth; AI outputs validated Timeline Ops only.
- PostgreSQL + JSONB (single DB, no Mongo in MVP).
- Fastify + TypeScript API; React + TS + Zustand frontend; Redis + BullMQ queues.
- Proxy (720p) for editing, originals for export. R2 (S3-compatible) for storage.
- Separate BullMQ queues for ingest / index / AI-plan / render.

## Open decisions (resolve in Phase 0, record as ADRs)

Auth: Clerk vs Supabase · Storage: R2 vs S3 · Transcription: Deepgram vs Whisper · Vision LLM provider · Stock B-roll: Pexels vs Pixabay · Hosting: Vercel + Fly.io vs Render.

<!-- ============ END README.md ============ -->


<!-- ============ BEGIN 00-MASTER.md ============ -->

# AI-Native Video Creation & Editing Platform — MASTER FILE

> **Read this file first. It is the single source of truth for every agent (Codex, Muse, human dev) working on this project.**
> If a decision in another file conflicts with this file, this file wins — update the other file, not this one, unless the user approves the change.
> Last updated: 2026-12-04 | Status: Design v1.0 — no code yet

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
| Auth | Clerk or Supabase Auth (pick one in Phase 0, see Tech Stack) | Don't build auth. |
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
- [ ] B-roll: stock library search (Pexels API) + generative image (Phase 3 stretch), INSERT_BROLL by transcript keyword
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

## 9. Open Decisions (resolve in Phase 0, record as ADRs in `docs/decisions/`)
1. Auth: Clerk vs Supabase Auth — pick one.
2. Storage: R2 vs S3 — pick one (recommend R2 for egress).
3. Transcription: Whisper API vs Deepgram — pick one (recommend Deepgram for word timestamps + speed; Whisper for cost).
4. Vision LLM: GPT-4o / Gemini / Claude — pick by cost + JSON reliability.
5. Stock B-roll: Pexels vs Pixabay — pick one.
6. Hosting: Vercel (web) + Fly.io (API+workers) vs single Render — pick one.

---

## 10. How to Use This File With Codex / Other Agents
- Paste this file (or link it) as the first context in every new agent session: *"Follow `00-MASTER.md`. Do not contradict it. If you need to change a decision, propose it and wait."*
- Give agents one phase / one feature at a time (see `02-FUNCTIONALITIES.md` for the backlog). Never ask for "the whole app" in one prompt.
- After each feature, ask the agent to update the relevant doc file with what actually shipped (not what was planned).

<!-- ============ END 00-MASTER.md ============ -->


<!-- ============ BEGIN 01-DESIGN-SCREENS.md ============ -->

# Design — All Screens

> Companion to `00-MASTER.md`. This file is the complete screen inventory for ForgeCut.
> Design language (apply to every screen): dark editor-first UI (like CapCut / Premiere), near-black background `#0B0B0F`, panels `#121218`, accent electric violet `#7C5CFF` + lime for AI `#B8FF3C`, 12px radius, Inter / system font, dense but breathable. Light mode: landing + dashboard only.

## Selected UI Direction — Concept A: Obsidian Pro (chosen 2026-12-04)

> Muse picked this one for kunni. It was chosen over Concept B Canvas Light (transcript-first, light) and Concept C Command Forge (AI-first) — see why below. This section is now locked: build all screens in this direction unless kunni changes it.

**Why Obsidian Pro wins for this product:**
- Video editors work in dark rooms for hours — dark UI keeps the preview as the brightest thing on screen and reduces eye strain, exactly like Premiere / CapCut / DaVinci.
- The 4-track timeline (V2 / V1 / Audio / Captions) is visible at a glance, which matters more than a transcript-first layout for a timeline product.
- AI is a panel, not the whole app — the AI Ops panel sits on the right, so AI proposes edits but the timeline stays in charge. That matches the core promise: *AI proposes, human disposes.*
- Canvas Light would wash out the video preview and make caption colours harder to judge; Command Forge hides manual controls behind the AI, which breaks the non-destructive manual-edit promise.

**Locked tokens:**
- Background `#0B0B0F`, panels `#121218`, panel borders `#232330`, text `#F2F2F5`, muted text `#9A9AA8`
- Accent (actions, selection): electric violet `#7C5CFF`
- AI (prompts, AI ops, AI badges): lime `#B8FF3C` on dark, always paired with a ✨ / AI label — never violet, so users can tell AI actions from manual ones at a glance
- Danger / delete: `#FF5C6C`; Warning / silence: amber `#FFB020`
- Radius 12px cards, 8px clips, Inter / system font, 13px base UI text, 12px track labels
- Timeline: video clips show thumbnail strips, audio clips show waveforms, caption clips show text, selected clip = 2px violet outline + lime AI badge if AI-created

**Locked defaults (from the style picks in the UI gallery):**
- Default caption style: **Hormozi** — bold white words, lime word-highlight, pop animation, bottom-centre
- Default colour grade: **Warm Cinematic** at 70% intensity
- Default AI style reference: **Hormozi** (captions + pacing), unless the user picks another preset per project
- Dashboard, Upload & Indexing, and Export & Versions flows: use the Obsidian Pro versions from the gallery — dark cards, violet primary buttons, lime progress/AI accents, same top bar as the editor

**What we did NOT pick (keep for reference, do not build):**
- Canvas Light: light theme, transcript as the primary left panel — rejected, preview contrast too low
- Command Forge: AI chat as the centre of the editor — rejected, manual timeline control buried
- If kunni later wants a light mode, it applies to landing + dashboard only, never the editor.
> Every screen lists: purpose, layout, key components, states (loading / empty / error), and main interactions. Build in the order listed in §15.

---

## Global Patterns (apply everywhere)

- **Top bar (app):** logo · Projects · Templates · Stock · [Search ⌘K] · Credits/Plan · Avatar
- **Toasts:** bottom-right, auto-dismiss 4s, with Undo where relevant.
- **Modals:** centred, Esc to close, focus trap.
- **Empty states:** illustration + one-sentence explanation + primary CTA. Never a blank panel.
- **Loading:** skeleton panels, never a full-page spinner after first paint.
- **Errors:** human sentence + what to do next + Retry button. Never a raw error code alone.
- **Keyboard:** Space play/pause, `S` split, `Del` delete, `⌘Z` / `⇧⌘Z` undo/redo, `←/→` frame step, `⌘K` search. Show shortcuts in a `?` cheat-sheet modal.
- **Responsive:** editor is desktop-first (min 1024px, banner below that: "Best on desktop"). Dashboard / landing fully responsive.

---

## 1. Landing Page (`/`)
- **Purpose:** explain the product in 10 seconds, convert to signup.
- **Layout:** hero (headline + product screenshot / 20s demo video + prompt example typed live) → "How it works" (Upload → Describe → Tweak → Export, 4 steps) → AI prompt examples carousel → timeline screenshot → pricing teaser → FAQ → footer.
- **Components:** sticky nav, hero CTA "Start editing free", interactive prompt demo (type a prompt, see fake ops appear), social proof strip.
- **States:** logged-in user sees "Open app" instead of signup.

## 2. Auth — Sign Up / Sign In (`/login`, `/signup`)
- **Purpose:** fastest possible entry; no friction.
- **Layout:** split — left brand + demo loop, right form. Email + Google OAuth (primary). Magic link as fallback.
- **Components:** email field, Google button, password (signup), "Continue" → onboarding.
- **States:** invalid email, OAuth error, "check your inbox" (magic link).

## 3. Onboarding (`/onboarding`)
- **Purpose:** 60-second setup, land the user in the editor with a sample project.
- **Steps (3):** 1) What do you create? (Shorts / YouTube / Podcast / Ads) 2) Experience level 3) "Try with sample footage" vs "Upload your own".
- **Interaction:** skipping allowed; sample project pre-loads so the editor is never empty on first visit.

## 4. Dashboard — Projects (`/projects`, home after login)
- **Purpose:** find, resume, and start projects.
- **Layout:** header (New Project button, search, sort: Recent / Name, grid/list toggle) → project cards grid → recent activity rail.
- **Card:** thumbnail (poster frame), title, aspect badge (9:16), duration, last edited, status chip (Draft / Indexing… / Ready / Exported), progress bar if indexing/rendering, ⋯ menu (Rename, Duplicate, Delete).
- **States:** empty (no projects → big "Create your first project" + sample project card), loading skeletons, search-no-results.
- **Interactions:** click card → editor; New Project → modal (title, aspect ratio, fps) → editor.

## 5. New Project Modal
- **Fields:** Title (auto: "Untitled Project"), Aspect ratio (9:16 Shorts / 16:9 YouTube / 1:1 — visual picker), FPS (30/60), "Start from template?" (optional, Phase 4).
- **CTA:** Create → editor with empty timeline + upload dropzone.

## 6. Editor — Main Screen (`/projects/:id/edit`) ⭐ THE CORE SCREEN
- **Purpose:** everything happens here. This is 80% of the product.
- **Layout (4 zones, resizable):**
  ```
  ┌──────────────────────────────────────────────────────────────┐
  │ Top bar: ← Projects | Title (editable) | Undo Redo | AI ✨ | Export │
  ├──────────┬───────────────────────────────────┬───────────────┤
  │ Left     │  Preview (Canvas / <video>)       │ Right panel   │
  │ rail:    │  + transport (play, time, zoom)   │ (tabs):       │
  │ Media    │  + caption overlay preview        │  AI Prompt    │
  │ Transcript│                                   │  Captions     │
  │ B-Roll   │                                   │  Audio        │
  │ Text     │                                   │  Colour       │
  │ Audio    │                                   │  Inspector    │
  ├──────────┴───────────────────────────────────┴───────────────┤
  │ Timeline: ruler + playhead + tracks (V2/V1/A1/Music/Caption) │
  │  toolbar: split, trim, ripple-delete, snap, zoom slider      │
  └──────────────────────────────────────────────────────────────┘
  ```
- **Left rail tabs:**
  - **Media:** asset grid (thumbnails, duration, status), drag clip → timeline, upload button, search/filter.
  - **Transcript:** full transcript, word-click-to-seek, search, silence segments highlighted in amber, "Remove silences" button, select text → "Cut selection".
  - **B-Roll:** stock search (Pexels), generative image (Phase 3), drag → timeline at playhead.
  - **Text / Titles:** preset title cards, drag to add.
  - **Audio:** music library, SFX, volume.
- **Preview zone:** 9:16 canvas centred, safe-area guides toggle, play/pause, timecode `00:12.4 / 00:45.0`, fullscreen, playback speed, loop toggle, caption overlay rendered live from timeline.
- **Right panel tabs:**
  - **AI Prompt (default):** prompt textarea, style-reference picker (Hormozi / Minimal / Cinematic / Podcast), "Generate edit" button, run history + per-op review list (see §7).
  - **Captions:** style presets (visual cards), font, size, colour, highlight colour, position, word-sync toggle, animation.
  - **Audio:** selected clip volume slider, ducking toggle, loudness normalise button, music volume.
  - **Colour:** LUT preset grid (Warm Cinematic, Cool, BW, Vivid), intensity slider, per-clip vs whole-track toggle.
  - **Inspector:** selected clip details — name, source in/out, speed, opacity, transform; numeric inputs.
- **Timeline zone:**
  - Ruler (timecodes, zoomable), playhead (red line + handle), track headers (name, lock, mute/eye, height), clips as rounded blocks (thumbnail strip for video, waveform for audio, text for captions), selected clip = accent outline.
  - Toolbar: Split (`S`), Ripple Delete, Snap toggle, Zoom slider, Add Track, track height.
  - Interactions: drag clip to move, drag edges to trim, drag playhead to scrub, click clip to select, double-click to rename, right-click context menu, drag from Media rail to insert at playhead.
- **States:** indexing banner ("Transcribing… 42%"), render banner, autosave indicator ("Saved ✓ / Saving…"), offline banner, timeline-empty state (dropzone in timeline area).
- **Top bar actions:** Undo/Redo (disabled states), Version History (clock icon → drawer), Share / Review link (Phase 4), Export (primary button → Export modal).

## 7. AI Edit — Prompt & Review (panel inside Editor + run detail)
- **Prompt state:** textarea with placeholder example, style chips, "Generate edit" (disabled while a run is active), estimated time note.
- **Running state:** progress steps ("Reading transcript… Finding silences… Planning cuts…") with shimmer.
- **Review state (critical):** list of proposed ops, each a row: icon + plain-English description ("Cut silence 00:12.4–00:14.1") + rationale + Accept/Reject toggle (default Accept) + confidence dot. Footer: "Apply 7 of 8 changes" + Apply / Discard. Applied ops appear in timeline and in Version History labelled with the prompt.
- **Error state:** "I couldn't turn that into edits — try being specific about what to cut/add" + example prompts + Retry.

## 8. Upload — Dropzone & Progress (modal + Media panel)
- **Purpose:** resumable upload without fear.
- **Layout:** big dropzone (drag files / browse), file list rows: thumbnail, name, size, progress bar + %, speed, Pause / Resume / Cancel, status (Uploading / Paused / Processing / Ready / Failed — Retry).
- **States:** interrupted upload on return → "Resume upload?" banner; duplicate file → "Replace / Keep both"; unsupported format → inline error with supported list.
- **Interaction:** upload continues in background while editing; progress also in top bar.

## 9. Version History (drawer from Editor top bar)
- **Purpose:** undo AI edits, revert, compare.
- **Layout:** right drawer, list newest-first: version card (label, source badge AI/User, time, author, summary "+3 cuts, +1 B-roll, captions added", thumbnail), buttons: Preview / Restore.
- **Interactions:** click Preview → timeline loads read-only with banner "Previewing v12 — Restore to make it current"; Restore → confirms → new head version created (old versions never deleted).
- **States:** only 1 version → hint "Edits will appear here".

## 10. Export / Render (`/projects/:id/export` modal + queue)
- **Purpose:** choose quality, render, download.
- **Modal fields:** Resolution (1080p / 4K — plan-gated), Format (MP4 H.264), Quality (High / Medium), Filename, "Include captions (burned-in)" toggle.
- **Queue view:** render card with progress bar + stage ("Compositing captions… 62%"), ETA, Cancel; completed → thumbnail, size, duration, Download button + "Copy link" + "Export again".
- **States:** queued ("You're #2 in line"), rendering, done, failed (error + Retry with same timeline version).

## 11. Media Library / Assets (`/projects/:id/media` — also the Editor Media tab)
- **Purpose:** manage all raw + generated assets for a project.
- **Layout:** grid/list, filter by type (Video / Audio / Image / B-roll), sort, search.
- **Row/card:** thumbnail, name, duration/resolution, status, size, ⋯ (Rename, Replace, Delete — with confirm if used in timeline, showing "Used in 3 clips").
- **States:** still indexing → progress chip; failed → Retry indexing.

## 12. Captions Editor (panel + dedicated view in Editor)
- **Purpose:** fix AI captions word-by-word.
- **Layout:** caption list synced to playhead (current line highlighted), click line → seek + edit text inline, split/merge lines, timing nudge (±100ms buttons), style preview.
- **Interactions:** edit text → timeline caption clip updates live; "Regenerate captions" (from transcript).

## 13. Templates & Styles (`/templates`)
- **Purpose:** start faster; reuse looks.
- **Layout:** grid of template cards (thumbnail, name, "Hormozi captions + warm grade", aspect badge). Click → preview modal → "Use template" → new project with that style preset applied.
- **Scope:** Phase 3–4. MVP: 3 built-in style presets only (in the AI/Captions panels), no separate page.

## 14. Settings — Account, Workspace & Billing (`/settings`)
- **Tabs:** Profile (name, avatar) · Workspace (members, roles — Phase 4) · Plan & Billing (current plan, credits/render minutes used, Upgrade, Stripe portal) · Preferences (default aspect, autoplay, keyboard shortcuts) · Storage (usage bar, per-project sizes).
- **States:** free plan limits shown inline ("3 exports left this month").

## 15. Build Order for Screens
1. Editor shell + Timeline (Screen 6 skeleton) → 2. Dashboard + New Project (4, 5) → 3. Upload (8) → 4. Landing + Auth + Onboarding (1–3) → 5. Transcript (in 6) → 6. Export (10) → 7. AI Prompt & Review (7) → 8. Version History (9) → 9. Captions Editor (12) → 10. Media Library (11) → 11. Templates (13) → 12. Settings (14).

## 16. Screen Inventory — Checklist
| # | Screen | Route | Phase |
|---|---|---|---|
| 1 | Landing | `/` | 1 |
| 2 | Auth | `/login`, `/signup` | 0 |
| 3 | Onboarding | `/onboarding` | 1 |
| 4 | Dashboard | `/projects` | 1 |
| 5 | New Project modal | — | 1 |
| 6 | Editor | `/projects/:id/edit` | 1–3 |
| 7 | AI Prompt & Review | Editor panel | 3 |
| 8 | Upload | Editor modal + Media | 1 |
| 9 | Version History | Editor drawer | 3 |
| 10 | Export | Editor modal | 2 |
| 11 | Media Library | Editor tab | 1–2 |
| 12 | Captions Editor | Editor panel | 3 |
| 13 | Templates | `/templates` | 4 |
| 14 | Settings | `/settings` | 2–4 |

<!-- ============ END 01-DESIGN-SCREENS.md ============ -->


<!-- ============ BEGIN 02-FUNCTIONALITIES.md ============ -->

# Functionalities — Technical & Non-Technical

> Companion to `00-MASTER.md`. Every item has an ID (`F-xxx` functional, `N-xxx` non-functional), a priority (Must / Should / Could — MoSCoW), and the phase it ships in. Use these IDs in tickets, PRs and agent prompts so scope never drifts silently.

---

## A. Functional Requirements

### A1. Accounts, Projects & Workspaces
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-001 | Sign up / sign in (email + Google OAuth) | Must | 0 | User creates account in < 60s; session persists; logout works |
| F-002 | Create / rename / duplicate / delete project | Must | 1 | Duplicate copies timeline + asset refs, not the video bytes |
| F-003 | Project settings: title, aspect ratio, fps | Must | 1 | Changing aspect after clips exist warns and reframes (Phase 4 auto-reframe; MVP: warn only) |
| F-004 | Dashboard: list, search, sort, status | Must | 1 | 100 projects load < 1s; search filters by title |
| F-005 | Workspaces & roles (Owner / Editor / Viewer) | Should | 4 | Viewer cannot edit timeline; Editor cannot delete project |
| F-006 | Share / review link (view-only, expiring) | Should | 4 | Link opens preview + comments; no login required; revocable |

### A2. Upload & Asset Management
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-010 | Resumable multipart upload to S3/R2 (8 MB parts, parallel 3–4) | Must | 1 | Interrupt at 50% (kill tab / offline) → resume → checksum matches original |
| F-011 | Upload progress, pause / resume / cancel per file | Must | 1 | Pause stops network; resume continues from last confirmed part |
| F-012 | Multi-file upload queue (up to 10 files / project in MVP) | Must | 1 | Files upload in parallel without blocking the editor |
| F-013 | Asset metadata extraction (ffprobe: resolution, fps, duration, codec, audio) | Must | 1 | Metadata visible in Media Library within seconds of upload completing |
| F-014 | Proxy generation (720p H.264) + poster + thumbnail sprite | Must | 1 | Proxy ready for a 10-min 1080p file in < 2 min (worker); editor never plays the original |
| F-015 | Waveform generation (peaks JSON) | Must | 1 | Waveform renders in audio track; peaks accurate to ±50ms |
| F-016 | Asset rename / delete (with "used in N clips" warning) | Should | 1 | Deleting a used asset warns; timeline clips become "missing media" placeholders, not crashes |
| F-017 | Drag asset from library → timeline at playhead | Must | 1 | Drop inserts clip, timeline duration updates, undo works |
| F-018 | Supported formats: MP4, MOV, WebM, MKV; max 5 GB / 3h per file (MVP) | Must | 1 | Unsupported file rejected with a clear message before upload starts |

### A3. Timeline Editor (non-destructive)
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-020 | Multi-track timeline: Video (V1/V2), Audio, Music, Captions, Overlay | Must | 1–3 | Tracks can be added, renamed, locked, muted/hidden, reordered |
| F-021 | Trim (drag edges), split (`S` / button), ripple delete, drag-to-move | Must | 1 | All ops are non-destructive; source in/out preserved; undo/redo works |
| F-022 | Playhead, scrubbing, frame step, play/pause, loop | Must | 1 | Scrubbing a 500-clip timeline stays smooth; preview follows within 100ms |
| F-023 | Zoom timeline (slider + `⌘+/-`), snap to clip edges / playhead | Must | 1 | Zoom from full-project to frame-level |
| F-024 | Real-time preview (proxy video + caption overlay + audio) | Must | 1 | Preview matches timeline state; captions appear at the right word |
| F-025 | Undo / redo (client history, 100 steps) | Must | 1 | Undo after an AI apply restores the pre-AI timeline |
| F-026 | Autosave + explicit Save (debounced, version on save) | Must | 1 | Reload restores the exact timeline; "Saving… / Saved ✓" indicator is truthful |
| F-027 | Clip inspector: speed, volume, opacity, transform, filter | Should | 2–3 | Numeric inputs + sliders; changes preview live |
| F-028 | Transitions (fade, cross-dissolve) | Should | 3 | Transition renders in preview and export identically |
| F-029 | Keyboard shortcuts + cheat-sheet modal | Should | 1 | All shortcuts in §Global Patterns work |

### A4. Transcription & Indexing
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-030 | Word-level transcription (Whisper / Deepgram) | Must | 2 | Words have start/end ms; WER acceptable on clear speech; language auto-detected |
| F-031 | Transcript panel: click word → seek; search; select → cut | Must | 2 | Click seeks within 100ms; search highlights all matches |
| F-032 | Silence / dead-air detection (threshold + min duration) | Must | 2 | Silences listed with timestamps; "Remove all" is one click + reviewable |
| F-033 | Scene detection + keyframes + Vision LLM tags | Should | 2–3 | Scenes have a description + tags; searchable ("find the part about databases") |
| F-034 | Speaker change detection | Could | 3 | Speaker labels (Speaker 1/2) in transcript |
| F-035 | Indexing progress via WebSocket | Must | 2 | Progress bar + stage text; failure shows which stage failed + Retry |
| F-036 | 3h footage: chunked transcription (10-min segments, parallel, checkpointed) | Must | 2 | A 3h file completes without timeout; resume continues from last segment |

### A5. AI Editor (Natural-Language Planner)
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-040 | Prompt box + style reference picker | Must | 3 | Prompt + style sent together; empty prompt blocked with hint |
| F-041 | Planner LLM → structured Timeline Ops JSON (validated by Zod) | Must | 3 | Invalid JSON / unknown op → retry (max 2) → clean error, never a partial apply |
| F-042 | Op review: per-op Accept / Reject, rationale shown | Must | 3 | Rejecting an op excludes it; Apply creates exactly one new version |
| F-043 | AI run history (prompt, ops, status) | Should | 3 | Past runs re-viewable; "Apply again" on a past run works |
| F-044 | Built-in intents: remove silences, add captions, insert B-roll by topic, apply grade, duck audio, add music | Must | 3 | Each intent works from the §1 example prompt |
| F-045 | Style presets: Hormozi, Minimal, Cinematic, Podcast | Must | 3 | Preset changes caption style + grade + pacing defaults together |
| F-046 | "Explain this edit" — plain-English summary of what the AI changed | Should | 3 | Summary lists cuts/B-roll/captions counts in one sentence each |

### A6. Captions, B-Roll & Enhancements
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-050 | Dynamic captions synced to word timestamps | Must | 3 | Caption word highlights in sync (±80ms) in preview and export |
| F-051 | Caption styles: Hormozi (word pop + highlight), Minimal, Karaoke | Must | 3 | Switching style re-renders preview instantly; export matches |
| F-052 | Caption text editing (fix words, split/merge lines, nudge timing) | Should | 3 | Edits persist to the timeline version; export uses edited text |
| F-053 | B-roll insertion: stock search (Pexels) by transcript keyword | Must | 3 | Search returns relevant clips; insert at playhead / at the matched timestamp |
| F-054 | Generative image B-roll (AI image) | Could | 3–4 | Generated image is licensed/cleared for use; stored as a project asset |
| F-055 | Colour grading: LUT presets + intensity | Must | 3 | Preset + intensity visible in preview and identical in export |
| F-056 | Audio cleanup: loudness normalisation, ducking under speech | Should | 3 | Normalised export measures −14 LUFS ±1 (target); music ducks audibly under speech |
| F-057 | Auto-reframe 16:9 → 9:16 (face/subject tracking) | Could | 4 | Subject stays in frame for a talking-head test clip |

### A7. Rendering & Export
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-060 | Timeline → FFmpeg `filter_complex` compiler | Must | 2 | Compiler output is deterministic; 5 golden timelines render byte-identical durations |
| F-061 | Export 1080p MP4 (H.264); 4K plan-gated | Must | 2 | Export duration matches timeline (±100ms); captions/grade/B-roll all present |
| F-062 | Render progress via WebSocket (stage + % + ETA) | Must | 2 | Progress updates at least every 2s during a render |
| F-063 | Export queue + history + signed download link (24h) | Must | 2 | Completed export downloadable; expired link returns a clear error + "Regenerate link" |
| F-064 | Render isolation: one job cannot crash / block another | Must | 2 | A failed render leaves the queue healthy; retry works from the same version |
| F-065 | Burned-in captions toggle | Should | 3 | Off = clean video; On = captions baked in, matching preview |
| F-066 | Watermark on free tier | Should | 4 | Watermark present on free exports, absent on paid |

### A8. Version History
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-070 | Every save / AI apply creates an immutable version | Must | 1/3 | Versions listed newest-first with label, source, time |
| F-071 | Preview any version (read-only) | Must | 3 | Preview loads the exact timeline; banner makes read-only state obvious |
| F-072 | Restore / revert (creates a new head, never deletes) | Must | 3 | Restore → new version number; old versions still listed |
| F-073 | Version diff summary ("+3 cuts, +1 B-roll") | Should | 3 | Summary computed from op diff, not hand-written |
| F-074 | Keep last 50 versions; archive older to S3 | Should | 4 | Old versions retrievable on request; no silent loss |

### A9. Collaboration (Phase 4)
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-080 | Timecoded comments on the timeline | Should | 4 | Comment pins to a timecode + track; resolves; notifies author |
| F-081 | Presence (who is viewing/editing) | Could | 4 | Avatar chips in top bar; no edit conflicts (last-write-wins + version warning) |

### A10. Billing, Limits & Admin (non-technical + technical)
| ID | Feature | Priority | Phase | Acceptance criteria |
|---|---|---|---|---|
| F-090 | Plans: Free / Pro / Team (Stripe) | Should | 4 | Upgrade/downgrade works; limits enforced server-side, not just UI |
| F-091 | Limits: storage, render minutes, exports/month, 4K, watermark | Should | 4 | Limit hit → clear upsell message, not a silent failure |
| F-092 | Usage dashboard (storage, renders, minutes) | Should | 4 | Numbers match server-side metering |

---

## B. Non-Functional Requirements

| ID | Requirement | Target | How we verify |
|---|---|---|---|
| N-001 | Timeline responsiveness | 500+ clips, scrub at 60fps on a mid laptop | Stress fixture: 500-clip project, measure frame time |
| N-002 | Preview latency | Word-click seek < 100ms; scrub preview < 100ms | Manual + automated timing in dev |
| N-003 | Upload resumability | Resume after tab kill / offline; checksum match | Test script: kill at 50%, resume, compare SHA |
| N-004 | Indexing scale | 3h footage completes without timeout | Chunked jobs; test with a 3h fixture (or 3×1h) |
| N-005 | Render queue fairness | P95 queue wait bounded; 1 concurrent render / user (free) | Queue metrics dashboard; load test |
| N-006 | Render correctness | Export matches preview on golden timelines | 5 golden timelines, automated diff of duration + spot-check frames |
| N-007 | Availability | API 99.9% (Phase 4); workers degrade gracefully (queue, don't drop) | Uptime monitor; dead-letter queue for failed jobs |
| N-008 | Security | Signed URLs only; per-project authz on every route; no secrets in logs/prompts | Authz tests per route; log scrubbing check |
| N-009 | Privacy | Originals never shared; exports expire; delete project deletes S3 objects | Delete-project test verifies S3 cleanup |
| N-010 | Cost guardrails | Render timeout 30 min; max resolution by plan; proxy-first | Worker timeouts + plan checks in the render queue |
| N-011 | Accessibility | Keyboard operable editor; focus visible; captions legible (contrast) | Keyboard-only walkthrough; contrast check on caption styles |
| N-012 | Observability | Every job has an ID traceable from UI → queue → worker logs | One ID in toast, job row, and logs |

---

## C. User Stories (the backlog in plain language)

1. *As a creator, I upload a 2 GB talking-head video, close my laptop mid-upload, reopen it, and the upload resumes — so I never lose an upload.*
2. *As a creator, I type one sentence and get an edited timeline I can still change — so AI saves me time without taking control.*
3. *As an editor, I click a word in the transcript and the playhead jumps there — so I cut by meaning, not by scrubbing.*
4. *As a creator, I reject one AI suggestion (a B-roll I don't like) and keep the rest — so the edit stays mine.*
5. *As a creator, I export in 1080p and the file matches exactly what I previewed — so I can post it immediately.*
6. *As an editor, I revert to yesterday's version after a bad AI run — so experimentation is safe.*
7. *As a team member, I leave a comment at 00:42 saying "cut this pause" and the editor sees it pinned to the timeline.*

---

## D. Out of Scope for MVP (Phases 1–3) — do not build these yet
- Real-time collaborative editing (multiplayer cursors, OT/CRDT)
- Mobile editor app (mobile = view + approve only, later)
- Live streaming / screen recording inside the app
- Marketplace / selling templates
- AI voice cloning, AI avatar presenters, text-to-video generation
- Desktop app (Electron) — web only for MVP

---

## E. Backlog Order (what to build first)
1. F-001, F-002, F-010–F-015, F-020–F-026 (upload + timeline skeleton)
2. F-030–F-032, F-060–F-064 (transcript + export)
3. F-040–F-045, F-050–F-056, F-070–F-073 (AI + captions + versions)
4. Everything marked Should/Could, in priority order, only after 1–3 are demoable.

<!-- ============ END 02-FUNCTIONALITIES.md ============ -->


<!-- ============ BEGIN 03-TECH-STACK.md ============ -->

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
| ORM / migrations | Prisma (or Drizzle — pick one in Phase 0) | — |
| Queue / cache | Redis 7 + BullMQ | BullMQ 5.x |
| Realtime server | Socket.io (Redis adapter) | Socket.io 4.x |
| Storage | Cloudflare R2 (S3-compatible) — S3 as fallback | — |
| Media processing | FFmpeg 6/7 (static build in worker image) | FFmpeg 6.x |
| Transcription | Deepgram (primary) / OpenAI Whisper API (fallback) | — |
| Vision LLM | **Gemini Flash via Google AI Studio — free tier (initial build)** | — |
| Planner LLM | Same provider (Gemini Flash), JSON mode + Zod validation | — |
| Stock B-roll | Pexels API | — |
| Auth | Clerk (or Supabase Auth — pick one in Phase 0) | — |
| Billing | Stripe | — |
| Hosting — web | Vercel | — |
| Hosting — API + workers | Fly.io (or Render — pick one) | — |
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
| Stock B-roll | Pexels API | Free tier, good short-form clips, simple licensing. Pixabay as alternative. |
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
# Prerequisites: Node 20+, pnpm, Docker
git clone <repo> && cd forge-cut
cp .env.example .env        # fill: R2/S3 keys, Deepgram, LLM key, Clerk, Stripe (test)
docker compose up -d        # postgres, redis, minio
pnpm install && pnpm dev    # web :3000, api :4000, workers
# Seed: pnpm seed  (sample project + fixture video + transcript)
```

**Environment variables (never commit real values):** `DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `DEEPGRAM_API_KEY`, `LLM_API_KEY`, `CLERK_SECRET_KEY`, `STRIPE_SECRET_KEY`, `PEXELS_API_KEY`, `SOCKET_SECRET`.

---

## 5. Cost Notes (rough, for planning — verify in Phase 0)
- Biggest costs: LLM vision calls (per keyframe — sample keyframes, don't send every frame), transcription (per minute), render compute (per minute of output), storage + egress (R2 mitigates egress).
- Guardrails: cap keyframes per asset (e.g. 1 per scene, max 60), cap transcript to project assets, render timeout 30 min, proxy-first everywhere.
- Free tier must be metered server-side (storage, render minutes, exports/month) — see `02-FUNCTIONALITIES.md` F-090–F-092.

<!-- ============ END 03-TECH-STACK.md ============ -->


<!-- ============ BEGIN 05-CODEX-GUIDE.md ============ -->

# Building ForgeCut With Codex — Handoff Guide

> Companion to `00-MASTER.md`. Read this file when you are ready to write code.
> Last updated: 2026-12-04 | UI direction locked: **Obsidian Pro** (see `01-DESIGN-SCREENS.md`)

---

## 1. Verdict: Are the Current Documents Enough?

**Almost — 90% ready. Do not start coding yet without the two gaps below.**

| Document | Status | Good for Codex? |
|---|---|---|
| `00-MASTER.md` | ✅ Done | Yes — vision, architecture, schema, roadmap |
| `01-DESIGN-SCREENS.md` | ✅ Done, Obsidian Pro locked | Yes — 14 screens + locked tokens |
| `02-FUNCTIONALITIES.md` | ✅ Done | Yes — F-xxx / N-xxx IDs + acceptance criteria |
| `03-TECH-STACK.md` | ✅ Done | Yes — stack, why, alternatives |
| `04-TIMELINE-SCHEMA.json` | ✅ Done, JSON validated | Yes — worked example |
| `05-CODEX-GUIDE.md` | ✅ This file | Yes — the missing handoff |
| Decisions log (`docs/decisions/`) | ❌ Missing — create in Phase 0 | Needed — see §3 |

**What is still missing before Phase 0:**
1. The 6 open decisions in `00-MASTER.md` §9 (Auth, Storage, Transcription, Vision LLM, B-roll, Hosting). Pick them in one sitting — Codex cannot pick them for you, and changing them later is expensive.
2. A decisions log. Every time you pick one, write a 10-line ADR in `docs/decisions/ADR-001-auth-clerk.md` (template in §3). Future Codex sessions will otherwise re-litigate the same choice.

**What you do NOT need yet:** a Figma file, a full API spec beyond `00-MASTER.md` §6, or a database migration for every table. Those emerge in Phase 0–1. Over-documenting now slows you down more than it helps Codex.

---

## 2. How to Proceed — The 7 Steps

### Step 1 — Create the repo (30 min, you do this, not Codex)
```bash
# GitHub: create empty repo `forge-cut`, clone it locally
git clone git@github.com:<you>/forge-cut.git && cd forge-cut
mkdir -p docs decisions
cp ~/workspace/ai-video-platform/*.md ~/workspace/ai-video-platform/*.json docs/
# Rename in the repo so the numbers stay clean:
# docs/00-MASTER.md, 01-DESIGN-SCREENS.md, 02-FUNCTIONALITIES.md,
# 03-TECH-STACK.md, 04-TIMELINE-SCHEMA.json, 05-CODEX-GUIDE.md, README.md
git add docs && git commit -m "docs: ForgeCut design pack v1.0" && git push
```

> **On Windows PowerShell, the bash commands above will fail.** PowerShell's `mkdir` does not accept `-p` or two folder names at once — that is the error you just hit. Use this instead:
> ```powershell
> # You're already in C:\Users\Admin\forge-cut, so just run:
> mkdir docs
> mkdir decisions
> # Or in one line:
> New-Item -ItemType Directory -Force docs, decisions
> # Copy the design-pack files: the zip you downloaded is normally in Downloads.
> # Easiest way: right-click ForgeCut-Design-Pack.zip in Downloads > Extract All,
> # then select all the files inside, Copy, and Paste them into C:\Users\Admin\forge-cut\docs
> # Or paste these 3 lines in PowerShell (they use your real Downloads folder, no path to guess):
> # Expand-Archive -Path "$env:USERPROFILE\Downloads\ForgeCut-Design-Pack.zip" -DestinationPath "$env:USERPROFILE\Downloads\ForgeCut-Design-Pack" -Force
> # Copy-Item "$env:USERPROFILE\Downloads\ForgeCut-Design-Pack\*.md" docs\
> # Copy-Item "$env:USERPROFILE\Downloads\ForgeCut-Design-Pack\*.json" docs\
> git add docs; git commit -m "docs: ForgeCut design pack v1.0"; git push
> ```
> Tip: in PowerShell, `;` separates commands (not `&&`), and `cp` is `Copy-Item`. The rest of this guide's commands are bash — run them in Git Bash / WSL if you have it, or ask Codex to translate a command to PowerShell when you hit one.

### Step 2 — Make the 6 decisions (§3) and record them as ADRs
Do this before any Codex prompt. Suggested defaults if you want to move fast:
Auth **Clerk** · Storage **Cloudflare R2** · Transcription **Deepgram** · Vision LLM **Gemini Flash (Google AI Studio free tier — $0, no card)** · B-roll **Pexels** · Hosting **Vercel (web) + Fly.io (API + workers)**.
> **Free-until-it-works update (4 Dec 2026):** the LLM is Gemini Flash on the free tier, not GPT-4o. GPT-4o would need a $5+ prepaid OpenAI balance; Gemini's free tier is $0. Your Google AI Pro plan does NOT include API usage directly, but it does include $10/month in Google Cloud credits usable toward the Gemini API later — ignore that for now and use the pure free tier first.
These are the recommendations already in `03-TECH-STACK.md` — change any of them, but write down why.

### Step 3 — Create API keys (do NOT paste secrets into Codex chat)
Create accounts and put keys in a local `.env` only: Clerk, R2 (or S3), Deepgram, OpenAI, Pexels, Stripe (test mode). Codex will read `.env.example` (names only, no values) and your local `.env` when it runs — never commit `.env`, never paste a key into a prompt.

### Step 4 — Run Codex one phase at a time (never "build the whole app")
Codex works best on **one small, verifiable task per session**. Use the ready-to-paste prompts in §4. One prompt = one session = one PR. After each session: run the checks in §5, review the diff yourself, then merge.

### Step 5 — After every phase, update the docs
Ask Codex at the end of each prompt: *"Update `docs/` with what actually shipped, and list anything you changed from the plan."* If the docs drift from the code, the next Codex session will build the wrong thing.

### Step 6 — Test with a real video before moving on
Each phase has exit criteria in `00-MASTER.md` §5. Do not start Phase 2 until Phase 1's exit criteria pass on a real 500 MB file. This is the single biggest predictor of whether the project finishes.

### Step 7 — Keep Codex sessions short
If a session goes past ~1 hour or Codex starts rewriting unrelated files, stop it, commit what works, and start a fresh session with a narrower prompt. Long sessions drift; fresh sessions with the master file re-attached stay on track.

---

## 3. Decisions Log (ADR template — copy per decision)

Create `decisions/ADR-001-auth.md`, `ADR-002-storage.md`, etc. in the repo.

```markdown
# ADR-001: Auth — Clerk
Date: 2026-12-04 | Status: Accepted
Context: Need login + workspaces for Phase 4, without building auth.
Decision: Use Clerk.
Alternatives considered: Supabase Auth (cheaper, pairs with Postgres), Auth0.
Consequences: Clerk handles OAuth + sessions; we store only `clerkUserId` in Postgres.
```

---

## 4. Ready-to-Paste Codex Prompts (copy exactly, one per session)

**How to use each prompt:** open a fresh Codex session in the repo root, attach `docs/00-MASTER.md` (always) + the files listed, paste the prompt, and let it work. Do not combine two prompts into one session.

### Prompt 0 — Phase 0: Foundations
> Attach: `docs/00-MASTER.md`, `docs/03-TECH-STACK.md`
>
> Set up the ForgeCut monorepo exactly as specified in `00-MASTER.md` §7 and `03-TECH-STACK.md` §4.
> Turborepo + pnpm, `apps/web` (React + Vite + TS + Tailwind), `apps/api` (Fastify + TS), `packages/shared` (Timeline types + Zod schemas from `00-MASTER.md` §4), `workers/` skeleton, `infra/docker-compose.yml` (Postgres 16, Redis 7, MinIO), `.env.example` (key names only, no values), GitHub Actions CI (typecheck + lint).
> Decisions already made (do not re-decide): Auth Clerk, Storage R2, Transcription Deepgram, Vision Gemini Flash (AI Studio free tier), B-roll Pexels, Hosting Vercel + Fly.io.
> Do NOT build any UI or upload logic yet. Done when: `docker compose up` runs, `pnpm dev` starts web + api, `pnpm typecheck` passes, and login → create project → empty editor shell renders. Update `docs/` with what shipped.

### Prompt 1 — Phase 1a: Resumable Upload + Ingest
> Attach: `docs/00-MASTER.md` (§3.3), `docs/02-FUNCTIONALITIES.md` (F-010–F-018)
>
> Implement resumable S3 multipart upload + ingest worker only.
> API: `init-upload`, `part-urls`, `complete`, `parts` (resume), `abort` — exact contract in `00-MASTER.md` §3.3. Client: 8 MB parts, 3–4 parallel, IndexedDB resume state, pause/resume/cancel, progress UI. Worker (`ingest` queue, BullMQ): ffprobe metadata, 720p proxy, poster, thumbnail sprite, waveform JSON.
> Acceptance: upload a 500 MB file, kill the tab at 50%, reopen, resume, checksum matches; proxy plays in the Media panel. Do NOT build transcription, AI, or export. Update `docs/` with what shipped.

### Prompt 2 — Phase 1b: Basic Timeline Editor
> Attach: `docs/00-MASTER.md` (§3.4, §4), `docs/01-DESIGN-SCREENS.md` (Screen 6, Obsidian Pro), `docs/02-FUNCTIONALITIES.md` (F-020–F-029), `docs/04-TIMELINE-SCHEMA.json`
>
> Build the timeline editor in Obsidian Pro style (tokens in `01-DESIGN-SCREENS.md`): 2 video tracks + 1 audio track, add clip from library, trim, split (S), ripple delete, drag-to-move, playhead + scrub, proxy preview with `<video>` + Canvas caption overlay, Zustand store with undo/redo (100 steps), autosave + version on save.
> Use the shared op reducer in `packages/shared` — all mutations go through `applyOperation`. Do NOT build AI, transcript, or export. Acceptance: a 500-clip stress fixture scrolls/scrubs smoothly; reload restores the exact timeline. Update `docs/` with what shipped.

### Prompt 3 — Phase 2: Transcripts + Export
> Attach: `docs/00-MASTER.md` (§3.2 P3/P5), `docs/02-FUNCTIONALITIES.md` (F-030–F-036, F-060–F-065)
>
> Implement the index worker (Deepgram word-level transcript, silence detection, scene cuts on proxy, chunked 10-min segments for long files) + transcript panel (click word → seek, search, silence highlight) + render worker (Timeline → FFmpeg `filter_complex`, 1080p MP4, WebSocket progress, export queue + signed download link).
> Acceptance: upload talking-head video → transcript appears → cut from transcript → export matches the preview. Add the 5 golden-timeline render tests. Do NOT build AI planning or captions yet. Update `docs/` with what shipped.

### Prompt 4 — Phase 3: AI Planner + Captions + B-Roll + Versions
> Attach: `docs/00-MASTER.md` (§4.2), `docs/01-DESIGN-SCREENS.md` (Screens 7, 9, 12), `docs/02-FUNCTIONALITIES.md` (F-040–F-056, F-070–F-073)
>
> Implement the AI planner (prompt → structured Timeline Ops JSON, Zod-validated, max 2 retries, never a partial apply) + op review UI (per-op Accept/Reject with rationale) + word-synced captions (Hormozi default) + B-roll via Pexels by transcript keyword + version history (preview / restore, diff summary) + LUT presets + audio ducking / loudnorm.
> Acceptance: the §1 example prompt in `00-MASTER.md` produces an editable timeline, at least one op is rejectable without breaking the timeline, and export matches preview. Update `docs/` with what shipped.

---

## 5. Verification Checklist (run after every Codex session)

- [ ] `pnpm typecheck` and `pnpm lint` pass
- [ ] `pnpm test` passes (op reducer, FFmpeg compiler, upload resume)
- [ ] You reviewed the diff — no unrelated files rewritten, no secrets committed (`git status`, check `.env` is ignored)
- [ ] The phase's exit criteria in `00-MASTER.md` §5 pass on a real file, not just a unit test
- [ ] `docs/` updated with what actually shipped
- [ ] Commit message names the phase + feature (e.g. `phase1: resumable upload + ingest worker`)

## 6. Rules for Codex (put this in the repo's `AGENTS.md` in Phase 0)

1. `docs/00-MASTER.md` is the source of truth. If code and docs conflict, follow the doc and flag it — do not silently change a decision.
2. Never build the whole app in one session. One prompt, one feature, one PR.
3. Never emit FFmpeg commands from an LLM. AI outputs Timeline Ops only, validated by Zod.
4. Never play originals in the editor. Proxy only; originals are for export.
5. Never commit secrets, `.env`, or API keys. Use `.env.example` for key names.
6. Every feature ends with a test + a docs update.

## 7. Common Pitfalls (so you can spot them early)

| Pitfall | Sign | Fix |
|---|---|---|
| Codex builds everything at once | Huge diff, half the features untested | Stop, revert to last good commit, re-run one prompt |
| Timeline state drifts from server | Client and server apply ops differently | Both must use `packages/shared` reducer — no duplicate logic |
| FFmpeg output looks wrong but "renders" | Export duration/content differs from preview | Golden-timeline tests; print the compiled `filter_complex` in dev and compare |
| LLM returns invalid ops | AI edit fails or half-applies | Zod validation + retry; never apply a partial run |
| Docs drift from code | Next session builds the wrong thing | §5 checklist — docs update is part of Done, not optional |

---

## 8. Timeline Estimate (honest, for planning)

Phase 0: 3–5 days · Phase 1: 2–3 weeks · Phase 2: 2–3 weeks · Phase 3: 3–4 weeks.
Total MVP (Phases 0–3): roughly **8–11 weeks** part-time with Codex, faster if you review promptly and keep sessions narrow. The estimate assumes you do Step 1–3 yourself and test each phase on real video before moving on.

<!-- ============ END 05-CODEX-GUIDE.md ============ -->


<!-- ============ BEGIN decisions/ADR-001-auth-clerk.md ============ -->

# ADR-001: Auth — Clerk
Date: 2026-12-04 | Status: Accepted

## Context
We need login / signup (email + Google) without building auth ourselves.

## Decision
Use Clerk.

## Alternatives considered
Supabase Auth (cheaper, pairs with Postgres), Auth0.

## Consequences
Clerk handles OAuth + sessions. We store only `clerkUserId` in Postgres.
Free up to 50,000 retained users. Pro is $25/month if we later need MFA / no branding.

<!-- ============ END decisions/ADR-001-auth-clerk.md ============ -->


<!-- ============ BEGIN decisions/ADR-002-storage-r2.md ============ -->

# ADR-002: Storage — Cloudflare R2
Date: 2026-12-04 | Status: Accepted

## Context
We need to store large raw videos, proxies, thumbnails and exports.

## Decision
Use Cloudflare R2 (S3-compatible).

## Alternatives considered
AWS S3 (same API, but charges for downloads).

## Consequences
Same S3 multipart upload code works. Downloads are free on R2.
Free: 10 GB storage / month. After that $0.015 / GB-month.
Needs a card on file to enable, even on the free tier.

<!-- ============ END decisions/ADR-002-storage-r2.md ============ -->


<!-- ============ BEGIN decisions/ADR-003-transcription-deepgram.md ============ -->

# ADR-003: Transcription — Deepgram
Date: 2026-12-04 | Status: Accepted

## Context
We need word-level transcripts with timestamps for captions and transcript-based cutting.

## Decision
Use Deepgram (Nova-3, pre-recorded).

## Alternatives considered
OpenAI Whisper API (cheaper, slower).

## Consequences
$200 free credit, no card, no expiry — about 43,000 minutes of transcription.
After that $0.0043 / minute. Billed per second.

<!-- ============ END decisions/ADR-003-transcription-deepgram.md ============ -->


<!-- ============ BEGIN decisions/ADR-004-llm-gemini-flash.md ============ -->

# ADR-004: Vision + Planner LLM — Gemini Flash (free tier)
Date: 2026-12-04 | Status: Accepted
Supersedes: earlier plan to use GPT-4o.

## Context
We need one LLM for two jobs: (1) look at keyframes and tag scenes, (2) turn a plain-English prompt into structured Timeline Ops JSON.

## Decision
Use Gemini Flash via Google AI Studio, on the free tier, for the initial build.

## Alternatives considered
GPT-4o ($2.50 input / $10 output per 1M tokens, needs a $5+ prepaid OpenAI balance — no free tier).

## Why we changed
Goal is free until the product works. Gemini's free tier needs no card and gives free input/output on Flash models. ChatGPT Plus and Google AI Pro do NOT include API usage — both are separate billing — so GPT-4o would have been the first paid cost.

## Consequences
$0 while testing. One provider, one key (`GEMINI_API_KEY`), JSON mode + Zod validation.
Caveats: free-tier data may be used to improve Google's models — use only our own test footage for now. Rate limits vary by model; check AI Studio and use Flash, not Pro.
Swap to GPT-4o later by changing one provider + key; the Timeline Ops contract does not change.
Google AI Pro's $10/month Cloud credit is a later bonus, not needed now.

<!-- ============ END decisions/ADR-004-llm-gemini-flash.md ============ -->


<!-- ============ BEGIN decisions/ADR-005-broll-pexels.md ============ -->

# ADR-005: B-roll — Pexels
Date: 2026-12-04 | Status: Accepted

## Context
We need stock video clips to insert as B-roll matched to transcript topics.

## Decision
Use the Pexels API.

## Alternatives considered
Pixabay.

## Consequences
Free API for testing. No paid tier needed in the initial build.

<!-- ============ END decisions/ADR-005-broll-pexels.md ============ -->


<!-- ============ BEGIN decisions/ADR-006-hosting-vercel-flyio.md ============ -->

# ADR-006: Hosting — Vercel + Fly.io
Date: 2026-12-04 | Status: Accepted

## Context
We need somewhere to host the website (React) and somewhere to run the API + video workers.

## Decision
Vercel for the website, Fly.io for the API + workers.

## Alternatives considered
Render (single vendor for everything).

## Consequences
Vercel Hobby: $0, personal / non-commercial use only. Pro is $20/month when we launch commercially.
Fly.io: $5/month free allowance (returned Nov 2026). Smallest machine $2.19/month running continuously — fits inside the allowance while testing.

<!-- ============ END decisions/ADR-006-hosting-vercel-flyio.md ============ -->


## Appendix — 04-TIMELINE-SCHEMA.json

```json
{"$schema":"http://json-schema.org/draft-07/schema#","aiRun":{"confidence":0.87,"id":"airun_01","ops":[{"minSilenceMs":700,"paddingMs":150,"thresholdDb":-40,"trackId":"video-1","type":"REMOVE_SILENCE"},{"source":"transcript","styleId":"hormozi","trackId":"caption-1","type":"ADD_CAPTION_LAYER","wordSync":true},{"assetId":"broll-db-01","atMs":12400,"durationMs":5200,"reason":"Transcript: 'scaling databases'","sourceStartMs":0,"trackId":"video-2","type":"INSERT_BROLL"},{"filterId":"warm-cinematic","intensity":0.7,"trackId":"video-1","type":"APPLY_LUT_FILTER"},{"duckTo":0.18,"endMs":45000,"startMs":0,"trackId":"music-1","type":"DUCK_AUDIO"}],"prompt":"Cut all awkward silences, add dynamic Hormozi-style captions, insert B-roll when I talk about scaling databases, and apply a warm cinematic color grade","rationale":["Removed 4 silences over 700ms (total 3.2s saved).","Added word-synced Hormozi captions from the transcript.","Inserted 5.2s B-roll at 00:12.4 where the transcript mentions scaling databases.","Applied warm cinematic LUT at 70% to the main video track.","Ducked music to 18% so speech stays clear."],"status":"applied"},"description":"Non-destructive timeline for the prompt in 00-MASTER.md §1: cut silences, Hormozi captions, B-roll on 'scaling databases', warm cinematic grade. Copy the TypeScript types in 00-MASTER.md §4 as canonical; this JSON is the runnable example.","timeline":{"aspectRatio":"9:16","durationMs":45000,"fps":30,"height":1920,"id":"tl_01","name":"Scaling databases — Short","tracks":[{"clips":[{"assetId":"asset-raw-01","endMs":45000,"filter":{"id":"warm-cinematic","intensity":0.7,"type":"lut"},"id":"clip-main-1","kind":"video","name":"Talking head — take 1","opacity":1,"origin":"upload","sourceEndMs":47000,"sourceStartMs":2000,"speed":1,"startMs":0,"trackId":"video-1","volume":1}],"id":"video-1","locked":false,"muted":false,"name":"Video 1","order":1,"type":"video","visible":true},{"clips":[{"aiOpId":"op-insert-broll-1","assetId":"broll-db-01","endMs":17600,"id":"clip-broll-1","kind":"video","name":"B-roll — servers / databases","opacity":1,"origin":"ai","sourceEndMs":5200,"sourceStartMs":0,"speed":1,"startMs":12400,"trackId":"video-2","volume":0}],"id":"video-2","locked":false,"muted":true,"name":"B-Roll","order":2,"type":"video","visible":true},{"clips":[{"aiOpId":"op-captions-1","assetId":null,"endMs":45000,"id":"clip-cap-1","kind":"text","name":"Captions — Hormozi","opacity":1,"origin":"ai","sourceEndMs":45000,"sourceStartMs":0,"speed":1,"startMs":0,"text":{"animation":"pop","color":"#FFFFFF","fontFamily":"Inter","fontSize":64,"fontWeight":800,"highlightColor":"#B8FF3C","position":"bottom","styleId":"hormozi","text":"Scaling databases is not about bigger servers.","wordTimings":[{"endMs":2600,"startMs":2100,"word":"Scaling"},{"endMs":3200,"startMs":2650,"word":"databases"},{"endMs":3450,"startMs":3250,"word":"is"},{"endMs":3800,"startMs":3500,"word":"not"}]},"trackId":"caption-1","volume":0}],"id":"caption-1","locked":false,"muted":false,"name":"Captions","order":3,"type":"caption","visible":true},{"clips":[{"assetId":"asset-music-01","endMs":45000,"id":"clip-music-1","kind":"audio","name":"Upbeat — low","opacity":1,"origin":"user","sourceEndMs":45000,"sourceStartMs":0,"speed":1,"startMs":0,"trackId":"music-1","volume":0.18}],"id":"music-1","locked":false,"muted":false,"name":"Music","order":4,"type":"music","visible":true}],"version":4,"width":1080},"title":"ForgeCut Timeline — worked example"}```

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
> **SPLIT — do NOT do all of Phase 3 in one PR.** AGENTS.md rule 2 is one feature per PR. Run these as four separate sessions, in order, committing after each:
>
> **Prompt 4a — Phase 3a: AI Planner + Op Review ONLY (do this first)**
> Attach: `docs/00-MASTER.md` (§4.2), `docs/01-DESIGN-SCREENS.md` (Screen 7), `docs/02-FUNCTIONALITIES.md` (F-040–F-046)
> Implement the AI planner (prompt → structured Timeline Ops JSON, Gemini Flash, Zod-validated, max 2 retries, never a partial apply) + op review UI (per-op Accept/Reject with rationale) + AI run history. Do NOT build captions, B-roll, version history, LUTs or audio yet.
> Acceptance: the §1 example prompt produces ops, at least one op is rejectable without breaking the timeline, and applying the accepted ops creates exactly one new timeline version. Update `docs/` with what shipped.
>
> **Prompt 4b — Phase 3b: Captions + Colour (next session)**
> Attach: `docs/01-DESIGN-SCREENS.md` (Screen 12), `docs/02-FUNCTIONALITIES.md` (F-050–F-052, F-055)
> Word-synced captions (Hormozi default, Minimal, Karaoke), caption text editing, LUT presets (Warm Cinematic default) + intensity. Acceptance: captions sync ±80ms in preview and export.
>
> **Prompt 4c — Phase 3c: B-Roll + Audio (next session)**
> Attach: `docs/02-FUNCTIONALITIES.md` (F-053–F-054, F-056)
> B-roll via Pexels by transcript keyword (INSERT_BROLL), audio ducking + loudness normalisation. Acceptance: B-roll inserts at the matched timestamp, music ducks under speech.
>
> **Prompt 4d — Phase 3d: Version History (last session)**
> Attach: `docs/01-DESIGN-SCREENS.md` (Screen 9), `docs/02-FUNCTIONALITIES.md` (F-070–F-073)
> Version history UI (preview / restore, diff summary). Acceptance: reverting to any earlier version restores the exact timeline, and export after a revert matches preview. Update `docs/` with what shipped.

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

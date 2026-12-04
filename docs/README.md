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

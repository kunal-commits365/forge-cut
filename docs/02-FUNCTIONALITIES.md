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
| F-053 | B-roll insertion: stock search (Pixabay, with Pexels fallback) by transcript keyword | Must | 3 | Search returns relevant clips; insert at playhead / at the matched timestamp |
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

## Upload/ingest implementation status
See [07-UPLOAD-INGEST.md](07-UPLOAD-INGEST.md). This slice implements upload/resume, transfer controls, the per-project limit, ingest metadata, proxy/poster/sprite generation and waveform JSON. Waveform display is in Media until audio tracks exist. F-016 asset rename/delete and F-017 drag-to-timeline remain deferred.

See [Transcript indexing and 1080p export](09-INDEX-EXPORT.md) for the shipped transcript, silence review, scene boundaries, render queue and download behavior.

## AI planner implementation status

See [AI planner and operation review](10-AI-PLANNER.md) for F-040–F-042: asynchronous Gemini Flash planning, strict Zod/context validation, two retries maximum, per-operation review, and atomic application of supported cuts/splits/trims/deletes/moves. F-044–F-045 enhancements, captions/B-roll/LUT/audio, and F-070–F-073 version history remain outside this slice. Style references guide pacing only.

## Captions and colour (F-050–F-052, F-055)

Select a video clip and choose **Generate captions**. The editor maps indexed words through the video track’s trims and playback speeds and creates editable lines of up to four words. Generate again to replace the caption track in one undoable edit. Hormozi highlights each word and enlarges it for its first 75 ms. Minimal displays one white word at a time. Karaoke keeps the line visible and highlights the current word.

Click a line’s time to seek. Correct words inline, split a line at its midpoint, merge it with the following line, or nudge it by 100 ms. Saved caption clips carry the edited words and timing into export.

New video clips use Warm Cinematic at 70%. Existing ungraded clips offer an Apply Warm Cinematic button. The colour controls target the selected video clip, falling back to the first video clip. Warm Cinematic, Cool, Black & White and Vivid share an RGB transform between the proxy monitor and export. The intensity slider blends from the original colour at 0% to the full preset at 100%.

The Chromium preview test checked visibility immediately before and at 300 ms and 600 ms. The render golden test decoded every frame of a synthetic 30 fps MP4 and checked word onset and offset against the 80 ms tolerance. On a solid colour fixture the preview and export differed by at most one RGB level for Warm Cinematic at 70% and monochrome at 30% and 100%. Font rasterization and video compression can affect individual pixels. Run `node --import tsx apps/web/tests/looks-parity.mjs` with Playwright Chromium installed, alongside the shared, web and render test suites.

## Stock B-roll and sound mix

F-053 searches Pixabay first for a word or phrase in the dialogue transcript. Choose a matched timeline timestamp or the playhead, import a result, wait for its project proxy, and choose **Insert B-roll**. Matches account for source trims, timeline placement and playback speed. INSERT_BROLL places a silent editable clip on V2, up to three seconds long, bounded by source and timeline duration. Overlapping V2 clips are rejected. Results link to the video and credit its creator. Set PIXABAY_API_KEY on the API server. Pexels key issuance is paused. If a PEXELS_API_KEY is configured, search uses Pexels when Pixabay is unavailable. Reimporting the same provider and video ID reuses its project asset. Imports use the regular ingest and export pipeline. F-054 generative images remain a separate stretch feature.

For F-056, select **Music** as the destination and add an indexed video containing the music soundtrack. Enable **Duck music under speech** after dialogue indexing completes. The saved timeline records speech intervals in source time and maps them through later trims, moves and speed changes. Muted dialogue is excluded. Music plays at 20% of its clip volume during speech and returns to its original volume in pauses longer than 150 ms. Toggle ducking off and on to include newly added dialogue assets.

**Normalize export to −14 LUFS** measures the complete edited mix before encoding with loudnorm and a −1.5 dBTP ceiling. Preview includes ducking. Master loudness normalization runs at export. Silent material has no measurable integrated loudness. Stock and mix changes participate in editor save and undo.

Regression fixtures cover exact phrase placement through trim and speed, proxy readiness before insertion, ducking and recovery in an encoded mix, and integrated loudness of the resulting AAC track.

## Version history (F-070–F-073)

Open **Version history** from the editor header. The editor saves pending edits before opening the drawer. Cards appear newest first and show their revision number, label, source, author, timestamp, and a media poster when available. **Older versions** loads the next 20 entries.

**Preview** opens the selected snapshot in a read-only proxy monitor with its own playhead, playback controls, and track list. Closing the drawer returns to the current edit. **Restore** asks for confirmation, then creates a new head from the stored snapshot. Every timeline field is copied except the revision number and update timestamp. The source snapshot and intervening versions remain available. Export immediately after restoring uses the new head’s version ID.

Autosave, explicit save and AI apply now append immutable version rows. Previously overwritten drafts cannot be reconstructed. AI summaries count the accepted operations from the stored run. Manual and restored versions compare clips, track settings and project settings to the preceding snapshot. The API checks project ownership on history reads and locks the project during restore. A stale head returns HTTP 409.

The browser integration fixture saves two different revisions, previews the earlier revision, restores it, checks the complete timeline against the stored snapshot, and compares a decoded export pixel with the historical proxy preview. Run it with the local development database, Redis and object store using `pnpm exec playwright test --config playwright.upload.config.ts version-history.spec.ts`.

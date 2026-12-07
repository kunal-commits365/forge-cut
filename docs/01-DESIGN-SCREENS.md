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

Each project has a Delete action. The confirmation names the project and explains what will be removed. Confirming permanently deletes the project and its database records, including timeline versions, assets, transcripts and exports. The project disappears from the list after deletion succeeds.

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

## Editor layout shipped — Obsidian Pro

The desktop editor fills the available viewport beneath the account and project headers. The left column contains Media, Transcript, export controls, and Stock B-roll / Audio. The centre column keeps the Program monitor above a bottom timeline at least 220 px tall. The timeline header owns the destination track, Split, Ripple delete, Undo, Redo and Zoom. Tracks scroll inside the timeline; long media and caption lists scroll inside their panels.

The right inspector opens on **AI Ops**, alongside **Captions** and **Colour** tabs. During review the prompt folds away. An operation selector brings any proposal directly into the review card. Each card shows the change, its rationale, the run’s confidence and the Accept / Reject decision. Apply shows the accepted count and stays beside Discard. Tab switches preserve the current review.

The Program monitor fits the complete project frame into the available centre-column space. Its title and playback controls share one row beneath the preview. The timeline starts at 220 px and accommodates a wrapped toolbar, the ruler and the full V1, V2, A1 and Music lanes. A V1 clip can be dragged with the AI panel in view and without scrolling.

An empty monitor prompts the editor to add a clip from Media. At an occupied video position, the monitor displays proxy loading or failure status until the playable proxy is ready. The transcript displays the indexing percentage and stage supplied by the existing index job and updates from project-scoped progress events. A terminal event refreshes the indexed words.

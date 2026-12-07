# AI planner and operation review

This slice implements F-040, F-041 and F-042.

## Use

Apply `pnpm db:migrate`, configure server-side `GEMINI_API_KEY`, and start `pnpm dev`. The `ai-plan` worker also has `start` and `dev` scripts and a Compose app-profile service. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite` and can select another compatible Flash model. No browser key is required.

Add footage to a timeline, then enter a prompt such as “Split the first clip at 5 seconds” or “Cut the pauses from my first video track”. Generate saves the current timeline and sends the prompt and style reference together. An explicit caption style or grade in the prompt takes precedence over the style reference. Empty prompts are blocked.

Generation runs asynchronously in BullMQ. The editor receives project-scoped `job:progress` notifications and reloads the run list on reconnect. Proposed operations show a description, rationale and run confidence. Each defaults to Accept; Reject excludes it. Apply commits the selected operations in original order as exactly one new timeline version. Discard commits no timeline version. Applied snapshots use the ordinary editable timeline and one-step Undo. The latest 20 AI runs are re-viewable; applying an old run again as a new edit is not shipped.

## Supported operations and boundaries

The planner emits the canonical Timeline Ops JSON, restricted to `CUT_RANGE`, `SPLIT_CLIP`, `TRIM_CLIP`, `DELETE_CLIP`, `MOVE_CLIP`, `ADD_CAPTION_LAYER`, `INSERT_BROLL` and `APPLY_LUT_FILTER`. These compile to the existing shared editor reducer. `CUT_RANGE` removes intersecting media and closes those media durations on its track, using the same ripple behavior as manual deletion; empty gaps are not removed. Silence timestamps from indexing are supplied as source-time context; the planner maps them through source trim and speed into cuts. It cannot request a new silence analysis threshold in this release.

For the full §1 example, place indexed speech on V1 and have supplementary video with a ready proxy in the project. Imported stock and uploaded project videos are available by asset ID and duration. The planner can align an insert on V2 to the requested words after silence cuts. It uses existing project media. Each insert is a separate review decision.

A caption-layer decision generates or replaces the editable Captions track from the surviving V1 words, respecting trims, splits and playback speed. Supported styles are Hormozi, Minimal and Karaoke. A grade decision applies a preset at the proposed intensity to one video clip or the clips on one video track. The example requests the Warm Cinematic preset. Captions, B-roll and grade decisions each have their own rationale and Accept/Reject controls.

Gemini uses REST `generateContent`, JSON MIME mode and a response JSON schema. See Google's [structured-output documentation](https://ai.google.dev/gemini-api/docs/structured-output). Every response must additionally pass strict Zod validation, one-rationale-per-op validation, sequential reducer simulation, track/clip checks, timeline bounds, and project asset/source bounds. Unknown fields and command-shaped outputs are rejected. Generated split IDs are deterministic within a run.

There is one initial provider attempt and at most two retries. Attempts are reserved in Postgres before each call, so restart/recovery cannot reset the budget. Each call times out after 60 seconds. Invalid JSON, invalid operations, incomplete responses and provider failures consume this same budget. Failed runs expose a clean error and leave the timeline untouched. Context is capped at 500,000 characters; oversized projects fail explicitly rather than silently truncating context. The payload selects timeline structure, source word timings and silence spans; filenames, storage keys and signed playback URLs are not serialized. HTTP(S) URLs in free text are redacted. Raw provider output/errors are not logged.

## Apply contract

- `POST /api/projects/:id/ai-edit`: `{prompt, styleRef?, baseVersion}` → HTTP 202 `{aiRunId}`. One queued/running run per project.
- `GET /api/projects/:id/ai-edit`: latest 20 runs, newest first.
- `POST /api/projects/:id/ai-edit/:runId/apply`: `{acceptedOpIds: number[]}`. IDs are zero-based indices into the immutable ordered proposal. An empty selection discards the proposal.

Every route requires project ownership. Apply locks the project and run in a database transaction. It checks the current saved revision against the proposal base and revalidates the entire selected subset before inserting a version and updating run status together. A stale base returns 409. An invalid subset returns 422 with the failing operation index and makes no change. Dependent operations can therefore require a revised selection or a new proposal after rejection. Independent operations remain individually rejectable. Repeated concurrent submissions of the same selection return the already-created version; a different selection after apply returns 409.

`partially-applied` means the user intentionally accepted a subset, never that execution stopped halfway. The editor prevents local writes during Apply, then adopts the committed revision without a second autosave. Existing autosave/checkpoint behavior remains unchanged; this slice does not implement the wider immutable-version/history requirements F-070–F-073.

## Verification

- `pnpm --filter @forgecut/shared test`: rejected independent op remains editable, dependency rejection is atomic, source mapping through cuts, bounds, locks, ownership, unsupported ops and invalid selections.
- `pnpm --filter @forgecut/worker-ai-plan test`: malformed JSON/context retries, three-attempt ceiling, persisted retry budget, URL/metadata exclusion and truncated Gemini output rejection.
- `pnpm --filter @forgecut/web test`: rationale, default Accept, per-op Reject, submitted selection, prompt/style/base payload, apply error, write lock and one-step Undo.
- `pnpm --filter @forgecut/api test:ai-db`: isolated Postgres fixtures verify authentication/ownership, subset application, concurrent idempotency, rollback, discard, stale bases and asynchronous creation. Requires migrations and a local database; fixture rows are removed afterward.
- `node --env-file-if-exists=.env --import tsx workers/ai-plan/src/smoke.ts`: optional live Gemini test using synthetic timeline metadata only.

The optional live smoke sends the full §1 prompt with synthetic word timings and an available B-roll asset. It checks the edited duration, Hormozi captions, insert timing and warm grade on the resulting timeline.

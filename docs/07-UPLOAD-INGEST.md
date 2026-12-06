# Resumable uploads and ingest

This slice implements F-010–F-014 and F-018, plus waveform generation from F-015. It does not implement transcription, AI planning, exports, asset rename/delete (F-016), or drag-to-timeline (F-017). Waveforms are previewed in the Media panel; audio-track rendering awaits the timeline feature.

## Start locally

1. Start infrastructure: `docker compose up -d --wait`.
2. Install packages: `pnpm install`.
3. Apply the asset migration: `pnpm db:migrate`.
4. Create the private bucket and configure CORS: `pnpm storage:setup`.
5. Start web, API and ingest: `pnpm dev`.
6. Sign in, open a project, and use **Add videos** in its Media panel.

The existing Clerk setup is retained. Local storage defaults to MinIO at localhost:9000, bucket forgecut, using the local credentials in Compose. Redis defaults to localhost:6379. Production storage remains R2; configure S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY and S3_REGION. S3_PUBLIC_ENDPOINT is used when browser-accessible storage differs from the worker/API endpoint (Docker uses minio:9000 internally and localhost:9000 for signed URLs).

MinIO uses server-wide CORS in Compose for localhost:3000 and the isolated browser-test origin localhost:3100. R2/S3 use bucket CORS with PUT/GET/HEAD and exposed ETag. Buckets remain private. The setup script does not replace existing lifecycle rules; configure abandoned-multipart expiry separately for deployed buckets.

The app Compose profile includes an ingest container. The worker uses pinned packaged media binaries; FFMPEG_PATH and FFPROBE_PATH can override them. Fixed argument arrays are passed directly to child processes with shell execution disabled. Neither prompts nor AI-generated commands are involved.

## Upload contract and persistence

The five master §3.3 endpoints are implemented:

- POST /api/assets/init-upload: projectId, filename, size, mime, optional SHA-256 checksum; returns assetId, uploadId, key, 8 MiB partSize and partCount.
- POST /api/assets/:id/part-urls: uploadId and 1–4 partNumbers; returns signed PUT URLs valid for 900 seconds.
- GET /api/assets/:id/parts: reconciles confirmed storage part numbers, ETags and byte sizes.
- POST /api/assets/:id/complete: uploadId and ordered partNumber/etag entries. Checks the manifest against storage and confirms exact size and MIME before marking uploaded.
- POST /api/assets/:id/abort: idempotent cancellation of an active multipart session.

Every endpoint checks the authenticated owner. Project-row locking enforces ten non-aborted files under concurrent init requests. Uploads are capped at 5 GiB, with MP4/MOV/WebM/MKV extension/MIME checks. The ingest probe verifies the actual container and rejects duration over three hours or invalid media.

An optional Idempotency-Key UUID header makes init safe to retry after a lost response. The browser persists it before initialization. Upload IDs are always looked up from the owner-scoped asset, never accepted as authority.

The browser hashes in a Web Worker, uploads three parts concurrently per file with a global limit of four, retries with backoff and fresh signed URLs, and records state in IndexedDB. Pause aborts active requests. Resume reconciles with S3, including parts accepted before the tab died. Files are retained separately in IndexedDB when quota permits. If unavailable, the UI requests the original file again; reselect it to continue. Size, name and full SHA-256 must match. The persisted queue is scoped to the signed-in user and project.

Completion is serialized against cancellation. A repeated completion after a lost response recovers using the completed object. No extra ingest job is created. Cancelling a completed asset is rejected; asset deletion is a later feature.

## Ingest and progress

The uploaded asset row is a durable queue outbox. Completion attempts immediate BullMQ enqueue; the worker also reconciles uploaded rows so a Redis outage between storage completion and enqueue cannot lose work. This is internal job recovery, not browser polling.

The spec's logical job identity remains ingest:{assetId}:1. BullMQ disallows colon characters in custom IDs, so the Redis job ID encodes it as ingest-{assetId}-1. Jobs are retained for deduplication. The ingest queue has concurrency one and three attempts with exponential backoff. Failed jobs can be explicitly retried.

The worker streams the original to temporary disk while computing SHA-256, checks expected size/checksum, probes video/audio metadata, and generates:

- H.264/AAC MP4 proxy bounded to 1280×720, without enlarging the canvas beyond that bound.
- Poster JPEG and a 10×10 thumbnail sprite.
- Mono waveform JSON sampled at 8 kHz, with one peak every 50 ms.

Derived keys are deterministic. An asset becomes indexed only when all outputs are stored. Temporary files are removed in finally blocks. Invalid media and checksum failures become visible errors. Virus scanning has an explicit deferred hook.

Progress travels through Redis pub/sub to authenticated Socket.io project rooms. The browser fetches a state snapshot on join/reconnect and on meaningful job events. There is no progress polling. Only indexed proxy/poster/sprite/waveform URLs are signed for Media responses; original keys and URLs are not exposed there. Proxy links expire after one hour and can be refreshed.

## Verification

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
- `pnpm exec playwright install chromium`.
- With local services, migrated DB and bucket ready: `pnpm test:upload`.

The browser suite uses isolated ports 3100/4100 and a test-only identity adapter. Production routes continue to use Clerk. It starts its own ingest consumer and exercises the actual upload API, Postgres, MinIO, IndexedDB and ingest pipeline. The Upload integration GitHub Actions workflow runs this separately from unit checks.

The transport fixture is a valid three-second MP4 padded with an ISO BMFF free box to exactly 500 MiB. This tests large-file transfer and hashing, not the two-minute proxy performance target for ten minutes of 1080p footage. That throughput benchmark is not claimed by this fixture.

Test output and screenshots are local ignored artifacts under .test-artifacts. Tests clean only their own projects and storage keys.


Crash recovery: if object storage completed successfully but the API died before committing the asset state, GET parts repairs the uploaded state and the durable outbox schedules ingest. Cancellation does not discard an already-completed object. Browser pause/cancel and the ownership/idempotency/quota boundary checks are covered by the integration suite.

Observed locally: typecheck, lint, build and 11 unit/component tests pass. The 500 MiB browser test passed with tab closure after 50%, storage-part reuse, matching downloaded-original SHA-256, and proxy playback. This browser required reselecting the original file after reopening. Ownership/quota/idempotency, pause/resume/cancel, and storage-completed/database-uncommitted recovery tests also pass. R2 deployment and the ten-minute media throughput benchmark remain unverified.

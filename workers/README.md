# Workers

ingest is implemented: BullMQ consumes completed uploads, verifies SHA-256, probes metadata and creates proxy/poster/sprite/waveform outputs. Start it with pnpm dev or pnpm --filter @forgecut/worker-ingest start.

index, render and ai-plan remain skeletons. No transcription, AI planning or export jobs run.

See ../docs/07-UPLOAD-INGEST.md for limits, retries, temporary-file cleanup, progress and verification.


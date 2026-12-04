# Worker skeletons

The ingest, index, render and ai-plan directories reserve BullMQ pipeline boundaries.
No queues are consumed yet; no media or external provider calls execute.
Handlers, retries, idempotency and worker containers ship with their respective features.
The shared package is the only Timeline/TimelineOp contract.


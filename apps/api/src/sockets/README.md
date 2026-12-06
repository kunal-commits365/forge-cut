# Ingest progress

ingest.ts verifies Clerk sessions before joining owner-scoped project rooms. Redis pub/sub forwards job:progress events. Clients fetch a snapshot on join/reconnect and stage completion; progress is not polled.


# Ingest queue

Queue construction and stable job IDs are in packages/backend/src/queue.ts. Completed asset rows form a durable outbox; completion attempts immediate enqueue, and the ingest worker reconciles pending rows after a Redis outage.


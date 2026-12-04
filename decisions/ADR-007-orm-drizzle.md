# ADR-007: ORM — Drizzle
Date: 2026-12-04 | Status: Accepted

The master permits Prisma or Drizzle. Use Drizzle for typed Postgres queries and JSONB, with checked-in SQL migrations applied by drizzle-orm's migrator.
Project and initial timeline-version writes share a transaction. No schema push or automatic destructive synchronization is used.
Prisma was considered; this foundation benefits from explicit, small SQL migrations.


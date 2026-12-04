# ADR-001: Auth — Clerk
Date: 2026-12-04 | Status: Accepted

## Context
We need login / signup (email + Google) without building auth ourselves.

## Decision
Use Clerk.

## Alternatives considered
Supabase Auth (cheaper, pairs with Postgres), Auth0.

## Consequences
Clerk handles OAuth + sessions. We store only `clerkUserId` in Postgres.
Free up to 50,000 retained users. Pro is $25/month if we later need MFA / no branding.

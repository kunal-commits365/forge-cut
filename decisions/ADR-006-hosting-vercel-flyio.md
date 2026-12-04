# ADR-006: Hosting — Vercel + Fly.io
Date: 2026-12-04 | Status: Accepted

## Context
We need somewhere to host the website (React) and somewhere to run the API + video workers.

## Decision
Vercel for the website, Fly.io for the API + workers.

## Alternatives considered
Render (single vendor for everything).

## Consequences
Vercel Hobby: $0, personal / non-commercial use only. Pro is $20/month when we launch commercially.
Fly.io: $5/month free allowance (returned Nov 2026). Smallest machine $2.19/month running continuously — fits inside the allowance while testing.

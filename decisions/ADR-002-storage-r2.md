# ADR-002: Storage — Cloudflare R2
Date: 2026-12-04 | Status: Accepted

## Context
We need to store large raw videos, proxies, thumbnails and exports.

## Decision
Use Cloudflare R2 (S3-compatible).

## Alternatives considered
AWS S3 (same API, but charges for downloads).

## Consequences
Same S3 multipart upload code works. Downloads are free on R2.
Free: 10 GB storage / month. After that $0.015 / GB-month.
Needs a card on file to enable, even on the free tier.

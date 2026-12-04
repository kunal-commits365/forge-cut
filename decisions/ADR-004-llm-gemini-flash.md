# ADR-004: Vision + Planner LLM — Gemini Flash (free tier)
Date: 2026-12-04 | Status: Accepted
Supersedes: earlier plan to use GPT-4o.

## Context
We need one LLM for two jobs: (1) look at keyframes and tag scenes, (2) turn a plain-English prompt into structured Timeline Ops JSON.

## Decision
Use Gemini Flash via Google AI Studio, on the free tier, for the initial build.

## Alternatives considered
GPT-4o ($2.50 input / $10 output per 1M tokens, needs a $5+ prepaid OpenAI balance — no free tier).

## Why we changed
Goal is free until the product works. Gemini's free tier needs no card and gives free input/output on Flash models. ChatGPT Plus and Google AI Pro do NOT include API usage — both are separate billing — so GPT-4o would have been the first paid cost.

## Consequences
$0 while testing. One provider, one key (`GEMINI_API_KEY`), JSON mode + Zod validation.
Caveats: free-tier data may be used to improve Google's models — use only our own test footage for now. Rate limits vary by model; check AI Studio and use Flash, not Pro.
Swap to GPT-4o later by changing one provider + key; the Timeline Ops contract does not change.
Google AI Pro's $10/month Cloud credit is a later bonus, not needed now.

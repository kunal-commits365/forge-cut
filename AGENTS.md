# AGENTS.md — Rules for Codex

1. `docs/00-MASTER.md` is the source of truth. If code and docs conflict, follow the doc and flag it — do not silently change a decision.
2. Never build the whole app in one session. One prompt, one feature, one PR.
3. Never emit FFmpeg commands from an LLM. AI outputs Timeline Ops only, validated by Zod.
4. Never play originals in the editor. Proxy only; originals are for export.
5. Never commit secrets, `.env`, or API keys. Use `.env.example` for key names.
6. Every feature ends with a test + a docs update.
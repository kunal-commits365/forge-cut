Phase 3a (planner + op review) is implemented: Gemini Flash → Zod-validated Timeline Ops,
  max 2 retries, per-op Accept/Reject with rationale, atomic apply, stale-proposal checks,
  duplicate-submit protection. Supports cuts, splits, trims, deletes, moves only.
The user confirmed GEMINI_API_KEY is present in the local .env, then changed the key.
  Servers/workers must be restarted after a key change or they keep the old key.
The §1 example prompt in the design pack is the FULL end-to-end prompt:
  "Cut all awkward silences, add dynamic Hormozi-style captions, insert B-roll when I talk
  about scaling databases, and apply a warm cinematic color grade"
  Captions, B-roll and the grade are Phase 3b / 3c, NOT Phase 3a — so for a 3a-only test,
  use the cut-only prompt below. Getting no caption/B-roll/grade ops in 3a is expected,
  not a failure.
How to run it
cd C:\Users\Admin\forge-cut
opencode
# In OpenCode, select model: DeepSeek V4.1 Plus
# Then start a NEW session and paste the prompt below in full.

READY-TO-PASTE PROMPT (copy everything between the lines)
You are a QA / test engineer for ForgeCut. Test ONLY — do not fix code,
do not commit, do not push, and do not change any source file unless a
test itself needs a temporary test file. If a test fails, report it and stop
that section; do not silently fix it and mark it Pass.

PROJECT: C:\Users\Admin\forge-cut
APP: http://localhost:3000 (web) + API (see docs/06-FOUNDATIONS.md for ports)
DOCS (source of truth, in order):
- docs/10-AI-PLANNER.md (Phase 3a shipped scope — read this first)
- docs/00-MASTER.md (§4.2 planner, §1 example prompt)
- docs/05-CODEX-GUIDE.md (Prompt 4a acceptance)

MODEL NOTE: You are running on DeepSeek V4.1 Plus. Be methodical and
literal: follow each step exactly as written, do not skip steps,
do not invent expected results.

SECRETS: Never print, copy or paste any API key or .env value in your reply.
Check only PRESENCE (is GEMINI_API_KEY set / non-empty), never its value.
Confirm .env is NOT tracked: `git status` and `git ls-files` must not list it.
Report FAIL immediately if it is tracked.

WHAT TO DO, IN ORDER:
1. Verify the setup: `docker compose ps` (Postgres, Redis, MinIO healthy?),
   `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`.
   Record the exact output / exit code for each.
2. Confirm GEMINI_API_KEY is present in the local .env (presence only, no value).
   If the servers/workers are already running, note that they must be restarted
   to pick up a changed key — restart them, then check the app responds at
   http://localhost:3000 and the API health endpoint responds. Record status codes.
3. Find the planner endpoint / AI panel flow from docs/10-AI-PLANNER.md.
   Send this CUT-ONLY test prompt (Phase 3a scope — cuts only):
   "Cut the silences and remove the boring parts, keep only the best moments"
   Use a project that already has a transcript/video (the Phase 2 talking-head clip).
   Record: did ops appear, how many, what types (expect cuts/trims/deletes only),
   does each op carry a rationale, and did Gemini reply or error?
   If the planner returns caption / B-roll / LUT ops, record them as UNEXPECTED for 3a.
   If it returns an error, record the exact error text and stop — do not retry by editing code.
4. Op review: reject exactly one op. Record: does the timeline stay intact, and can
   the remaining ops still be applied?
5. Apply the accepted ops. Record: does applying create exactly ONE new timeline
   version, and does the timeline change only where the accepted ops say?
6. Atomicity spot-check (read the code, do not break the app): confirm the apply path
   rolls back the whole run if one op fails — never a partial apply. Report the
   file/function that enforces this, or FAIL if you cannot find it.
7. For browser UI steps you cannot click yourself, use Playwright if installed;
   otherwise run the closest API/CLI equivalent AND mark that step
   "NEEDS HUMAN CHECK" with the exact manual steps — never mark a step Pass
   that you did not actually observe.
8. Do NOT commit or push anything.

DELIVERABLE — your final reply must be a table, nothing else missing:
| Step | Test | Result (PASS / FAIL / NEEDS HUMAN CHECK) | Evidence (exact output, status, or error) |
Then, under the table:
- TOTAL: X Pass, Y Fail, Z Needs human check
- VERDICT: COMMIT (only if the live Gemini check passes and no FAIL) or DO NOT COMMIT (list the failing steps)
- For every FAIL: the exact error, the file/line or log line where it happened, and the single most likely cause — no fix, just the diagnosis.
- Known acceptable limits (do NOT fail on these): the full §1 prompt's captions, B-roll and warm grade are Phase 3b/3c, so their absence in 3a is expected; resume may ask the user to reselect a file if the browser could not retain it; live R2 is unverified, MinIO locally is the correct test.

Keep all API keys, secrets and .env values OUT of your reply.

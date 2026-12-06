# ForgeCut — Test Plan: Phase 0 + Phase 1a
> Test what Codex built BEFORE committing to Git / GitHub.
> App under test: http://localhost:3000 (Phase 0 + Phase 1a)
> Test file to load: `test-files/forge-cut-test-60s.mp4` (in this pack)
> How to use: run the tests in order, mark Pass / Fail in the Result column, stop and fix on the first Fail in a section.

## The file to load

| Field | Value |
|---|---|
| File | `forge-cut-test-60s.mp4` |
| Duration | 60 seconds |
| Resolution / FPS | 1920×1080, 30 fps |
| Video / Audio | H.264 / AAC (440 Hz tone) |
| Size | 46,541,723 bytes (~45 MB) |
| SHA-256 | `ee771e58c3f267007ae189c22a884fab325feed420edaf4bbd2c3f133642562e` |
| What it is | Synthetic test pattern with a frame counter + tone — so you can see if the proxy plays, if the picture is in sync, and if a trim actually cuts the right seconds. It is NOT real footage; use it only to prove upload / proxy / playback work. |

**How to check the SHA on Windows (PowerShell):**
```powershell
Get-FileHash .\forge-cut-test-60s.mp4 -Algorithm SHA256
# Must match ee771e58c3f267007ae189c22a884fab325feed420edaf4bbd2c3f133642562e
```

**To repeat the 500 MiB resume test Codex already did (optional, on your PC):**
```powershell
# Generate a ~500 MiB test file with ffmpeg (install ffmpeg first if needed)
ffmpeg -f lavfi -i testsrc2=size=1920x1080:rate=30:duration=600 -f lavfi -i sine=frequency=440:duration=600 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest forge-cut-test-500mb.mp4
Get-FileHash .\forge-cut-test-500mb.mp4 -Algorithm SHA256
# Upload it, close the tab halfway, reopen, resume, then compare the SHA again.
```

---

## Section A — Phase 0: Foundations (TC-01 to TC-07)

| ID | Test | Steps | Expected result | Result |
|---|---|---|---|---|
| TC-01 | App loads | Open http://localhost:3000 | Page loads, no blank screen, no console errors (F12 → Console) | |
| TC-02 | Login works | Sign in with Google / email (Clerk dev keys) | You land on the dashboard, your name/avatar shows | |
| TC-03 | Logout / login again | Log out, log in again | Same account, same projects still listed | |
| TC-04 | Create project | Dashboard → New Project, title "Test 1", 9:16, 30 fps | Project opens in an empty editor, no errors | |
| TC-05 | Empty editor | Look at the new project | Timeline, preview area and Media panel are visible; timeline is empty, not crashed | |
| TC-06 | Reload keeps project | Refresh the browser (F5) on the editor | Same project, same title, still logged in | |
| TC-07 | Docker healthy | In PowerShell: `docker compose ps` | Postgres, Redis, MinIO (and API/workers) all show healthy / running | |

**Stop here if any of TC-01–TC-07 fails. Do not test uploads on a broken foundation.**

## Section B — Phase 1a: Upload (TC-08 to TC-14)

Load `forge-cut-test-60s.mp4` for every test in this section unless stated otherwise.

| ID | Test | Steps | Expected result | Result |
|---|---|---|---|---|
| TC-08 | Normal upload | In a project, upload the 60s test file | Progress bar moves, reaches 100%, status becomes Ready / Indexed | |
| TC-09 | Metadata correct | Open the asset in Media Library | Shows 1920×1080, 30 fps, 60s, H.264, AAC — matching the table above | |
| TC-10 | Proxy plays | Click the asset / drag it to the timeline, press Play | Proxy video plays smoothly, picture + tone in sync, frame counter advances | |
| TC-11 | Pause / resume | Start upload, click Pause, wait 10s, click Resume | Upload pauses (no progress), resumes from the same % — not from 0% | |
| TC-12 | Cancel | Start upload, click Cancel | Upload stops, file is removed / marked cancelled, no half-file left in the project | |
| TC-13 | Resume after closing tab | Start the 500 MiB file (see above), close the tab at ~50%, reopen http://localhost:3000, go to the same project | App asks to resume / reselect the file; after reselecting, completed parts are preserved and it finishes | |
| TC-14 | SHA matches after resume | After TC-13 finishes, compare SHA-256 | SHA matches the original file's SHA exactly — this proves no bytes were lost or duplicated | |

## Section C — Phase 1a: Ingest / Proxy (TC-15 to TC-18)

| ID | Test | Steps | Expected result | Result |
|---|---|---|---|---|
| TC-15 | Thumbnail / poster | After upload, look at the asset card | A poster frame / thumbnail is shown, not a grey box | |
| TC-16 | Waveform | Look at the audio track after adding the clip | A waveform is drawn (not a flat line) | |
| TC-17 | Wrong file rejected | Try to upload a .txt file | Clear error: unsupported format + which formats are allowed; app does not crash | |
| TC-18 | Two files at once | Upload the 60s file twice (or two different files) | Both upload in parallel, both finish, both appear in Media Library | |

## Section D — Automated checks Codex already ran (verify, don't re-run by hand)

| ID | Check | How to verify |
|---|---|---|
| TC-19 | Typecheck + lint + build pass | In VS Code terminal / PowerShell: `pnpm typecheck`, `pnpm lint`, `pnpm build` — all exit 0 |
| TC-20 | Tests pass | `pnpm test` — 11 tests pass (Phase 1a count; Phase 0 was 7) |
| TC-21 | No secrets committed | `git status` shows `.env` is NOT listed; `git ls-files` shows no `.env` file |

---

## Pass / Fail rules

- **COMMIT only if:** TC-01 to TC-18 all Pass, and TC-19 to TC-21 all Pass.
- **If anything fails:** write the TC number + what you saw (screenshot + console error from F12) in the Codex session, ask Codex to fix that one test, re-run only that test.
- **Known acceptable limits (do NOT fail on these):** resume may ask you to reselect the file if the browser could not retain it (completed parts are preserved); live R2 is unverified — MinIO locally is the correct test for now.

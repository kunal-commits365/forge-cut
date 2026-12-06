# Timeline editor

Open a project and choose V1, V2 or A1 as the destination. **Add to timeline** appends an indexed library asset to that track. Drag a clip body to move it, or either edge to change its source in or out. Compatible tracks accept moves into empty space. Ripple delete closes the removed duration on the selected track.

Drag the ruler to scrub. Space toggles playback, the arrow keys step one frame, and S splits the selected clip at the playhead. Delete removes the selected clip. Use Ctrl/Cmd+Z to undo, Shift+Ctrl/Cmd+Z to redo and Ctrl/Cmd+S to save. Zoom changes the visible time scale. Loop restarts playback at the beginning.

The shared pure reducer implements edits and snapshot restoration. A project-scoped Zustand store keeps 100 undo steps. Pointer gestures commit on release. Only clips near the visible interval mount. Playback advances via requestAnimationFrame. Video layers and the audio lane resolve project proxy URLs. Existing timed captions draw on a canvas over the monitor.

Edits autosave after 500 ms. The API updates a draft under a project row lock. Explicit Save seals a version. Continued editing creates periodic checkpoints. The API rejects stale revisions and foreign media references. Reloading a project URL opens the latest persisted timeline, including its track and clip IDs.

Run the browser acceptance fixture with `pnpm exec playwright test --config playwright.upload.config.ts editor.spec.ts` against the local development services. It uses 500 synthetic clips, measures scroll/scrub frame intervals, edits the project, and compares its saved JSON through reload.
Local Chromium verification measured a 45.6 ms p95 frame interval across 40 scroll/scrub steps, with fewer than 35 clip elements mounted. After ripple deletion, the saved 499-clip timeline matched the JSON returned after reload.

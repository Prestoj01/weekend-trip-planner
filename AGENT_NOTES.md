# Agent notes

Log kept by the daily code-improvement agent. Each run adds a dated entry; the dates decide which repo the agent works on next.

## 2026-12-02

**Docs only this run.** The agent's environment had no network access to the npm registry, so dependencies couldn't be installed and lint, unit tests, build and e2e couldn't run locally. Under the agent's rules that means no code changes, only README/notes. (CI on `main` still runs lint, tests, build and e2e before deploying.)

Changed:
- README project structure now lists ComparePage, PlaceSearch, Hours, ErrorBoundary, `useTempUnit` and the compare/hours/weather/packing modules.
- README live smoke test command matches `e2e/live.spec.ts` (`--project=desktop`, `LIVE_URL`).
- README feature list mentions the °C/°F toggle.
- README development section: Node 24, `npm ci`, and the one-time `npx playwright install chromium`.

Ideas for later (small, need a run where checks can execute):
- `useTempUnit` (src/hooks/index.ts) and the ComparePage `localStorage.setItem` effect aren't wrapped in try/catch; blocked storage (some private modes, full quota) would throw and hit the crash screen. `storage.ts` and the places cache already guard this.
- `searchPlaces` and `fetchForecast` (src/lib/api.ts) rely only on the caller's AbortSignal, with no timeout; the Wikipedia and Photon fetches likewise. Overpass already uses `AbortSignal.timeout` — the same pattern (combined with `AbortSignal.any`) would stop a hung request from leaving a spinner forever.
- Unit tests for `useTempUnit`'s locale default (US/LR/MM → °F).
- Consider an `engines` field or `.nvmrc` with Node 24 so local installs match CI (tiny config change; check it's not counted as build config first).

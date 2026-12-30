# Agent notes

Log kept by the daily code-improvement agent. Each run adds a dated entry; the dates decide which repo the agent works on next.

## 2026-12-30

Lint, unit tests (95 → 97), type check, build and the full e2e suite (desktop + mobile, 62 → 72 passed) ran locally under Node 22 and passed before pushing. e2e again used the pre-installed Chromium through an uncommitted local config. The production preview was loaded headless in light and dark mode with the external APIs blocked: home, trip and compare pages rendered with no console errors and the right tab titles.

Changed:
- Compare page: picking a place that's already listed says "X is already on the list."; a full list (5) says to remove one to add another (2 e2e tests).
- Compare page: no longer rewrites `wtp:compare:v1` on page load, only when the list or starting point changes (unit test).
- Home: "Pick a place from the suggestions to start planning." appears when a city is typed but not chosen, and describes the disabled button. `PlaceSearch` has an optional `onQueryChange` prop (e2e test).
- Place search: hidden status line announces "N places found" / "No places found"; the empty row is a disabled option so the listbox only holds options (unit test).
- Activity form: a name of only spaces shows "Give this activity a name." instead of silently doing nothing; cost has max $100,000 and is clamped on save (e2e test).
- Each route sets its own tab title (trip name, "(shared)", "Compare destinations", "Trip not found") (e2e test).
- README mentions the compare hints, place-search announcements and tab titles.

Proposal opened: #1 "Lazy-load the trip and compare pages to shrink the first-load bundle" (awaiting Prestoj01's approval).

Ideas for later:
- Main bundle is now ~118 KB gzipped; see proposal #1 (route-level `React.lazy`). Don't re-propose it.
- Share on touch devices: cancelling the native share sheet falls through to copying the link; an `AbortError` could be treated as "user cancelled" and do nothing.
- Place search error ("Couldn't reach the place search") has no retry button; retyping is the only way to retry.
- The "Pick a place" hint also shows while "No places found" is open; it could say "No match — try a nearby town" in that case.

## 2026-12-24

Lint, unit tests (91 → 95), type check, build and the full e2e suite (desktop + mobile, 56 → 62 passed) ran locally under Node 24 and passed before pushing. e2e again used the pre-installed Chromium through an uncommitted local config. The production preview was loaded headless with the external APIs blocked: home, trip and compare pages rendered with no console errors.

Changed:
- Place search: the spinner no longer sticks after a search is cancelled (query cut below two letters, or a result picked while a newer search was loading) (component tests, new `PlaceSearch.test.tsx`).
- `saveTrips` returns whether the write worked; `useTrips(onSaveError)` shows a toast once per run of failures, not on page load (hook tests, new `trips.test.ts`).
- Weather card and "Things to do" panel: a visually hidden status line replaces `aria-live` on the whole section; place-search error is `role="alert"` (e2e check).
- Return / End date pickers have `max` = start + 6 days on the home form and the trip page's date editor (e2e test).
- Compare page: "Try again" button when every forecast fails; the error hides once no places are left (2 e2e tests).
- Compare page: status line ("Ranked 4 places. Best bet: …") instead of `aria-live` on the results; location error is `role="alert"`.
- `.nvmrc` (24); README notes the storage toast, retry buttons and status lines.

Ideas for later:
- Main bundle is ~117 KB gzipped; dnd-kit and the Itinerary are on the home page for the preview figure. Lazy-loading the preview or splitting dnd-kit could cut first load (check with `vite build` output before and after).
- Compare page: adding a duplicate place, or a 6th, does nothing silently; a short hint would explain why.
- Home: "Start planning" is disabled with no hint until a destination is picked from the list (typing a city without choosing a suggestion leaves it disabled).
- Compare page still writes `wtp:compare:v1` on first render (same pattern `useTrips` dropped today); harmless but redundant.

## 2026-12-18

Lint, unit tests (85 → 91), type check, build and the full e2e suite (desktop + mobile, 51 → 56 passed) ran locally and passed before pushing. e2e again used the pre-installed Chromium through an uncommitted local config. The production preview was loaded headless with the external APIs blocked: home, trip and compare pages rendered with no console errors, and the new share dialog was checked in light and dark mode.

Changed:
- Home: the form heading reads "Plan a trip" while the leave date is cleared, instead of "Plan a trip for Invalid Date – …" (e2e test).
- Packing: empty state when the list has no items; "All packed" no longer stays up after every item is removed (component tests).
- Packing: typing an item that's already on the list keeps the text and shows a toast, instead of clearing the field and doing nothing.
- `normalizeTrip` uses the shared `clampTravelers` (same 1–20 rounding as the travelers field).
- Share: when the clipboard is blocked, the link opens in an in-page `<dialog>` (`CopyLinkDialog`) with the link selected, a Copy retry and Done/Escape, replacing `window.prompt` (e2e test fakes a blocked clipboard).
- Trip dates editor: the start date gets focus when it opens, Escape cancels, and focus goes back to the "change" button (now labelled "Change dates") (e2e test).
- Places cache: at most 60 place lists in localStorage, oldest dropped first; if a write hits the quota, the older half of the cached lists is dropped and the write retried once. Before, cached lists were never removed and could fill the quota that saved trips share.
- README: mentions the share dialog, the cache limit and `CopyLinkDialog`.

Ideas for later:
- Main bundle is ~117 KB gzipped; dnd-kit and the Itinerary are on the home page for the preview figure. Lazy-loading the preview or splitting dnd-kit could cut first load (check with `vite build` output before and after).
- `saveTrips` swallows a quota error silently; a toast ("Couldn't save — browser storage is full") would tell the user their edits aren't persisting.
- Weather section has `aria-live="polite"` on the whole card, so screen readers may read every forecast tile when it loads; a short live summary ("Forecast loaded") would be quieter.
- `.nvmrc` with Node 24 to match CI (agent environment had Node 22; everything still passed).

## 2026-12-12

Lint, unit tests (74 → 85), type check, build and the full e2e suite (desktop + mobile, 51 passed) ran locally and passed before pushing. e2e again used the pre-installed Chromium through an uncommitted local config. The production preview was also loaded headless with the external APIs blocked: home, trip and compare pages rendered with no console errors.

Changed:
- `downloadFile` waits a second before revoking the blob URL (revoking right after the click can cancel downloads in Firefox); it accepts a Blob, and the ticket and backup downloads reuse it.
- Crash screen: "Download a backup" no longer fails silently when storage is blocked; it explains why.
- Weather card has a "Try again" button when the forecast fails (`useForecast` exposes `retry`); e2e test fails the first request.
- `dateRangeError` gives the real reason for invalid dates on the home form (previously a silently disabled button when the return date was before the leave date) and in the trip page's date editor (previously always "Up to 7 days").
- ComparePage checks each saved place from localStorage, so a null or coordinate-less entry no longer crashes the page.
- "Things to do" tabs follow the ARIA tabs pattern: arrow keys, Home/End, one tab stop, panel labelled by its tab.
- `TravelersInput`: the travelers field can be cleared and retyped (before, clearing snapped to 1, so typing 3 gave 13); clamps to 1–20 on blur.
- README: main bundle size corrected (about 117 KB gzipped, not 89; this was already the case before today's changes, which add about 0.4 KB).

Ideas for later:
- Main bundle is ~117 KB gzipped; dnd-kit and the Itinerary are on the home page for the preview figure. Lazy-loading the preview or splitting dnd-kit could cut first load (check with `vite build` output before and after).
- `navigator.clipboard` fallback still uses `window.prompt`; a small in-page "copy this link" dialog would be friendlier.
- `normalizeTrip` in storage.ts could use the new `clampTravelers` instead of its own clamp.
- Home's heading uses `formatRange(start, …)`, which shows "Invalid Date" while the leave date is cleared.
- `.nvmrc` with Node 24 to match CI (agent environment had Node 22; everything still passed).

## 2026-12-06

Dependencies installed this time, so lint, unit tests (64 → 74), type check, build and the e2e suite (desktop + mobile) all ran locally and passed before pushing. Playwright's own browser download is blocked in the agent's environment, so e2e ran against the pre-installed Chromium via an uncommitted local config.

Changed:
- `useTempUnit` survives blocked/full localStorage; locale default split out as `defaultTempUnit` with tests.
- ComparePage no longer crashes when saving the comparison list throws (test renders it with storage denied).
- `searchPlaces` (10 s) and `fetchForecast` (15 s) time out instead of spinning forever; shared `withTimeout` helper in api.ts (Overpass uses it too).
- Wikipedia and Photon suggestion fetches time out after 12 s, so `loadSuggestions` falls through to sample places / stale cache / error.
- "Ticket image" shows an error toast if the lazy ticket chunk fails to load or rendering throws (e2e test blocks the chunk).

Ideas for later:
- ErrorBoundary's "Download a backup" reads localStorage unguarded inside a click handler; harmless today (handler errors don't crash) but it silently does nothing if storage is blocked.
- `navigator.clipboard` fallback uses `window.prompt`; a small in-page "copy this link" dialog would be friendlier on browsers that block prompts.
- `.nvmrc` with Node 24 to match CI (the agent's environment had Node 22; everything still passed).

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

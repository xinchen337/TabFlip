# TabFlip P0/P1 Hardening Design

## Scope

This spec covers the agreed P0 + P1 changes:

- P0
  - Replace screenshot persistence to avoid `chrome.storage.local` quota failures; no requirement to persist screenshots across browser restarts.
  - Reduce permissions and injection surface area: remove always-on content scripts and inject on-demand.
- P1
  - Prevent MRU storage growth across window lifecycle.
  - Reduce privacy/diagnostic noise from background logging.
  - Reduce high-frequency hover handling (mousemove) to pointer enter.
  - Bundle Geist font to make Options page typography consistent across machines.

Out of scope:

- Redesigning the switcher UI layout/animation.
- Changing special-page fallback behavior (chrome:// etc).
- Any new features beyond the above items.

## Current Baseline

- MV3 service worker (`background/background.js`) maintains MRU per window and captures screenshots via `chrome.tabs.captureVisibleTab`, storing data URLs in `chrome.storage.local`.
- Content script (`content/content_script.js`) is always injected at `document_start` for `<all_urls>` and renders a Shadow DOM overlay on command.
- Options page is static HTML/CSS/JS; theme is controlled by `appearanceMode` and `data-theme`.

## Goals & Success Criteria

- Screenshot availability remains “best-effort”, but should not fail due to persistent storage quota.
- No screenshot persistence across browser restarts (acceptable to show placeholders after restart).
- Extension should no longer require `<all_urls>` host permissions nor always-on content scripts.
- MRU data does not grow unbounded over time.
- Background logs do not output user URLs by default.
- Hover selection should not depend on `mousemove`.
- Options page uses bundled Geist font (woff2) and remains visually consistent.

## Design

### 1) Screenshot Cache: `chrome.storage.session` with byte budget

#### Storage

- Replace `storage.local` screenshot cache with `chrome.storage.session`.
- Add a session key:
  - `screenshotByTabIdSession`: `{ [tabId: string]: { dataUrl: string, ts: number, size: number } }`
  - `size` is computed as `dataUrl.length` (approximate bytes) to enable budget enforcement.

#### Budget & Eviction

- Keep `MAX_SCREENSHOT_CACHE` (count-based) as a secondary limiter.
- Add `MAX_SCREENSHOT_BYTES` (budget-based). When inserting:
  - Compute `nextTotal = sum(entry.size)`.
  - If `nextTotal > MAX_SCREENSHOT_BYTES`, evict oldest entries by `ts` until within budget.
  - If still above budget (single entry too large), skip storing.

#### Lifecycle

- On service worker startup (module evaluation), clear `screenshotByTabIdSession` to enforce “no persistence across restarts”.

#### Behavior

- Existing delay/retry/cooldown behavior stays.
- UI continues to receive `screenshotDataUrl` from the model; placeholders show when empty.

### 2) Reduce Permission & Injection Surface: On-demand injection

#### Manifest

- Remove `content_scripts` section.
- Reduce `host_permissions` to:
  - `http://*/*`, `https://*/*`
  - `file://*/*` optional (behavior still gated by Chrome “Allow access to file URLs”).

#### Background injection flow

- On command:
  - Determine target injectable tab (existing fallback logic preserved).
  - Attempt `sendMessage` to toggle.
  - If receiver missing, call `chrome.scripting.executeScript` to inject `content/content_script.js`, then retry send.

This keeps the same user-facing behavior while avoiding always-on injection.

### 3) MRU Growth Control

- Add `chrome.windows.onRemoved` handler:
  - Remove `mruByWindow[String(windowId)]`.
- Add light cleanup on startup:
  - Query current windows/tabs, remove MRU keys for non-existent windows, clamp tab ids using existing `mruClampToExistingTabs`.

### 4) Background Logging

- Add `debugLogging` setting (default `false`) stored in `chrome.storage.local`.
- When `debugLogging` is `false`:
  - Avoid logging payloads containing URLs; log minimal error codes.
- When `true`:
  - Allow verbose logs for debugging.

### 5) Hover Handling

- Replace card selection on `mousemove` with `pointerenter` (or `mouseenter` fallback).

### 6) Options Page: Bundle Geist

- Add `assets/fonts/` with Geist woff2 files:
  - Geist Regular (400), Geist Medium (500) at minimum.
- Add `@font-face` declarations in `options/options.html` to load from packaged assets.
- Add font license file alongside the font assets.

## Files to Change

- `manifest.json`
- `background/background.js`
- `content/content_script.js`
- `options/options.html`
- `assets/fonts/*` (new)
- `docs/licenses/*` or similar license location for fonts (new, exact path to be decided in implementation plan)

## Validation

- Manual
  - Command toggles switcher on multiple sites without pre-injection.
  - Works on non-injectable pages via fallback strategy.
  - Screenshots appear after a short delay; do not cause storage quota warnings.
  - After browser restart, screenshots are empty (placeholders) and repopulate after switching tabs.
  - Options page shows Geist (visually distinct), and still respects reduced motion preference.
- Automated (lightweight)
  - `node --check` for JS files.
  - Add small unit tests for MRU/window cleanup helpers if extracted.


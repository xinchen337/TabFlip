# TabFlip P0/P1 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve TabFlip reliability, privacy posture, and performance by addressing P0/P1 items (session screenshot cache, on-demand injection, MRU cleanup, reduced logging, hover event, bundled Geist).

**Architecture:** Move screenshot caching from persistent storage to session storage with a strict byte budget; remove always-on content scripts and inject UI only on demand; add lifecycle cleanup for MRU; gate noisy logs behind a debug flag; bundle Geist via local woff2.

**Tech Stack:** Chrome Extension MV3 (service worker background, chrome.scripting, storage.session/local, Shadow DOM content UI), plain HTML/CSS/JS for options.

---

## File Map

**Modify**
- `manifest.json`
- `background/background.js`
- `content/content_script.js`
- `options/options.html`

**Create**
- `assets/fonts/Geist-Regular.woff2`
- `assets/fonts/Geist-Medium.woff2`
- `assets/fonts/LICENSE.txt`

## Task 1: Session Screenshot Cache With Byte Budget (P0)

**Files:**
- Modify: `background/background.js`

- [ ] **Step 1: Add session keys and constants**
  - Add a session storage key, e.g. `screenshotByTabIdSession`.
  - Add `MAX_SCREENSHOT_BYTES` (start with `3_000_000`) and keep `MAX_SCREENSHOT_CACHE`.

- [ ] **Step 2: Implement session storage helpers**
  - Replace `getScreenshotByTabId()` / `setScreenshotByTabId()` to use `chrome.storage.session`.
  - Data shape: `{ [tabId]: { dataUrl, ts, size } }`, where `size = dataUrl.length`.

- [ ] **Step 3: Enforce budget eviction on write**
  - When inserting an entry:
    - Evict oldest by `ts` until both:
      - entry count ≤ `MAX_SCREENSHOT_CACHE`
      - total `sum(size)` ≤ `MAX_SCREENSHOT_BYTES`
    - If a single entry exceeds the budget, skip storing it.

- [ ] **Step 4: Clear session screenshots on service worker startup**
  - At top-level module evaluation (or via `chrome.runtime.onStartup`), clear `screenshotByTabIdSession`.

- [ ] **Step 5: Verify**
  - Run: `node --check background/background.js`
  - Manual: open 10+ different tabs, switch between them; ensure screenshots continue to appear without becoming permanently empty.

## Task 2: On-demand Content Script Injection + Permission Reduction (P0)

**Files:**
- Modify: `manifest.json`
- Modify: `background/background.js`

- [ ] **Step 1: Update manifest host permissions**
  - Replace `host_permissions: ["<all_urls>"]` with:
    - `["http://*/*", "https://*/*"]`
  - Keep `permissions` including `scripting`, `tabs`, `storage`, `activeTab`.

- [ ] **Step 2: Remove always-on content scripts**
  - Remove the entire `content_scripts` block from `manifest.json`.

- [ ] **Step 3: Keep existing injection fallback**
  - In `showSwitcherForActiveTab()`, keep:
    - First try `sendMessage({type:"TOGGLE_SWITCHER"})`
    - If “Receiving end does not exist”, call `ensureContentScriptInjected()` then retry

- [ ] **Step 4: Verify**
  - Reload extension.
  - Manual: on a normal `https://` page, press the command and verify the UI appears.
  - Manual: verify repeated toggle still closes the UI.
  - Manual: on `chrome://extensions/` verify the existing fallback behavior still applies.

## Task 3: MRU Growth Control (P1)

**Files:**
- Modify: `background/background.js`

- [ ] **Step 1: Clear MRU for closed windows**
  - Add `chrome.windows.onRemoved` handler:
    - Load `mruByWindow`, delete the key for removed `windowId`, save back.

- [ ] **Step 2: Startup cleanup**
  - On startup (module init or `chrome.runtime.onStartup`):
    - Query current windows/tabs.
    - Remove MRU keys for windows that no longer exist.
    - Clamp tab ids for existing windows with current tabs.

- [ ] **Step 3: Verify**
  - Manual: open/close a browser window; confirm MRU does not keep growing in storage (spot-check via chrome.storage.local in DevTools).

## Task 4: Reduce Background Logging (P1)

**Files:**
- Modify: `background/background.js`

- [ ] **Step 1: Add debugLogging setting**
  - Add storage key `debugLogging` (default `false`).
  - Create helper `getDebugLogging()` with caching.

- [ ] **Step 2: Gate URL payload logs**
  - Replace the two `console.warn("Tab Switcher: cannot inject..." + payload)` calls with:
    - Minimal message when `debugLogging` is false (no URL/payload).
    - Verbose payload only when `debugLogging` is true.

- [ ] **Step 3: Verify**
  - Manual: reproduce an injection failure and confirm logs are minimal by default.

## Task 5: Hover Selection Event (P1)

**Files:**
- Modify: `content/content_script.js`

- [ ] **Step 1: Replace `mousemove` with `pointerenter`**
  - Change card event binding from `mousemove` to `pointerenter` (fallback to `mouseenter` if needed).

- [ ] **Step 2: Verify**
  - Run: `node --check content/content_script.js`
  - Manual: move cursor across cards and confirm selection updates smoothly without jitter.

## Task 6: Bundle Geist Font For Options Page (P1)

**Files:**
- Create: `assets/fonts/Geist-Regular.woff2`
- Create: `assets/fonts/Geist-Medium.woff2`
- Create: `assets/fonts/LICENSE.txt`
- Modify: `options/options.html`

- [ ] **Step 1: Add font assets and license**
  - Download Geist woff2 files (Regular 400, Medium 500) and add license text.

- [ ] **Step 2: Add `@font-face` and apply**
  - Add `@font-face` blocks at the top of `options/options.html <style>`.
  - Ensure `body` uses `font-family: Geist, ...`.

- [ ] **Step 3: Verify**
  - Manual: open options page; confirm typography matches Geist even on a machine without Geist installed.

## Final Verification Checklist

- [ ] Reload extension and verify switcher works on normal pages without always-on content scripts.
- [ ] Verify screenshots still appear (best-effort) and no longer depend on persistent storage.
- [ ] Verify MRU does not grow after closing windows.
- [ ] Verify logs do not output URLs by default.
- [ ] Verify options page still supports light/dark switching and animations.
- [ ] Run:
  - `node --check background/background.js`
  - `node --check content/content_script.js`
  - `node --check options/options.js`


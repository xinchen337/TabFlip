# Screenshot Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve tab thumbnail screenshot hit-rate while keeping performance stable (no background tab switching, minimal captures, bounded storage).

**Architecture:** Service worker captures screenshots only for the currently visible active tab using `chrome.tabs.captureVisibleTab`, with (1) short delay after activation, (2) single retry, (3) per-window capture lock, and (4) per-tab cooldown. When opening the switcher, it opportunistically refreshes the current tab’s screenshot if missing/stale.

**Tech Stack:** MV3 Service Worker, `chrome.tabs.captureVisibleTab`, `chrome.storage.local`.

---

## File Structure

**Modify**
- `background/background.js`

---

### Task 1: Add Capture Scheduler + Throttling

**Files:**
- Modify: `background/background.js`

- [ ] **Step 1: Add in-memory capture state**
  - `captureInFlightByWindowId: Map<number, boolean>`
  - `lastCaptureAtByTabId: Map<number, number>`
  - constants: `CAPTURE_DELAY_MS`, `CAPTURE_RETRY_DELAY_MS`, `CAPTURE_COOLDOWN_MS`, `MAX_SCREENSHOT_CACHE`

- [ ] **Step 2: Replace direct capture with scheduled capture**
  - On `tabs.onActivated`: schedule capture after `CAPTURE_DELAY_MS`
  - Before capture: verify the same tab is still active in the window
  - Enforce per-window lock so fast switching does not queue many captures

- [ ] **Step 3: Add single retry**
  - If capture throws/returns falsy: schedule one retry after `CAPTURE_RETRY_DELAY_MS`

- [ ] **Step 4: Enforce per-tab cooldown**
  - Skip capture when last capture is within `CAPTURE_COOLDOWN_MS`

- [ ] **Step 5: Bound storage**
  - Evict oldest by `ts` to keep `MAX_SCREENSHOT_CACHE` entries

---

### Task 2: Opportunistic Refresh on Switcher Open

**Files:**
- Modify: `background/background.js`

- [ ] **Step 1: In `OPEN_SWITCHER` handler**
  - If current tab is injectable and screenshot missing (or older than cooldown), run a capture attempt before building the switcher model

---

### Task 3: Verify

**Files:**
- Validate runtime behavior

- [ ] **Step 1: Reload extension and hard-refresh a test page**
- [ ] **Step 2: Switch between 5+ tabs quickly**
  - Expected: not capturing on every micro-switch; cache updates when tab settles
- [ ] **Step 3: Open switcher**
  - Expected: current tab thumbnail almost always present; others present if they have been activated before
- [ ] **Step 4: Check storage does not grow unbounded**
  - Expected: cache entry count stays within `MAX_SCREENSHOT_CACHE`


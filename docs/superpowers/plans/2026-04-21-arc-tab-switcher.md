# Arc-Style Tab Switcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Manifest V3 Chrome extension that mimics Arc’s Tab Switcher: MRU ordering (current window only), Shadow DOM UI, fuzzy search (Fuse.js), and “hold-to-confirm” cycling interaction.

**Architecture:** A MV3 Service Worker maintains MRU state + tab index and runs Fuse.js queries; a content script injects an isolated Shadow DOM UI and handles keyboard interactions. Options page stores Fuse threshold and displays the active shortcut.

**Tech Stack:** Chrome Extension MV3, Service Worker, Content Script (Shadow DOM), `chrome.storage.local`, Fuse.js (vendored ESM), optional Node built-in test runner for pure MRU utilities.

---

## File Structure

**Create**
- `manifest.json`
- `background/background.js`
- `background/mru.js`
- `background/shortcut.js`
- `content/content_script.js`
- `options/options.html`
- `options/options.js`
- `assets/default-favicon.svg`
- `vendor/fuse.esm.js` (copied from Fuse.js distribution)
- `tests/mru.test.js`

**Create (dev-only, for vendoring Fuse.js)**
- `package.json`

---

### Task 1: Scaffold Extension Files

**Files:**
- Create: `manifest.json`
- Create: `background/background.js`
- Create: `background/mru.js`
- Create: `background/shortcut.js`
- Create: `content/content_script.js`
- Create: `options/options.html`
- Create: `options/options.js`
- Create: `assets/default-favicon.svg`

- [ ] **Step 1: Add `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "Arc-Style Tab Switcher",
  "version": "0.1.0",
  "description": "Arc-style MRU tab switcher with fuzzy search.",
  "permissions": ["tabs", "storage", "activeTab"],
  "background": {
    "service_worker": "background/background.js",
    "type": "module"
  },
  "commands": {
    "toggle_switcher": {
      "suggested_key": {
        "default": "Command+Shift+K",
        "mac": "Command+Shift+K"
      },
      "description": "Open tab switcher / cycle selection"
    }
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content/content_script.js"],
      "run_at": "document_start"
    }
  ],
  "options_page": "options/options.html"
}
```

- [ ] **Step 2: Add MRU pure utilities `background/mru.js`**

```js
export function mruPush(mruList, tabId) {
  const next = mruList.filter((id) => id !== tabId);
  next.unshift(tabId);
  return next;
}

export function mruRemove(mruList, tabId) {
  return mruList.filter((id) => id !== tabId);
}

export function mruClampToExistingTabs(mruList, existingTabIdSet) {
  return mruList.filter((id) => existingTabIdSet.has(id));
}
```

- [ ] **Step 3: Add shortcut parsing `background/shortcut.js`**

```js
const MODIFIER_ALIASES = new Map([
  ["Command", "Meta"],
  ["Cmd", "Meta"],
  ["Meta", "Meta"],
  ["Control", "Control"],
  ["Ctrl", "Control"],
  ["Shift", "Shift"],
  ["Alt", "Alt"],
  ["Option", "Alt"]
]);

export function parseShortcutModifiers(shortcut) {
  if (!shortcut) return [];
  const parts = shortcut.split("+").map((s) => s.trim());
  const modifiers = [];
  for (const part of parts) {
    const normalized = MODIFIER_ALIASES.get(part);
    if (normalized && !modifiers.includes(normalized)) modifiers.push(normalized);
  }
  return modifiers;
}
```

- [ ] **Step 4: Add content script `content/content_script.js` (UI + interactions)**

```js
const ROOT_ID = "__arc_tab_switcher_root__";

function isEditableTarget(target) {
  if (!target) return false;
  const el = target;
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toLowerCase();
  if (tag === "textarea") return true;
  if (tag !== "input") return false;
  const type = (el.getAttribute("type") || "text").toLowerCase();
  return !["checkbox", "radio", "button", "submit", "file", "range", "color"].includes(type);
}

function getDefaultFaviconUrl() {
  return chrome.runtime.getURL("assets/default-favicon.svg");
}

function getColorScheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

function buildStyles() {
  return `
    :host, * { box-sizing: border-box; }
    .overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: grid;
      place-items: center;
      background: rgba(0, 0, 0, 0.0);
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial;
    }
    .panel {
      width: 640px;
      border-radius: 18px;
      overflow: hidden;
      border: 1px solid var(--stroke);
      background: var(--bg);
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55);
      backdrop-filter: blur(25px) saturate(180%);
      -webkit-backdrop-filter: blur(25px) saturate(180%);
      transform: scale(0.98);
      opacity: 0;
      animation: in 220ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes in { to { transform: scale(1); opacity: 1; } }
    .search {
      padding: 14px 14px 10px 14px;
      border-bottom: 1px solid var(--stroke);
    }
    .input {
      width: 100%;
      height: 44px;
      padding: 0 14px;
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      outline: none;
      font-size: 15px;
      background: rgba(0, 0, 0, 0.12);
      color: var(--text);
    }
    .input::placeholder { color: var(--placeholder); }
    .list {
      max-height: 340px;
      overflow: auto;
      padding: 6px;
    }
    .item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 10px;
      border-radius: 12px;
      color: var(--text);
    }
    .item[aria-selected="true"] {
      background: var(--highlight);
    }
    .favicon {
      width: 18px;
      height: 18px;
      border-radius: 5px;
      overflow: hidden;
      background: rgba(255, 255, 255, 0.14);
      flex: 0 0 auto;
    }
    .favicon img { width: 100%; height: 100%; display: block; }
    .meta { display: flex; flex-direction: column; min-width: 0; }
    .title {
      font-size: 14px;
      line-height: 18px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .url {
      font-size: 12px;
      line-height: 16px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dark {
      --bg: rgba(20, 20, 22, 0.58);
      --stroke: rgba(255, 255, 255, 0.10);
      --text: rgba(255, 255, 255, 0.92);
      --muted: rgba(255, 255, 255, 0.60);
      --placeholder: rgba(255, 255, 255, 0.42);
      --highlight: rgba(255, 255, 255, 0.12);
    }
    .light {
      --bg: rgba(245, 245, 247, 0.78);
      --stroke: rgba(0, 0, 0, 0.10);
      --text: rgba(0, 0, 0, 0.92);
      --muted: rgba(0, 0, 0, 0.54);
      --placeholder: rgba(0, 0, 0, 0.38);
      --highlight: rgba(0, 0, 0, 0.08);
    }
  `;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function normalizeUrlForDisplay(url) {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url || "";
  }
}

class TabSwitcherUI {
  constructor() {
    this.root = null;
    this.shadow = null;
    this.overlayEl = null;
    this.inputEl = null;
    this.listEl = null;
    this.items = [];
    this.selectedIndex = 0;
    this.expectedHoldModifiers = [];
    this.searchTimer = null;
    this.boundOnKeyDown = this.onKeyDown.bind(this);
    this.boundOnKeyUp = this.onKeyUp.bind(this);
    this.boundOnMessage = this.onMessage.bind(this);
  }

  isOpen() {
    return Boolean(this.root);
  }

  async openOrCycleNext() {
    if (!this.isOpen()) {
      await this.create();
      chrome.runtime.sendMessage({ type: "OPEN_SWITCHER" });
      return;
    }
    this.moveSelection(1);
  }

  async create() {
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.style.position = "fixed";
    root.style.inset = "0";
    root.style.zIndex = "2147483647";
    root.style.pointerEvents = "none";

    const shadow = root.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = buildStyles();

    const overlay = document.createElement("div");
    overlay.className = "overlay " + getColorScheme();
    overlay.style.pointerEvents = "auto";

    const panel = document.createElement("div");
    panel.className = "panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");

    const search = document.createElement("div");
    search.className = "search";
    const input = document.createElement("input");
    input.className = "input";
    input.type = "text";
    input.placeholder = "Search tabs…";
    input.autocomplete = "off";
    input.spellcheck = false;
    search.appendChild(input);

    const list = document.createElement("div");
    list.className = "list";
    list.setAttribute("role", "listbox");

    panel.appendChild(search);
    panel.appendChild(list);
    overlay.appendChild(panel);
    shadow.appendChild(style);
    shadow.appendChild(overlay);
    document.documentElement.appendChild(root);

    this.root = root;
    this.shadow = shadow;
    this.overlayEl = overlay;
    this.inputEl = input;
    this.listEl = list;

    input.addEventListener("input", () => {
      const q = input.value || "";
      if (this.searchTimer) window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => {
        chrome.runtime.sendMessage({ type: "SEARCH", query: q });
      }, 40);
    });

    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) this.destroy();
    });

    window.addEventListener("keydown", this.boundOnKeyDown, true);
    window.addEventListener("keyup", this.boundOnKeyUp, true);
    chrome.runtime.onMessage.addListener(this.boundOnMessage);

    input.focus();
    input.select();
  }

  destroy() {
    if (!this.isOpen()) return;
    window.removeEventListener("keydown", this.boundOnKeyDown, true);
    window.removeEventListener("keyup", this.boundOnKeyUp, true);
    chrome.runtime.onMessage.removeListener(this.boundOnMessage);
    this.root.remove();
    this.root = null;
    this.shadow = null;
    this.overlayEl = null;
    this.inputEl = null;
    this.listEl = null;
    this.items = [];
    this.selectedIndex = 0;
    this.expectedHoldModifiers = [];
  }

  onMessage(message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "RENDER_MODEL") {
      const { items, selectedIndex, holdModifiers } = message;
      this.items = Array.isArray(items) ? items : [];
      this.selectedIndex = clamp(Number(selectedIndex) || 0, 0, Math.max(0, this.items.length - 1));
      this.expectedHoldModifiers = Array.isArray(holdModifiers) ? holdModifiers : [];
      this.render();
      return;
    }
  }

  render() {
    if (!this.listEl) return;
    this.listEl.textContent = "";

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const row = document.createElement("div");
      row.className = "item";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", i === this.selectedIndex ? "true" : "false");

      const faviconWrap = document.createElement("div");
      faviconWrap.className = "favicon";
      const faviconImg = document.createElement("img");
      faviconImg.alt = "";
      faviconImg.loading = "lazy";
      faviconImg.decoding = "async";
      faviconImg.referrerPolicy = "no-referrer";
      faviconImg.src = item.favIconUrl || getDefaultFaviconUrl();
      faviconImg.addEventListener("error", () => {
        const fallback = getDefaultFaviconUrl();
        if (faviconImg.src !== fallback) faviconImg.src = fallback;
      });
      faviconWrap.appendChild(faviconImg);

      const meta = document.createElement("div");
      meta.className = "meta";
      const title = document.createElement("div");
      title.className = "title";
      title.textContent = item.title || item.url || "";
      const url = document.createElement("div");
      url.className = "url";
      url.textContent = normalizeUrlForDisplay(item.url || "");
      meta.appendChild(title);
      meta.appendChild(url);

      row.appendChild(faviconWrap);
      row.appendChild(meta);

      row.addEventListener("mousemove", () => {
        if (this.selectedIndex !== i) {
          this.selectedIndex = i;
          this.render();
        }
      });
      row.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      row.addEventListener("click", () => {
        this.activateSelected();
      });

      this.listEl.appendChild(row);
      if (i === this.selectedIndex) row.scrollIntoView({ block: "nearest" });
    }
  }

  moveSelection(delta) {
    if (!this.items.length) return;
    this.selectedIndex = (this.selectedIndex + delta + this.items.length) % this.items.length;
    this.render();
  }

  activateSelected() {
    const item = this.items[this.selectedIndex];
    if (!item) return;
    chrome.runtime.sendMessage({ type: "ACTIVATE_TAB", tabId: item.id });
    this.destroy();
  }

  shouldInterceptKeydown(e) {
    if (!this.isOpen()) return false;
    if (!e || typeof e !== "object") return false;
    if (isEditableTarget(e.target) && e.target !== this.inputEl) return false;
    return true;
  }

  onKeyDown(e) {
    if (!this.shouldInterceptKeydown(e)) return;

    const isUp = e.key === "ArrowUp";
    const isDown = e.key === "ArrowDown";
    const isEnter = e.key === "Enter";
    const isEsc = e.key === "Escape";
    const isCmdN = (e.key === "n" || e.key === "N") && (e.metaKey || e.ctrlKey);
    const isCmdP = (e.key === "p" || e.key === "P") && (e.metaKey || e.ctrlKey);

    if (isUp || isDown || isEnter || isEsc || isCmdN || isCmdP) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }

    if (isEsc) {
      this.destroy();
      return;
    }

    if (isEnter) {
      this.activateSelected();
      return;
    }

    if (isUp || isCmdP) {
      this.moveSelection(-1);
      return;
    }

    if (isDown || isCmdN) {
      this.moveSelection(1);
    }
  }

  onKeyUp(e) {
    if (!this.isOpen()) return;
    if (!this.expectedHoldModifiers.length) return;

    const state = {
      Meta: e.getModifierState?.("Meta") || false,
      Shift: e.getModifierState?.("Shift") || false,
      Alt: e.getModifierState?.("Alt") || false,
      Control: e.getModifierState?.("Control") || false
    };

    const anyExpectedStillHeld = this.expectedHoldModifiers.some((m) => state[m]);
    if (!anyExpectedStillHeld) {
      this.activateSelected();
    }
  }
}

const ui = new TabSwitcherUI();

chrome.runtime.onMessage.addListener((message) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "TOGGLE_SWITCHER") {
    ui.openOrCycleNext();
  }
});
```

- [ ] **Step 5: Add options UI `options/options.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Arc-Style Tab Switcher Options</title>
    <style>
      body {
        font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial;
        padding: 20px;
        max-width: 720px;
        margin: 0 auto;
      }
      .row { display: grid; gap: 8px; margin: 14px 0; }
      .label { font-weight: 600; }
      .muted { color: rgba(0, 0, 0, 0.62); }
      input[type="range"] { width: 320px; }
      code { padding: 2px 6px; background: rgba(0,0,0,.06); border-radius: 6px; }
    </style>
  </head>
  <body>
    <h1>Tab Switcher</h1>

    <div class="row">
      <div class="label">快捷键</div>
      <div class="muted">
        在 <code>chrome://extensions/shortcuts</code> 可修改。当前绑定：
        <code id="shortcut">…</code>
      </div>
    </div>

    <div class="row">
      <div class="label">模糊搜索灵敏度（Fuse threshold）</div>
      <div class="muted">
        数值越小越严格，越大越宽松：<code id="thresholdValue">…</code>
      </div>
      <input id="threshold" type="range" min="0" max="1" step="0.01" />
    </div>

    <script src="./options.js"></script>
  </body>
</html>
```

- [ ] **Step 6: Add options logic `options/options.js`**

```js
const THRESHOLD_KEY = "fuseThreshold";

async function getStorage(keys) {
  return await chrome.storage.local.get(keys);
}

async function setStorage(obj) {
  await chrome.storage.local.set(obj);
}

async function loadShortcut() {
  const el = document.getElementById("shortcut");
  const commands = await chrome.commands.getAll();
  const cmd = commands.find((c) => c.name === "toggle_switcher");
  el.textContent = cmd?.shortcut || "(未设置)";
}

async function loadThreshold() {
  const slider = document.getElementById("threshold");
  const label = document.getElementById("thresholdValue");
  const { fuseThreshold } = await getStorage([THRESHOLD_KEY]);
  const v = typeof fuseThreshold === "number" ? fuseThreshold : 0.4;
  slider.value = String(v);
  label.textContent = String(v.toFixed(2));

  slider.addEventListener("input", () => {
    label.textContent = Number(slider.value).toFixed(2);
  });

  slider.addEventListener("change", async () => {
    await setStorage({ [THRESHOLD_KEY]: Number(slider.value) });
  });
}

loadShortcut();
loadThreshold();
```

- [ ] **Step 7: Add default favicon `assets/default-favicon.svg`**

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect x="8" y="8" width="48" height="48" rx="12" fill="#7C7C86"/>
  <path d="M20 38c5 6 19 6 24 0" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
  <circle cx="24" cy="26" r="3.5" fill="#FFFFFF"/>
  <circle cx="40" cy="26" r="3.5" fill="#FFFFFF"/>
</svg>
```

- [ ] **Step 8: Verify files exist**

Run:

```bash
ls -R
```

Expected: `manifest.json`, `background/`, `content/`, `options/`, `assets/` present.

---

### Task 2: Vendor Fuse.js (No Bundler, Local ESM File)

**Files:**
- Create: `package.json`
- Create: `vendor/fuse.esm.js`

- [ ] **Step 1: Create minimal `package.json`**

```json
{
  "name": "arc-tab-switcher-extension",
  "private": true,
  "type": "module",
  "devDependencies": {
    "fuse.js": "^7.0.0"
  }
}
```

- [ ] **Step 2: Install Fuse.js**

Run:

```bash
npm install
```

Expected: `node_modules/` and `package-lock.json` created, exit code 0.

- [ ] **Step 3: Copy Fuse ESM build into extension**

Run:

```bash
mkdir -p vendor
cp node_modules/fuse.js/dist/fuse.esm.js vendor/fuse.esm.js
```

Expected: `vendor/fuse.esm.js` exists and is committed as a runtime asset of the extension.

---

### Task 3: Implement Service Worker (MRU + Commands + Search)

**Files:**
- Modify: `background/background.js`
- Uses: `background/mru.js`, `background/shortcut.js`, `vendor/fuse.esm.js`

- [ ] **Step 1: Implement `background/background.js`**

```js
import Fuse from "../vendor/fuse.esm.js";
import { mruClampToExistingTabs, mruPush, mruRemove } from "./mru.js";
import { parseShortcutModifiers } from "./shortcut.js";

const STORAGE_KEYS = {
  mruByWindow: "mruByWindow",
  fuseThreshold: "fuseThreshold"
};

let lastModelByTabId = new Map();

async function getStorage(keys) {
  return await chrome.storage.local.get(keys);
}

async function setStorage(obj) {
  await chrome.storage.local.set(obj);
}

async function getOrInitThreshold() {
  const { fuseThreshold } = await getStorage([STORAGE_KEYS.fuseThreshold]);
  if (typeof fuseThreshold === "number") return fuseThreshold;
  const v = 0.4;
  await setStorage({ [STORAGE_KEYS.fuseThreshold]: v });
  return v;
}

async function getMruByWindow() {
  const { mruByWindow } = await getStorage([STORAGE_KEYS.mruByWindow]);
  return typeof mruByWindow === "object" && mruByWindow ? mruByWindow : {};
}

async function setMruByWindow(next) {
  await setStorage({ [STORAGE_KEYS.mruByWindow]: next });
}

async function updateMru(windowId, tabId) {
  const map = await getMruByWindow();
  const key = String(windowId);
  const prev = Array.isArray(map[key]) ? map[key] : [];
  const next = mruPush(prev, tabId);
  map[key] = next;
  await setMruByWindow(map);
}

async function removeFromMru(windowId, tabId) {
  const map = await getMruByWindow();
  const key = String(windowId);
  const prev = Array.isArray(map[key]) ? map[key] : [];
  map[key] = mruRemove(prev, tabId);
  await setMruByWindow(map);
}

async function loadTabsForWindow(windowId) {
  const tabs = await chrome.tabs.query({ windowId });
  return tabs
    .filter((t) => typeof t.id === "number" && t.url)
    .map((t) => ({
      id: t.id,
      title: t.title || "",
      url: t.url || "",
      favIconUrl: t.favIconUrl || ""
    }));
}

async function buildMruOrderedItems(windowId) {
  const tabs = await loadTabsForWindow(windowId);
  const existing = new Set(tabs.map((t) => t.id));

  const map = await getMruByWindow();
  const key = String(windowId);
  const prev = Array.isArray(map[key]) ? map[key] : [];
  const cleaned = mruClampToExistingTabs(prev, existing);

  const missing = tabs.map((t) => t.id).filter((id) => !cleaned.includes(id));
  const merged = cleaned.concat(missing);

  map[key] = merged;
  await setMruByWindow(map);

  const byId = new Map(tabs.map((t) => [t.id, t]));
  const items = merged.map((id) => byId.get(id)).filter(Boolean);

  const selectedIndex = items.length >= 2 ? 1 : 0;
  return { items, selectedIndex };
}

async function getHoldModifiersForCommand(commandName) {
  const all = await chrome.commands.getAll();
  const cmd = all.find((c) => c.name === commandName);
  return parseShortcutModifiers(cmd?.shortcut || "");
}

async function sendToTab(tabId, message) {
  await chrome.tabs.sendMessage(tabId, message);
}

async function showSwitcherForActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  try {
    await sendToTab(tab.id, { type: "TOGGLE_SWITCHER" });
  } catch (e) {
    const url = typeof tab.url === "string" ? tab.url : "";
    console.warn("Tab Switcher: cannot inject / no receiver for tab", { tabId: tab.id, url });
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle_switcher") {
    await showSwitcherForActiveTab();
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  await updateMru(windowId, tabId);
});

chrome.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
  await removeFromMru(removeInfo.windowId, tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (!message || typeof message !== "object") return;
    const tabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;

    if (message.type === "OPEN_SWITCHER") {
      if (!tabId || typeof windowId !== "number") return;
      const { items, selectedIndex } = await buildMruOrderedItems(windowId);
      const holdModifiers = await getHoldModifiersForCommand("toggle_switcher");
      lastModelByTabId.set(tabId, items);
      await sendToTab(tabId, { type: "RENDER_MODEL", items, selectedIndex, holdModifiers });
      return;
    }

    if (message.type === "SEARCH") {
      if (!tabId || typeof windowId !== "number") return;
      const query = String(message.query || "");
      const threshold = await getOrInitThreshold();
      const baseItems = lastModelByTabId.get(tabId) || (await buildMruOrderedItems(windowId)).items;

      if (!query.trim()) {
        const selectedIndex = baseItems.length >= 2 ? 1 : 0;
        await sendToTab(tabId, { type: "RENDER_MODEL", items: baseItems, selectedIndex, holdModifiers: await getHoldModifiersForCommand("toggle_switcher") });
        return;
      }

      const fuse = new Fuse(baseItems, {
        includeScore: true,
        threshold,
        keys: ["title", "url"]
      });

      const results = fuse.search(query).map((r) => r.item);
      await sendToTab(tabId, { type: "RENDER_MODEL", items: results, selectedIndex: 0, holdModifiers: await getHoldModifiersForCommand("toggle_switcher") });
      return;
    }

    if (message.type === "ACTIVATE_TAB") {
      const targetId = Number(message.tabId);
      if (!Number.isFinite(targetId)) return;
      await chrome.tabs.update(targetId, { active: true });
      sendResponse?.({ ok: true });
    }
  })();
  return true;
});
```

- [ ] **Step 2: Manual smoke test (background loaded)**

Run in Chrome:
- Open `chrome://extensions`
- Enable Developer mode
- Load unpacked: select the extension directory

Expected:
- No errors on extension card
- Service worker shows “active” after using shortcut once

---

### Task 4: Add Unit Tests for MRU Utilities (Node Built-in Test Runner)

**Files:**
- Create: `tests/mru.test.js`
- Uses: `background/mru.js`

- [ ] **Step 1: Add `tests/mru.test.js`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { mruClampToExistingTabs, mruPush, mruRemove } from "../background/mru.js";

test("mruPush moves tab to front and dedupes", () => {
  assert.deepEqual(mruPush([3, 2, 1], 2), [2, 3, 1]);
  assert.deepEqual(mruPush([], 9), [9]);
});

test("mruRemove removes tab id", () => {
  assert.deepEqual(mruRemove([3, 2, 1], 2), [3, 1]);
});

test("mruClampToExistingTabs removes stale ids", () => {
  const set = new Set([1, 3]);
  assert.deepEqual(mruClampToExistingTabs([3, 2, 1], set), [3, 1]);
});
```

- [ ] **Step 2: Run tests**

Run:

```bash
node --test tests/mru.test.js
```

Expected: PASS, exit code 0.

---

### Task 5: Full Manual QA (Arc-like Flow)

**Files:**
- Validate: runtime behavior

- [ ] **Step 1: MRU ordering + default focus**
- Open 3 normal web tabs in the same window.
- Click tab A → tab B → tab C.
- Trigger shortcut once.

Expected:
- List is MRU descending
- Default selection is the “previous active tab” (tab B)

- [ ] **Step 2: Cycle + hold-to-confirm**
- Hold the shortcut modifiers (e.g. Cmd+Shift), and press `K` multiple times to cycle.
- Release modifiers.

Expected:
- Selection cycles each time you trigger the command
- Releasing modifiers activates the selected tab and closes UI

- [ ] **Step 3: Search quality**
- Open switcher, type query matching title or URL.
- Adjust threshold in options and retry.

Expected:
- Results update with fuzzy matching
- Threshold lower => fewer, stricter matches

- [ ] **Step 4: Favicon fallback**
- Ensure at least one tab has empty/blocked `favIconUrl`.

Expected:
- The row shows `assets/default-favicon.svg` without broken image icon

- [ ] **Step 5: Privileged page behavior**
- Go to `chrome://extensions` or Chrome Web Store.
- Trigger shortcut.

Expected:
- No crash
- Background logs a warning about inability to inject / no receiver

---

## Plan Self-Review

- Spec coverage: MRU (current window), default focus MRU[1], Shadow DOM + blur, animations, keyboard interactions, storage-backed Fuse threshold, privileged page downgrade, favicon fallback.
- Placeholder scan: no TODO/TBD; each task has exact file paths, code, and verification steps.
- Type consistency: message types and keys are consistent across background/content/options.

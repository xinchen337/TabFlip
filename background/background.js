import { mruClampToExistingTabs, mruPush, mruRemove } from "./mru.js";

const STORAGE_KEYS = {
  mruByWindow: "mruByWindow",
  screenshotByTabIdSession: "screenshotByTabIdSession",
  layoutMode: "layoutMode",
  appearanceMode: "appearanceMode",
  debugLogging: "debugLogging"
};

let lastInjectableTabIdByWindowId = new Map();
let captureInFlightByWindowId = new Map();
let lastCaptureAtByTabId = new Map();
let captureTokenByWindowId = new Map();

const CAPTURE_DELAY_MS = 200;
const CAPTURE_RETRY_DELAY_MS = 600;
const CAPTURE_COOLDOWN_MS = 10_000;
const MAX_SCREENSHOT_CACHE = 8;
const MAX_SCREENSHOT_BYTES = 3_000_000;

async function getStorage(keys) {
  return await chrome.storage.local.get(keys);
}

async function setStorage(obj) {
  await chrome.storage.local.set(obj);
}

async function getSession(keys) {
  return await chrome.storage.session.get(keys);
}

async function setSession(obj) {
  await chrome.storage.session.set(obj);
}

async function clearSessionScreenshots() {
  try {
    await chrome.storage.session.remove([STORAGE_KEYS.screenshotByTabIdSession]);
  } catch {}
}

chrome.runtime.onStartup.addListener(() => {
  void clearSessionScreenshots();
});

chrome.runtime.onInstalled.addListener(() => {
  void clearSessionScreenshots();
});

let debugLoggingCached = null;
async function isDebugLoggingEnabled() {
  if (debugLoggingCached !== null) return debugLoggingCached;
  const { debugLogging } = await getStorage([STORAGE_KEYS.debugLogging]);
  debugLoggingCached = Boolean(debugLogging);
  return debugLoggingCached;
}

async function getLayoutMode() {
  const { layoutMode } = await getStorage([STORAGE_KEYS.layoutMode]);
  if (layoutMode === "vertical" || layoutMode === "horizontal") return layoutMode;
  const next = "horizontal";
  await setStorage({ [STORAGE_KEYS.layoutMode]: next });
  return next;
}

async function getAppearanceMode() {
  const { appearanceMode } = await getStorage([STORAGE_KEYS.appearanceMode]);
  if (appearanceMode === "light" || appearanceMode === "dark" || appearanceMode === "system") return appearanceMode;
  const next = "system";
  await setStorage({ [STORAGE_KEYS.appearanceMode]: next });
  return next;
}

async function getCommandShortcut(commandName) {
  try {
    const commands = await chrome.commands.getAll();
    return commands.find((command) => command.name === commandName)?.shortcut || "";
  } catch {
    return "";
  }
}

async function getMruByWindow() {
  const { mruByWindow } = await getStorage([STORAGE_KEYS.mruByWindow]);
  return typeof mruByWindow === "object" && mruByWindow ? mruByWindow : {};
}

async function setMruByWindow(next) {
  await setStorage({ [STORAGE_KEYS.mruByWindow]: next });
}

function arraysEqual(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function cleanupMruStorage() {
  try {
    const windows = await chrome.windows.getAll();
    const windowIds = new Set(windows.map((w) => String(w.id)));
    const tabs = await chrome.tabs.query({});
    const tabIdsByWindow = new Map();
    for (const t of tabs) {
      if (typeof t.windowId !== "number" || typeof t.id !== "number") continue;
      const key = t.windowId;
      let set = tabIdsByWindow.get(key);
      if (!set) {
        set = new Set();
        tabIdsByWindow.set(key, set);
      }
      set.add(t.id);
    }

    const map = await getMruByWindow();
    let changed = false;

    for (const k of Object.keys(map)) {
      if (!windowIds.has(k)) {
        delete map[k];
        changed = true;
      }
    }

    for (const k of Object.keys(map)) {
      const prev = Array.isArray(map[k]) ? map[k] : [];
      const existing = tabIdsByWindow.get(Number(k)) || new Set();
      const next = mruClampToExistingTabs(prev, existing);
      if (!arraysEqual(prev, next)) {
        map[k] = next;
        changed = true;
      }
    }

    if (changed) await setMruByWindow(map);
  } catch {}
}

void cleanupMruStorage();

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

async function getScreenshotByTabId() {
  const { screenshotByTabIdSession } = await getSession([STORAGE_KEYS.screenshotByTabIdSession]);
  return typeof screenshotByTabIdSession === "object" && screenshotByTabIdSession ? screenshotByTabIdSession : {};
}

async function setScreenshotByTabId(next) {
  await setSession({ [STORAGE_KEYS.screenshotByTabIdSession]: next });
}

async function removeScreenshot(tabId) {
  const map = await getScreenshotByTabId();
  const key = String(tabId);
  if (!(key in map)) return;
  delete map[key];
  await setScreenshotByTabId(map);
}

function sumScreenshotBytes(map) {
  return Object.values(map).reduce((sum, v) => sum + (Number(v?.size) || 0), 0);
}

async function captureAndCacheScreenshot(windowId, tabId) {
  const now = Date.now();
  const last = lastCaptureAtByTabId.get(tabId) || 0;
  if (now - last < CAPTURE_COOLDOWN_MS) return false;
  if (captureInFlightByWindowId.get(windowId)) return false;
  captureInFlightByWindowId.set(windowId, true);
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 35 });
    if (!dataUrl) return false;
    const size = dataUrl.length;
    if (size > MAX_SCREENSHOT_BYTES) return false;
    const map = await getScreenshotByTabId();
    map[String(tabId)] = { dataUrl, ts: now, size };

    const entries = Object.entries(map).sort((a, b) => (Number(a[1]?.ts) || 0) - (Number(b[1]?.ts) || 0));
    while (entries.length > MAX_SCREENSHOT_CACHE) {
      const [k] = entries.shift() || [];
      if (k) delete map[k];
    }
    while (sumScreenshotBytes(map) > MAX_SCREENSHOT_BYTES && entries.length > 0) {
      const [k] = entries.shift() || [];
      if (k) delete map[k];
    }

    await setScreenshotByTabId(map);
    lastCaptureAtByTabId.set(tabId, now);
    return true;
  } catch {
    return false;
  } finally {
    captureInFlightByWindowId.set(windowId, false);
  }
}

async function isTabStillActive(windowId, tabId) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    return tab?.id === tabId;
  } catch {
    return false;
  }
}

function scheduleCapture(windowId, tabId, delayMs, isRetry) {
  const token = (captureTokenByWindowId.get(windowId) || 0) + 1;
  captureTokenByWindowId.set(windowId, token);
  setTimeout(async () => {
    if (captureTokenByWindowId.get(windowId) !== token) return;
    if (!(await isTabStillActive(windowId, tabId))) return;
    const ok = await captureAndCacheScreenshot(windowId, tabId);
    if (!ok && !isRetry) scheduleCapture(windowId, tabId, CAPTURE_RETRY_DELAY_MS, true);
  }, delayMs);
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

async function buildSwitcherModel(windowId) {
  const { items, selectedIndex } = await buildMruOrderedItems(windowId);
  const top = items.slice(0, 5);
  const shotMap = await getScreenshotByTabId();
  const enriched = top.map((t) => ({
    ...t,
    screenshotDataUrl: shotMap[String(t.id)]?.dataUrl || ""
  }));
  return { items: enriched, selectedIndex: Math.min(selectedIndex, Math.max(0, enriched.length - 1)) };
}

async function sendToTab(tabId, message) {
  await chrome.tabs.sendMessage(tabId, message);
}

async function ensureContentScriptInjected(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content/content_script.js"]
    });
    return true;
  } catch {
    return false;
  }
}

function isLikelyChromeWebStoreUrl(url) {
  try {
    const u = new URL(url);
    if (u.hostname === "chrome.google.com" && u.pathname.startsWith("/webstore")) return true;
    if (u.hostname === "chromewebstore.google.com") return true;
    return false;
  } catch {
    return false;
  }
}

function isInjectableUrl(url) {
  if (!url) return false;
  if (url.startsWith("chrome://")) return false;
  if (url.startsWith("chrome-extension://")) return false;
  if (url.startsWith("edge://")) return false;
  if (url.startsWith("about:")) return false;
  if (isLikelyChromeWebStoreUrl(url)) return false;
  return url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://");
}

async function noteLastInjectableTab(windowId, tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = typeof tab.url === "string" ? tab.url : "";
    if (isInjectableUrl(url)) lastInjectableTabIdByWindowId.set(windowId, tabId);
  } catch {}
}

async function findFallbackInjectableTabId(windowId, currentTabId) {
  const map = await getMruByWindow();
  const list = Array.isArray(map[String(windowId)]) ? map[String(windowId)] : [];

  for (const id of list) {
    if (id === currentTabId) continue;
    try {
      const tab = await chrome.tabs.get(id);
      const url = typeof tab.url === "string" ? tab.url : "";
      if (isInjectableUrl(url)) return id;
    } catch {}
  }

  try {
    const tabs = await chrome.tabs.query({ windowId });
    for (const t of tabs) {
      if (t.id === currentTabId) continue;
      const url = typeof t.url === "string" ? t.url : "";
      if (isInjectableUrl(url)) return t.id;
    }
  } catch {}

  return null;
}

async function showSwitcherForActiveTab(commandName = "toggle_switcher") {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  const shortcut = await getCommandShortcut(commandName);

  const activeUrl = typeof tab.url === "string" ? tab.url : "";
  let targetTabId = tab.id;
  let targetUrl = activeUrl;

  if (!isInjectableUrl(activeUrl) && typeof tab.windowId === "number") {
    const fallbackId = await findFallbackInjectableTabId(tab.windowId, tab.id);
    if (typeof fallbackId === "number" && fallbackId !== tab.id) {
      try {
        await chrome.tabs.update(fallbackId, { active: true });
        targetTabId = fallbackId;
        const fallbackTab = await chrome.tabs.get(fallbackId);
        targetUrl = typeof fallbackTab.url === "string" ? fallbackTab.url : targetUrl;
      } catch {}
    } else {
      const payload = { activeTabId: tab.id, activeUrl, error: "No injectable fallback tab in window" };
      if (await isDebugLoggingEnabled()) console.warn("TabFlip: cannot inject / no receiver for tab " + JSON.stringify(payload));
      else console.warn("TabFlip: cannot show switcher on this page");
      return;
    }
  }

  try {
    await sendToTab(targetTabId, { type: "TOGGLE_SWITCHER", shortcut });
  } catch (e) {
    const msg = e?.message || String(e);
    if (msg.includes("Receiving end does not exist")) {
      const injected = await ensureContentScriptInjected(targetTabId);
      if (injected) {
        try {
          await sendToTab(targetTabId, { type: "TOGGLE_SWITCHER", shortcut });
          return;
        } catch (e2) {
          e = e2;
        }
      }
    }
    const payload = {
      activeTabId: tab.id,
      activeUrl,
      targetTabId,
      targetUrl,
      error: e?.message || String(e)
    };
    if (await isDebugLoggingEnabled()) console.warn("TabFlip: cannot inject / no receiver for tab " + JSON.stringify(payload));
    else console.warn("TabFlip: cannot show switcher on this page");
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle_switcher") {
    await showSwitcherForActiveTab(command);
  }
});

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  await updateMru(windowId, tabId);
  await noteLastInjectableTab(windowId, tabId);
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = typeof tab.url === "string" ? tab.url : "";
    if (isInjectableUrl(url)) scheduleCapture(windowId, tabId, CAPTURE_DELAY_MS, false);
  } catch {}
});

chrome.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
  await removeFromMru(removeInfo.windowId, tabId);
  await removeScreenshot(tabId);
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const map = await getMruByWindow();
  const key = String(windowId);
  if (!(key in map)) return;
  delete map[key];
  await setMruByWindow(map);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void (async () => {
    if (!message || typeof message !== "object") return;
    const senderTabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;

    if (message.type === "OPEN_SWITCHER") {
      if (!senderTabId || typeof windowId !== "number") return;
      try {
        const tab = await chrome.tabs.get(senderTabId);
        const url = typeof tab.url === "string" ? tab.url : "";
        if (isInjectableUrl(url) && (await isTabStillActive(windowId, senderTabId))) {
          await captureAndCacheScreenshot(windowId, senderTabId);
        }
      } catch {}
      const { items, selectedIndex } = await buildSwitcherModel(windowId);
      const layoutMode = await getLayoutMode();
      const appearanceMode = await getAppearanceMode();
      await sendToTab(senderTabId, { type: "RENDER_MODEL", items, selectedIndex, layoutMode, appearanceMode });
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

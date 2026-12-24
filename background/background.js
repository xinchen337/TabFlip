import { mruClampToExistingTabs, mruPush, mruRemove } from "./mru.js";

const STORAGE_KEYS = {
  mruByWindow: "mruByWindow",
  screenshotByTabIdSession: "screenshotByTabIdSession",
  layoutMode: "layoutMode",
  appearanceMode: "appearanceMode",
  debugLogging: "debugLogging"
};

const captureInFlightByWindowId = new Map();
let lastCaptureAtByTabId = new Map();
let captureTokenByWindowId = new Map();

const CAPTURE_DELAY_MS = 200;
const CAPTURE_RETRY_DELAY_MS = 600;
const CAPTURE_COOLDOWN_MS = 2_000;
const MAX_SCREENSHOT_CACHE = 32;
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

// Serialize read-modify-write operations across windows.
function serialQueue() {
  let tail = Promise.resolve();
  return (task) => {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  };
}
const writeHistory = serialQueue();
const writeShots = serialQueue();
void writeHistory(cleanupMruStorage);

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
  if (now - last < CAPTURE_COOLDOWN_MS) return true;
  if (captureInFlightByWindowId.has(windowId)) return false;
  const pending = captureScreenshot(windowId, tabId, now);
  captureInFlightByWindowId.set(windowId, pending);
  try {
    return await pending;
  } finally {
    captureInFlightByWindowId.delete(windowId);
  }
}

async function thumbnail(dataUrl) {
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  try {
    const canvas = new OffscreenCanvas(372, 244);
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale, h = bitmap.height * scale;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.78 });
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } finally {
    bitmap.close();
  }
}

let nextCaptureAt = 0;
async function captureScreenshot(windowId, tabId, now) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active || tab.windowId !== windowId || !isInjectableUrl(tab.url)) return false;
    if (Date.now() < nextCaptureAt) return false;
    const safe = () => chrome.tabs.sendMessage(tabId, { type: "CAN_CAPTURE" });
    if (!(await safe()) || Date.now() < nextCaptureAt) return false;
    nextCaptureAt = Date.now() + 520;
    const dataUrl = await thumbnail(await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 75 }));
    if (!dataUrl || !(await safe())) return false;
    const size = dataUrl.length;
    if (size > MAX_SCREENSHOT_BYTES) return false;
    return await writeShots(async () => {
      const current = await chrome.tabs.get(tabId);
      if (!current.active || current.windowId !== windowId || current.url !== tab.url) return false;
      const map = await getScreenshotByTabId();
      map[String(tabId)] = { dataUrl, url: tab.url, ts: now, size };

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
    });
  } catch {
    return false;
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

function scheduleCapture(windowId, tabId, delayMs, retryCount) {
  const token = (captureTokenByWindowId.get(windowId) || 0) + 1;
  captureTokenByWindowId.set(windowId, token);
  setTimeout(async () => {
    if (captureTokenByWindowId.get(windowId) !== token) return;
    if (!(await chrome.permissions.contains({ origins: ["<all_urls>"] }))) return;
    if (captureTokenByWindowId.get(windowId) !== token || !(await isTabStillActive(windowId, tabId))) return;
    const ok = await captureAndCacheScreenshot(windowId, tabId);
    if (!ok && retryCount < 2 && captureTokenByWindowId.get(windowId) === token) {
      scheduleCapture(windowId, tabId, CAPTURE_RETRY_DELAY_MS * (retryCount + 1), retryCount + 1);
    }
  }, delayMs);
}

async function buildSwitcherModel(windowId, senderId) {
  const [tabs, history, settings] = await Promise.all([
    chrome.tabs.query({ windowId }),
    writeHistory(getMruByWindow),
    getStorage(["layoutMode", "appearanceMode"])
  ]);
  const active = tabs.find(t => t.active);
  if (active?.id !== senderId) return null;
  const available = tabs.filter(t => t.url && typeof t.id === "number");
  const byId = new Map(available.map(t => [t.id, t]));
  const recent = available.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  const order = new Set([senderId, ...(history[windowId] || []), ...recent.map(t => t.id)]);
  const items = [...order].filter(id => byId.has(id)).slice(0, 5).map(id => {
    const { title, url, favIconUrl } = byId.get(id);
    return { id, title, url, favIconUrl };
  });
  return { items, selectedIndex: items.length > 1 && items[0].id === senderId ? 1 : 0, ...settings };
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

async function switchToPrevious(tab) {
  const model = await buildSwitcherModel(tab.windowId, tab.id);
  const previous = model?.items.find(item => item.id !== tab.id);
  if (!previous) return;
  try {
    const target = await chrome.tabs.get(previous.id);
    if (target.windowId === tab.windowId && await isTabStillActive(tab.windowId, tab.id)) {
      await chrome.tabs.update(target.id, { active: true });
    }
  } catch {
    // The target may have closed while the command was in flight.
  }
}

async function showSwitcherForActiveTab(commandName = "toggle_switcher") {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  const shortcut = await getCommandShortcut(commandName);

  const activeUrl = typeof tab.url === "string" ? tab.url : "";
  if (activeUrl.split(/[?#]/)[0] === chrome.runtime.getURL("options/options.html")) {
    await chrome.runtime.sendMessage({ type: "OPTIONS_SWITCHER", target: tab.id, shortcut }).catch(() => {});
    return;
  }
  if (!isInjectableUrl(activeUrl)) return switchToPrevious(tab);
  const targetTabId = tab.id;
  const targetUrl = activeUrl;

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
    if (msg.includes("Receiving end does not exist")) return switchToPrevious(tab);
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
  await writeHistory(() => updateMru(windowId, tabId));
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = typeof tab.url === "string" ? tab.url : "";
    if (isInjectableUrl(url)) scheduleCapture(windowId, tabId, CAPTURE_DELAY_MS, 0);
  } catch {}
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.url) {
    lastCaptureAtByTabId.delete(tabId);
    void writeShots(() => removeScreenshot(tabId));
  }
  if (change.status === "complete" && tab.active && isInjectableUrl(tab.url)) {
    scheduleCapture(tab.windowId, tabId, CAPTURE_DELAY_MS, 0);
  }
});

// Listen for tab changes only while a switcher is visible.
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "switcher" || !port.sender.tab) return;
  const { windowId, id } = port.sender.tab;
  const activated = info => {
    if (info.windowId === windowId && info.tabId !== id) {
      cleanup();
      port.disconnect();
    }
  };
  const removed = (tabId, info) => {
    if (info.windowId === windowId) port.postMessage({ tabId });
  };
  function cleanup() {
    chrome.tabs.onActivated.removeListener(activated);
    chrome.tabs.onRemoved.removeListener(removed);
  }
  chrome.tabs.onActivated.addListener(activated);
  chrome.tabs.onRemoved.addListener(removed);
  port.onDisconnect.addListener(cleanup);
  void isTabStillActive(windowId, id).then(active => {
    if (!active) {
      cleanup();
      port.disconnect();
    }
  });
});

chrome.tabs.onRemoved.addListener((tabId, { windowId }) => {
  lastCaptureAtByTabId.delete(tabId);
  void writeHistory(() => removeFromMru(windowId, tabId));
  void writeShots(() => removeScreenshot(tabId));
});

chrome.windows.onRemoved.addListener(windowId => {
  captureTokenByWindowId.delete(windowId);
  void writeHistory(async () => {
    const map = await getMruByWindow();
    delete map[windowId];
    await setMruByWindow(map);
  });
});

async function handleRequest(message, sender) {
  const { id, windowId } = sender.tab;
  if (message.type === "PAGE_SETTLED") {
    if (!sender.tab.active || !isInjectableUrl(sender.tab.url)) return;
    // If the page settled during cooldown, keep the final update.
    const remaining = (lastCaptureAtByTabId.get(id) || 0) + CAPTURE_COOLDOWN_MS - Date.now();
    scheduleCapture(windowId, id, Math.max(0, remaining), 0);
    return true;
  }
  if (message.type === "OPEN_SWITCHER") {
    // A shortcut can grant capture permission only at invocation time.
    // Start before the overlay is painted, never block keyboard navigation.
    captureTokenByWindowId.set(windowId, (captureTokenByWindowId.get(windowId) || 0) + 1);
    void captureAndCacheScreenshot(windowId, id);
    return buildSwitcherModel(windowId, id);
  }
  if (message.type === "GET_PREVIEWS") {
    if (message.fresh) await captureInFlightByWindowId.get(windowId);
    const pending = !message.fresh && captureInFlightByWindowId.has(windowId);
    const [shots, tabs] = await Promise.all([getScreenshotByTabId(), chrome.tabs.query({ windowId })]);
    const result = {};
    for (const tab of tabs) {
      const shot = shots[tab.id];
      if (shot && shot.url === tab.url && message.ids.includes(tab.id)) result[tab.id] = shot.dataUrl;
    }
    return { shots: result, pending };
  }
  if (message.type === "ACTIVATE_TAB") {
    const target = await chrome.tabs.get(message.tabId);
    if (target.windowId === windowId && await isTabStillActive(windowId, id)) {
      await chrome.tabs.update(target.id, { active: true });
    }
    return true;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender.tab || !message?.type) return;
  handleRequest(message, sender).then(sendResponse, () => sendResponse(null));
  return true;
});

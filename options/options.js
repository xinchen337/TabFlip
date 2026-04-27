async function loadShortcut() {
  const el = document.getElementById("shortcutKey");
  const commands = await chrome.commands.getAll();
  const cmd = commands.find((c) => c.name === "toggle_switcher");
  el.textContent = cmd?.shortcut || "(未设置)";
}

async function getStorage(keys) {
  return await chrome.storage.local.get(keys);
}

async function setStorage(obj) {
  await chrome.storage.local.set(obj);
}

let systemMql = null;
let systemListener = null;

function setResolvedTheme(theme) {
  const t = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = t;
}

function applyThemeMode(mode) {
  const m = mode === "dark" || mode === "light" ? mode : "system";
  if (!systemMql) systemMql = window.matchMedia("(prefers-color-scheme: dark)");

  if (m === "system") {
    setResolvedTheme(systemMql.matches ? "dark" : "light");
    if (!systemListener) {
      systemListener = () => {
        setResolvedTheme(systemMql.matches ? "dark" : "light");
      };
      if (systemMql.addEventListener) systemMql.addEventListener("change", systemListener);
      else systemMql.addListener(systemListener);
    }
    return;
  }

  if (systemListener) {
    if (systemMql.removeEventListener) systemMql.removeEventListener("change", systemListener);
    else systemMql.removeListener(systemListener);
    systemListener = null;
  }

  setResolvedTheme(m);
}

function loadVersion() {
  const el = document.getElementById("version");
  el.textContent = "Version: " + chrome.runtime.getManifest().version;
}

function setSegmentedValue(selector, value, attrName) {
  const nodes = Array.from(document.querySelectorAll(selector));
  for (const n of nodes) {
    const v = n.getAttribute(attrName);
    n.setAttribute("aria-selected", v === value ? "true" : "false");
  }
}

async function loadAppearance() {
  const { appearanceMode } = await getStorage(["appearanceMode"]);
  const current = appearanceMode === "light" || appearanceMode === "dark" ? appearanceMode : "system";
  setSegmentedValue('[data-appearance]', current, "data-appearance");
  applyThemeMode(current);

  for (const btn of Array.from(document.querySelectorAll('[data-appearance]'))) {
    btn.addEventListener("click", async () => {
      const v = btn.getAttribute("data-appearance");
      const next = v === "light" || v === "dark" ? v : "system";
      await setStorage({ appearanceMode: next });
      setSegmentedValue('[data-appearance]', next, "data-appearance");
      applyThemeMode(next);
    });
  }
}

async function loadLayout() {
  const { layoutMode } = await getStorage(["layoutMode"]);
  const current = layoutMode === "vertical" ? "vertical" : "horizontal";
  setSegmentedValue('[data-layout]', current, "data-layout");

  for (const btn of Array.from(document.querySelectorAll('[data-layout]'))) {
    btn.addEventListener("click", async () => {
      const v = btn.getAttribute("data-layout");
      const next = v === "vertical" ? "vertical" : "horizontal";
      await setStorage({ layoutMode: next });
      setSegmentedValue('[data-layout]', next, "data-layout");
    });
  }
}

function bindOpenShortcuts() {
  const btn = document.getElementById("openShortcuts");
  btn?.addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });
}

loadShortcut();
loadVersion();
loadAppearance();
loadLayout();
bindOpenShortcuts();

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.documentElement.dataset.mounted = "true";
  });
});

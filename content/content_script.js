const ROOT_ID = "__arc_tab_switcher_root__";

function getDefaultFaviconUrl() {
  return chrome.runtime.getURL("assets/default-favicon.svg");
}

function getDefaultFaviconUrlForTheme(theme) {
  if (theme === "dark") return chrome.runtime.getURL("assets/default-favicon-dark.svg");
  return getDefaultFaviconUrl();
}

function getColorScheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

function parseCssColorToRgb(color) {
  if (!color) return null;
  const s = String(color).trim();
  if (s === "transparent") return null;
  const m = s.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+)\s*)?\)$/i);
  if (!m) return null;
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  const a = m[4] === undefined ? 1 : Number(m[4]);
  if (![r, g, b, a].every((n) => Number.isFinite(n))) return null;
  if (a === 0) return null;
  return { r, g, b, a };
}

function srgbToLinear(x) {
  const s = x / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance({ r, g, b }) {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function pickThemeByPageBackground() {
  const bodyBg = parseCssColorToRgb(getComputedStyle(document.body).backgroundColor);
  const htmlBg = parseCssColorToRgb(getComputedStyle(document.documentElement).backgroundColor);
  const bg = bodyBg || htmlBg;
  if (!bg) return getColorScheme();
  const lum = relativeLuminance(bg);
  return lum < 0.5 ? "dark" : "light";
}

function resolveAppearanceTheme(appearanceMode) {
  if (appearanceMode === "light" || appearanceMode === "dark") return appearanceMode;
  return pickThemeByPageBackground();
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
      background: rgba(0, 0, 0, 0);
      font-family: OPPOSans, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial;
      pointer-events: none;
    }
    .overlay.open, .overlay.closing { pointer-events: auto; }
    .panel {
      width: fit-content;
      max-width: calc(100vw - 48px);
      border-radius: 22px;
      overflow: hidden;
      background: var(--panel-bg);
      box-shadow: var(--panel-shadow);
      backdrop-filter: blur(30px);
      -webkit-backdrop-filter: blur(30px);
      will-change: transform, opacity;
      transform: translateY(6px) scale(0.98);
      opacity: 0;
      transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 240ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .overlay.vertical .panel {
      width: min(606px, calc(100vw - 48px));
    }
    .overlay.open .panel {
      transform: translateY(0) scale(1);
      opacity: 1;
    }
    .overlay.closing .panel {
      transform: translateY(6px) scale(0.98);
      opacity: 0;
    }
    .strip {
      display: flex;
      gap: 10px;
      padding: 16px;
      align-items: stretch;
      flex-wrap: nowrap;
      position: relative;
    }
    .overlay.vertical .strip {
      flex-direction: column;
      align-items: stretch;
    }
    .focus {
      position: absolute;
      top: 0;
      left: 0;
      border-radius: 12px;
      background: var(--card-bg-selected);
      pointer-events: none;
      transform: translate(0px, 0px);
      width: 0px;
      height: 0px;
      opacity: 0;
      transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1), opacity 120ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .card {
      width: 206px;
      border-radius: 12px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      background: transparent;
      cursor: pointer;
      user-select: none;
      outline: none;
      position: relative;
      z-index: 1;
    }
    .overlay.vertical .card {
      width: auto;
      flex-direction: row;
      gap: 12px;
      align-items: stretch;
    }
    .shot {
      width: 186px;
      height: 122px;
      border-radius: 6px;
      background: var(--shot-bg);
      box-shadow: var(--shot-shadow);
      overflow: hidden;
    }
    .overlay.vertical .shot {
      width: 98px;
      height: 64px;
      flex: 0 0 auto;
    }
    .shot img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      border-radius: 6px;
    }
    .shotPlaceholder {
      width: 100%;
      height: 100%;
      background: #FFFFFF;
    }
    .footer {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0;
    }
    .favicon {
      width: 22px;
      height: 22px;
      border-radius: 0;
      overflow: visible;
      background: transparent;
      flex: 0 0 auto;
    }
    .favicon[data-fallback="true"] {
      border-radius: 6px;
      overflow: hidden;
    }
    .overlay.vertical .favicon {
      border-radius: 0;
    }
    .overlay.vertical .favicon[data-fallback="true"] {
      border-radius: 4px;
    }
    .favicon img { width: 100%; height: 100%; display: block; }
    .title {
      font-size: 14px;
      line-height: 22px;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      flex: 1 1 auto;
      color: var(--title-color);
    }
    .meta {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 12px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .titleRow {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .url {
      font-size: 12px;
      line-height: 22px;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      color: var(--url-color);
    }
    .dark {
      --panel-bg: rgba(23, 23, 23, 0.5);
      --panel-shadow: 0px 22px 49px 0px rgba(0, 0, 0, 0.1), 0px 90px 90px 0px rgba(0, 0, 0, 0.09), 0px 202px 121px 0px rgba(0, 0, 0, 0.05), 0px 359px 143px 0px rgba(0, 0, 0, 0.01), 0px 560px 157px 0px rgba(0, 0, 0, 0), 0px 0px 0px 1px rgba(6, 7, 19, 0.5), inset 0px 0px 0px 1px rgba(255, 255, 255, 0.28);
      --card-bg-selected: rgba(255, 255, 255, 0.2);
      --icon-bg: #DEDEDE;
      --shot-bg: #FFFFFF;
      --shot-shadow: 0px 1px 2px 0px rgba(9, 9, 23, 0.13);
      --title-color: #FDFDFC;
      --url-color: #9D988D;
    }
    .light {
      --panel-bg: rgba(255, 255, 255, 0.8);
      --panel-shadow: 0px 22px 49px 0px rgba(0, 0, 0, 0.1), 0px 90px 90px 0px rgba(0, 0, 0, 0.09), 0px 202px 121px 0px rgba(0, 0, 0, 0.05), 0px 359px 143px 0px rgba(0, 0, 0, 0.01), 0px 560px 157px 0px rgba(0, 0, 0, 0), 0px 0px 0px 1px rgba(6, 7, 19, 0.08), inset 0px 0px 0px 1px rgba(255, 255, 255, 1);
      --card-bg-selected: rgba(23, 23, 23, 0.1);
      --icon-bg: #DEDEDE;
      --shot-bg: #FFFFFF;
      --shot-shadow: 0px 1px 2px 0px rgba(9, 9, 23, 0.13);
      --title-color: #171717;
      --url-color: #9D988D;
    }
  `;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function parseShortcutModifierKeys(shortcut) {
  if (!shortcut || typeof shortcut !== "string") return [];
  const modifierByToken = {
    alt: "Alt",
    option: "Alt",
    command: "Meta",
    cmd: "Meta",
    control: "Control",
    ctrl: "Control",
    macctrl: "Control",
    meta: "Meta",
    shift: "Shift"
  };
  const tokens = shortcut
    .split("+")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  const keys = [];
  for (const token of tokens) {
    const key = modifierByToken[token];
    if (key && !keys.includes(key)) keys.push(key);
  }
  const holdKeys = keys.filter((key) => key !== "Shift");
  return holdKeys.length ? holdKeys : keys;
}

function getDefaultReleaseCommitModifierKeys() {
  const platform = typeof navigator === "object" ? navigator.platform || "" : "";
  return /Mac/i.test(platform) ? ["Control"] : ["Alt"];
}

function isModifierKey(key) {
  return key === "Alt" || key === "Control" || key === "Meta" || key === "Shift";
}

async function waitForMountNode() {
  if (document.documentElement) return document.documentElement;
  if (document.body) return document.body;

  await new Promise((resolve) => {
    const onReady = () => resolve();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", onReady, { once: true });
    } else {
      resolve();
    }
  });

  return document.documentElement || document.body || null;
}

class TabSwitcherUI {
  constructor() {
    this.root = null;
    this.shadow = null;
    this.overlayEl = null;
    this.listEl = null;
    this.focusEl = null;
    this.cardEls = [];
    this.items = [];
    this.selectedIndex = 0;
    this.isOpening = false;
    this.openedAtMs = 0;
    this.boundOnKeyDown = this.onKeyDown.bind(this);
    this.boundOnKeyUp = this.onKeyUp.bind(this);
    this.boundOnMessage = this.onMessage.bind(this);
    this.isClosing = false;
    this.focusVisible = false;
    this.focusSyncAttempts = 0;
    this.hasOpenedAnimation = false;
    this.layoutMode = "horizontal";
    this.appearanceMode = "system";
    this.releaseCommitModifierKeys = [];
    this.pendingCycleCount = 0;
    this.pendingReleaseCommit = false;
    this.lastModifierKeyUpAtByKey = new Map();
    this.recentReleaseWindowMs = 700;

    window.addEventListener("keyup", this.boundOnKeyUp, true);
  }

  isOpen() {
    return Boolean(this.root);
  }

  async openOrCycleNext({ shortcut } = {}) {
    if (this.isOpening) return;
    this.configureReleaseCommit(shortcut);
    if (this.wasCommitModifierRecentlyReleased()) {
      this.pendingReleaseCommit = true;
    }
    if (this.isOpen()) {
      if (!this.items.length) {
        this.pendingCycleCount += 1;
        return;
      }
      this.moveSelection(1);
      return;
    }
    if (!this.isOpen()) {
      this.isOpening = true;
      await this.create();
      this.openedAtMs = Date.now();
      this.isOpening = false;
      chrome.runtime.sendMessage({ type: "OPEN_SWITCHER" });
      return;
    }
  }

  async create() {
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.style.position = "fixed";
    root.style.inset = "0";
    root.style.zIndex = "2147483647";

    const shadow = root.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = buildStyles();

    const overlay = document.createElement("div");
    overlay.className = "overlay " + resolveAppearanceTheme(this.appearanceMode);

    const panel = document.createElement("div");
    panel.className = "panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");

    const list = document.createElement("div");
    list.className = "strip";
    list.setAttribute("role", "listbox");
    panel.appendChild(list);
    overlay.appendChild(panel);
    shadow.appendChild(style);
    shadow.appendChild(overlay);
    const mountNode = await waitForMountNode();
    if (!mountNode) return;
    mountNode.appendChild(root);

    this.root = root;
    this.shadow = shadow;
    this.overlayEl = overlay;
    this.listEl = list;
    this.isOpening = false;
    this.openedAtMs = Date.now();
    this.isClosing = false;
    this.hasOpenedAnimation = false;

    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) this.destroy();
    });

    window.addEventListener("keydown", this.boundOnKeyDown, true);
    chrome.runtime.onMessage.addListener(this.boundOnMessage);
  }

  destroy() {
    if (!this.isOpen()) return;
    if (this.isClosing) return;
    this.isClosing = true;
    window.removeEventListener("keydown", this.boundOnKeyDown, true);
    chrome.runtime.onMessage.removeListener(this.boundOnMessage);

    const root = this.root;
    const overlay = this.overlayEl;

    this.root = null;
    this.shadow = null;
    this.overlayEl = null;
    this.listEl = null;
    this.focusEl = null;
    this.cardEls = [];
    this.items = [];
    this.selectedIndex = 0;
    this.isOpening = false;
    this.openedAtMs = 0;
    this.focusVisible = false;
    this.focusSyncAttempts = 0;
    this.hasOpenedAnimation = false;
    this.releaseCommitModifierKeys = [];
    this.pendingCycleCount = 0;
    this.pendingReleaseCommit = false;

    if (overlay) overlay.classList.remove("open");
    if (overlay) overlay.classList.add("closing");

    setTimeout(() => {
      try {
        root?.remove();
      } catch {}
    }, 260);
  }

  onMessage(message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "RENDER_MODEL") {
      const { items, selectedIndex, layoutMode, appearanceMode } = message;
      this.items = Array.isArray(items) ? items : [];
      this.selectedIndex = clamp(Number(selectedIndex) || 0, 0, Math.max(0, this.items.length - 1));
      this.layoutMode = layoutMode === "vertical" ? "vertical" : "horizontal";
      this.appearanceMode = appearanceMode === "light" || appearanceMode === "dark" ? appearanceMode : "system";
      this.renderModel();
      if (this.pendingCycleCount > 0) {
        const cycles = this.pendingCycleCount;
        this.pendingCycleCount = 0;
        for (let i = 0; i < cycles; i++) this.moveSelection(1);
      }
      if (this.pendingReleaseCommit) {
        this.pendingReleaseCommit = false;
        this.activateSelected();
      }
    }
  }

  configureReleaseCommit(shortcut) {
    const keys = parseShortcutModifierKeys(shortcut);
    if (!keys.length && !this.releaseCommitModifierKeys.length) {
      this.releaseCommitModifierKeys = getDefaultReleaseCommitModifierKeys();
      return;
    }
    if (!keys.length) return;
    this.releaseCommitModifierKeys = keys;
  }

  wasCommitModifierRecentlyReleased() {
    if (!this.releaseCommitModifierKeys.length) return false;
    const now = Date.now();
    return this.releaseCommitModifierKeys.some((key) => {
      const last = this.lastModifierKeyUpAtByKey.get(key) || 0;
      return now - last <= this.recentReleaseWindowMs;
    });
  }

  getResolvedTheme() {
    return this.overlayEl?.classList.contains("dark") ? "dark" : "light";
  }

  renderModel() {
    if (!this.listEl) return;
    this.listEl.textContent = "";
    this.cardEls = [];
    this.focusVisible = false;
    this.focusSyncAttempts = 0;

    const focus = document.createElement("div");
    focus.className = "focus";
    focus.style.transition = "none";
    focus.style.opacity = "0";
    this.listEl.appendChild(focus);
    this.focusEl = focus;

    if (this.overlayEl) {
      this.overlayEl.classList.toggle("light", false);
      this.overlayEl.classList.toggle("dark", false);
      this.overlayEl.classList.add(resolveAppearanceTheme(this.appearanceMode));
      this.overlayEl.classList.toggle("vertical", this.layoutMode === "vertical");
    }

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const card = document.createElement("div");
      card.className = "card";
      card.setAttribute("role", "option");
      card.setAttribute("aria-selected", "false");
      card.tabIndex = -1;

      const shot = document.createElement("div");
      shot.className = "shot";
      if (item.screenshotDataUrl) {
        const shotImg = document.createElement("img");
        shotImg.alt = "";
        shotImg.decoding = "async";
        shotImg.loading = "lazy";
        shotImg.src = item.screenshotDataUrl;
        shot.appendChild(shotImg);
      } else {
        const ph = document.createElement("div");
        ph.className = "shotPlaceholder";
        shot.appendChild(ph);
      }

      const faviconWrap = document.createElement("div");
      faviconWrap.className = "favicon";
      const faviconImg = document.createElement("img");
      faviconImg.alt = "";
      faviconImg.loading = "lazy";
      faviconImg.decoding = "async";
      faviconImg.referrerPolicy = "no-referrer";
      if (!item.favIconUrl) faviconWrap.dataset.fallback = "true";
      faviconImg.src = item.favIconUrl || getDefaultFaviconUrlForTheme(this.getResolvedTheme());
      faviconImg.addEventListener("error", () => {
        faviconWrap.dataset.fallback = "true";
        const fallback = getDefaultFaviconUrlForTheme(this.getResolvedTheme());
        if (faviconImg.src !== fallback) faviconImg.src = fallback;
      });
      faviconWrap.appendChild(faviconImg);

      const title = document.createElement("div");
      title.className = "title";
      title.textContent = item.title || item.url || "";

      if (this.layoutMode === "vertical") {
        const meta = document.createElement("div");
        meta.className = "meta";
        const titleRow = document.createElement("div");
        titleRow.className = "titleRow";
        titleRow.appendChild(faviconWrap);
        titleRow.appendChild(title);
        const url = document.createElement("div");
        url.className = "url";
        url.textContent = item.url || "";
        meta.appendChild(titleRow);
        meta.appendChild(url);
        card.appendChild(meta);
        card.appendChild(shot);
      } else {
        const footer = document.createElement("div");
        footer.className = "footer";
        footer.appendChild(faviconWrap);
        footer.appendChild(title);
        card.appendChild(shot);
        card.appendChild(footer);
      }

      card.addEventListener("pointerenter", () => {
        if (this.selectedIndex !== i) {
          this.setSelectedIndex(i, false);
        }
      });
      card.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      card.addEventListener("click", () => {
        this.activateSelected();
      });

      this.listEl.appendChild(card);
      this.cardEls.push(card);
    }

    this.updateSelection(true, true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.overlayEl && !this.hasOpenedAnimation) {
          this.hasOpenedAnimation = true;
          this.overlayEl.classList.add("open");
        }
        this.focusVisible = true;
        this.updateFocusIndicator(true);
        if (this.focusEl) this.focusEl.style.transition = "";
      });
    });
  }

  setSelectedIndex(nextIndex, shouldFocus) {
    if (!this.items.length) return;
    this.selectedIndex = clamp(nextIndex, 0, this.items.length - 1);
    this.updateSelection(shouldFocus, false);
  }

  updateSelection(shouldFocus, immediate) {
    const card = this.cardEls[this.selectedIndex];
    for (let i = 0; i < this.cardEls.length; i++) {
      const el = this.cardEls[i];
      const selected = i === this.selectedIndex;
      el.setAttribute("aria-selected", selected ? "true" : "false");
      el.tabIndex = selected ? 0 : -1;
    }
    this.updateFocusIndicator(immediate);
    if (shouldFocus && card) card.focus({ preventScroll: true });
  }

  updateFocusIndicator(immediate) {
    if (!this.listEl || !this.focusEl) return;
    const card = this.cardEls[this.selectedIndex];
    if (!card) {
      this.focusEl.style.opacity = "0";
      return;
    }

    if (immediate) this.focusEl.style.transition = "none";
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    if ((w < 100 || h < 80) && this.focusSyncAttempts < 3) {
      this.focusSyncAttempts += 1;
      requestAnimationFrame(() => this.updateFocusIndicator(true));
      return;
    }
    const left = card.offsetLeft;
    const top = card.offsetTop;
    this.focusEl.style.width = `${w}px`;
    this.focusEl.style.height = `${h}px`;
    this.focusEl.style.transform = `translate(${left}px, ${top}px)`;
    this.focusEl.style.opacity = this.focusVisible ? "1" : "0";
    if (immediate) requestAnimationFrame(() => this.focusEl && (this.focusEl.style.transition = ""));
  }

  moveSelection(delta) {
    if (!this.items.length) return;
    const next = (this.selectedIndex + delta + this.items.length) % this.items.length;
    this.setSelectedIndex(next, true);
  }

  activateSelected() {
    const item = this.items[this.selectedIndex];
    if (!item) return;
    chrome.runtime.sendMessage({ type: "ACTIVATE_TAB", tabId: item.id });
    this.destroy();
  }

  cancel() {
    this.pendingReleaseCommit = false;
    this.destroy();
  }

  shouldInterceptKeydown(e) {
    if (!this.isOpen()) return false;
    if (!e || typeof e !== "object") return false;
    return true;
  }

  onKeyDown(e) {
    if (!this.shouldInterceptKeydown(e)) return;

    const isLeft = e.key === "ArrowLeft" || e.key === "ArrowUp";
    const isRight = e.key === "ArrowRight" || e.key === "ArrowDown";
    const isEnter = e.key === "Enter";
    const isEsc = e.key === "Escape";
    const isCmdN = (e.key === "n" || e.key === "N") && (e.metaKey || e.ctrlKey);
    const isCmdP = (e.key === "p" || e.key === "P") && (e.metaKey || e.ctrlKey);
    const isTab = e.key === "Tab";

    if (isLeft || isRight || isEnter || isEsc || isCmdN || isCmdP || isTab) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }

    if (isEsc) {
      this.cancel();
      return;
    }

    if (isEnter) {
      this.activateSelected();
      return;
    }

    if (isTab) {
      this.moveSelection(e.shiftKey ? -1 : 1);
      return;
    }

    if (isLeft || isCmdP) {
      this.moveSelection(-1);
      return;
    }

    if (isRight || isCmdN) {
      this.moveSelection(1);
    }
  }

  onKeyUp(e) {
    if (isModifierKey(e.key)) {
      this.lastModifierKeyUpAtByKey.set(e.key, Date.now());
    }

    if (!this.isOpen() && !this.isOpening) return;
    if (!this.releaseCommitModifierKeys.includes(e.key)) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    if (!this.items.length) {
      this.pendingReleaseCommit = true;
      return;
    }

    this.activateSelected();
  }
}

const ui = new TabSwitcherUI();

chrome.runtime.onMessage.addListener((message) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "TOGGLE_SWITCHER") {
    ui.openOrCycleNext({ shortcut: message.shortcut });
  }
});

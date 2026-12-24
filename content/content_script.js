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
      padding: 16px;
      min-width: 0;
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
      transition: transform 240ms cubic-bezier(0.2, 1.35, 0.4, 1), opacity 240ms cubic-bezier(0.2, 1.35, 0.4, 1);
    }
    .panel.material {
      position:relative;
      background:transparent;
      backdrop-filter:url(#tabflip-lens);
      box-shadow:0 16px 44px #101b3229,0 2px 7px #0811271a,0 0 0 1px #0b152320;
    }
    .material canvas { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
    .light .material { --url-color:#41444b; --title-color:#101216; --card-bg-selected:rgb(17 22 30 / ${GLASS.selection}%) }
    .dark .material { --url-color:#d8dce4; --card-bg-selected:rgb(255 255 255 / ${GLASS.selection}%) }
    @media(prefers-reduced-transparency:reduce),(forced-colors:active){
      .panel.material { backdrop-filter:none; background:Canvas; --title-color:CanvasText; --url-color:CanvasText }
      .material canvas { display:none }
    }
    .overlay.vertical .panel {
      width: min(606px, calc(100vw - 48px));
    }
    .overlay.open .panel {
      transform: translateY(0) scale(1);
      opacity: 1;
    }
    .overlay.closing .panel {
      transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
      transform: translateY(6px) scale(0.98);
      opacity: 0;
    }
    .strip {
      display: flex;
      gap: 10px;
      overflow: auto;
      scrollbar-width: none;
      overscroll-behavior: contain;
      direction: ltr;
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
      transition: transform 180ms cubic-bezier(0.2, 1, 0.4, 1), opacity 120ms cubic-bezier(0.2, 1, 0.4, 1);
    }
    .card {
      flex: none;
      min-width: 0;
      width: var(--card-width, 206px);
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
      width: 100%;
      aspect-ratio: 186 / 122;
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
      display: grid;
      place-items: center;
      background: var(--shot-bg);
    }
    .dark .shot:has(.shotPlaceholder), .dark .shotPlaceholder { background: #303236; }
    .shot .shotPlaceholder img { width: 24px; height: 24px; border-radius: 4px; }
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
    .replaceAll("⌃", "Control+").replaceAll("⌘", "Command+")
    .replaceAll("⌥", "Alt+").replaceAll("⇧", "Shift+")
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

// Same optical profile as the material lab. Use the live browser backdrop as
// the source, so scrolling and video do not need extra tab captures.
const GLASS = Object.freeze({
  bend: 6, rim: 5, blur: 20, shine: 54, angle: 260, follow: 15,
  tint: 6, adapt: 20, selection: 30
});

function installGlass(panel, overlay) {
  const ns = "http://www.w3.org/2000/svg";
  const make = (parent, name, attrs) => {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent.appendChild(node);
    return node;
  };
  const dark = overlay.classList.contains("dark");
  const svg = make(overlay, "svg", { width: 0, height: 0, style: "position:absolute" });
  const filter = make(svg, "filter", {
    id: "tabflip-lens", x: 0, y: 0, width: "100%", height: "100%", "color-interpolation-filters": "sRGB"
  });
  const map = make(filter, "feImage", { preserveAspectRatio: "none", result: "map" });
  make(filter, "feDisplacementMap", {
    in: "SourceGraphic", in2: "map", scale: 2 * GLASS.bend,
    xChannelSelector: "R", yChannelSelector: "G", result: "sharp"
  });
  make(filter, "feGaussianBlur", { in: "sharp", stdDeviation: GLASS.blur, edgeMode: "duplicate", result: "blurred" });
  // Chrome clips the blur input at the panel bounds. Normalize edge opacity.
  const normalize = make(filter, "feComponentTransfer", { in: "blurred", result: "soft" });
  make(normalize, "feFuncA", { type: "linear", slope: 0, intercept: 1 });
  // Derive a per-pixel tint from the luminance of the blurred page.
  const tint = GLASS.tint / 100;
  const gain = (1 - tint) * GLASS.adapt / 100 * 0.94;
  const weights = [0.2126, 0.7152, 0.0722].map(v => v * gain * (dark ? 1 : -1));
  const surface = dark ? [0.055, 0.065, 0.083] : [0.99, 0.995, 1];
  make(filter, "feColorMatrix", { in: "soft", result: "tint",
    values: [...surface.flatMap(v => [0, 0, 0, 0, v]), ...weights, 0, tint + (dark ? 0 : gain)].join(" ") });
  make(filter, "feComposite", { in: "tint", in2: "soft", operator: "over", result: "base" });
  make(filter, "feColorMatrix", { in: "map", result: "rim",
    values: "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" });
  make(filter, "feComposite", { in: "sharp", in2: "rim", operator: "in", result: "detail" });
  make(filter, "feComposite", { in: "detail", in2: "base", operator: "over" });

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const sheen = document.createElement("canvas");
  const light = sheen.getContext("2d");
  if (!context || !light) return;
  panel.prepend(sheen);
  let pixels, edges, frame, angle = GLASS.angle * Math.PI / 180;
  function illuminate() {
    frame = 0;
    const x = Math.cos(angle), y = Math.sin(angle);
    for (const e of edges) {
      const d = e.nx*x + e.ny*y;
      const spec = e.spec * (0.16 + 0.84 * Math.abs(d)**3);
      const a = spec + e.glow*d;
      pixels.data[e.i] = pixels.data[e.i+1] = pixels.data[e.i+2] = a < 0 ? 0 : 255;
      pixels.data[e.i+3] = 255 * Math.abs(a);
    }
    light.putImageData(pixels, 0, 0);
  }
  function resize() {
    const w = panel.offsetWidth, h = panel.offsetHeight;
    if (!w || !h || (canvas.width === w && canvas.height === h && edges)) return;
    canvas.width = sheen.width = w;
    canvas.height = sheen.height = h;
    pixels = light.createImageData(w, h);
    edges = [];
    // Red/green encode the inward normal, blue controls edge clarity.
    context.fillStyle = "rgb(128,128,0)";
    context.fillRect(0, 0, w, h);
    const field = context.getImageData(0, 0, w, h);
    const r = 22;
    for (let y=0; y<h; y++) {
      for (let x=0; x<w; x++) {
        if (y>=r && y<h-r && x===r) x=w-r;
        const px=x+0.5-w/2, py=y+0.5-h/2;
        const a=Math.abs(px)-w/2+r, b=Math.abs(py)-h/2+r;
        const len=Math.hypot(Math.max(a,0),Math.max(b,0));
        const depth=r-len-Math.min(Math.max(a,b),0);
        if (depth>GLASS.rim || depth<0) continue;
        const nx=Math.sign(px)*(len ? Math.max(a,0)/len : Number(a>b));
        const ny=Math.sign(py)*(len ? Math.max(b,0)/len : Number(b>=a));
        const t=1-depth/GLASS.rim, shift=1-Math.sqrt(1-t*t);
        const i=4*(y*w+x), mix=Math.max(0,Math.min(1,(t-0.12)/0.86));
        field.data[i]=127.5*(1-nx*shift);
        field.data[i+1]=127.5*(1-ny*shift);
        field.data[i+2]=255*0.86*mix*mix*(3-2*mix);
        edges.push({ i,nx,ny, spec:GLASS.shine/100*(1.9*Math.exp(-depth*1.5)+0.38*t**4),
          glow:GLASS.shine/100*0.14*t*t });
      }
    }
    context.putImageData(field, 0, 0);
    map.setAttribute("href", canvas.toDataURL());
    illuminate();
  }
  resize();
  panel.classList.add("material");
  const observer = new ResizeObserver(resize);
  observer.observe(panel);
  overlay.addEventListener("pointermove", e => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const base = GLASS.angle * Math.PI / 180;
    const bounds = overlay.getBoundingClientRect();
    const x = 2*(e.clientX-bounds.left)/bounds.width-1;
    const y = 2*(e.clientY-bounds.top)/bounds.height-1;
    angle = base + GLASS.follow/100*(x*Math.sin(base)-y*Math.cos(base));
    if (!frame) frame = requestAnimationFrame(illuminate);
  });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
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

    this.boundOnKeyDown = this.onKeyDown.bind(this);
    this.boundOnKeyUp = this.onKeyUp.bind(this);
    window.addEventListener("keydown", e => {
      if (isModifierKey(e.key)) this.lastModifierKeyUpAtByKey.delete(e.key);
    }, true);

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
    const leave = () => {
      this.lastModifierKeyUpAtByKey.clear();
      this.destroy(true);
    };
    window.addEventListener("blur", leave);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) leave();
    });

    window.addEventListener("keyup", this.boundOnKeyUp, true);
  }

  isOpen() {
    return Boolean(this.session);
  }

  async openOrCycleNext({ shortcut } = {}) {
    if (this.isOpen()) {
      this.moveSelection(1);
      return;
    }
    this.configureReleaseCommit(shortcut);
    this.pendingReleaseCommit = this.wasCommitModifierRecentlyReleased();
    const session = this.session = { show: false };
    window.addEventListener("keydown", this.boundOnKeyDown, true);
    // Only defer painting. A quick release can commit as soon as ordering is known.
    session.timer = setTimeout(() => this.reveal(session), 120);
    const model = await chrome.runtime.sendMessage({ type: "OPEN_SWITCHER" }).catch(() => null);
    if (this.session !== session) return;
    if (!model?.items?.length) return this.destroy();
    this.applyModel(model);
  }

  async reveal(session) {
    if (this.session !== session) return;
    session.show = true;
    if (!this.items.length || session.mounting) return;
    session.mounting = true;
    const mountNode = await waitForMountNode();
    if (this.session !== session) return;
    if (!mountNode || document.hidden) return this.destroy();
    session.port = chrome.runtime.connect({ name: "switcher" });
    session.port.onDisconnect.addListener(() => {
      if (this.session === session) this.destroy(true);
    });
    session.port.onMessage.addListener(({ tabId }) => {
      if (this.session === session && this.items[this.selectedIndex]?.id === tabId) this.cancel();
    });
    session.focus = document.activeElement;
    while (session.focus?.shadowRoot?.activeElement) session.focus = session.focus.shadowRoot.activeElement;
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.style.position = "fixed";
    root.style.inset = "0";
    root.style.zIndex = "2147483647";

    const shadow = root.attachShadow({ mode: "closed" });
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
    mountNode.appendChild(root);
    this.root = root;
    this.shadow = shadow;
    this.overlayEl = overlay;
    this.listEl = list;
    this.hasOpenedAnimation = false;

    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) this.destroy();
    });

    overlay.addEventListener("pointerenter", e => {
      session.pointer = [e.clientX, e.clientY];
    });
    overlay.addEventListener("pointermove", e => {
      const point = [e.clientX, e.clientY];
      session.anchor ??= session.pointer || point;
      session.pointer = point;
      if (!session.mouse && Math.hypot(point[0] - session.anchor[0], point[1] - session.anchor[1]) < 4) return;
      session.mouse = true;
      const index = this.cardEls.indexOf(e.target.closest(".card"));
      if (index >= 0 && index !== this.selectedIndex) this.setSelectedIndex(index, false);
    });
    session.resize = () => {
      this.layoutCards();
      this.updateFocusIndicator(true);
    };
    window.addEventListener("resize", session.resize);
    this.layoutCards();
    this.renderModel();
    try {
      session.disposeGlass = installGlass(panel, overlay);
    } catch {
      // Keep the original backdrop when the browser restricts canvas access.
      panel.classList.remove("material");
      panel.querySelector("canvas")?.remove();
    }
    this.previewRequest = this.items;
    void this.loadPreviews(this.items);
  }

  destroy(immediate = false) {
    const session = this.session;
    if (!session) return;
    this.session = null;
    clearTimeout(session.timer);
    session.disposeGlass?.();
    session.refreshOnClose?.();
    if (session.resize) window.removeEventListener("resize", session.resize);
    session.port?.disconnect();
    window.removeEventListener("keydown", this.boundOnKeyDown, true);
    this.previewRequest = null;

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

    this.focusVisible = false;
    this.focusSyncAttempts = 0;
    this.hasOpenedAnimation = false;
    this.releaseCommitModifierKeys = [];
    this.pendingCycleCount = 0;
    this.pendingReleaseCommit = false;

    if (!root) return;
    if (document.activeElement === root && session.focus?.isConnected) {
      session.focus.focus({ preventScroll: true });
    }
    root.inert = true;
    root.style.pointerEvents = "none";
    if (immediate || !overlay.classList.contains("open")) return root.remove();
    overlay.classList.remove("open");
    if (overlay) overlay.classList.add("closing");

    setTimeout(() => {
      try {
        root?.remove();
      } catch {}
    }, 260);
  }

  applyModel({ items, selectedIndex, layoutMode, appearanceMode }) {
    this.items = items;
    this.selectedIndex = ((selectedIndex + this.pendingCycleCount) % items.length + items.length) % items.length;
    this.pendingCycleCount = 0;
    this.layoutMode = layoutMode === "vertical" ? "vertical" : "horizontal";
    this.appearanceMode = appearanceMode === "light" || appearanceMode === "dark" ? appearanceMode : "system";
    if (this.pendingReleaseCommit) return this.activateSelected();
    if (this.session.show) void this.reveal(this.session);
  }

  async loadPreviews(items, fresh = false) {
    const ids = fresh ? [items[0].id] : items.map(t => t.id);
    const result = await chrome.runtime.sendMessage({ type: "GET_PREVIEWS", ids, fresh }).catch(() => null);
    if (!result || this.previewRequest !== items) return;
    this.showPreviews(result.shots, fresh);
    if (result.pending) await this.loadPreviews(items, true);
  }

  showPreviews(shots, fresh = false) {
    this.cardEls.forEach((card, i) => {
      if (fresh && i !== 0) return;
      const src = shots[this.items[i].id];
      const preview = document.createElement(src ? "img" : "div");
      if (src) {
        preview.alt = "";
        preview.decoding = "async";
        preview.src = src;
      } else {
        preview.className = "shotPlaceholder";
        preview.appendChild(card.querySelector(".favicon img").cloneNode());
      }
      card.querySelector(".shot").replaceChildren(preview);
    });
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
      const placeholder = document.createElement("div");
      placeholder.className = "shotPlaceholder";
      shot.appendChild(placeholder);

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
      placeholder.appendChild(faviconImg.cloneNode());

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

      card.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      card.addEventListener("click", () => {
        if (this.cardEls[i] !== card) return;
        this.selectedIndex = i;
        this.activateSelected();
      });

      this.listEl.appendChild(card);
      this.cardEls.push(card);
    }

    this.updateSelection(true, true);
    const overlay = this.overlayEl;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.overlayEl !== overlay) return;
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

  layoutCards() {
    const list = this.listEl;
    // Keep the 24px outside margin and 16px panel padding on each side.
    const available = window.innerWidth - 80;
    if (this.layoutMode === "vertical") {
      const rows = Math.max(1, Math.floor((window.innerHeight - 70) / 94));
      list.style.maxHeight = (rows * 94 - 10) + "px";
      return;
    }
    const count = this.items.length;
    const capacity = Math.max(1, Math.floor((available + 10) / 154));
    const visible = capacity >= count ? count : Math.min(capacity, 3);
    const gaps = (visible - 1) * 10;
    const byHeight = 20 + Math.floor((window.innerHeight - 134) * 186 / 122);
    const width = Math.max(96, Math.min(206, byHeight, Math.floor((available - gaps) / visible)));
    list.style.setProperty("--card-width", width + "px");
    list.style.width = (width * visible + gaps) + "px";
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
    const list = this.listEl;
    if (left < list.scrollLeft) list.scrollLeft = left;
    else if (left + w > list.scrollLeft + list.clientWidth) list.scrollLeft = left + w - list.clientWidth;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + h > list.scrollTop + list.clientHeight) list.scrollTop = top + h - list.clientHeight;
    this.focusEl.style.width = `${w}px`;
    this.focusEl.style.height = `${h}px`;
    this.focusEl.style.transform = `translate(${left}px, ${top}px)`;
    this.focusEl.style.opacity = this.focusVisible ? "1" : "0";
    if (immediate) requestAnimationFrame(() => this.focusEl && (this.focusEl.style.transition = ""));
  }

  moveSelection(delta) {
    this.session.mouse = false;
    this.session.anchor = this.session.pointer;
    void this.reveal(this.session);
    if (!this.items.length) {
      this.pendingCycleCount += delta;
      return;
    }
    const next = (this.selectedIndex + delta + this.items.length) % this.items.length;
    this.setSelectedIndex(next, true);
  }

  activateSelected() {
    const item = this.items[this.selectedIndex];
    if (!item) return;
    chrome.runtime.sendMessage({ type: "ACTIVATE_TAB", tabId: item.id }).catch(() => {});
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

    if (!isEsc && !isEnter && !this.releaseCommitModifierKeys.some(key => e.getModifierState(key))) {
      this.cancel();
      return;
    }
    if (isLeft || isRight || isEnter || isEsc || isCmdN || isCmdP || isTab) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }

    if (isEsc) {
      this.cancel();
      return;
    }

    if (isEnter) {
      if (!this.items.length) {
        this.pendingReleaseCommit = true;
        return;
      }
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

    if (!this.isOpen()) return;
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

// Ignore changes inside the isolated panel, including its closing animation.
function canCapture() {
  return !document.hidden && !document.getElementById(ROOT_ID);
}

function watchPageChanges() {
  let timer;
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(function refresh() {
      if (document.hidden || !chrome.runtime?.id) return;
      if (ui.isOpen()) {
        ui.session.refreshOnClose = changed;
        return;
      }
      if (canCapture()) {
        chrome.runtime.sendMessage({ type: "PAGE_SETTLED" }).catch(() => {});
      }
    }, 600);
  }
  const observer = new MutationObserver(records => {
    if (records.some(r => r.type !== "characterData" || r.target.length > 24)) changed();
  });
  function observe() {
    observer.disconnect();
    clearTimeout(timer);
    if (document.hidden || !document.body) return;
    observer.observe(document.body, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ["src", "hidden", "open"]
    });
  }
  document.addEventListener("visibilitychange", observe);
  document.addEventListener("scroll", changed, { capture: true, passive: true });
  window.addEventListener("resize", changed);
  document.addEventListener("load", e => {
    if (e.target instanceof HTMLImageElement) changed();
  }, true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observe, { once: true });
  else observe();
}

if (location.protocol === "https:" || location.protocol === "http:") watchPageChanges();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "CAN_CAPTURE") {
    respond(canCapture());
    return;
  }
  if (!message || typeof message !== "object") return;
  if (message.type === "OPTIONS_SWITCHER" && location.protocol === "chrome-extension:") {
    chrome.tabs.getCurrent().then(tab => {
      if (tab?.id === message.target && tab.active) ui.openOrCycleNext(message);
    });
  }
  if (message.type === "TOGGLE_SWITCHER") {
    ui.openOrCycleNext({ shortcut: message.shortcut });
  }
});

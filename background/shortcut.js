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

export function parseShortcut(shortcut) {
  if (!shortcut) return { modifiers: [], key: "" };
  const parts = shortcut.split("+").map((s) => s.trim()).filter(Boolean);
  const modifiers = [];
  let key = "";
  for (const part of parts) {
    const normalized = MODIFIER_ALIASES.get(part);
    if (normalized) {
      if (!modifiers.includes(normalized)) modifiers.push(normalized);
    } else {
      key = part;
    }
  }
  return { modifiers, key };
}

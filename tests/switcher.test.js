import test from "node:test";
import assert from "node:assert/strict";

test("switcher commands, history and automatic previews", async (t) => {
  const event = () => ({ addListener(fn) { this.fire = fn; } });
  const tabs = [1, 2, 3, 4].map(id => ({
    id, windowId: 1, active: id === 2, url: "https://example.org/" + id,
    lastAccessed: id
  }));
  const sender = tabs[1];
  const sent = [];
  const updates = [];
  const local = { screenshotsEnabled: false };
  let captures = 0;
  const popups = [];
  globalThis.chrome = {
    runtime: { onConnect: event(), getURL: path => "chrome-extension://test/" + path, onStartup: event(), onInstalled: event(), onMessage: event() },
    commands: { onCommand: event(), getAll: async () => [] },
    action: { onClicked: event() },
    windows: { get: async () => ({ width: 1280, height: 800, left: 0, top: 0 }), create: args => popups.push(args), onRemoved: event(), getAll: async () => [{ id: 1 }] },
    storage: {
      onChanged: event(),
      local: {
        get: async keys => Object.fromEntries(keys.filter(k => k in local).map(k => [k, structuredClone(local[k])])),
        set: async values => Object.assign(local, structuredClone(values))
      }
    },
    tabs: {
      onActivated: event(), onRemoved: event(), onUpdated: event(),
      query: async q => q.active ? [sender] : tabs,
      get: async id => tabs.find(tab => tab.id === id),
      update: async id => updates.push(id),
      sendMessage: async (id, message) => message.type === "CAN_CAPTURE" ? true : sent.push(id),
      captureVisibleTab: async () => { captures++; }
    }
  };
  t.after(() => { delete globalThis.chrome; });
  await import("../background/background.js");
  const open = () => new Promise(resolve => {
    chrome.runtime.onMessage.fire({ type: "OPEN_SWITCHER" }, { tab: sender }, resolve);
  });
  const model = await open();
  assert.equal(model.items[model.selectedIndex].id, 4);
  local.mruByWindow = { 1: [3, 99, 3, 2] };
  assert.deepEqual((await open()).items.map(item => item.id), [2, 3, 4, 1]);
  assert.equal(captures, 1);
  await chrome.commands.onCommand.fire("toggle_switcher");
  assert.deepEqual(sent, [2]);
  for (const url of ["chrome://settings", "chrome://newtab", "https://chromewebstore.google.com/"]) {
    sender.url = url;
    await chrome.commands.onCommand.fire("toggle_switcher");
  }
  assert.deepEqual(sent, [2]);
  assert.equal(popups.length, 0);
  assert.deepEqual(updates, [3, 3, 3]);
});

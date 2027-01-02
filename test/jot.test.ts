/** The box for a thought that opens over other programs. Electron is played by a few lines. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const hears: Record<string, (e: { sender: unknown }, ...a: any[]) => void> = {};
let keys = () => {}, answers = true, made: Box[] = [];
/** A window whose page is the real one when the record answers, and goes through the real preload. */
class Box {
  loads = 0; shown = false; heard: boolean[] = []; loading = false; private on_: ((there: boolean) => void) | null = null;
  webContents = { send: (what: string, there: boolean) => { if (what === "jot") this.on_?.(there); }, isLoadingMainFrame: () => this.loading, setWindowOpenHandler() {}, on() { return this; }, setZoomFactor() {} };
  constructor() { made.push(this); }
  setBounds() {} setBackgroundColor() {} setVisibleOnAllWorkspaces() {} focus() {} destroy() {} on() { return this; }
  show() { this.shown = true; } hide() { this.shown = false; }
  async loadURL() { this.loads++; this.loading = true; this.on_ = null; await null; this.loading = false; if (answers) this.page(); }
  page() {
    let desktop: any;
    const ipcRenderer = { on: (_: string, f: (e: null, there: boolean) => void) => { this.on_ = (there) => f(null, there); }, off() {}, send: (what: string, ...a: any[]) => hears[what]?.({ sender: this.webContents }, ...a) };
    runInNewContext(readFileSync(new URL("../app/preload.cjs", import.meta.url), "utf8"), { require: () => ({ contextBridge: { exposeInMainWorld: (_: string, d: any) => { desktop = d; } }, ipcRenderer, webUtils: {} }) });
    desktop.jot.shown((there: boolean) => this.heard.push(there));
  }
}
(globalThis as any).electron = {
  BrowserWindow: Box, globalShortcut: { register: (_: string, f: () => void) => { keys = f; }, unregister() {}, isRegistered: () => true },
  ipcMain: { on: (what: string, f: any) => { hears[what] = f; } }, screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1000, height: 800 } }) },
};
registerHooks({ resolve: (s, c, next) => (s === "electron" ? { url: "data:text/javascript,export const { BrowserWindow, globalShortcut, ipcMain, screen } = globalThis.electron", shortCircuit: true } : next(s, c)) });
const { jotter } = await import("../app/jot.ts"), soon = () => new Promise((ok) => setTimeout(ok, 5));
const fresh = () => { made = []; const jot = jotter("dotmind://app/jot.html", () => ({ color: "#000", size: 1 })); jot.set(true); return jot; };

test("the box gets its page again after the notes could not be opened", async () => {
  answers = false;
  fresh().ready();
  await soon();
  answers = true;
  keys(); await soon();
  const [box] = made;
  assert.equal(box.loads, 2); assert.equal(box.shown, true);
  assert.deepEqual(box.heard, [true], "the page that came late hears that it is open");
  keys(); keys(); await soon();
  assert.equal(box.loads, 2); assert.equal(made.length, 1);
  assert.deepEqual(box.heard, [true, false, true]);
});

test("opened before its page is there, the box waits for it and then takes the typing", async () => {
  fresh(); keys(); keys(); keys();
  await soon();
  assert.equal(made[0].loads, 1); assert.deepEqual(made[0].heard, [true]);
});

test("another language is in the box before it opens, and a page that begins again while open hears so", async () => {
  const jot = fresh();
  jot.anew(); assert.equal(made.length, 0);
  jot.ready(); await soon();
  jot.anew(); await soon();
  const [box] = made;
  assert.equal(box.loads, 2);
  keys(); jot.anew(); assert.equal(box.loads, 2, "nothing is taken from under somebody's hands");
  box.page();
  assert.deepEqual(box.heard, [true, true]);
});

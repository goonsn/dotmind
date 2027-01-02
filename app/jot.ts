/** The small box for a thought that opens over whatever is on the screen, on keys that work in every program. */
import { join } from "node:path";
import { BrowserWindow, globalShortcut, ipcMain, screen } from "electron";
import { type Box, jotPlace } from "./place.ts";
import { tr } from "../shared/lang.ts";

const MAC = process.platform === "darwin", KEYS = "CommandOrControl+Shift+Space";
/** `held` says that another program has these keys, so they do nothing here. */
export interface Anywhere { on: boolean; held: boolean }

export function jotter(page: string, look: () => { color: string; size: number }) {
  let box: BrowserWindow | null = null, there = false, real = false, on = false, high = 0, area: Box = { x: 0, y: 0, width: 0, height: 0 };
  const place = () => box?.setBounds(jotPlace(area, look().size, high));
  const hide = () => { if (!there) return; there = false; box?.webContents.send("jot", false); box?.hide(); };
  /** Made ahead of time, so the first letters typed after the keys are not lost. */
  function make() {
    // While the notes could not be opened, it got an error in place of its page.
    if (box) { if (!real && !box.webContents.isLoadingMainFrame()) load(); return; }
    box = new BrowserWindow({
      show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, roundedCorners: false, title: tr("Write a thought"), backgroundColor: look().color, ...(MAC && { type: "panel" as const }),
      webPreferences: { preload: join(import.meta.dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: MAC, backgroundThrottling: false },
    });
    const web = box.webContents;
    if (MAC) box.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    box.on("blur", hide).on("closed", () => { box = null; there = false; });
    web.setWindowOpenHandler(() => ({ action: "deny" }));
    web.on("will-navigate", (e) => e.preventDefault());
    web.on("dom-ready", () => web.setZoomFactor(look().size));
    web.on("render-process-gone", () => { box?.destroy(); });
    load();
  }
  function load() { real = false; void box!.loadURL(page).catch(() => {}); }
  function toggle() {
    if (there) return hide();
    make();
    area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    there = true;
    box!.setBackgroundColor(look().color);
    box!.webContents.setZoomFactor(look().size);
    place(); box!.show(); box!.focus();
    box!.webContents.send("jot", true);
  }
  const ours = (e: { sender: unknown }) => !!box && e.sender === box.webContents;
  // The page hears from now on. It may have been opened while it was still on its way.
  ipcMain.on("jot-here", (e) => { if (ours(e)) { real = true; if (there) box!.webContents.send("jot", true); } });
  ipcMain.on("jot-hide", (e) => { if (ours(e)) hide(); });
  ipcMain.on("jot-high", (e, n: unknown) => { if (ours(e) && typeof n === "number" && n > 0 && n < 2000 && n !== high) { high = n; if (there) place(); } });
  return {
    toggle,
    state: (): Anywhere => ({ on, held: on && !globalShortcut.isRegistered(KEYS) }),
    set(yes: boolean) {
      on = yes;
      globalShortcut.unregister(KEYS);
      if (yes) globalShortcut.register(KEYS, toggle); else { box?.destroy(); box = null; there = false; }
    },
    ready() { if (on) make(); },
    /** Another language was picked, and the page begins with its words. */
    anew() { if (box && !there) load(); },
  };
}

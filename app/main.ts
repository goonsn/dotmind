import { spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { BrowserWindow, Menu, Tray, app, dialog, ipcMain, nativeImage, protocol, screen, session, shell, utilityProcess } from "electron";
import { moveHome } from "../server/move.ts";
import { HOME, PIPE, running } from "../server/pipe.ts";
import { swapIn } from "./mac.ts";
import { bring, isPlace, latest, newer, sweep, type Latest, type UpdateState } from "./update.ts";

const ORIGIN = "dotmind://app", MAC = process.platform === "darwin";
// The .ico holds a version drawn for each size.
const ICON = join(import.meta.dirname, process.platform === "win32" ? "icon.ico" : "icon.png");
const PLACE = join(HOME, "window.json");
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const moved = moveHome();
app.setPath("userData", join(HOME, "app"));
app.setAppUserModelId("app.dotmind.desktop");
protocol.registerSchemesAsPrivileged([{ scheme: "dotmind", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/** Hands a request from the window to the record over the private pipe. */
function relay(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (url.host !== "app") return Promise.resolve(new Response(null, { status: 404 }));
  return new Promise((ok) => {
    const headers: Record<string, string> = { host: "localhost" };
    for (const name of ["content-type", "x-dotmind", "x-from", "x-pass", "accept"]) { const v = req.headers.get(name); if (v) headers[name] = v; }
    const out = request({ socketPath: PIPE, path: url.pathname + url.search, method: req.method, headers }, (res) => {
      const h = new Headers();
      for (const [k, v] of Object.entries(res.headers)) if (typeof v === "string" && !/^(?:connection|keep-alive|transfer-encoding)$/.test(k)) h.set(k, v);
      if (h.get("content-type")?.startsWith("text/html")) h.set("content-security-policy", CSP);
      ok(new Response(Readable.toWeb(res) as any, { status: res.statusCode ?? 500, headers: h }));
    });
    req.signal.addEventListener("abort", () => out.destroy());
    out.on("error", () => ok(Response.json({ error: "Mindspeck is still starting." }, { status: 503 })));
    if (req.body) Readable.fromWeb(req.body as any).on("error", () => out.destroy()).pipe(out); else out.end();
  });
}

/** The record lives in its own process, so a long import never freezes the window. */
async function startRecord() {
  if (await running()) return;
  const child = utilityProcess.fork(join(import.meta.dirname, "server.js"), [], { serviceName: "Mindspeck record", stdio: "ignore", env: { ...process.env, DOTMIND_HOME: HOME, DOTMIND_APP: process.execPath } });
  child.on("exit", () => { if (!quitting) setTimeout(() => void startRecord(), 1000); });
  for (let i = 0; i < 80; i++) {
    if (await running()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  dialog.showErrorBox("Mindspeck could not open your record", `The record is in ${HOME}. Close other copies of Mindspeck and try again.`);
}

function lastPlace() {
  try {
    const p = JSON.parse(readFileSync(PLACE, "utf8"));
    const { workArea: a } = screen.getDisplayMatching(p);
    // A screen that is gone would leave the window out of reach.
    return p.x < a.x + a.width - 80 && p.y < a.y + a.height - 80 && p.x + p.width > a.x + 80 && p.y >= a.y - 10 ? p : {};
  } catch { return {}; }
}

function openWindow() {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  const { full, ...place } = lastPlace();
  win = new BrowserWindow({
    width: 1440, height: 900, ...place, minWidth: 720, minHeight: 520, show: false, title: "Mindspeck", icon: ICON, backgroundColor: "#000000",
    titleBarStyle: "hidden", ...(MAC ? { trafficLightPosition: { x: 12, y: 9 } } : { titleBarOverlay: { color: "#000000", symbolColor: "#ffffff", height: 31 } }),
    webPreferences: { autoplayPolicy: "no-user-gesture-required", preload: join(import.meta.dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  if (full) win.maximize();
  win.once("ready-to-show", () => win?.show());
  win.on("close", () => { try { writeFileSync(PLACE, JSON.stringify({ ...win!.getNormalBounds(), full: win!.isMaximized() })); } catch { /* only a convenience */ } });
  win.on("closed", () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
  win.webContents.on("before-input-event", (_e, k) => { if (!app.isPackaged && k.type === "keyDown" && k.key === "F12") win?.webContents.toggleDevTools(); });
  void win.loadURL(`${ORIGIN}/`);
}

/** The strip with the window buttons follows the colours chosen in the view menu. */
ipcMain.on("tint", (_e, color: string, symbolColor: string) => {
  if (!win || ![color, symbolColor].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return;
  if (!MAC) win.setTitleBarOverlay({ color, symbolColor, height: 31 });
  win.setBackgroundColor(color);
});

/** A film is drawn picture by picture, so it must not stop while another window is in front. */
ipcMain.on("keep-drawing", (_e, on: boolean) => win?.webContents.setBackgroundThrottling(!on));

ipcMain.handle("pick-folder", async () => {
  const r = await dialog.showOpenDialog(win!, { title: "Choose a vault or a folder of notes", properties: ["openDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});

// ---- updates ----

/** Where new versions are put. A line in updates.txt, next to the record, points this copy somewhere else. */
const FEED = "https://github.com/goonsn/mindspeck/releases/latest/download";
const UPDATING = join(HOME, "app", "updating.json");
let update: UpdateState = { version: app.getVersion(), now: "none" }, found: Latest | null = null, checkedAt = 0;
const tell = (u: Partial<UpdateState>) => { update = { version: update.version, now: update.now, to: update.to, news: update.news, ...u }; win?.webContents.send("update", update); };
function feed() {
  try { const p = readFileSync(join(HOME, "updates.txt"), "utf8").trim(); if (isPlace(p)) return p; } catch { /* the usual place */ }
  return FEED;
}
/** Asked for by hand, it also says when there is nothing new. */
async function check(asked: boolean) {
  const place = feed();
  if (["checking", "fetching", "starting"].includes(update.now) || (!asked && !place)) return;
  if (!asked && Date.now() - checkedAt < (place.startsWith("https:") ? 1_800_000 : 60_000)) return;
  checkedAt = Date.now();
  const before = update;
  if (asked) tell({ now: "checking" });
  try {
    if (!place) throw new Error("This copy does not know where to look for updates yet.");
    const l = await latest(place);
    if (newer(l.version, update.version)) { found = l; if (asked || update.now !== "failed") tell({ now: "found", to: l.version, news: l.news }); }
    else if (asked) tell({ now: "newest", to: undefined, news: undefined });
  } catch (e) { if (asked) tell({ now: "failed", why: place ? "Could not look for updates. Try again later." : (e as Error).message }); else update = before; }
}
/** The setup closes what is left of this copy, replaces it and opens the new one. Notes are kept elsewhere and stay as they are. */
async function install() {
  if (!found || !app.isPackaged || ["fetching", "starting"].includes(update.now)) return;
  const l = found; let last = -1;
  tell({ now: "fetching", part: 0 });
  try {
    const setup = await bring(feed(), l, (part) => { const p = Math.floor(part * 100); if (p !== last) { last = p; tell({ now: "fetching", part }); } });
    tell({ now: "starting" });
    writeFileSync(UPDATING, JSON.stringify({ to: l.version }));
    if (MAC) await swapIn(setup, process.execPath, "Mindspeck");
    else {
      const run = spawn(setup, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" });
      await new Promise<void>((ok, no) => run.once("spawn", ok).once("error", no));
      run.unref();
    }
    app.quit();
  } catch (e) { rmSync(UPDATING, { force: true }); tell({ now: "failed", why: (e as Error).message }); }
}
/** Says once how the last update went. */
function afterUpdate() {
  try {
    const { to } = JSON.parse(readFileSync(UPDATING, "utf8")); rmSync(UPDATING, { force: true });
    tell(to === update.version ? { now: "updated" } : { now: "failed", to: String(to).slice(0, 20), why: `Version ${String(to).slice(0, 20)} did not install. You can try again.` });
  } catch { /* there was no update */ }
}
ipcMain.handle("update", () => update);
ipcMain.on("update-check", () => void check(true));
ipcMain.on("update-install", () => void install());

if (!moved) {
  void app.whenReady().then(() => { dialog.showErrorBox("Close Brainbow first", "Mindspeck is the new name of Brainbow, and it brings your chats along. Close Brainbow, then open Mindspeck again."); app.quit(); });
} else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_e, argv) => { if (!argv.includes("--background")) void app.whenReady().then(openWindow); });
  // On a Mac an app stays in the Dock when its window is closed, and a click there opens it again.
  app.on("window-all-closed", () => { if (!MAC) app.quit(); });
  app.on("activate", () => { if (app.isReady()) openWindow(); });
  app.on("before-quit", () => { quitting = true; });
  void app.whenReady().then(async () => {
    // Without this menu, copy, paste and quit have no keys on a Mac.
    Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { label: "View", submenu: [{ role: "togglefullscreen" }] }, { role: "windowMenu" }]) : null);
    protocol.handle("dotmind", relay);
    // The window only ever saves a video or all your notes, and you choose where.
    session.defaultSession.on("will-download", (_e, item) => {
      const name = item.getFilename(), notes = name.endsWith(".mindspeck");
      item.setSaveDialogOptions({ title: notes ? "Save all your notes" : "Save your video", defaultPath: join(app.getPath(notes ? "downloads" : "videos"), name), ...(notes && { filters: [{ name: "Mindspeck", extensions: ["mindspeck"] }] }) });
      // From its folder it is one drag to wherever it should go.
      if (notes) item.once("done", (_d, how) => { if (how === "completed") shell.showItemInFolder(item.getSavePath()); });
    });
    // An assistant can start Mindspeck without a window. The tray icon shows that it is running.
    const quiet = process.argv.includes("--background");
    if (quiet) {
      tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
      tray.setToolTip("Mindspeck");
      tray.setContextMenu(Menu.buildFromTemplate([{ label: "Open Mindspeck", click: openWindow }, { label: "Quit", click: () => app.quit() }]));
      tray.on("click", openWindow);
    }
    await startRecord();
    afterUpdate();
    if (!quiet) openWindow();
    // The setup that opened this copy needs a moment to finish.
    setTimeout(() => { if (!["fetching", "starting"].includes(update.now)) void sweep().catch(() => {}); }, 30_000);
    void check(false); setInterval(() => void check(false), 3_600_000);
    app.on("browser-window-focus", () => void check(false));
  });
}

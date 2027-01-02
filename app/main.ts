import { spawn } from "node:child_process";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BrowserWindow, Menu, Tray, app, dialog, ipcMain, nativeImage, powerMonitor, protocol, screen, session, shell, utilityProcess } from "electron";
import { moveHome } from "../server/move.ts";
import { HOME, PIPE, call, running } from "../server/pipe.ts";
import { diary, trace } from "./log.ts";
import { placeOf, swapIn } from "./mac.ts";
import { jotter } from "./jot.ts";
import { type Box, inside, knownSize, least, textSize, saveIn } from "./place.ts";
import { relayTo } from "./relay.ts";
import { sealed } from "./seal.ts";
import { unlink } from "./unlink.ts";
import { wordsOf } from "../server/wordlist.ts";
import { bring, isPlace, latest, newer, plain, same, sweep, type Latest, type UpdateState } from "./update.ts";
import { isLang, key, lang, speak, tr } from "../shared/lang.ts";

const ORIGIN = "dotmind://app", MAC = process.platform === "darwin";
// The .ico holds a version drawn for each size.
const ICON = join(import.meta.dirname, process.platform === "win32" ? "icon.ico" : "icon.png");
const PLACE = join(HOME, "window.json");
const LOG = join(HOME, "app", "log.txt"), log = diary(LOG, app.getVersion());

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const moved = moveHome();
app.setPath("userData", join(HOME, "app"));
app.setAppUserModelId("app.dotmind.desktop");
protocol.registerSchemesAsPrivileged([{ scheme: "dotmind", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

/** How the window was left: its place, its text size and the colours of its page. */
let last: Partial<Box> & { full?: boolean; size?: number; color?: string; symbols?: string; anywhere?: boolean; lang?: string } = {};
try { last = JSON.parse(readFileSync(PLACE, "utf8")) ?? {}; } catch { /* the first start */ }
const hex = (c: unknown, or: string) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : or);
const colors = () => ({ color: hex(last.color, "#000000"), symbols: hex(last.symbols, "#ffffff") });
function keepPlace() {
  if (win) last = { ...last, ...win.getNormalBounds(), full: win.isMaximized() };
  try { writeFileSync(PLACE, JSON.stringify(last)); } catch { /* only a convenience */ }
}

/** The language the window is in. The record knows it, and this keeps it for what is said before the record is open. */
function talkIn(l: unknown) { if (isLang(l) && l !== lang) speak(l, wordsOf(join(import.meta.dirname, "..", "web", "dist", "words"), l)); }
talkIn(last.lang);
const { handle: relay, bringing } = relayTo(PIPE, colors, { spoke: (l) => { if (!isLang(l) || l === lang) return; talkIn(l); last.lang = l; keepPlace(); macMenu(); byTheClock(); jot.anew(); } });

/** The record lives in its own process, so a long import never freezes the window. */
let starting: Promise<void> | null = null, ends: number[] = [];
const startRecord = () => (starting ??= keepTrying().finally(() => { starting = null; }));
async function keepTrying(): Promise<void> {
  const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
  while (!quitting && !await running()) {
    ends = ends.filter((t) => Date.now() - t < 30_000);
    if (ends.length >= 3) return lost();
    if (ends.length) await nap(500 * 2 ** ends.length);
    let over = false, waits = true;
    const child = utilityProcess.fork(join(import.meta.dirname, "server.js"), [], { serviceName: "Mindspeck record", stdio: "ignore", env: { ...process.env, DOTMIND_HOME: HOME, DOTMIND_APP: process.execPath } });
    child.on("message", (m) => { const to = sealed(m); if (to) child.postMessage(to); });
    child.on("exit", () => { over = true; ends.push(Date.now()); if (!waits && !quitting) void startRecord(); });
    // A large record takes a while. As long as the process lives, nothing is wrong.
    for (let i = 0; i < 100 && !over; i++) { if (await running()) break; await nap(100); }
    waits = false;
    if (!over) return;
  }
}
/** Said once, after it ended three times in a row. A damaged file has its own page, which offers a copy. */
async function lost(): Promise<void> {
  log("the record ended three times in a row");
  const { response } = await dialog.showMessageBox({ type: "error", title: "Mindspeck", message: tr("Mindspeck could not open your notes."), detail: tr("Nothing was deleted. They are in this folder:\n{0}", HOME), buttons: [tr("Try again"), tr("Show the folder"), tr("Close")], defaultId: 0, cancelId: 2, noLink: true });
  ends = [];
  if (response === 0) return keepTrying();
  if (response === 1) await shell.openPath(HOME);
  app.quit();
}

const size = () => knownSize(last.size);
/** The strip with the window buttons follows the text size, and so does the smallest window. */
function fit() {
  if (!win) return;
  const f = size(), at = win.getBounds(), { workArea } = screen.getDisplayMatching(at), min = least(f, workArea);
  win.setMinimumSize(min.width, min.height);
  if (!win.isMaximized() && !win.isFullScreen()) {
    const big = { ...at, width: Math.max(at.width, min.width), height: Math.max(at.height, min.height) }, to = inside(big, workArea);
    // One that is put against an edge reaches a few invisible points past it, and stays there.
    if (big.width !== at.width || big.height !== at.height || Math.abs(to.x - at.x) > 12 || Math.abs(to.y - at.y) > 12) win.setBounds(to);
  }
  const { color, symbols } = colors();
  if (MAC) win.setWindowButtonPosition({ x: 12, y: Math.round(16 * f) - 7 }); else win.setTitleBarOverlay({ color, symbolColor: symbols, height: Math.round(32 * f) - 1 });
  win.webContents.setZoomFactor(f);
}
function changeSize(by: number) {
  last.size = textSize(size(), by);
  fit(); keepPlace();
  win?.webContents.send("text-size", last.size);
}

/** What the window is busy with that would be lost with it: "sorting", "film", "answer" or nothing. */
let doing = "", sure = false, asking = false;
const LOSES: Record<string, [string, string]> = {
  file: [key("Your chats are still coming in"), key("If you close Mindspeck now, you have to add that file again.")],
  sorting: [key("Your chats are still being sorted"), key("If you close Mindspeck now, it stops. What is finished stays.")],
  film: [key("Your video is still being made"), key("If you close Mindspeck now, the video is lost.")],
};
const loses = () => LOSES[bringing() ? "file" : doing];
/** Whether the window may go. While something would be lost with it, the person decides. */
async function mayClose() {
  const what = win && !sure && loses();
  if (!what) return true;
  if (asking) return false;
  asking = true;
  // Closed from the taskbar it may be put away, and the question with it.
  if (win!.isMinimized()) win!.restore();
  win!.show();
  const { response } = await dialog.showMessageBox(win!, { type: "none", title: "Mindspeck", message: tr(what[0]), detail: tr(what[1]), buttons: [tr("Keep it open"), tr("Close anyway")], defaultId: 0, cancelId: 0, noLink: true });
  asking = false;
  return (sure = response === 1);
}
ipcMain.on("doing", (_e, what: unknown) => { doing = typeof what === "string" ? what : ""; });

function openWindow() {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  const { x, y, full } = last, { color, symbols } = colors(), width = Number.isFinite(last.width) ? last.width : 1440, height = Number.isFinite(last.height) ? last.height : 900;
  void app.dock?.show();
  win = new BrowserWindow({
    ...(Number.isFinite(x) && Number.isFinite(y) && { x, y }), width, height, show: false, title: "Mindspeck", icon: ICON, backgroundColor: color,
    titleBarStyle: "hidden", ...(!MAC && { titleBarOverlay: { color, symbolColor: symbols, height: 31 } }),
    // On Windows and Linux the spelling help would fetch word lists from the internet. The Mac has its own.
    webPreferences: { autoplayPolicy: "no-user-gesture-required", preload: join(import.meta.dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: MAC, zoomFactor: size() },
  });
  const web = win.webContents;
  sure = false; doing = "";
  fit();
  if (full) win.maximize();
  // It is there at once, in the colour of its page, and fills when the record answers.
  win.show();
  let timer: ReturnType<typeof setTimeout>;
  const moved = () => { clearTimeout(timer); timer = setTimeout(keepPlace, 500); };
  win.on("move", moved).on("resize", moved);
  win.on("close", (e) => {
    if (!quitting && !shutdown && !sure && loses()) { e.preventDefault(); void mayClose().then((yes) => { if (yes) win?.close(); }); return; }
    clearTimeout(timer); keepPlace();
  });
  // Windows is being turned off or signed out. That is not held up, and the place is kept.
  win.on("session-end", () => { shutdown = true; keepPlace(); });
  win.on("closed", () => { win = null; doing = ""; });
  web.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: "deny" }; });
  web.on("will-navigate", (e, url) => { if (!url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
  web.on("dom-ready", () => web.setZoomFactor(size()));
  web.on("did-start-navigation", (n) => { if (n.isMainFrame && !n.isSameDocument) doing = ""; });
  web.on("before-input-event", (e, k) => {
    if (k.type !== "keyDown") return;
    if (!app.isPackaged && k.key === "F12") web.toggleDevTools();
    if (!(MAC ? k.meta : k.control) || k.alt) return;
    const by = { "+": 1, "=": 1, "-": -1, "0": 0 }[k.key];
    if (by !== undefined) { e.preventDefault(); changeSize(by); } else if (k.key.toLowerCase() === "r") { e.preventDefault(); reload(); }
  });
  web.on("context-menu", (_e, p) => {
    const words = !!p.selectionText.trim(), can = p.editFlags;
    if (!p.isEditable && !words) return;
    Menu.buildFromTemplate([
      ...p.dictionarySuggestions.map((w) => ({ label: w, click: () => web.replaceMisspelling(w) })), ...(p.dictionarySuggestions.length ? [{ type: "separator" as const }] : []),
      ...(p.isEditable ? [{ role: "cut" as const, label: tr("Cut"), enabled: can.canCut }] : []), { role: "copy", label: tr("Copy"), enabled: can.canCopy },
      ...(p.isEditable ? [{ role: "paste" as const, label: tr("Paste"), enabled: can.canPaste }, { type: "separator" as const }, { role: "selectAll" as const, label: tr("Select all"), enabled: can.canSelectAll }] : []),
    ]).popup({ window: win! });
  });
  const crashes: number[] = [];
  web.on("render-process-gone", (_e, d) => {
    if (d.reason === "clean-exit" || quitting) return;
    log(`the window's page ended: ${d.reason} ${d.exitCode}`);
    doing = "";
    crashes.push(Date.now());
    // One that ends again and again waits for Ctrl R.
    if (crashes.filter((t) => t > Date.now() - 60_000).length <= 3) setTimeout(() => { if (!web.isDestroyed()) web.reload(); }, 300);
  });
  web.on("unresponsive", () => log("the window does not answer"));
  void win.loadURL(`${ORIGIN}/`);
}
/** Sorting goes on by itself, the other two would be lost. */
function reload() { if (!bringing() && doing !== "film") win?.webContents.reload(); }

/** The strip and what shows before the page follow the colours chosen in the view menu. */
ipcMain.on("tint", (_e, color: string, symbols: string) => {
  if (!win || ![color, symbols].every((c) => hex(c, ""))) return;
  if (!MAC) win.setTitleBarOverlay({ color, symbolColor: symbols, height: Math.round(32 * size()) - 1 });
  win.setBackgroundColor(color);
  if (color !== last.color || symbols !== last.symbols) { Object.assign(last, { color, symbols }); keepPlace(); }
});
ipcMain.handle("text-size", (_e, by: unknown) => { if (by === 1 || by === -1) changeSize(by); return size(); });

/** Without its window it stays by the clock while an assistant or the keys for a thought need it. */
const jot = jotter(`${ORIGIN}/jot.html`, () => ({ color: colors().color, size: size() }));
const quiet = process.argv.includes("--background");
function byTheClock() {
  if (!quiet && (MAC || !jot.state().on)) { tray?.destroy(); tray = null; return; }
  if (!tray) {
    tray = new Tray(MAC ? nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }) : ICON);
    tray.setToolTip("Mindspeck");
    tray.on("click", openWindow);
  }
  tray.setContextMenu(Menu.buildFromTemplate([{ label: tr("Open Mindspeck"), click: openWindow }, ...(jot.state().on ? [{ label: tr("Write a thought"), click: jot.toggle }] : []), { label: tr("Quit"), click: () => app.quit() }]));
}
/** Without this menu, copy, paste and quit have no keys on a Mac. */
function macMenu() {
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "fileMenu" }, { role: "editMenu" }, { label: tr("View"), submenu: [
    { label: tr("Reload"), accelerator: "Cmd+R", click: reload }, { type: "separator" },
    { label: tr("Usual text size"), accelerator: "Cmd+0", click: () => changeSize(0) }, { label: tr("Larger text"), accelerator: "Cmd+Plus", click: () => changeSize(1) }, { label: tr("Smaller text"), accelerator: "Cmd+-", click: () => changeSize(-1) }, { type: "separator" },
    { role: "togglefullscreen" },
  ] }, { role: "windowMenu" }]) : null);
}
ipcMain.handle("anywhere", (_e, on: unknown) => {
  if (typeof on === "boolean") { last.anywhere = on; keepPlace(); jot.set(on); jot.ready(); byTheClock(); }
  return jot.state();
});
ipcMain.on("show-log", () => void shell.openPath(LOG));

/** A film is drawn picture by picture, so it must not stop while another window is in front. */
ipcMain.on("keep-drawing", (_e, on: boolean) => win?.webContents.setBackgroundThrottling(!on));

ipcMain.handle("pick-folder", async () => {
  const r = await dialog.showOpenDialog(win!, { title: tr("Choose a vault or a folder of notes"), properties: ["openDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});

// ---- updates ----

/** Where new versions are put. A line in updates.txt, next to the record, points this copy somewhere else. */
const FEED = "https://github.com/goonsn/mindspeck/releases/latest/download";
const UPDATING = join(HOME, "app", "updating.json");
let update: UpdateState = { version: app.getVersion(), now: "none" }, checkedAt = 0;
/** What was downloaded and waits to be put in place, and the way to stop a download. */
let ready: { file: string; l: Latest } | null = null, stopper: AbortController | null = null;
const tell = (u: Partial<UpdateState>) => {
  if (u.now && u.now !== update.now) log(`update: ${u.now} ${u.to ?? update.to ?? ""}`);
  update = { version: update.version, now: update.now, to: update.to, news: update.news, ...u }; win?.webContents.send("update", update);
};
const taken = () => update.now === "fetching" || update.now === "starting";
function feed() {
  try { const p = readFileSync(join(HOME, "updates.txt"), "utf8").trim(); if (isPlace(p)) return p; } catch { /* the usual place */ }
  return FEED;
}
/** Asked for by hand, it also says when there is nothing new. */
async function check(asked: boolean) {
  const place = feed();
  if (taken() || update.now === "checking" || (!asked && ready)) return;
  if (!asked && Date.now() - checkedAt < (place.startsWith("https:") ? 1_800_000 : 60_000)) return;
  checkedAt = Date.now();
  if (asked) tell({ now: "checking" });
  const waits = () => { if (ready) tell({ now: "ready", to: ready.l.version, news: ready.l.news }); return !!ready; };
  try {
    const l = await latest(place);
    // Update was pressed meanwhile.
    if (taken()) return;
    if (l && newer(l.version, ready?.l.version ?? update.version)) { if (asked || update.now !== "failed") tell({ now: "found", to: l.version, news: l.news }); }
    else if (asked && !waits()) tell({ now: "newest", to: undefined, news: undefined });
  } catch (e) {
    log(`looking for updates failed: ${trace(e)}`);
    if (asked && !taken() && !waits()) tell({ now: "failed", to: undefined, why: tr("Could not look for updates. Check your internet and try again.") });
  }
}
/** Brings the newest version over. It is put in place on a press, or when Mindspeck is closed. */
async function fetchUpdate() {
  if (!app.isPackaged || taken()) return;
  const { signal } = (stopper = new AbortController()); let at = -1;
  tell({ now: "fetching", part: 0 });
  try {
    if (MAC) placeOf(process.execPath);
    // The list may have changed since it was last read.
    const place = feed(), l = await latest(place);
    if (signal.aborted) throw signal.reason;
    if (!l || !newer(l.version, update.version)) { tell({ now: "newest", to: undefined, news: undefined }); return; }
    tell({ now: "fetching", to: l.version, news: l.news, part: 0 });
    const file = await bring(place, l, (part) => { const p = Math.floor(part * 100); if (p !== at) { at = p; tell({ now: "fetching", part }); } }, signal);
    ready = { file, l };
    tell({ now: "ready" });
  } catch (e) {
    if (signal.aborted) { tell(update.to ? { now: "found" } : { now: "none" }); return; }
    log(`update failed: ${trace(e)}`);
    tell({ now: "failed", why: plain(e) });
  }
}
/** The setup closes what is left of this copy and replaces it. Notes are kept elsewhere and stay as they are. */
async function putInPlace({ file, l }: { file: string; l: Latest }, reopen: boolean) {
  await same(file, l);
  writeFileSync(UPDATING, JSON.stringify({ to: l.version }));
  if (MAC) return swapIn(file, process.execPath, "Mindspeck", reopen);
  const run = spawn(file, ["--updated", "/S", ...(reopen ? ["--force-run"] : [])], { detached: true, stdio: "ignore" });
  await new Promise<void>((ok, no) => run.once("spawn", ok).once("error", no));
  run.unref();
}

let reopen = false, ending = false, shutdown = false;
/** The last things before Mindspeck closes. False when it stays open after all. */
async function finish() {
  if (!(await mayClose())) return false;
  // On a Mac the programs an answer comes from would go on by themselves.
  if (doing) await Promise.race([Promise.allSettled([call("/api/chat/stop", {}), call("/api/arrange/stop", {})]), new Promise((r) => setTimeout(r, 1000))]);
  if (!ready) return true;
  const now = ready;
  if (reopen) tell({ now: "starting" });
  try { await putInPlace(now, reopen); } catch (e) {
    log(`update failed: ${trace(e)}`);
    // With the window gone, the next start says so.
    if (!reopen) return true;
    ready = null; rmSync(UPDATING, { force: true });
    tell({ now: "failed", to: now.l.version, why: plain(e) });
    return false;
  }
  return true;
}
/** Says once how the last update went. */
function afterUpdate() {
  if (ready || taken()) return;
  try {
    const { to } = JSON.parse(readFileSync(UPDATING, "utf8")), age = Date.now() - statSync(UPDATING).mtimeMs;
    // Opened again at once, this may be the old copy, with the setup still at work. If it is, this copy is closed before the time is up.
    if (to !== update.version && age < 60_000) { setTimeout(afterUpdate, 61_000 - Math.max(0, age)); return; }
    rmSync(UPDATING, { force: true });
    tell(to === update.version ? { now: "updated" } : { now: "failed", to: String(to).slice(0, 20), why: tr("Version {0} did not install. You can try again.", String(to).slice(0, 20)) });
  } catch { /* there was no update */ }
}
ipcMain.handle("update", () => update);
ipcMain.on("update-check", () => void check(true));
ipcMain.on("update-install", () => { if (ready && update.now === "ready") { reopen = true; app.quit(); } else void fetchUpdate(); });
ipcMain.on("update-stop", () => { if (update.now === "fetching") stopper?.abort(); });

process.on("uncaughtExceptionMonitor", (e) => log(`error: ${trace(e)}`));

// The uninstaller asks for this, without a window.
if (process.argv.includes("--unlink")) void unlink().catch(() => {}).finally(() => app.exit());
else if (!moved) {
  void app.whenReady().then(() => { dialog.showErrorBox(tr("Close Brainbow first"), tr("Mindspeck is the new name of Brainbow, and it brings your chats along. Close Brainbow, then open Mindspeck again.")); app.quit(); });
} else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_e, argv) => { if (!argv.includes("--background")) void app.whenReady().then(openWindow); });
  // On a Mac an app stays in the Dock when its window is closed, and a click there opens it again.
  // With an icon by the clock it is still there for the assistants.
  app.on("window-all-closed", () => { if (!MAC && !tray) app.quit(); });
  app.on("activate", () => { if (app.isReady()) openWindow(); });
  app.on("before-quit", (e) => {
    if (quitting) return;
    // A computer that is being turned off is not held up.
    if (shutdown || (!ready && !doing && !loses())) { quitting = true; return; }
    e.preventDefault();
    if (ending) return;
    ending = true;
    void finish().then((yes) => { ending = false; if (yes) { quitting = true; app.quit(); } else reopen = sure = false; });
  });
  app.on("will-quit", () => log("closed"));
  app.on("child-process-gone", (_e, d) => { if (!quitting && d.reason !== "clean-exit") log(`${d.name || d.serviceName || d.type} ended: ${d.reason} ${d.exitCode}`); });
  void app.whenReady().then(async () => {
    macMenu();
    log(`start${process.argv.includes("--background") ? ", without a window" : ""} on ${process.platform} ${process.getSystemVersion()}`);
    protocol.handle("dotmind", relay);
    powerMonitor.on("shutdown", () => { shutdown = true; });
    powerMonitor.on("resume", () => void check(false));
    // The window only ever saves a video, a picture or all your notes, and you choose where.
    session.defaultSession.on("will-download", (_e, item) => {
      const name = item.getFilename(), notes = name.endsWith(".mindspeck"), png = name.endsWith(".png");
      item.setSaveDialogOptions({ title: notes ? tr("Save all your notes") : png ? tr("Save your picture") : tr("Save your video"), defaultPath: join(saveIn(notes ? "downloads" : png ? "pictures" : "videos", (n) => app.getPath(n)), name), ...(png && { filters: [{ name: tr("Picture"), extensions: ["png"] }] }), ...(notes && { filters: [{ name: "Mindspeck", extensions: ["mindspeck"] }] }) });
      // From its folder it is one drag to wherever it should go.
      if (notes) item.once("done", (_d, how) => { if (how === "completed") shell.showItemInFolder(item.getSavePath()); });
    });
    // An assistant can start Mindspeck without a window. The tray icon shows that it is running.
    if (quiet) app.dock?.hide();
    if (last.anywhere) jot.set(true);
    byTheClock();
    afterUpdate();
    if (!quiet) openWindow();
    await startRecord();
    if (quitting) return;
    jot.ready();
    // The setup that opened this copy needs a moment to finish.
    setTimeout(() => { if (!ready && !taken()) void sweep().catch(() => {}); }, 30_000);
    void check(false); setInterval(() => void check(false), 3_600_000);
    app.on("browser-window-focus", () => void check(false));
  });
}

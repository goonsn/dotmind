// Opens a freshly built Mac app on an empty record and sees whether its window and its record answer. Takes a picture of it too.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";

const app = process.argv[2], home = mkdtempSync("/tmp/dm-"), nap = (ms) => new Promise((r) => setTimeout(r, ms));
execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
const run = spawn(join(app, "Contents/MacOS/Mindspeck"), ["--remote-debugging-port=9333", "--mute-audio"], { env: { ...process.env, DOTMIND_HOME: home }, stdio: "inherit" });
const ask = () => new Promise((ok) => request({ socketPath: join(home, "dotmind.sock"), path: "/api/state", headers: { host: "localhost", "x-dotmind": "1" } }, (r) => { r.resume(); ok(r.statusCode); }).on("error", () => ok(0)).end());
let record = 0, page; for (let i = 0; i < 60 && !(record === 200 && page); i++) {
  await nap(1000); record = await ask();
  page = await fetch("http://127.0.0.1:9333/json").then((r) => r.json()).then((l) => l.find((p) => p.type === "page" && p.url.startsWith("dotmind://")), () => null);
}
if (record !== 200 || !page) { console.error("It did not open.", { record, page }); run.kill(); process.exit(1); }
await nap(6000);
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
const send = (id, method, params = {}) => new Promise((ok) => { ws.addEventListener("message", (m) => { const j = JSON.parse(m.data); if (j.id === id) ok(j.result); }); ws.send(JSON.stringify({ id, method, params })); });
const text = (await send(1, "Runtime.evaluate", { expression: "document.body.innerText.slice(0, 300)", returnByValue: true })).result.value;
writeFileSync(`release/${process.argv[3] ?? "window.png"}`, Buffer.from((await send(2, "Page.captureScreenshot")).data, "base64"));
// Then the brain itself, with the sample notes in it.
const press = (id, words) => send(id, "Runtime.evaluate", { expression: `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(words)})?.click()` });
await press(3, "Skip"); await nap(1500); await press(4, "Look around a sample"); await nap(15000);
writeFileSync(`release/${(process.argv[3] ?? "window.png").replace(".png", "-brain.png")}`, Buffer.from((await send(5, "Page.captureScreenshot")).data, "base64"));
console.log(text); run.kill(); process.exit(text?.trim() ? 0 : 1);

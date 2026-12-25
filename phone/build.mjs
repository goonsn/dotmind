/** Puts the window, the record and the wasm together in phone/www, ready to go into the app. */
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { build as buildWindow } from "vite";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, ".."), out = join(here, "www");
await buildWindow({ root: join(root, "web"), logLevel: "warn" }); // always a fresh one, never what an earlier build left
rmSync(out, { recursive: true, force: true });
cpSync(join(root, "web", "dist"), out, { recursive: true });
rmSync(join(out, "app.webmanifest"), { force: true });
cpSync(join(root, "node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm"), join(out, "sqlite3.wasm"));

const node = join(here, "shims/node.ts"), sqlite = join(here, "shims/sqlite.ts");
const shared = { bundle: true, minify: true, target: "chrome108", legalComments: "none", define: { "process.env": "{}", "process.platform": '"android"' } };
await build({
  ...shared, entryPoints: [join(here, "worker.ts")], outfile: join(out, "worker.js"), format: "esm",
  plugins: [{ name: "stand-ins", setup(b) { b.onResolve({ filter: /^node:/ }, (a) => ({ path: a.path === "node:sqlite" ? sqlite : node })); } }],
});
await build({ ...shared, entryPoints: [join(here, "shell.ts")], outfile: join(out, "shell.js"), format: "iife" });

const rules = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'";
const page = readFileSync(join(out, "index.html"), "utf8")
  .replace(/<link rel="manifest"[^>]*>\s*/, "")
  .replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />\n    <script src="/shell.js"></script>`);
if (!page.includes("/shell.js")) throw new Error("The page has changed, so the phone's part did not go in.");
writeFileSync(join(out, "index.html"), page);
console.log("phone/www is ready");

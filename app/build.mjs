// Bundles the desktop shell, the record and the assistant bridge into out/.
import { copyFileSync, mkdirSync } from "node:fs";
import { build } from "esbuild";

mkdirSync("out", { recursive: true });
await build({
  entryPoints: { main: "app/main.ts", server: "server/main.ts", mcp: "server/mcp.ts" },
  outdir: "out", bundle: true, platform: "node", format: "esm", target: "node24", external: ["electron"], logLevel: "warning",
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
});
copyFileSync("app/preload.cjs", "out/preload.cjs");
copyFileSync("app/icon.png", "out/icon.png");
copyFileSync("app/icon.ico", "out/icon.ico");

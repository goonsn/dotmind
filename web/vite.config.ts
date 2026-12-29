import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: { port: 5747, proxy: { "/api": "http://127.0.0.1:4748" } },
  worker: { format: "es" },
  // The second page is the box that opens over other programs.
  build: { rollupOptions: { input: ["index.html", "jot.html"].map((f) => fileURLToPath(new URL(f, import.meta.url))) }, chunkSizeWarningLimit: 900 },
});

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: { port: 5747, proxy: { "/api": "http://127.0.0.1:4748" } },
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 900 },
});

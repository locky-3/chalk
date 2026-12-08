import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The MCP server serves dist/ and proxies nothing; in dev, point /ws at a running server.
const serverPort = process.env.CHALK_PORT ?? "4747";

export default defineConfig({
  plugins: [react()],
  base: "./",
  server: {
    port: 5173,
    fs: { allow: ["../.."] },
    proxy: { "/ws": { target: `ws://127.0.0.1:${serverPort}`, ws: true }, "/api": `http://127.0.0.1:${serverPort}` },
  },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: true },
  test: { environment: "node" },
});

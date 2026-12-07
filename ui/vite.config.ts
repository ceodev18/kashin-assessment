import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve("ui"),
  plugins: [react()],
  resolve: {
    alias: { "@money": resolve("src/domain/money.ts") },
  },
  build: { outDir: "dist", emptyOutDir: true },
});

/// <reference types="vitest/config" />
import {fileURLToPath} from "node:url";
import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins:[react(),tailwindcss()],
  resolve:{alias:{"@":fileURLToPath(new URL("./src",import.meta.url))}},
  // only scan the real app: archive/*.html are old prototypes that import packages we don't install
  optimizeDeps:{entries:["index.html","daily/index.html"]},
  // daily/index.html is the /daily share link: the same app with the Daily's own link preview
  build:{rollupOptions:{input:{main:"index.html",daily:"daily/index.html"}}},
  test:{include:["tests/**/*.test.{ts,tsx}"],testTimeout:30000,setupFiles:["tests/setup.ts"]},
});

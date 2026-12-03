import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "knowingre-pwa-version",
      apply: "build",
      writeBundle: {
        order: "post",
        handler({ dir }) {
          const out = resolve(dir ?? "dist");
          const icons = [
            "apple-touch-icon.png",
            "icon-192.png",
            "icon-512.png",
            "icon-maskable-512.png",
          ];
          const worker = readFileSync(
            resolve(import.meta.dirname, "public/sw.js"),
            "utf8",
          );
          const files = [
            ".vite/manifest.json",
            "index.html",
            "login.html",
            "manifest.webmanifest",
            ...icons.map((icon) => `icons/${icon}`),
          ];
          const hash = createHash("sha256").update(worker);
          for (const name of files)
            hash.update(readFileSync(resolve(out, name)));
          const version = hash.digest("hex").slice(0, 16);
          writeFileSync(
            resolve(out, "sw.js"),
            worker.replace("__KNOWINGRE_BUILD__", version),
          );
        },
      },
    },
  ],
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:3000" } },
  build: {
    manifest: true,
    minify: true,
    cssMinify: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      // Separate HTML entries keep the login stylesheet out of the app bundle.
      input: {
        app: resolve(import.meta.dirname, "index.html"),
        login: resolve(import.meta.dirname, "login.html"),
      },
    },
  },
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  startServerTests,
  stopServerTests,
  handle,
  token,
} from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("static assets", () => {
  test("ships a script-disabled message on both pages and keeps app styles off login", async () => {
    async function loadPage(path: string) {
      const html = await (
        await handle(new Request(`http://localhost${path}`))
      ).text();
      expect(html).toMatch(
        /<noscript>[\s\S]*请启用 JavaScript[\s\S]*<\/noscript>/,
      );
      const styles = [
        ...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g),
      ].map(([, href]) => href);
      return Promise.all(
        styles.map(async (href) => {
          const response = await handle(new Request(`http://localhost${href}`));
          expect(response.status).toBe(200);
          return response.text();
        }),
      );
    }
    const [app, login] = await Promise.all([
      loadPage("/"),
      loadPage("/login.html"),
    ]);
    expect(app.join("")).toContain(".recipe-grid");
    expect(login.join("")).toContain(".login-card");
    expect(login.join("")).not.toContain(".recipe-grid");
    expect(login.join("")).not.toContain(".react-dialog");
  });

  test("publishes installation files and keeps the login alias isolated", async () => {
    const get = (path: string, headers?: HeadersInit) =>
      handle(new Request("http://localhost" + path, { headers }));
    const manifestResponse = await get("/manifest.webmanifest");
    expect(manifestResponse.status).toBe(200);
    expect(manifestResponse.headers.get("Content-Type")).toBe(
      "application/manifest+json; charset=utf-8",
    );
    expect(manifestResponse.headers.get("Cache-Control")).toBe("no-cache");
    const manifest = (await manifestResponse.json()) as any;
    expect(manifest).toMatchObject({
      name: "知食分子 KnowIngre",
      short_name: "知食分子",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#f7f8f5",
      theme_color: "#f7f8f5",
    });
    expect(manifest.icons).toEqual([
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ]);

    const workerResponse = await get("/sw.js");
    expect(workerResponse.status).toBe(200);
    expect(workerResponse.headers.get("Content-Type")).toBe(
      "application/javascript; charset=utf-8",
    );
    expect(workerResponse.headers.get("Cache-Control")).toBe("no-cache");
    const worker = await workerResponse.text();
    expect(worker).toMatch(/cachePrefix \+ "[a-f0-9]{16}"/);
    for (const encoding of ["gzip", "br"]) {
      const compressed = await get("/sw.js", { "Accept-Encoding": encoding });
      expect(compressed.headers.get("Content-Encoding")).toBe(encoding);
      expect(compressed.headers.get("Vary")).toBe("Accept-Encoding");
    }
    for (const [name, width] of [
      ["icon-192.png", 192],
      ["icon-512.png", 512],
      ["icon-maskable-512.png", 512],
      ["apple-touch-icon.png", 180],
    ] as const) {
      const response = await get("/icons/" + name, {
        "Accept-Encoding": "br, gzip",
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("image/png");
      expect(response.headers.get("Cache-Control")).toMatch(
        /public, max-age=\d+/,
      );
      expect(response.headers.has("Content-Encoding")).toBe(false);
      const png = Buffer.from(await response.arrayBuffer());
      expect(png.subarray(0, 8)).toEqual(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );
      expect(png.readUInt32BE(16)).toBe(width);
      expect(png.readUInt32BE(20)).toBe(width);
    }
    for (const path of ["/", "/login", "/login.html"]) {
      const response = await get(path);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
      expect(html).toContain('href="/icons/apple-touch-icon.png"');
      expect(html).toContain("viewport-fit=cover");
      if (path.startsWith("/login")) expect(html).not.toContain("/assets/app-");
    }
    expect(
      (await get("/api/auth/registration-status")).headers.get("Cache-Control"),
    ).toBe("no-store");
    expect((await get("/api/bootstrap")).headers.get("Cache-Control")).toBe(
      "no-store",
    );
  });

  test("serves frontend modules while keeping database and backend files private", async () => {
    const manifest = JSON.parse(
      readFileSync(
        new URL("../../dist/.vite/manifest.json", import.meta.url),
        "utf8",
      ),
    );
    const assets = [
      ...new Set(
        Object.values(manifest).flatMap((entry: any) => [
          entry.file,
          ...(entry.css || []),
        ]),
      ),
    ];
    for (const path of [
      "/",
      "/login.html",
      ...assets.map((file) => "/" + file),
    ]) {
      const response = await handle(new Request(`http://localhost${path}`));
      expect(response.status).toBe(200);
      if (path.endsWith(".js"))
        expect(response.headers.get("Content-Type")).toContain(
          "application/javascript",
        );
      if (path.endsWith(".css"))
        expect(response.headers.get("Content-Type")).toContain("text/css");
      expect((await response.text()).length).toBeGreaterThan(0);
      expect(response.headers.get("Cache-Control")).toBe(
        path.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-store",
      );
    }
    for (const path of [
      "/data.db",
      "/data.db-wal",
      "/backend/database.ts",
      "/backend/data/recipe-kb.json",
      "/backups/backup.db",
      "/frontend/App.tsx",
      "/dist/.vite/manifest.json",
      "/assets/data.db",
      "/assets/not-in-manifest.js",
      "/app.js",
    ]) {
      const response = await handle(new Request(`http://localhost${path}`));
      expect(response.status).toBe(401);
      const authenticated = await handle(
        new Request(`http://localhost${path}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(authenticated.status).toBe(404);
    }
  });
});

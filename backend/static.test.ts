import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import { createStaticServer } from "./static";

test("negotiates static encodings, caches payloads, and invalidates through the build manifest", async () => {
  const root = mkdtempSync(join(tmpdir(), "knowingre-static-"));
  try {
    mkdirSync(join(root, ".vite"));
    mkdirSync(join(root, "assets"));
    const manifest = join(root, ".vite", "manifest.json");
    const original = "<main>" + "原始页面".repeat(200) + "</main>";
    const updated = "<main>" + "新版页面".repeat(200) + "</main>";
    const script = `console.log("${"old".repeat(500)}");`;
    const first = JSON.stringify({
      app: {
        file: "assets/app-old.js",
        assets: ["assets/tiny.svg", "assets/dish.webp"],
      },
    });
    writeFileSync(manifest, first);
    writeFileSync(join(root, "index.html"), original);
    writeFileSync(join(root, "assets/app-old.js"), script);
    writeFileSync(join(root, "assets/tiny.svg"), "<svg/>");
    writeFileSync(join(root, "assets/dish.webp"), Buffer.alloc(2500));
    const serve = createStaticServer(pathToFileURL(root + "/"));

    const br = serve("/assets/app-old.js", "gzip, br")!;
    expect(br.headers.get("Content-Encoding")).toBe("br");
    expect(br.headers.get("Vary")).toBe("Accept-Encoding");
    expect(brotliDecompressSync(await br.bytes()).toString()).toBe(script);
    const gzip = serve("/index.html", "gzip;q=1, br;q=0.5")!;
    expect(gzip.headers.get("Content-Encoding")).toBe("gzip");
    expect(new TextDecoder().decode(Bun.gunzipSync(await gzip.bytes()))).toBe(
      original,
    );
    expect(
      serve("/index.html", "*;q=1, gzip;q=0, br;q=0")!.headers.has(
        "Content-Encoding",
      ),
    ).toBe(false);
    expect(
      serve("/assets/tiny.svg", "br")!.headers.has("Content-Encoding"),
    ).toBe(false);
    expect(
      serve("/assets/dish.webp", "br,gzip")!.headers.has("Content-Encoding"),
    ).toBe(false);

    writeFileSync(join(root, "index.html"), updated);
    writeFileSync(
      join(root, "assets/app-old.js"),
      "changed before the build manifest",
    );
    expect(await serve("/", "identity")!.text()).toBe(original);
    const reused = serve("/assets/app-old.js", "br")!;
    expect(brotliDecompressSync(await reused.bytes()).toString()).toBe(script);

    writeFileSync(join(root, "assets/app-new.js"), "new build");
    writeFileSync(
      manifest,
      JSON.stringify({ app: { file: "assets/app-new.js" } }),
    );
    expect(await serve("/")!.text()).toBe(updated);
    expect(serve("/assets/app-old.js", "br")).toBeNull();
    expect(await serve("/assets/app-new.js")!.text()).toBe("new build");

    writeFileSync(join(root, "index.html"), original);
    const next = new Date(Date.now() + 5000);
    utimesSync(manifest, next, next);
    expect(await serve("/")!.text()).toBe(original);
    rmSync(manifest);
    expect(serve("/assets/app-new.js")).toBeNull();
    expect(serve("/backend/data/recipe-kb.json")).toBeNull();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

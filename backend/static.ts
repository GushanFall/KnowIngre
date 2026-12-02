import { readFileSync, statSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";
import { compressionMinimum, preferredEncoding, corsHeaders } from "./http";

const types: Record<string, string> = {
  js: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  webmanifest: "application/manifest+json; charset=utf-8",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  woff2: "font/woff2",
};

const pwaIcons = new Set([
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
]);

interface StaticFile {
  raw: Uint8Array<ArrayBuffer>;
  br?: Uint8Array<ArrayBuffer>;
  gzip?: Uint8Array<ArrayBuffer>;
}

export function createStaticServer(output: URL) {
  const manifestPath = new URL(".vite/manifest.json", output);
  let manifestVersion = "";
  let allowed = new Set<string>();
  const files = new Map<string, StaticFile>();

  function refreshManifest() {
    let version: string;
    try {
      const { mtimeMs, size } = statSync(manifestPath);
      version = `${mtimeMs}:${size}`;
    } catch {
      manifestVersion = "";
      files.clear();
      allowed.clear();
      return false;
    }
    if (version === manifestVersion) return true;
    files.clear();
    allowed = new Set();
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<
        string,
        { file: string; css?: string[]; assets?: string[] }
      >;
      for (const entry of Object.values(manifest))
        for (const file of [
          entry.file,
          ...(entry.css ?? []),
          ...(entry.assets ?? []),
        ]) {
          if (
            /^assets\/[A-Za-z0-9_./-]+\.(js|css|svg|png|webp|jpe?g|woff2)$/.test(
              file,
            ) &&
            !file.includes("..")
          )
            allowed.add(file);
        }
      manifestVersion = version;
      return true;
    } catch {
      // The next request can retry if a build is still writing its manifest.
      manifestVersion = "";
      allowed.clear();
      return false;
    }
  }

  return function serveStatic(
    pathname: string,
    acceptEncoding: string | null = null,
  ): Response | null {
    const html =
      pathname === "/" || pathname === "/index.html"
        ? "index.html"
        : pathname === "/login" || pathname === "/login.html"
          ? "login.html"
          : null;
    const revalidate =
      pathname === "/sw.js" || pathname === "/manifest.webmanifest";
    const icon = pwaIcons.has(pathname);
    if (!html && !revalidate && !icon && !pathname.startsWith("/assets/"))
      return null;
    const ready = refreshManifest();
    const path = html ?? pathname.slice(1);
    if (!html && !revalidate && !icon && !allowed.has(path)) return null;
    const extension = path.split(".").at(-1)!;
    const headers = new Headers({
      "Content-Type": html ? "text/html; charset=utf-8" : types[extension],
      "Cache-Control": html
        ? "no-store"
        : revalidate
          ? "no-cache"
          : icon
            ? "public, max-age=604800"
            : "public, max-age=31536000, immutable",
      Vary: "Accept-Encoding",
      ...corsHeaders(),
    });

    try {
      let file = files.get(path);
      if (!file) {
        file = { raw: readFileSync(new URL(path, output)) };
        if (ready) files.set(path, file);
      }
      const compressible =
        file.raw.byteLength >= compressionMinimum &&
        /^(?:html|js|css|svg|webmanifest)$/.test(extension);
      const encoding = compressible
        ? preferredEncoding(acceptEncoding, ["br", "gzip"])
        : null;
      if (encoding === "br") {
        file.br ??= brotliCompressSync(file.raw, {
          params: { [constants.BROTLI_PARAM_QUALITY]: 6 },
        });
      } else if (encoding === "gzip") {
        file.gzip ??= Bun.gzipSync(file.raw);
      }
      if (encoding) headers.set("Content-Encoding", encoding);
      return new Response(encoding ? file[encoding] : file.raw, { headers });
    } catch {
      if (!html) return null;
      return new Response(
        "前端尚未构建。请先执行 bun install 和 bun run build，再启动服务。",
        {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            ...corsHeaders(),
          },
        },
      );
    }
  };
}

export const serveStatic = createStaticServer(
  new URL("../dist/", import.meta.url),
);

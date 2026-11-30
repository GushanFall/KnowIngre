import { existsSync, readFileSync, statSync } from "node:fs";
import { corsHeaders } from "./http";

const output = new URL("../dist/", import.meta.url);
const manifestPath = new URL(".vite/manifest.json", output);
let manifestTime = -1;
let assets = new Set<string>();
const types: Record<string, string> = {
  js: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  jpg: "image/jpeg",
  woff2: "font/woff2",
};
function allowedAssets() {
  if (!existsSync(manifestPath)) return assets;
  const modified = statSync(manifestPath).mtimeMs;
  if (modified === manifestTime) return assets;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<
    string,
    { file: string; css?: string[]; assets?: string[] }
  >;
  const next = new Set<string>();
  for (const entry of Object.values(manifest))
    for (const file of [
      entry.file,
      ...(entry.css || []),
      ...(entry.assets || []),
    ]) {
      if (
        /^assets\/[A-Za-z0-9_./-]+\.(js|css|svg|png|webp|jpg|woff2)$/.test(
          file,
        ) &&
        !file.includes("..")
      )
        next.add("/" + file);
    }
  assets = next;
  manifestTime = modified;
  return assets;
}
export function serveStatic(pathname: string): Response | null {
  const html =
    pathname === "/" || pathname === "/index.html"
      ? "index.html"
      : pathname === "/login.html"
        ? "login.html"
        : null;
  if (html) {
    const file = new URL(html, output);
    if (!existsSync(file))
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
    return new Response(readFileSync(file), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        ...corsHeaders(),
      },
    });
  }
  if (!pathname.startsWith("/assets/") || !allowedAssets().has(pathname))
    return null;
  const extension = pathname.split(".").at(-1)!;
  try {
    return new Response(readFileSync(new URL(pathname.slice(1), output)), {
      headers: {
        "Content-Type": types[extension],
        "Cache-Control": "public, max-age=31536000, immutable",
        ...corsHeaders(),
      },
    });
  } catch {
    return null;
  }
}

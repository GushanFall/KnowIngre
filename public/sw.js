const cachePrefix = "knowingre-static-";
const cacheName = cachePrefix + "__KNOWINGRE_BUILD__";
const icons = new Set([
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
]);
const hashedAsset =
  /^\/assets\/[\w/-]+-[\w-]{8,}\.(?:js|css|svg|png|webp|jpe?g|woff2)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const { pathname } = url;

  // Bypass both Cache Storage and any HTTP cache left by older releases.
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(offlinePage));
    return;
  }
  if (
    !request.headers.has("Authorization") &&
    (icons.has(pathname) || hashedAsset.test(pathname))
  ) {
    event.respondWith(staticAsset(request, icons.has(pathname)));
  }
});

async function staticAsset(request, isIcon) {
  const cache = await caches.open(cacheName).catch(() => null);
  const cached = await cache?.match(request).catch(() => null);
  if (cached) return cached;
  const response = await fetch(
    request,
    isIcon ? { cache: "reload" } : undefined,
  );
  const type = response.headers.get("Content-Type") ?? "";
  if (
    cache &&
    response.ok &&
    response.status === 200 &&
    !response.redirected &&
    (isIcon
      ? type.startsWith("image/png")
      : type && !type.startsWith("text/html"))
  ) {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

function offlinePage() {
  return new Response(
    `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f7f8f5">
<title>暂时离线 · 知食分子</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:max(24px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left));background:#f7f8f5;color:#1e332a;font:16px/1.6 system-ui,sans-serif}
main{max-width:28rem;width:100%;padding:2rem;border:1px solid #dce5dd;border-radius:16px;background:#fff}
h1{font-size:1.35rem;line-height:1.4}
p{color:#4e655b}
strong{color:#2e6a4f}
a{display:inline-grid;place-items:center;min-height:44px;padding:0 16px;border-radius:9px;background:#2e6a4f;color:#fff;text-decoration:none}
a:focus-visible{outline:2px solid #23523d;outline-offset:3px}
</style>
<main><strong>知食分子</strong><h1>暂时连不上厨房</h1><p>检查网络连接后再试，就能继续查看菜谱、库存和今日菜单。</p><a href="">重试</a></main>
</html>`,
    {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

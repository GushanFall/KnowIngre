import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const origin = "https://kitchen.test";
type FetchEvent = {
  request: Request;
  respondWith(response: Promise<Response>): void;
};
type LifeCycleEvent = { waitUntil(done: Promise<unknown>): void };

function worker() {
  const listeners = new Map<
    string,
    (event: FetchEvent | LifeCycleEvent) => void
  >();
  const stored = new Map<string, Response>();
  const deleted: string[] = [];
  const network: Array<{
    path: string;
    cache: RequestCache;
    credentials?: RequestCredentials;
    args: number;
  }> = [];
  let cacheOpens = 0;
  let offline = false;
  let skipped = false;
  let claimed = false;
  const constructorOptions = new WeakMap<Request, RequestInit>();
  class WorkerRequest extends Request {
    constructor(url: string, options: RequestInit) {
      super(url, options);
      constructorOptions.set(this, options);
    }
  }
  runInNewContext(
    readFileSync(new URL("../dist/sw.js", import.meta.url), "utf8"),
    {
      URL,
      Request: WorkerRequest,
      Response,
      self: {
        location: { origin },
        addEventListener: (
          name: string,
          handler: (event: FetchEvent | LifeCycleEvent) => void,
        ) => listeners.set(name, handler),
        skipWaiting: async () => {
          skipped = true;
        },
        clients: {
          claim: async () => {
            claimed = true;
          },
        },
      },
      caches: {
        open: async () => {
          cacheOpens++;
          return {
            match: (request: Request) =>
              Promise.resolve(stored.get(request.url)?.clone()),
            put: async (request: Request, response: Response) => {
              stored.set(request.url, response);
            },
          };
        },
        keys: async () => ["knowingre-static-retired", "unrelated-app"],
        delete: async (name: string) => {
          deleted.push(name);
        },
      },
      fetch: async (...args: [Request, RequestInit?]) => {
        const [request] = args;
        network.push({
          path: new URL(request.url).pathname,
          cache: request.cache,
          credentials: constructorOptions.get(request)?.credentials,
          args: args.length,
        });
        if (
          request.mode === "navigate" &&
          request.redirect === "manual" &&
          args.length > 1
        )
          throw new TypeError(
            "Chromium rejects RequestInit on a manual navigation",
          );
        if (offline) throw new TypeError("offline");
        return new Response("network", {
          headers: {
            "Content-Type": request.url.endsWith(".png")
              ? "image/png"
              : "application/javascript",
          },
        });
      },
    },
  );
  return {
    stored,
    network,
    deleted,
    stats: () => ({ cacheOpens, skipped, claimed }),
    goOffline: () => {
      offline = true;
    },
    dispatch(
      url: string,
      options: { method?: string; navigate?: boolean; auth?: boolean } = {},
    ) {
      const request = new Request(new URL(url, origin), {
        method: options.method,
        headers: options.auth ? { Authorization: "Bearer fixture" } : undefined,
      });
      if (options.navigate) {
        Object.defineProperty(request, "mode", { value: "navigate" });
        Object.defineProperty(request, "redirect", { value: "manual" });
      }
      let response: Promise<Response> | undefined;
      listeners.get("fetch")?.({
        request,
        respondWith: (value) => {
          response = value;
        },
      });
      return response;
    },
    lifecycle(name: "install" | "activate") {
      let done: Promise<unknown> | undefined;
      listeners.get(name)?.({
        waitUntil: (value) => {
          done = value;
        },
      });
      return done;
    },
  };
}

test("worker does not intercept API traffic, including navigation, streaming and multipart targets", () => {
  const sw = worker();
  sw.stored.set(origin + "/api/bootstrap", new Response("stale"));
  for (const [path, method] of [
    ["/api", "GET"],
    ["/api/bootstrap", "GET"],
    ["/api/recipe-images/abc", "GET"],
    ["/api/recipe-images", "POST"],
    ["/api/ai/kitchen-assistant", "POST"],
    ["/api/auth/login", "POST"],
  ]) {
    expect(sw.dispatch(path, { method, auth: true })).toBeUndefined();
  }
  sw.goOffline();
  expect(sw.dispatch("/api/bootstrap", { navigate: true })).toBeUndefined();
  expect(sw.network).toEqual([]);
  expect(sw.stats().cacheOpens).toBe(0);
});

test("manual navigations reuse the original request without RequestInit, even after repeated reloads", async () => {
  const sw = worker();
  for (const path of ["/", "/login", "/", "/login?invite=TEST"]) {
    expect(await (await sw.dispatch(path, { navigate: true }))?.text()).toBe(
      "network",
    );
    expect(sw.network.at(-1)).toMatchObject({
      path: new URL(path, origin).pathname,
      args: 1,
      cache: "default",
    });
  }
  expect(sw.stored.size).toBe(0);
});

test("only public hashed assets and icons are cached, and navigation falls back to retry", async () => {
  const sw = worker();
  await sw.lifecycle("install");
  await sw.lifecycle("activate");
  expect(sw.stats()).toMatchObject({ skipped: true, claimed: true });
  expect(sw.deleted).toEqual(["knowingre-static-retired"]);
  for (const ignored of [
    "/assets/unversioned.js",
    "/icons/unknown.png",
    "/manifest.webmanifest",
    "https://elsewhere.test/assets/app-abcdefgh.js",
  ]) {
    expect(sw.dispatch(ignored)).toBeUndefined();
  }
  expect(
    sw.dispatch("/assets/app-abcdefgh.js", { auth: true }),
  ).toBeUndefined();
  expect(await (await sw.dispatch("/assets/app-abcdefgh.js"))?.text()).toBe(
    "network",
  );
  expect(await (await sw.dispatch("/icons/icon-192.png"))?.text()).toBe(
    "network",
  );
  expect(sw.network.at(-1)).toEqual({
    path: "/icons/icon-192.png",
    cache: "reload",
    credentials: "same-origin",
    args: 1,
  });
  expect(
    await (await sw.dispatch("/login?invite=TEST", { navigate: true }))?.text(),
  ).toBe("network");
  expect([...sw.stored.keys()]).toEqual([
    origin + "/assets/app-abcdefgh.js",
    origin + "/icons/icon-192.png",
  ]);
  sw.goOffline();
  expect(await (await sw.dispatch("/assets/app-abcdefgh.js"))?.text()).toBe(
    "network",
  );
  const offline = await sw.dispatch("/login?invite=TEST", { navigate: true });
  expect(offline?.status).toBe(503);
  expect(await offline?.text()).toContain("重试");
  expect(sw.stored.size).toBe(2);
});

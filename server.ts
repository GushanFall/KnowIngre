import { accountUnavailable, auth, getAccount } from "./backend/auth";
import { db } from "./backend/database";
import { compressJson, corsHeaders, json } from "./backend/http";
import { expireUnusedUploads } from "./backend/recipe-images";
import { serveStatic } from "./backend/static";
import { handleAdmin } from "./backend/routes/admin";
import { handleAi } from "./backend/routes/ai";
import { handleAccount, handlePublicAuth } from "./backend/routes/auth";
import { handleBackup } from "./backend/routes/backup";
import { resolveScope, type ScopedRoute } from "./backend/routes/context";
import { handleCook } from "./backend/routes/cook";
import { handleFamily } from "./backend/routes/family";
import {
  handlePublicRecipeImage,
  uploadRecipeImage,
} from "./backend/routes/recipe-images";
import { handleRecipeSync } from "./backend/routes/recipe-sync";
import { handleRecipes } from "./backend/routes/recipes";
import { handleWorkspace } from "./backend/routes/workspace";

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

export async function handle(req: Request): Promise<Response> {
  const response = await handleRequest(req);
  const { pathname } = new URL(req.url);
  if (
    (pathname === "/api" || pathname.startsWith("/api/")) &&
    !/\bno-store\b/i.test(response.headers.get("Cache-Control") ?? "")
  ) {
    response.headers.set("Cache-Control", "no-store");
  }
  return compressJson(response, req.headers.get("Accept-Encoding"));
}

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method;
  const path = url.pathname;

  // CORS preflight
  if (method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders() });

  // Static files
  const st = serveStatic(path, req.headers.get("Accept-Encoding"));
  if (st) return st;
  const route = { req, url, method, path };
  const publicResponse =
    handlePublicAuth(route) ?? handlePublicRecipeImage(route);
  if (publicResponse) return publicResponse;

  // Authentication and account existence apply to all remaining requests.
  const userId = auth(req);
  if (!userId) return json({ error: "未登录或登录已过期" }, 401);

  const account = getAccount(userId);
  if (!account)
    return json({ error: accountUnavailable.error }, accountUnavailable.status);

  // Uploads and site administration are independent of the active kitchen.
  if (method === "POST" && path === "/api/recipe-images")
    return uploadRecipeImage(req, userId);
  const authenticated = { ...route, userId, account };
  if (path.startsWith("/api/admin/")) return handleAdmin(authenticated);

  const scoped = resolveScope(authenticated);
  if (scoped instanceof Response) return scoped;
  const response = await dispatchScoped(scoped);
  return response ?? json({ error: "Not found" }, 404);
}

function dispatchScoped(route: ScopedRoute) {
  if (!route.path.startsWith("/api/")) return;
  switch (route.path.split("/")[2]) {
    case "auth":
      return handleAccount(route);
    case "family":
      return handleFamily(route);
    case "recipes":
      return handleRecipeSync(route) ?? handleRecipes(route);
    case "sync-all":
      return handleRecipeSync(route);
    case "bootstrap":
    case "inventory":
    case "menu":
    case "settings":
    case "unit-conversions":
      return handleWorkspace(route);
    case "cook":
    case "cook-batch":
    case "history":
      return handleCook(route);
    case "ai":
      return handleAi(route);
    case "import":
      return handleBackup(route);
  }
}

// ===== Start =====
if (import.meta.main) {
  console.log("🔐 Authentication secret loaded");
  console.log(`🌿 KnowIngre server running at http://localhost:${PORT}`);

  expireUnusedUploads(db);
  setInterval(() => expireUnusedUploads(db), 60 * 60 * 1000).unref();

  Bun.serve({
    port: PORT,
    fetch: handle,
  });
}

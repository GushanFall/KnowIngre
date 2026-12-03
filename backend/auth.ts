import { createHmac } from "node:crypto";
import { db, JWT_SECRET } from "./database";

export const TOKEN_EXPIRY = 7 * 24 * 60 * 60 * 1000; // 7 days

// ===== Auth and AI Rate Limits (per-process, in-memory) =====
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_MAX = 30;
const authAttemptLog = new Map<string, number[]>();
function authClientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip")?.trim() || "unknown";
}
export function checkAuthRateLimit(req: Request, username: string): boolean {
  const now = Date.now();
  const keys = [
    `ip:${authClientKey(req)}`,
    `user:${username.trim().toLowerCase()}`,
  ];
  const current = keys.map((key) => {
    const log = (authAttemptLog.get(key) || []).filter(
      (t) => now - t < AUTH_RATE_WINDOW_MS,
    );
    authAttemptLog.set(key, log);
    return log;
  });
  if (current.some((log) => log.length >= AUTH_RATE_MAX)) return false;
  current.forEach((log) => log.push(now));
  return true;
}

// ===== AI Rate Limit (per-user, in-memory) =====
const AI_RATE_WINDOW_MS = 60 * 60 * 1000;
const AI_RATE_MAX = 30;
const aiCallLog = new Map<string, number[]>();
export function checkAiRateLimit(userId: string): boolean {
  const now = Date.now();
  const log = (aiCallLog.get(userId) || []).filter(
    (t) => now - t < AI_RATE_WINDOW_MS,
  );
  if (log.length >= AI_RATE_MAX) {
    aiCallLog.set(userId, log);
    return false;
  }
  log.push(now);
  aiCallLog.set(userId, log);
  return true;
}

// ===== JWT =====
function base64url(str: string): string {
  return btoa(str).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function signToken(payload: object): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const sig = createHmac("sha256", JWT_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verifyToken(token: string): { sub: string } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = createHmac("sha256", JWT_SECRET)
      .update(`${header}.${body}`)
      .digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(atob(body));
    if (payload.exp && payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

// ===== Auth Middleware =====
export function auth(req: Request): string | null {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice(7);
  const payload = verifyToken(token);
  return payload?.sub || null;
}

export const accountUnavailable = {
  error: "登录账号不存在或已失效",
  status: 401,
} as const;

export function getAccount(userId: string) {
  return db
    .query<{ id: string; username: string; is_admin: number }, [string]>(
      "SELECT id, username, is_admin FROM users WHERE id = ?",
    )
    .get(userId);
}

export type Account = NonNullable<ReturnType<typeof getAccount>>;

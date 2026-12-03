import { randomUUID } from "node:crypto";
import { checkAuthRateLimit, signToken, TOKEN_EXPIRY } from "../auth";
import { db } from "../database";
import { json } from "../http";
import type { RouteRequest, ScopedRoute } from "./context";
import { formatInviteCode } from "./invite-code";

function countUsers(): number {
  return db
    .query<{ count: number }, []>("SELECT COUNT(*) AS count FROM users")
    .get()!.count;
}

function requiresRegistrationInvite(userCount: number): boolean {
  return userCount > 0 && process.env.OPEN_REGISTRATION !== "1";
}

function usernameExists(username: string): boolean {
  return !!db.query("SELECT 1 FROM users WHERE username = ?").get(username);
}

const inviteRequired = {
  error: "请输入管理员分享的邀请码",
  status: 400,
} as const;
const inviteUnavailable = { error: "邀请码无效或已用完", status: 403 } as const;
const usernameTaken = { error: "用户名已被占用", status: 409 } as const;

const registerUser = db.transaction(
  (id: string, username: string, hash: string, code: string) => {
    const userCount = countUsers();
    if (usernameExists(username)) return usernameTaken;
    if (requiresRegistrationInvite(userCount)) {
      if (!code) return inviteRequired;
      const result = db
        .query(
          `
      UPDATE invite_codes SET used_count = used_count + 1, last_used_at = datetime('now')
      WHERE code = ? AND used_count < max_uses
    `,
        )
        .run(code);
      if (!result.changes) return inviteUnavailable;
    }
    const isAdmin = userCount === 0;
    db.query(
      "INSERT INTO users (id, username, password_hash, is_admin) VALUES (?, ?, ?, ?)",
    ).run(id, username, hash, Number(isAdmin));
    db.query("INSERT INTO settings (user_id) VALUES (?)").run(id);
    return { isAdmin };
  },
);

export function handlePublicAuth({ req, method, path }: RouteRequest) {
  if (method === "GET" && path === "/api/auth/registration-status") {
    return json({
      enabled: true,
      requiresInviteCode: requiresRegistrationInvite(countUsers()),
    });
  }
  if (method === "POST" && path === "/api/auth/register") return register(req);
  if (method === "POST" && path === "/api/auth/login") return login(req);
}

async function register(req: Request) {
  const body = await req.json().catch(() => null);
  const username =
    typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!checkAuthRateLimit(req, username))
    return json({ error: "尝试次数过多，请稍后再试" }, 429);
  if (username.length < 2 || username.length > 64 || password.length < 8) {
    return json({ error: "用户名需为2至64位，密码至少8位" }, 400);
  }
  if (usernameExists(username))
    return json({ error: usernameTaken.error }, usernameTaken.status);
  const rawCode =
    typeof body?.inviteCode === "string" ? body.inviteCode.trim() : "";
  const normalizedCode = rawCode.replace(/[\s-]/g, "").toUpperCase();
  const code = rawCode ? formatInviteCode(normalizedCode) : "";
  if (requiresRegistrationInvite(countUsers())) {
    if (!code)
      return json({ error: inviteRequired.error }, inviteRequired.status);
    if (
      normalizedCode.length !== 8 ||
      !db
        .query(
          "SELECT 1 FROM invite_codes WHERE code = ? AND used_count < max_uses",
        )
        .get(code)
    ) {
      return json({ error: inviteUnavailable.error }, inviteUnavailable.status);
    }
  }
  const id = randomUUID();
  try {
    const hash = await Bun.password.hash(password);
    // Recheck under the write lock after hashing so concurrent requests
    // cannot both become the first admin or spend the same remaining use.
    const result = registerUser.immediate(id, username, hash, code);
    if ("error" in result) return json({ error: result.error }, result.status);
    const token = signToken({ sub: id, exp: Date.now() + TOKEN_EXPIRY });
    return json({ token, user: { id, username, isAdmin: result.isAdmin } });
  } catch {
    return json({ error: "注册失败，请稍后重试" }, 500);
  }
}

async function login(req: Request) {
  const body = await req.json().catch(() => ({}));
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!checkAuthRateLimit(req, username))
    return json({ error: "尝试次数过多，请稍后再试" }, 429);
  const user = db
    .query(
      "SELECT id, username, password_hash, is_admin FROM users WHERE username = ?",
    )
    .get(username) as any;
  if (!user) return json({ error: "用户名或密码错误" }, 401);
  const valid = await Bun.password.verify(password, user.password_hash);
  if (!valid) return json({ error: "用户名或密码错误" }, 401);
  const token = signToken({ sub: user.id, exp: Date.now() + TOKEN_EXPIRY });
  return json({
    token,
    user: { id: user.id, username: user.username, isAdmin: !!user.is_admin },
  });
}

export async function handleAccount({
  req,
  method,
  path,
  userId,
  account,
}: ScopedRoute) {
  if (method === "GET" && path === "/api/auth/me") {
    return json({
      user: {
        id: account.id,
        username: account.username,
        isAdmin: !!account.is_admin,
      },
    });
  }

  if (method === "PUT" && path === "/api/auth/password") {
    const { oldPassword, newPassword } = await req.json();
    if (!newPassword || newPassword.length < 8)
      return json({ error: "新密码至少8位" }, 400);
    const user = db
      .query("SELECT password_hash FROM users WHERE id = ?")
      .get(userId) as any;
    const valid = await Bun.password.verify(
      oldPassword as string,
      user.password_hash,
    );
    if (!valid) return json({ error: "旧密码不正确" }, 400);
    const hash = await Bun.password.hash(newPassword as string);
    db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(
      hash,
      userId,
    );
    return json({ ok: true });
  }
}

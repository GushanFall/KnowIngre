import { randomUUID } from "node:crypto";
import { accountUnavailable, getAccount } from "../auth";
import { databaseBackup } from "../backup";
import { db } from "../database";
import { json } from "../http";
import {
  recipeImageCandidates,
  reclaimRecipeImages,
  type RecipeImageColumns,
} from "../recipe-images";
import type { AuthenticatedRoute } from "./context";
import { generateInviteCode } from "./invite-code";

const inviteListFields = `
  SELECT i.id, i.code, i.max_uses, i.used_count, i.max_uses - i.used_count AS remaining,
    i.created_at, i.last_used_at, u.username AS creator_name
  FROM invite_codes i LEFT JOIN users u ON u.id = i.created_by`;

const adminRequired = { error: "仅管理员可以执行此操作", status: 403 } as const;
const membersNotFound = { error: "未找到所选成员", status: 404 } as const;
const memberIdsSql = "SELECT value FROM json_each(?)";

function cleanMemberIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return [
    ...new Set(
      values
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

const resetMemberPasswords = db.transaction(
  (actorId: string, idsJson: string, hash: string) => {
    // Hashing yields, so the actor may have been removed or demoted meanwhile.
    const actor = getAccount(actorId);
    if (!actor) return accountUnavailable;
    if (actor.is_admin !== 1) return adminRequired;
    const updated = db
      .query(
        `UPDATE users SET password_hash = ? WHERE id IN (${memberIdsSql}) RETURNING id`,
      )
      .all(hash, idsJson);
    return updated.length
      ? { ok: true, count: updated.length }
      : membersNotFound;
  },
);

const deleteMembers = db.transaction((actorId: string, ids: string[]) => {
  const actor = getAccount(actorId);
  if (!actor) return accountUnavailable;
  if (actor.is_admin !== 1) return adminRequired;
  if (ids.includes(actorId)) {
    return { error: "不能删除当前登录的管理员账号", status: 400 };
  }
  const targets = db
    .query<{ id: string }, [string]>(
      `SELECT id FROM users WHERE id IN (${memberIdsSql})`,
    )
    .all(JSON.stringify(ids));
  if (!targets.length) return membersNotFound;

  const targetIds = JSON.stringify(targets.map(({ id }) => id));
  const remainingAdmin = db
    .query(
      `SELECT 1 FROM users WHERE is_admin = 1 AND id NOT IN (${memberIdsSql}) LIMIT 1`,
    )
    .get(targetIds);
  if (!remainingAdmin) return { error: "至少需保留一位管理员", status: 400 };

  const images = db
    .query<RecipeImageColumns, [string]>(
      `SELECT image_id, image_ids FROM recipes WHERE family_id IS NULL AND user_id IN (${memberIdsSql})`,
    )
    .all(targetIds);
  for (const table of ["today_menu", "cook_history", "recipes", "inventory"]) {
    db.query(
      `DELETE FROM ${table} WHERE family_id IS NULL AND user_id IN (${memberIdsSql})`,
    ).run(targetIds);
  }
  db.query(
    `DELETE FROM ingredient_unit_conversions WHERE owner_type = 'personal' AND owner_id IN (${memberIdsSql})`,
  ).run(targetIds);
  db.query(
    `UPDATE recipes SET updated_by = NULL WHERE updated_by IN (${memberIdsSql})`,
  ).run(targetIds);
  const deleted = db
    .query(`DELETE FROM users WHERE id IN (${memberIdsSql}) RETURNING id`)
    .all(targetIds);
  db.query(
    `UPDATE recipes SET user_id = NULL WHERE user_id IN (${memberIdsSql})`,
  ).run(targetIds);
  reclaimRecipeImages(db, images.flatMap(recipeImageCandidates));
  return { ok: true, deleted: deleted.length };
});

export async function handleAdmin({
  req,
  path,
  method,
  account,
  userId,
}: AuthenticatedRoute) {
  if (account.is_admin !== 1)
    return json({ error: adminRequired.error }, adminRequired.status);

  if (method === "GET" && path === "/api/admin/invite-codes") {
    return json(
      db
        .query(`${inviteListFields} ORDER BY i.created_at DESC, i.rowid DESC`)
        .all(),
    );
  }
  if (method === "POST" && path === "/api/admin/invite-codes") {
    const body = req.body ? await req.json().catch(() => null) : {};
    const maxUses = body?.maxUses === undefined ? 1 : body.maxUses;
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      !Number.isInteger(maxUses) ||
      maxUses < 1 ||
      maxUses > 100
    ) {
      return json({ error: "可用次数需为 1 至 100 的整数" }, 400);
    }
    const id = randomUUID();
    const insert = db.query(`
      INSERT INTO invite_codes (id, code, max_uses, created_by) VALUES (?, ?, ?, ?)
      ON CONFLICT(code) DO NOTHING
    `);
    for (let attempt = 0; attempt < 5; attempt++) {
      if (insert.run(id, generateInviteCode(), maxUses, userId).changes) {
        return json(db.query(`${inviteListFields} WHERE i.id = ?`).get(id));
      }
    }
    return json({ error: "暂时无法生成邀请码，请重试" }, 500);
  }
  const inviteId = path.match(/^\/api\/admin\/invite-codes\/([^/]+)$/)?.[1];
  if (method === "DELETE" && inviteId) {
    const { changes } = db
      .query("DELETE FROM invite_codes WHERE id = ?")
      .run(inviteId);
    if (!changes) return json({ error: "邀请码不存在" }, 404);
    return json({ ok: true });
  }

  if (method === "GET" && path === "/api/admin/database-backup") {
    try {
      return databaseBackup(db);
    } catch (error) {
      console.error("Database backup failed:", error);
      return json(
        { error: "数据库备份失败，请稍后重试或检查服务器磁盘空间" },
        500,
      );
    }
  }

  if (method === "GET" && path === "/api/admin/users") {
    const users = db
      .query(
        "SELECT id, username, is_admin, created_at FROM users ORDER BY created_at",
      )
      .all();
    return json(users);
  }

  if (method === "POST" && path === "/api/admin/reset-password") {
    const body = await req.json().catch(() => null);
    const newPassword = body?.newPassword;
    const ids = cleanMemberIds(body?.userIds ?? [body?.userId]);
    if (
      typeof newPassword !== "string" ||
      newPassword.length < 8 ||
      !ids.length
    ) {
      return json({ error: "请选择成员，新密码至少8位" }, 400);
    }
    const idsJson = JSON.stringify(ids);
    if (
      !db
        .query(`SELECT 1 FROM users WHERE id IN (${memberIdsSql}) LIMIT 1`)
        .get(idsJson)
    ) {
      return json({ error: membersNotFound.error }, membersNotFound.status);
    }
    const hash = await Bun.password.hash(newPassword);
    const result = resetMemberPasswords.immediate(userId, idsJson, hash);
    return "error" in result
      ? json({ error: result.error }, result.status)
      : json(result);
  }

  if (method === "POST" && path === "/api/admin/users/delete") {
    const body = await req.json().catch(() => null);
    const ids = cleanMemberIds(body?.userIds);
    if (!ids.length) return json({ error: "请选择要删除的成员" }, 400);
    try {
      const result = deleteMembers.immediate(userId, ids);
      return "error" in result
        ? json({ error: result.error }, result.status)
        : json(result);
    } catch {
      return json({ error: "删除成员失败，请稍后重试" }, 500);
    }
  }

  return json({ error: "接口不存在" }, 404);
}

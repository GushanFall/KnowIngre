import { randomUUID } from "node:crypto";
import { db } from "../database";
import { json } from "../http";
import { familyScopeInvalid, getUserFamily, type ScopedRoute } from "./context";

export async function handleFamily({
  req,
  method,
  path,
  userId,
  userFamily,
  familyChanged,
}: ScopedRoute) {
  if (method === "POST" && path === "/api/family/create") {
    const { name } = await req.json();
    if (familyChanged()) return familyScopeInvalid();
    if (getUserFamily(userId)) return json({ error: "你已在一个家庭中" }, 400);
    if (!name) return json({ error: "请输入家庭名称" }, 400);
    const id = randomUUID();
    const code = randomUUID().slice(0, 8);
    db.query(
      "INSERT INTO families (id, name, invite_code) VALUES (?, ?, ?)",
    ).run(id, name, code);
    db.query(
      "INSERT INTO family_members (family_id, user_id) VALUES (?, ?)",
    ).run(id, userId);
    return json({ id, name, inviteCode: code });
  }

  if (method === "POST" && path === "/api/family/join") {
    const { code } = await req.json();
    if (familyChanged()) return familyScopeInvalid();
    if (getUserFamily(userId)) return json({ error: "你已在一个家庭中" }, 400);
    const family = db
      .query("SELECT id, name FROM families WHERE invite_code = ?")
      .get(code as string) as any;
    if (!family) return json({ error: "邀请码无效" }, 404);
    db.query(
      "INSERT OR IGNORE INTO family_members (family_id, user_id) VALUES (?, ?)",
    ).run(family.id, userId);
    return json({ id: family.id, name: family.name });
  }

  if (method === "POST" && path === "/api/family/leave") {
    if (!userFamily) return json({ error: "未加入任何家庭" }, 400);
    db.query(
      "DELETE FROM family_members WHERE family_id = ? AND user_id = ?",
    ).run(userFamily.id, userId);
    // Delete family if last member left
    const remaining = (
      db
        .query("SELECT COUNT(*) as c FROM family_members WHERE family_id = ?")
        .get(userFamily.id) as any
    ).c;
    if (remaining === 0)
      db.query("DELETE FROM families WHERE id = ?").run(userFamily.id);
    return json({ ok: true });
  }

  if (method === "GET" && path === "/api/family") {
    if (!userFamily) return json({ family: null, members: [] });
    const members = db
      .query(
        "SELECT u.id, u.username FROM family_members fm JOIN users u ON u.id = fm.user_id WHERE fm.family_id = ?",
      )
      .all(userFamily.id);
    return json({
      family: {
        id: userFamily.id,
        name: userFamily.name,
        inviteCode: userFamily.invite_code,
      },
      members,
    });
  }
}

import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import {
  startServerTests,
  stopServerTests,
  emptyRegistrationStatus,
  handle,
  request,
  testDatabasePath,
  testDirectory,
  token,
} from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("registration invitations", () => {
  const path = "/api/admin/invite-codes";
  let registrationClient = 0;
  function register(username: string, inviteCode?: string) {
    return request(
      "/api/auth/register",
      "POST",
      {
        username,
        password: "test1234",
        inviteCode,
      },
      "",
      `192.0.2.${++registrationClient}`,
    );
  }

  async function requireInvite<T>(fn: () => Promise<T>): Promise<T> {
    const previous = process.env.OPEN_REGISTRATION;
    delete process.env.OPEN_REGISTRATION;
    try {
      return await fn();
    } finally {
      if (previous === undefined) delete process.env.OPEN_REGISTRATION;
      else process.env.OPEN_REGISTRATION = previous;
    }
  }

  async function newInvite(maxUses?: number) {
    const result = await request(path, "POST", { maxUses });
    expect(result.status).toBe(200);
    return result.data;
  }

  async function listInvite(id: string) {
    const list = await request(path);
    expect(list.status).toBe(200);
    return list.data.find((item: { id: string }) => item.id === id);
  }

  test("reports first-use, invite-required, and open registration status", async () => {
    expect(emptyRegistrationStatus).toEqual({
      status: 200,
      data: { enabled: true, requiresInviteCode: false },
    });
    const status = () =>
      request("/api/auth/registration-status", "GET", undefined, "");
    await requireInvite(async () => {
      expect(await status()).toEqual({
        status: 200,
        data: { enabled: true, requiresInviteCode: true },
      });
    });
    expect(await status()).toEqual({
      status: 200,
      data: { enabled: true, requiresInviteCode: false },
    });
    const open = await register("开放注册普通账号");
    expect(open.status).toBe(200);
    expect(open.data.user.isAdmin).toBe(false);
  });

  test("rejects unauthenticated and non-admin requests", async () => {
    const member = await register("邀请权限普通成员");
    expect(member.status).toBe(200);
    for (const [endpoint, method, body] of [
      [path, "GET", undefined],
      [path, "POST", { maxUses: 2 }],
      [`${path}/unknown`, "DELETE", undefined],
      ["/api/admin/users", "GET", undefined],
      ["/api/admin/reset-password", "POST", {}],
    ] as const) {
      expect((await request(endpoint, method, body, "")).status).toBe(401);
      expect(
        (await request(endpoint, method, body, member.data.token)).status,
      ).toBe(403);
    }
  });

  test("creates unique formatted codes, validates usage limits, and lists newest first", async () => {
    const one = await newInvite();
    const next = await newInvite(100);
    expect(one.code).toMatch(
      /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/,
    );
    expect(next.code).not.toBe(one.code);
    expect(one).toMatchObject({
      max_uses: 1,
      used_count: 0,
      remaining: 1,
      creator_name: "测试用户",
      created_at: expect.any(String),
      last_used_at: null,
    });
    expect(next).toMatchObject({
      max_uses: 100,
      used_count: 0,
      remaining: 100,
    });
    for (const maxUses of [0, 101, 1.5, -1, "2", null, true]) {
      expect((await request(path, "POST", { maxUses })).status).toBe(400);
    }
    const list = await request(path);
    expect(list.data.slice(0, 2)).toEqual([next, one]);
  });

  test("rejects missing, invalid, and duplicate-account requests before hashing", async () => {
    const invite = await newInvite(2);
    await requireInvite(async () => {
      const hash = spyOn(Bun.password, "hash");
      try {
        expect(await register("缺少邀请码")).toEqual({
          status: 400,
          data: { error: "请输入管理员分享的邀请码" },
        });
        expect(await register("无效邀请码", " invalid ")).toEqual({
          status: 403,
          data: { error: "邀请码无效或已用完" },
        });
        expect(await register("测试用户", invite.code)).toEqual({
          status: 409,
          data: { error: "用户名已被占用" },
        });
        expect(hash).not.toHaveBeenCalled();
      } finally {
        hash.mockRestore();
      }
      expect(await listInvite(invite.id)).toMatchObject({
        used_count: 0,
        remaining: 2,
        last_used_at: null,
      });
    });
  });

  test("accepts lowercase, whitespace, and unhyphenated codes up to their limit", async () => {
    const invite = await newInvite(2);
    await requireInvite(async () => {
      const lower = invite.code.toLowerCase();
      expect(
        (await register("持码厨房一", ` ${lower} `)).data.user.isAdmin,
      ).toBe(false);
      expect(
        (await register("持码厨房二", lower.replace("-", ""))).status,
      ).toBe(200);
      expect((await register("持码厨房三", invite.code)).status).toBe(403);
    });
    expect(await listInvite(invite.id)).toMatchObject({
      used_count: 2,
      remaining: 0,
      last_used_at: expect.any(String),
    });
  });

  test("only one concurrent registration can spend the final use", async () => {
    const invite = await newInvite(1);
    await requireInvite(async () => {
      const results = await Promise.all([
        register("竞抢邀请码甲", invite.code),
        register("竞抢邀请码乙", invite.code),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 403]);
      expect(await listInvite(invite.id)).toMatchObject({
        used_count: 1,
        remaining: 0,
      });
    });
  });

  test("rolls back the account and use counter if creating settings fails", async () => {
    const invite = await newInvite(1);
    const connection = new Database(testDatabasePath);
    await requireInvite(async () => {
      connection.exec(`
        CREATE TRIGGER simulate_registration_failure BEFORE INSERT ON settings
        WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND username = '邀请回滚账号')
        BEGIN SELECT RAISE(ABORT, 'test registration failure'); END
      `);
      try {
        expect((await register("邀请回滚账号", invite.code)).status).toBe(500);
        expect(await listInvite(invite.id)).toMatchObject({
          used_count: 0,
          remaining: 1,
          last_used_at: null,
        });
        expect(
          connection
            .query("SELECT 1 FROM users WHERE username = ?")
            .get("邀请回滚账号"),
        ).toBeNull();
      } finally {
        connection.exec("DROP TRIGGER simulate_registration_failure");
        connection.close();
      }
      expect((await register("邀请回滚账号", invite.code)).status).toBe(200);
    });
  });

  test("revokes unused capacity immediately and reports unknown IDs as missing", async () => {
    const invite = await newInvite(2);
    await requireInvite(async () => {
      expect((await register("删除邀请前", invite.code)).status).toBe(200);
      const detailPath = `${path}/${invite.id}`;
      expect(await request(detailPath, "DELETE")).toEqual({
        status: 200,
        data: { ok: true },
      });
      expect(await listInvite(invite.id)).toBeUndefined();
      expect((await request(detailPath, "DELETE")).status).toBe(404);
      expect((await register("删除邀请后", invite.code)).status).toBe(403);
    });
  });
});

describe("batch member administration", () => {
  const resetPath = "/api/admin/reset-password";
  const deletePath = "/api/admin/users/delete";
  const previousPassword = "test1234";
  const nextPassword = "new-test-pass";
  let clientId = 0;

  async function registerMember(username: string) {
    const result = await request(
      "/api/auth/register",
      "POST",
      {
        username,
        password: previousPassword,
      },
      "",
      `203.0.113.${++clientId}`,
    );
    expect(result.status).toBe(200);
    return {
      id: result.data.user.id as string,
      token: result.data.token as string,
      username,
    };
  }

  function login(username: string, password: string) {
    return request(
      "/api/auth/login",
      "POST",
      { username, password },
      "",
      `203.0.113.${++clientId}`,
    );
  }

  test("requires an administrator for both batch endpoints", async () => {
    const member = await registerMember("批量管理普通用户");
    expect(
      (
        await request(
          resetPath,
          "POST",
          { userIds: [member.id], newPassword: nextPassword },
          member.token,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request(
          deletePath,
          "POST",
          { userIds: [member.id] },
          member.token,
        )
      ).status,
    ).toBe(403);
    expect(
      (await request(deletePath, "POST", { userIds: [member.id] }, "")).status,
    ).toBe(401);
  });

  test("resets selected accounts with one hash and still accepts the single-user shape", async () => {
    const first = await registerMember("批量重置甲");
    const second = await registerMember("批量重置乙");
    const hash = spyOn(Bun.password, "hash");
    try {
      expect(
        await request(resetPath, "POST", {
          userIds: [
            first.id,
            ` ${first.id} `,
            second.id,
            1,
            "",
            null,
            "unknown",
          ],
          newPassword: nextPassword,
        }),
      ).toEqual({ status: 200, data: { ok: true, count: 2 } });
      expect(hash).toHaveBeenCalledTimes(1);
    } finally {
      hash.mockRestore();
    }
    for (const { username } of [first, second]) {
      expect((await login(username, previousPassword)).status).toBe(401);
      expect((await login(username, nextPassword)).status).toBe(200);
    }
    expect(
      await request(resetPath, "POST", {
        userId: first.id,
        newPassword: previousPassword,
      }),
    ).toEqual({
      status: 200,
      data: { ok: true, count: 1 },
    });
    expect((await login(first.username, previousPassword)).status).toBe(200);
  });

  test("distinguishes invalid input and missing targets for both operations", async () => {
    expect(
      (
        await request(resetPath, "POST", {
          userIds: [42, " "],
          newPassword: nextPassword,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(resetPath, "POST", {
          userIds: ["unknown"],
          newPassword: 12345678,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(resetPath, "POST", {
          userIds: ["unknown"],
          newPassword: "short",
        })
      ).status,
    ).toBe(400);
    expect(
      (await request(deletePath, "POST", { userIds: [null, ""] })).status,
    ).toBe(400);
    expect(
      (await request(deletePath, "POST", { userIds: "unknown" })).status,
    ).toBe(400);
    expect(
      (
        await request(resetPath, "POST", {
          userIds: ["unknown"],
          newPassword: nextPassword,
        })
      ).status,
    ).toBe(404);
    expect(
      (await request(deletePath, "POST", { userIds: ["unknown"] })).status,
    ).toBe(404);
  });

  test("rejects deleting the signed-in administrator and protects the last administrator", async () => {
    const admin = (await request("/api/auth/me")).data.user;
    const member = await registerMember("最后管理员保护旁观者");
    for (const userIds of [[admin.id], [member.id, admin.id]]) {
      expect(await request(deletePath, "POST", { userIds })).toEqual({
        status: 400,
        data: { error: "不能删除当前登录的管理员账号" },
      });
    }
    const remaining = (await request("/api/admin/users")).data as {
      id: string;
      is_admin: number;
    }[];
    expect(
      remaining.filter(({ is_admin }) => is_admin).map(({ id }) => id),
    ).toEqual([admin.id]);
    expect(remaining.some(({ id }) => id === member.id)).toBe(true);
  });

  test("deletes personal kitchen data, keeps family data and invites, and expires old tokens", async () => {
    const first = await registerMember("删除成员家庭作者");
    const second = await registerMember("删除成员第二管理员");
    const connection = new Database(testDatabasePath);
    try {
      connection
        .query("UPDATE users SET is_admin = 1 WHERE id = ?")
        .run(second.id);
      connection.run(
        "INSERT INTO families (id, name, invite_code) VALUES ('delete-family', '保留家庭', 'delete-family-code')",
      );
      const admin = (await request("/api/auth/me")).data.user;
      for (const id of [admin.id, first.id, second.id]) {
        connection
          .query(
            "INSERT INTO family_members (family_id, user_id) VALUES ('delete-family', ?)",
          )
          .run(id);
      }
      connection
        .query(
          "INSERT INTO invite_codes (id, code, max_uses, created_by) VALUES ('retained-invite', 'ABCD-EFGH', 1, ?)",
        )
        .run(second.id);
      const rows = [
        { id: "delete-private-a", owner: first.id, family: null },
        { id: "delete-private-b", owner: second.id, family: null },
        { id: "delete-shared", owner: first.id, family: "delete-family" },
        { id: "delete-untouched", owner: admin.id, family: null },
      ];
      for (const { id, owner, family } of rows) {
        connection
          .query(
            "INSERT INTO recipes (id, user_id, family_id, name) VALUES (?, ?, ?, ?)",
          )
          .run(id, owner, family, id);
        connection
          .query(
            "INSERT INTO inventory (id, user_id, family_id, name) VALUES (?, ?, ?, ?)",
          )
          .run(id, owner, family, id);
        connection
          .query(
            "INSERT INTO today_menu (recipe_id, user_id, family_id) VALUES (?, ?, ?)",
          )
          .run(id, owner, family);
        connection
          .query(
            `
          INSERT INTO cook_history (id, recipe_id, recipe_name, user_id, family_id, cooked_at)
          VALUES (?, ?, ?, ?, ?, '2026-01-01T00:00:00Z')
        `,
          )
          .run(id, id, id, owner, family);
        connection
          .query(
            `
          INSERT INTO ingredient_unit_conversions (id, owner_type, owner_id, ingredient_key, ingredient_name, from_unit, to_unit, factor)
          VALUES (?, ?, ?, ?, ?, '个', 'g', 12)
        `,
          )
          .run(id, family ? "family" : "personal", family ?? owner, id, id);
      }

      expect(
        await request(deletePath, "POST", {
          userIds: [first.id, second.id, second.id, "unknown"],
        }),
      ).toEqual({
        status: 200,
        data: { ok: true, deleted: 2 },
      });
      for (const table of [
        "recipes",
        "inventory",
        "today_menu",
        "cook_history",
      ]) {
        const pk = table === "today_menu" ? "recipe_id" : "id";
        expect(
          connection
            .query(
              `SELECT user_id, family_id FROM ${table} WHERE ${pk} = 'delete-shared'`,
            )
            .get(),
        ).toEqual({
          user_id: null,
          family_id: "delete-family",
        });
        expect(
          connection
            .query(`SELECT 1 FROM ${table} WHERE ${pk} = 'delete-untouched'`)
            .get(),
        ).toBeTruthy();
        expect(
          connection
            .query(`SELECT 1 FROM ${table} WHERE ${pk} LIKE 'delete-private-%'`)
            .get(),
        ).toBeNull();
      }
      for (const table of ["users", "settings", "family_members"]) {
        const pk = table === "users" ? "id" : "user_id";
        expect(
          connection
            .query(`SELECT 1 FROM ${table} WHERE ${pk} IN (?, ?)`)
            .get(first.id, second.id),
        ).toBeNull();
      }
      expect(
        connection
          .query(
            "SELECT id FROM ingredient_unit_conversions WHERE id LIKE 'delete-%' ORDER BY id",
          )
          .all(),
      ).toEqual([{ id: "delete-shared" }, { id: "delete-untouched" }]);
      expect(
        connection
          .query(
            "SELECT created_by FROM invite_codes WHERE id = 'retained-invite'",
          )
          .get(),
      ).toEqual({ created_by: null });
      for (const endpoint of [
        "/api/auth/me",
        "/api/recipes",
        "/api/admin/users",
      ]) {
        expect(await request(endpoint, "GET", undefined, first.token)).toEqual({
          status: 401,
          data: { error: "登录账号不存在或已失效" },
        });
      }
      expect(
        await request("/api/admin/users", "GET", undefined, second.token),
      ).toEqual({
        status: 401,
        data: { error: "登录账号不存在或已失效" },
      });
    } finally {
      connection.exec(`
        DELETE FROM invite_codes WHERE id = 'retained-invite';
        DELETE FROM ingredient_unit_conversions WHERE id LIKE 'delete-%';
        DELETE FROM cook_history WHERE id LIKE 'delete-%';
        DELETE FROM today_menu WHERE recipe_id LIKE 'delete-%';
        DELETE FROM recipes WHERE id LIKE 'delete-%';
        DELETE FROM inventory WHERE id LIKE 'delete-%';
      `);
      connection
        .query("DELETE FROM family_members WHERE family_id = 'delete-family'")
        .run();
      connection.query("DELETE FROM families WHERE id = 'delete-family'").run();
      connection.close();
    }
  });

  test("restores private data if deleting an account fails", async () => {
    const member = await registerMember("批量删除回滚成员");
    const connection = new Database(testDatabasePath);
    try {
      connection
        .query(
          "INSERT INTO inventory (id, user_id, name) VALUES ('delete-rollback', ?, '仍在库存')",
        )
        .run(member.id);
      connection.exec(`
        CREATE TRIGGER simulate_member_delete_failure BEFORE DELETE ON users
        WHEN OLD.username = '批量删除回滚成员'
        BEGIN SELECT RAISE(ABORT, 'test member deletion failure'); END
      `);
      expect(
        (await request(deletePath, "POST", { userIds: [member.id] })).status,
      ).toBe(500);
      expect(
        connection
          .query("SELECT id FROM inventory WHERE id = 'delete-rollback'")
          .get(),
      ).toEqual({ id: "delete-rollback" });
      expect(
        (await request("/api/auth/me", "GET", undefined, member.token)).status,
      ).toBe(200);
    } finally {
      connection.exec("DROP TRIGGER IF EXISTS simulate_member_delete_failure");
      connection.close();
    }
  });
});

describe("database backup", () => {
  test("requires an authenticated administrator", async () => {
    expect(
      (await request("/api/admin/database-backup", "GET", undefined, ""))
        .status,
    ).toBe(401);
    const member = await request("/api/auth/register", "POST", {
      username: "备份普通成员",
      password: "test1234",
    });
    expect(member.status).toBe(200);
    expect(
      (
        await request(
          "/api/admin/database-backup",
          "GET",
          undefined,
          member.data.token,
        )
      ).status,
    ).toBe(403);
  });

  test("downloads a standalone full database and leaves the source usable", async () => {
    await request("/api/inventory", "POST", {
      id: "backup-latest-stock",
      name: "备份食材",
      amount: "3",
      unit: "个",
    });
    const response = await handle(
      new Request("http://localhost/api/admin/database-backup", {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/vnd.sqlite3",
    );
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="knowingre-.*\.db"$/,
    );
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");

    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 16))).toBe(
      "SQLite format 3\u0000",
    );
    const path = join(testDirectory, "downloaded.db");
    await Bun.write(path, bytes);
    const backup = new Database(path, { readonly: true });
    try {
      expect(backup.query("PRAGMA integrity_check").get()).toEqual({
        integrity_check: "ok",
      });
      expect(
        backup
          .query("SELECT amount FROM inventory WHERE id='backup-latest-stock'")
          .get(),
      ).toEqual({ amount: "3" });
      // The download includes other accounts and metadata, not only the active scope.
      expect(
        backup
          .query("SELECT username FROM users WHERE username='备份普通成员'")
          .get(),
      ).toBeTruthy();
      expect(
        backup
          .query("SELECT name FROM sqlite_master WHERE name='cook_history'")
          .get(),
      ).toBeTruthy();
      expect(
        backup
          .query("SELECT name FROM sqlite_master WHERE name='settings'")
          .get(),
      ).toBeTruthy();
    } finally {
      backup.close();
    }
    expect(
      (
        await request("/api/inventory/backup-latest-stock", "PUT", {
          name: "备份食材",
          amount: "2",
          unit: "个",
        })
      ).status,
    ).toBe(200);
  });
});

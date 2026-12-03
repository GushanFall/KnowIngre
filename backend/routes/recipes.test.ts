import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  startServerTests,
  stopServerTests,
  handle,
  request,
} from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("recipe rating API", () => {
  const draft = {
    name: "评分用蛋炒饭",
    ingredients: [{ name: "鸡蛋", amount: "1个" }],
    steps: ["翻炒"],
    notes: "保留备注",
    rating: 2,
  };

  test("validates ratings, supports clearing, and updates only the score and timestamp", async () => {
    const created = await request("/api/recipes", "POST", draft);
    expect(created.status).toBe(200);
    const id = created.data.id;
    const path = `/api/recipes/${id}/rating`;
    const get = async () =>
      (await request("/api/recipes")).data.find((item: any) => item.id === id);
    const { db } = await import("../database");
    db.query("UPDATE recipes SET updated_at=? WHERE id=?").run(
      "2020-01-01T00:00:00.000Z",
      id,
    );
    const before = await get();
    expect((await request(path, "PATCH", { rating: 4 }, "")).status).toBe(401);
    for (const body of [
      {},
      null,
      { rating: null },
      { rating: "3" },
      { rating: true },
      { rating: 2.5 },
      { rating: -1 },
      { rating: 6 },
    ]) {
      expect((await request(path, "PATCH", body)).status).toBe(400);
    }
    expect(
      (await request("/api/recipes/unknown/rating", "PATCH", { rating: 3 }))
        .status,
    ).toBe(404);
    expect(await get()).toEqual(before);
    expect(
      await request(path, "PATCH", { rating: 5, name: "不会覆盖菜名" }),
    ).toMatchObject({
      status: 200,
      data: { ok: true, rating: 5 },
    });
    const rated = await get();
    expect(rated.updated_at > before.updated_at).toBe(true);
    expect(rated).toEqual({
      ...before,
      rating: 5,
      updated_at: rated.updated_at,
    });
    expect((await request(path, "PATCH", { rating: 0 })).data).toMatchObject({
      ok: true,
      rating: 0,
    });
    expect((await get()).rating).toBe(0);
    await request(`/api/recipes/${id}`, "DELETE");
  });

  test("keeps personal and family ratings scoped and lets family members rate the shared recipe", async () => {
    const register = async (username: string) =>
      (
        await request(
          "/api/auth/register",
          "POST",
          { username, password: "test1234" },
          "",
        )
      ).data.token as string;
    const owner = await register("菜谱评分家庭主人");
    const member = await register("菜谱评分家庭成员");
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "菜谱评分家庭" },
      owner,
    );
    const scope = `?scope=family&familyId=${family.data.id}`;
    const personal = await request("/api/recipes", "POST", draft, owner);
    const shared = await request(`/api/recipes${scope}`, "POST", draft, owner);
    const personalPath = `/api/recipes/${personal.data.id}/rating`;
    const sharedPath = `/api/recipes/${shared.data.id}/rating`;
    expect(
      (await request(personalPath, "PATCH", { rating: 4 }, member)).status,
    ).toBe(404);
    expect(
      (await request(sharedPath, "PATCH", { rating: 4 }, owner)).status,
    ).toBe(404);
    expect(
      (await request(personalPath + scope, "PATCH", { rating: 4 }, owner))
        .status,
    ).toBe(404);
    expect(
      (await request(sharedPath + scope, "PATCH", { rating: 4 }, member))
        .status,
    ).toBe(409);
    expect(
      (
        await request(
          "/api/family/join",
          "POST",
          { code: family.data.inviteCode },
          member,
        )
      ).status,
    ).toBe(200);
    expect(
      (await request(sharedPath + scope, "PATCH", { rating: 4 }, member)).data,
    ).toMatchObject({ ok: true, rating: 4 });
    expect(
      (await request(`/api/recipes${scope}`, "GET", undefined, owner)).data[0]
        .rating,
    ).toBe(4);
    expect(
      (await request("/api/recipes", "GET", undefined, owner)).data[0].rating,
    ).toBe(2);
  });
});

describe("family recipe attribution", () => {
  test("tracks both contributors and preserves the last editor across rating and photo-only writes", async () => {
    const nameA = "家谱添加人甲";
    const nameB = "家谱编辑人乙";
    const register = (username: string, ip: string) =>
      request(
        "/api/auth/register",
        "POST",
        {
          username,
          password: "test1234",
        },
        "",
        ip,
      );
    const accountA = await register(nameA, "192.0.2.232");
    const accountB = await register(nameB, "192.0.2.233");
    expect(accountA.status).toBe(200);
    expect(accountB.status).toBe(200);
    const actorA = accountA.data.token;
    const actorB = accountB.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "署名测试家庭" },
      actorA,
    );
    expect(
      (
        await request(
          "/api/family/join",
          "POST",
          { code: family.data.inviteCode },
          actorB,
        )
      ).status,
    ).toBe(200);
    const scope = "?scope=family&familyId=" + family.data.id;
    const draft = {
      name: "家庭厨谱番茄炒蛋",
      ingredients: [{ name: "鸡蛋", amount: "2个" }],
      steps: ["炒熟"],
    };
    const created = await request(
      "/api/recipes" + scope,
      "POST",
      { ...draft, addedBy: nameB, updatedBy: nameB },
      actorA,
    );
    expect(created.status).toBe(200);
    expect(created.data).toMatchObject({
      name: draft.name,
      addedBy: nameA,
      updatedBy: "",
    });
    const id = created.data.id;
    const path = "/api/recipes/" + id;
    const forB = (endpoint: string) =>
      request(endpoint + scope, "GET", undefined, actorB);
    const authors = async (recipePath = path) => {
      const { addedBy, updatedBy } = (await forB(recipePath)).data;
      return { addedBy, updatedBy };
    };
    expect((await forB("/api/recipes")).data[0]).toMatchObject({
      addedBy: nameA,
      updatedBy: "",
    });
    expect((await forB("/api/bootstrap")).data.recipes[0]).toMatchObject({
      addedBy: nameA,
      updatedBy: "",
    });
    expect(await authors()).toEqual({ addedBy: nameA, updatedBy: "" });
    expect((await request(path, "GET", undefined, actorB)).status).toBe(404);
    expect((await request(path + scope, "GET", undefined, "")).status).toBe(
      401,
    );

    const edited = { ...draft, notes: "由另一位成员编辑" };
    const update = await request(
      path + scope,
      "PUT",
      { ...edited, addedBy: nameB, updatedBy: nameA },
      actorB,
    );
    expect(update.status).toBe(200);
    expect(update.data).toMatchObject({
      id,
      addedBy: nameA,
      updatedBy: nameB,
      notes: edited.notes,
    });
    expect(await authors()).toEqual({ addedBy: nameA, updatedBy: nameB });
    expect((await forB("/api/recipes")).data[0]).toMatchObject({
      addedBy: nameA,
      updatedBy: nameB,
    });
    expect((await forB("/api/bootstrap")).data.recipes[0]).toMatchObject({
      addedBy: nameA,
      updatedBy: nameB,
    });
    const rating = await request(
      path + "/rating" + scope,
      "PATCH",
      { rating: 5 },
      actorA,
    );
    expect(rating.data).toMatchObject({
      id,
      addedBy: nameA,
      updatedBy: nameB,
      rating: 5,
    });
    const photo = await handle(
      new Request("http://localhost/api/recipe-images", {
        method: "POST",
        body: readFileSync(
          new URL("../../public/icons/icon-192.png", import.meta.url),
        ),
        headers: {
          Authorization: "Bearer " + actorA,
          "Content-Type": "image/png",
        },
      }),
    );
    expect(photo.status).toBe(200);
    const { id: imageId } = (await photo.json()) as { id: string };
    expect(
      (await request(path + "/images" + scope, "POST", { imageId }, actorA))
        .status,
    ).toBe(200);
    expect(await authors()).toEqual({ addedBy: nameA, updatedBy: nameB });
    const mediaOnly = await request(
      path + scope,
      "PUT",
      { ...edited, imageIds: [], rating: 4 },
      actorA,
    );
    expect(mediaOnly.data).toMatchObject({
      addedBy: nameA,
      updatedBy: nameB,
      rating: 4,
      images: [],
    });

    const personal = await request(
      "/api/recipes?scope=personal",
      "POST",
      draft,
      actorB,
    );
    expect(personal.data).toMatchObject({ addedBy: nameB, updatedBy: "" });
    const personalPath = "/api/recipes/" + personal.data.id;
    expect(
      (await request(personalPath, "GET", undefined, actorB)).data.addedBy,
    ).toBe(nameB);
    expect((await forB(personalPath)).status).toBe(404);
    expect(
      (
        await request(
          path + scope,
          "PUT",
          { ...edited, notes: "原添加者修改" },
          actorA,
        )
      ).data.updatedBy,
    ).toBe(nameA);
    const sync = await request(
      personalPath + "/sync",
      "POST",
      { to: "family" },
      actorB,
    );
    expect(sync.data).toMatchObject({ id, updated: true });
    expect(await authors()).toEqual({ addedBy: nameA, updatedBy: nameB });

    const another = await request(
      "/api/recipes",
      "POST",
      { ...draft, name: "后来同步的菜谱" },
      actorB,
    );
    const copy = await request(
      "/api/recipes/" + another.data.id + "/sync",
      "POST",
      { to: "family" },
      actorB,
    );
    const copyPath = "/api/recipes/" + copy.data.id;
    expect(await authors(copyPath)).toEqual({ addedBy: nameB, updatedBy: "" });
    expect(
      (
        await request(
          copyPath + scope,
          "PUT",
          { ...draft, name: "后来同步的菜谱", notes: "添加者甲改了这道菜" },
          actorA,
        )
      ).data,
    ).toMatchObject({ addedBy: nameB, updatedBy: nameA });

    expect(
      (
        await request("/api/admin/users/delete", "POST", {
          userIds: [accountA.data.user.id],
        })
      ).status,
    ).toBe(200);
    expect(await authors()).toEqual({ addedBy: "", updatedBy: nameB });
    expect(await authors(copyPath)).toEqual({ addedBy: nameB, updatedBy: "" });
    const { db } = await import("../database");
    expect(
      db.query("SELECT updated_by FROM recipes WHERE id = ?").get(copy.data.id),
    ).toEqual({ updated_by: null });
    const snapshot = (await forB("/api/bootstrap")).data.recipes;
    expect(snapshot.find((recipe: any) => recipe.id === id)).toMatchObject({
      addedBy: "",
      updatedBy: nameB,
    });
    expect(
      snapshot.find((recipe: any) => recipe.id === copy.data.id),
    ).toMatchObject({ addedBy: nameB, updatedBy: "" });
    expect(
      (await request(personalPath, "GET", undefined, actorB)).data.addedBy,
    ).toBe(nameB);
  });
});

describe("recipe sync attribution", () => {
  test("skips equal recipes with normalized albums and retains the target creator on overwrite", async () => {
    const actor = await request(
      "/api/auth/register",
      "POST",
      {
        username: "批量同步成员",
        password: "test1234",
      },
      "",
      "192.0.2.225",
    );
    const partner = await request(
      "/api/auth/register",
      "POST",
      {
        username: "同步目标原作者",
        password: "test1234",
      },
      "",
      "192.0.2.226",
    );
    const owner = actor.data.token;
    const targetCreator = partner.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "无变化同步家庭" },
      targetCreator,
    );
    const scope = "?scope=family&familyId=" + family.data.id;
    const photo = await handle(
      new Request("http://localhost/api/recipe-images", {
        method: "POST",
        body: readFileSync(
          new URL("../../public/icons/icon-192.png", import.meta.url),
        ),
        headers: {
          Authorization: "Bearer " + owner,
          "Content-Type": "image/png",
        },
      }),
    );
    expect(photo.status).toBe(200);
    const { id: photoId } = (await photo.json()) as { id: string };
    const draft = {
      name: "一起做的番茄炒蛋",
      ingredients: [{ name: "鸡蛋", amount: "2个" }],
      steps: ["炒熟"],
      imageIds: [photoId],
    };
    const personal = await request("/api/recipes", "POST", draft, owner);
    expect(personal.data).toMatchObject({
      addedBy: "批量同步成员",
      updatedBy: "",
    });
    expect(
      (
        await request(
          "/api/family/join",
          "POST",
          { code: family.data.inviteCode },
          owner,
        )
      ).status,
    ).toBe(200);
    const shared = await request(
      "/api/recipes" + scope,
      "POST",
      draft,
      targetCreator,
    );
    const sharedPath = "/api/recipes/" + shared.data.id + scope;
    const syncPath = "/api/recipes/" + personal.data.id + "/sync";
    const { db } = await import("../database");
    db.query("UPDATE recipes SET image_ids=?, updated_at=? WHERE id=?").run(
      JSON.stringify([photoId, photoId], null, 2),
      "2020-01-01T00:00:00.000Z",
      shared.data.id,
    );
    const snapshot = () =>
      db
        .query(
          "SELECT created_by, updated_at, updated_by, image_ids FROM recipes WHERE id=?",
        )
        .get(shared.data.id);
    const before = snapshot();
    expect(
      (await request(syncPath, "POST", { to: "family" }, owner)).data,
    ).toEqual({ id: shared.data.id, updated: false, skipped: true });
    expect(
      (
        await request(
          "/api/recipes/sync",
          "POST",
          { from: "personal", to: "family" },
          owner,
        )
      ).data,
    ).toEqual({ synced: 0, updated: 0, skipped: 1 });
    expect(snapshot()).toEqual(before);
    expect(
      (await request(sharedPath, "GET", undefined, owner)).data,
    ).toMatchObject({
      addedBy: "同步目标原作者",
      updatedBy: "",
      user_id: partner.data.user.id,
    });

    expect(
      (
        await request(
          "/api/recipes/" + personal.data.id + "/rating",
          "PATCH",
          { rating: 4 },
          owner,
        )
      ).status,
    ).toBe(200);
    expect(
      (await request(syncPath, "POST", { to: "family" }, owner)).data,
    ).toEqual({ id: shared.data.id, updated: true, skipped: false });
    const changed = (await request(sharedPath, "GET", undefined, owner)).data;
    expect(changed).toMatchObject({
      addedBy: "同步目标原作者",
      updatedBy: "批量同步成员",
      rating: 4,
      user_id: partner.data.user.id,
    });
    expect(changed.updated_at > "2020-01-01T00:00:00.000Z").toBe(true);
    const fresh = await request(
      "/api/recipes",
      "POST",
      { ...draft, name: "加入家庭前的菜谱" },
      owner,
    );
    // The owner may have other personal recipes; the summary reports one new and one equal.
    expect(
      (
        await request(
          "/api/sync-all",
          "POST",
          { from: "personal", to: "family" },
          owner,
        )
      ).data,
    ).toEqual({ synced: 1, updated: 0, skipped: 1 });
    expect(
      (
        await request("/api/recipes" + scope, "GET", undefined, owner)
      ).data.find((recipe: any) => recipe.name === fresh.data.name),
    ).toMatchObject({ addedBy: "批量同步成员", updatedBy: "" });
  });

  test("preserves attribution across family to personal to renamed family copies and deletions", async () => {
    async function register(username: string, ip: string) {
      return (
        await request(
          "/api/auth/register",
          "POST",
          { username, password: "test1234" },
          "",
          ip,
        )
      ).data;
    }
    const a = await register("闭环原作者", "192.0.2.227");
    const b = await register("闭环同步人", "192.0.2.228");
    const c = await register("闭环其他编辑者", "192.0.2.229");
    const personalDraft = {
      name: "早于家庭的烤南瓜",
      ingredients: [{ name: "南瓜", amount: "300g" }],
      steps: ["烤熟"],
    };
    const personalBeforeJoining = (
      await request("/api/recipes", "POST", personalDraft, b.token)
    ).data;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "署名闭环家庭" },
      a.token,
    );
    for (const member of [b, c])
      expect(
        (
          await request(
            "/api/family/join",
            "POST",
            { code: family.data.inviteCode },
            member.token,
          )
        ).status,
      ).toBe(200);
    const scope = "?scope=family&familyId=" + family.data.id;
    const draft = { ...personalDraft, name: "家庭烤南瓜" };
    const source = (
      await request("/api/recipes" + scope, "POST", draft, a.token)
    ).data;
    const recipePath = (id: string) => "/api/recipes/" + id;
    const sync = (id: string, to: string) =>
      request(recipePath(id) + "/sync", "POST", { to }, b.token);
    const read = async (id: string, suffix = "") =>
      (await request(recipePath(id) + suffix, "GET", undefined, b.token)).data;
    const toFamily = (await sync(personalBeforeJoining.id, "family")).data;
    expect(await read(toFamily.id, scope)).toMatchObject({
      addedBy: "闭环同步人",
      updatedBy: "",
    });

    const personalCopy = (await sync(source.id, "personal")).data;
    expect(await read(personalCopy.id)).toMatchObject({
      addedBy: "闭环原作者",
      updatedBy: "",
      user_id: b.user.id,
    });
    const renamed = {
      ...draft,
      name: "改名后的家庭烤南瓜",
      notes: "改用小火慢烤",
    };
    expect(
      (await request(recipePath(personalCopy.id), "PUT", renamed, b.token))
        .data,
    ).toMatchObject({ addedBy: "闭环原作者", updatedBy: "闭环同步人" });
    const roundTrip = (await sync(personalCopy.id, "family")).data;
    expect(await read(roundTrip.id, scope)).toMatchObject({
      addedBy: "闭环原作者",
      updatedBy: "闭环同步人",
      name: renamed.name,
      user_id: b.user.id,
    });

    const other = { ...draft, name: "别的成员编辑过的菜" };
    const editedSource = (
      await request("/api/recipes" + scope, "POST", other, a.token)
    ).data;
    expect(
      (
        await request(
          recipePath(editedSource.id) + scope,
          "PUT",
          { ...other, notes: "第三位成员改的" },
          c.token,
        )
      ).status,
    ).toBe(200);
    const editedCopy = (await sync(editedSource.id, "personal")).data;
    expect(await read(editedCopy.id)).toMatchObject({
      addedBy: "闭环原作者",
      updatedBy: "闭环其他编辑者",
    });

    expect(
      (
        await request("/api/admin/users/delete", "POST", {
          userIds: [c.user.id, a.user.id],
        })
      ).status,
    ).toBe(200);
    expect(await read(personalCopy.id)).toMatchObject({
      addedBy: "",
      updatedBy: "闭环同步人",
      user_id: b.user.id,
    });
    expect(await read(roundTrip.id, scope)).toMatchObject({
      addedBy: "",
      updatedBy: "闭环同步人",
      user_id: b.user.id,
    });
    expect(await read(editedCopy.id)).toMatchObject({
      addedBy: "",
      updatedBy: "",
      user_id: b.user.id,
    });
    expect(await read(editedSource.id, scope)).toMatchObject({
      addedBy: "",
      updatedBy: "",
      user_id: null,
    });
    const { db } = await import("../database");
    expect(
      db
        .query("SELECT created_by, updated_by FROM recipes WHERE id=?")
        .get(editedCopy.id),
    ).toEqual({ created_by: null, updated_by: null });
    expect(
      (
        await request(
          recipePath(editedCopy.id),
          "PUT",
          { ...other, name: "再同步的无署名菜" },
          b.token,
        )
      ).data.addedBy,
    ).toBe("");
    const anonymousCopy = (await sync(editedCopy.id, "family")).data;
    expect(await read(anonymousCopy.id, scope)).toMatchObject({
      addedBy: "",
      updatedBy: "闭环同步人",
    });
  });

  test("accepts JSON backups without trusting imported authors and keeps an existing creator", async () => {
    const account = await request(
      "/api/auth/register",
      "POST",
      {
        username: "备份导入成员",
        password: "test1234",
      },
      "",
      "192.0.2.230",
    );
    const memberToken = account.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "署名导入家庭" },
      memberToken,
    );
    const scope = "?scope=family&familyId=" + family.data.id;
    const member = await request(
      "/api/auth/register",
      "POST",
      {
        username: "备份覆盖成员",
        password: "test1234",
      },
      "",
      "192.0.2.231",
    );
    expect(
      (
        await request(
          "/api/family/join",
          "POST",
          { code: family.data.inviteCode },
          member.data.token,
        )
      ).status,
    ).toBe(200);
    const recipe = {
      id: "recipe-backup-attribution",
      name: "备份里的凉拌黄瓜",
      ingredients: [],
      steps: ["拌匀"],
      created_by: "伪造的作者",
      updated_by: "伪造的编辑者",
    };
    const read = async () =>
      (
        await request(
          "/api/recipes/" + recipe.id + scope,
          "GET",
          undefined,
          memberToken,
        )
      ).data;
    expect(
      (
        await request(
          "/api/import" + scope,
          "POST",
          { recipes: [recipe], inventory: [] },
          memberToken,
        )
      ).status,
    ).toBe(200);
    expect(await read()).toMatchObject({
      addedBy: "备份导入成员",
      updatedBy: "",
    });
    expect(
      (
        await request(
          "/api/import" + scope,
          "POST",
          { recipes: [{ ...recipe, notes: "补上蒜末" }], inventory: [] },
          member.data.token,
        )
      ).status,
    ).toBe(200);
    expect(await read()).toMatchObject({
      addedBy: "备份导入成员",
      updatedBy: "备份覆盖成员",
      notes: "补上蒜末",
    });
  });
});

describe("recipe validation", () => {
  test("rejects malformed recipes and duplicate names", async () => {
    const malformed = await request("/api/recipes", "POST", {
      id: "malformed-recipe",
      name: "格式错误菜谱",
      ingredients: "不是数组",
      steps: [],
    });
    expect(malformed.status).toBe(400);

    const first = await request("/api/recipes", "POST", {
      id: "duplicate-recipe-a",
      name: "同名校验菜",
      tags: ["家常", "家常"],
      ingredients: [{ name: "鸡蛋", amount: "2", unit: "个", optional: false }],
      steps: ["炒熟"],
    });
    expect(first.status).toBe(200);
    const duplicate = await request("/api/recipes", "POST", {
      id: "duplicate-recipe-b",
      name: "同名校验菜",
      ingredients: [],
      steps: [],
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.data.existingId).toBe("duplicate-recipe-a");

    const saved = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "duplicate-recipe-a",
    );
    expect(saved.tags).toEqual(["家常"]);
    expect(saved.ingredients[0]).toMatchObject({
      name: "鸡蛋",
      amount: "2个",
      quantity: 2,
      unit: "个",
    });
  });

  test("preserves cooking dates when recipe content is edited", async () => {
    await request("/api/recipes", "POST", {
      id: "preserve-dates-recipe",
      name: "保留记录菜",
      ingredients: [],
      steps: [],
    });
    expect(
      (
        await request("/api/cook/preserve-dates-recipe", "POST", {
          notes: "测试记录",
        })
      ).status,
    ).toBe(200);
    const before = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "preserve-dates-recipe",
    );
    expect(before.cookedDates).toHaveLength(1);

    expect(
      (
        await request("/api/recipes/preserve-dates-recipe", "PUT", {
          name: "保留记录菜（更新）",
          ingredients: [{ name: "豆腐", amount: "200克" }],
          steps: ["煮熟"],
          cookedDates: [],
        })
      ).status,
    ).toBe(200);
    const after = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "preserve-dates-recipe",
    );
    expect(after.cookedDates).toEqual(before.cookedDates);
  });
});

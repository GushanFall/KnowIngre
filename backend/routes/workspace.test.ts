import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import https from "node:https";
import {
  startServerTests,
  stopServerTests,
  handle,
  request,
  token,
} from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("workspace bootstrap", () => {
  test("requires authentication and returns the same six datasets for personal and family scopes", async () => {
    const path = "/api/bootstrap";
    expect((await request(path, "GET", undefined, "")).status).toBe(401);
    const actor = await request(
      "/api/auth/register",
      "POST",
      {
        username: "首屏合并测试",
        password: "test1234",
      },
      "",
      "192.0.2.240",
    );
    const actorToken = actor.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "首屏测试家庭" },
      actorToken,
    );
    expect(family.status).toBe(200);
    const personal = "?scope=personal";
    const shared = `?scope=family&familyId=${family.data.id}`;
    for (const [suffix, title] of [
      [personal, "个人隔夜米饭"],
      [shared, "家庭隔夜米饭"],
    ]) {
      const saved = await request(
        "/api/recipes" + suffix,
        "POST",
        {
          name: title,
          ingredients: [{ name: "隔夜米饭", amount: "200g" }],
          steps: ["大火翻炒"],
          notes: "好好开饭。".repeat(140),
        },
        actorToken,
      );
      expect(saved.status).toBe(200);
      expect(
        (
          await request(
            `/api/menu/${saved.data.id}${suffix}`,
            "POST",
            {},
            actorToken,
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await request(
            "/api/inventory" + suffix,
            "POST",
            { name: title, amount: "1", unit: "份", category: "主食" },
            actorToken,
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await request(
            "/api/history" + suffix,
            "POST",
            { recipeId: saved.data.id, cookedAt: "2026-02-14T11:00:00Z" },
            actorToken,
          )
        ).status,
      ).toBe(201);
      expect(
        (
          await request(
            "/api/unit-conversions" + suffix,
            "POST",
            { ingredientName: title, fromUnit: "个", toUnit: "g", factor: 55 },
            actorToken,
          )
        ).status,
      ).toBe(200);
    }
    expect(
      (
        await request(
          "/api/settings",
          "PUT",
          {
            baseUrl: "https://ai.example.test/v1",
            apiKey: "bootstrap-private-key",
            model: "test-model",
          },
          actorToken,
        )
      ).status,
    ).toBe(200);

    for (const [suffix, title] of [
      [personal, "个人隔夜米饭"],
      [shared, "家庭隔夜米饭"],
    ]) {
      const current = await request(
        path + suffix,
        "GET",
        undefined,
        actorToken,
      );
      expect(current.status).toBe(200);
      for (const [key, endpoint] of [
        ["recipes", "recipes"],
        ["inventory", "inventory"],
        ["todayMenu", "menu"],
        ["unitConversions", "unit-conversions"],
        ["history", "history"],
        ["settings", "settings"],
      ]) {
        expect(current.data[key]).toEqual(
          (
            await request(
              `/api/${endpoint}${suffix}`,
              "GET",
              undefined,
              actorToken,
            )
          ).data,
        );
      }
      expect(current.data.recipes.map((recipe: any) => recipe.name)).toEqual([
        title,
      ]);
      expect(current.data.settings).toEqual({
        base_url: "https://ai.example.test/v1",
        has_api_key: true,
        model: "test-model",
      });

      const headers = { Authorization: `Bearer ${actorToken}` };
      const compressed = await handle(
        new Request(`http://localhost${path}${suffix}`, {
          headers: { ...headers, "Accept-Encoding": "gzip, br" },
        }),
      );
      expect(compressed.headers.get("Content-Encoding")).toBe("gzip");
      expect(compressed.headers.get("Vary")).toBe("Accept-Encoding");
      const encoded = await compressed.bytes();
      expect(encoded.length).toBeLessThan(
        Buffer.byteLength(JSON.stringify(current.data)),
      );
      expect(
        JSON.parse(new TextDecoder().decode(Bun.gunzipSync(encoded))),
      ).toEqual(current.data);
      const identity = await handle(
        new Request(`http://localhost${path}${suffix}`, {
          headers: { ...headers, "Accept-Encoding": "br, gzip;q=0" },
        }),
      );
      expect(identity.headers.has("Content-Encoding")).toBe(false);
      expect(identity.headers.get("Vary")).toBe("Accept-Encoding");
      expect(await identity.json()).toEqual(current.data);
    }
    expect((await request(path + shared)).status).toBe(409);
    const small = await handle(
      new Request("http://localhost/api/settings", {
        headers: {
          Authorization: `Bearer ${actorToken}`,
          "Accept-Encoding": "gzip",
        },
      }),
    );
    expect(small.headers.has("Content-Encoding")).toBe(false);
  });
});

describe("inventory names", () => {
  test("rejects whitespace-only names for both creates and updates", async () => {
    const id = "inventory-trim-name";
    const name = "编辑前食材";
    expect(
      (
        await request("/api/inventory", "POST", {
          id,
          name: "  \t　",
          amount: "8",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request("/api/inventory", "POST", {
          id,
          name: ` ${name} `,
          amount: "2",
          unit: "个",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(`/api/inventory/${id}`, "PUT", {
          name: "  \t　",
          amount: "8",
        })
      ).status,
    ).toBe(400);
    const saved = (await request("/api/inventory")).data.find(
      (entry: any) => entry.id === id,
    );
    expect(saved).toMatchObject({ name, amount: "2", version: 1 });
  });
});

describe("scope and authorization", () => {
  test("rejects stale family reads and writes after leaving or joining a different family", async () => {
    const owner = (
      await request("/api/auth/register", "POST", {
        username: "失效范围户主",
        password: "test1234",
      })
    ).data.token;
    const actor = (
      await request("/api/auth/register", "POST", {
        username: "失效范围成员",
        password: "test1234",
      })
    ).data.token;
    const first = (
      await request("/api/family/create", "POST", { name: "原家庭" }, owner)
    ).data;
    await request(
      "/api/family/join",
      "POST",
      { code: first.inviteCode },
      actor,
    );
    const familyQuery = `?scope=family&familyId=${first.id}`;
    const personal = {
      id: "scope-invalid-personal",
      name: "范围番薯",
      amount: "4",
      unit: "个",
    };
    expect(
      (await request("/api/inventory", "POST", personal, actor)).status,
    ).toBe(200);
    expect(
      (
        await request(
          `/api/inventory${familyQuery}`,
          "POST",
          {
            ...personal,
            id: "scope-invalid-original",
            amount: "3",
          },
          actor,
        )
      ).status,
    ).toBe(200);
    expect(
      (await request("/api/family/leave", "POST", undefined, actor)).status,
    ).toBe(200);

    for (const query of ["?scope=family", familyQuery]) {
      const rejected = await request(
        `/api/inventory${query}`,
        "POST",
        personal,
        actor,
      );
      expect(rejected.status).toBe(409);
      expect(rejected.data).toMatchObject({
        code: "FAMILY_SCOPE_INVALID",
        error: expect.stringContaining("家庭范围"),
      });
    }

    const next = (
      await request("/api/family/create", "POST", { name: "新家庭" }, actor)
    ).data;
    const staleOperations = [
      request(`/api/inventory${familyQuery}`, "GET", undefined, actor),
      request(
        `/api/inventory/${personal.id}${familyQuery}`,
        "PUT",
        { ...personal, amount: "99" },
        actor,
      ),
      request(
        `/api/inventory/${personal.id}${familyQuery}`,
        "DELETE",
        undefined,
        actor,
      ),
      request(
        `/api/recipes${familyQuery}`,
        "POST",
        { name: "不能加入的菜谱", ingredients: [], steps: [] },
        actor,
      ),
    ];
    for (const operation of await Promise.all(staleOperations)) {
      expect(operation.status).toBe(409);
      expect(operation.data.code).toBe("FAMILY_SCOPE_INVALID");
    }
    expect(
      (await request("/api/inventory", "GET", undefined, actor)).data,
    ).toEqual([
      expect.objectContaining({
        id: personal.id,
        amount: "4",
        family_id: null,
      }),
    ]);
    expect(
      (await request(`/api/inventory${familyQuery}`, "GET", undefined, owner))
        .data,
    ).toEqual([
      expect.objectContaining({
        id: "scope-invalid-original",
        amount: "3",
        family_id: first.id,
      }),
    ]);
    expect(
      (
        await request(
          `/api/inventory?scope=family&familyId=${next.id}`,
          "GET",
          undefined,
          actor,
        )
      ).data,
    ).toEqual([]);
  });

  test("rechecks membership after receiving a family write body", async () => {
    const actor = (
      await request("/api/auth/register", "POST", {
        username: "请求途中退出家庭",
        password: "test1234",
      })
    ).data.token;
    const family = (
      await request(
        "/api/family/create",
        "POST",
        { name: "请求途中家庭" },
        actor,
      )
    ).data;
    let sendBody!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        sendBody = controller;
      },
    });
    const inFlight = handle(
      new Request(
        `http://localhost/api/inventory?scope=family&familyId=${family.id}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${actor}`,
            "Content-Type": "application/json",
          },
          body,
        },
      ),
    );
    await request("/api/family/leave", "POST", undefined, actor);
    sendBody.enqueue(
      new TextEncoder().encode(JSON.stringify({ name: "迟到的家庭食材" })),
    );
    sendBody.close();
    const rejected = await inFlight;
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toMatchObject({
      code: "FAMILY_SCOPE_INVALID",
    });
    expect(
      (await request("/api/inventory", "GET", undefined, actor)).data,
    ).toEqual([]);
  });

  test("a saved family cooking action remains committed if the next refresh loses access", async () => {
    const owner = (
      await request("/api/auth/register", "POST", {
        username: "刷新家庭户主",
        password: "test1234",
      })
    ).data.token;
    const actor = (
      await request("/api/auth/register", "POST", {
        username: "刷新家庭成员",
        password: "test1234",
      })
    ).data.token;
    const family = (
      await request(
        "/api/family/create",
        "POST",
        { name: "刷新测试家庭" },
        owner,
      )
    ).data;
    await request(
      "/api/family/join",
      "POST",
      { code: family.inviteCode },
      actor,
    );
    const query = `?scope=family&familyId=${family.id}`;
    await request(
      `/api/inventory${query}`,
      "POST",
      { name: "刷新萝卜", amount: "3", unit: "个" },
      owner,
    );
    await request(
      `/api/recipes${query}`,
      "POST",
      {
        id: "refresh-failure-recipe",
        name: "刷新测试菜",
        ingredients: [{ name: "刷新萝卜", amount: "1个" }],
        steps: [],
      },
      owner,
    );
    const cook = "/api/cook/refresh-failure-recipe";
    const preview = await request(`${cook}/preview${query}`, "POST", {}, actor);
    expect(
      (
        await request(
          `${cook}${query}`,
          "POST",
          { snapshot: preview.data.snapshot },
          actor,
        )
      ).status,
    ).toBe(200);
    await request("/api/family/leave", "POST", undefined, actor);
    expect(
      (await request(`/api/inventory${query}`, "GET", undefined, actor)).status,
    ).toBe(409);
    expect(
      (
        await request(
          `${cook}${query}`,
          "POST",
          { snapshot: preview.data.snapshot },
          actor,
        )
      ).status,
    ).toBe(409);
    expect(
      (await request(`/api/inventory${query}`, "GET", undefined, owner)).data[0]
        .amount,
    ).toBe("2");
    expect(
      (await request(`/api/history${query}`, "GET", undefined, owner)).data,
    ).toHaveLength(1);
    expect(
      (await request("/api/history", "GET", undefined, actor)).data,
    ).toEqual([]);
  });

  test("sanitizes unsafe record IDs and prevents cross-scope menu inserts", async () => {
    const unsafeId = `recipe\" autofocus onfocus=\"globalThis.__review=1`;
    const created = await request("/api/recipes", "POST", {
      id: unsafeId,
      name: "安全 ID 测试",
      ingredients: [],
      steps: [],
    });
    expect(created.status).toBe(200);
    expect(created.data.id).not.toBe(unsafeId);
    expect(created.data.id).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);

    const owner = await request(
      "/api/auth/register",
      "POST",
      { username: "菜单所有者", password: "test1234" },
      "",
    );
    const outsiderRecipe = await request(
      "/api/recipes",
      "POST",
      {
        id: "outsider-menu-recipe",
        name: "私人菜单菜",
        ingredients: [],
        steps: [],
      },
      owner.data.token,
    );
    const rejected = await request(
      `/api/menu/${outsiderRecipe.data.id}`,
      "POST",
      undefined,
      token,
    );
    expect(rejected.status).toBe(404);
  });

  test("deduplicates a shared family menu across members", async () => {
    const memberA = await request(
      "/api/auth/register",
      "POST",
      { username: "菜单家庭甲", password: "test1234" },
      "",
    );
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "菜单去重家庭" },
      memberA.data.token,
    );
    const memberB = await request(
      "/api/auth/register",
      "POST",
      { username: "菜单家庭乙", password: "test1234" },
      "",
    );
    await request(
      "/api/family/join",
      "POST",
      { code: family.data.inviteCode },
      memberB.data.token,
    );
    const recipe = await request(
      "/api/recipes?scope=family",
      "POST",
      {
        id: "shared-menu-recipe",
        name: "家庭共享菜",
        ingredients: [],
        steps: [],
      },
      memberA.data.token,
    );
    expect(
      (
        await request(
          `/api/menu/${recipe.data.id}?scope=family`,
          "POST",
          undefined,
          memberA.data.token,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          `/api/menu/${recipe.data.id}?scope=family`,
          "POST",
          undefined,
          memberB.data.token,
        )
      ).status,
    ).toBe(200);
    const menu = await request(
      "/api/menu?scope=family",
      "GET",
      undefined,
      memberA.data.token,
    );
    expect(menu.data).toEqual([recipe.data.id]);
  });

  test("keeps personal inventory separate from family inventory", async () => {
    expect(
      (await request("/api/family/create", "POST", { name: "测试家庭" }))
        .status,
    ).toBe(200);
    await request("/api/inventory?scope=family", "POST", {
      id: "family-duck-egg",
      name: "鸭蛋",
      amount: "2",
      unit: "个",
      category: "蛋奶",
    });
    await request("/api/inventory", "POST", {
      id: "personal-duck-egg",
      name: "鸭蛋",
      amount: "3",
      unit: "个",
      category: "蛋奶",
    });
    const personal = await request("/api/inventory");
    const family = await request("/api/inventory?scope=family");
    expect(
      personal.data.find((entry: any) => entry.id === "personal-duck-egg"),
    ).toMatchObject({ amount: "3", family_id: null });
    expect(
      family.data.find((entry: any) => entry.id === "family-duck-egg"),
    ).toMatchObject({ amount: "2" });
  });

  test("does not allow syncing another user's private recipe", async () => {
    await request("/api/recipes", "POST", {
      id: "private-owner-recipe",
      name: "私人菜谱",
      ingredients: [],
      steps: [],
    });
    const registered = await request(
      "/api/auth/register",
      "POST",
      { username: "第二用户", password: "test1234" },
      "",
    );
    const secondToken = registered.data.token;
    await request(
      "/api/family/create",
      "POST",
      { name: "第二家庭" },
      secondToken,
    );
    const result = await request(
      "/api/recipes/private-owner-recipe/sync",
      "POST",
      { to: "family" },
      secondToken,
    );
    expect(result.status).toBe(404);
    const familyRecipes = await request(
      "/api/recipes?scope=family",
      "GET",
      undefined,
      secondToken,
    );
    expect(familyRecipes.data).toHaveLength(0);
  });
});

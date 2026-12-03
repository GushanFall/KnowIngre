import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { Database } from "bun:sqlite";
import {
  startServerTests,
  stopServerTests,
  request,
  testDatabasePath,
} from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("cook deduction API", () => {
  test("rejects old manual remainders with a fresh snapshot after demand or a conversion changes", async () => {
    const ingredient = "手填余量测试番茄";
    await request("/api/inventory", "POST", {
      id: "manual-draft-stock",
      name: ingredient,
      amount: "5",
      unit: "个",
    });
    const recipe = (amount: string) => ({
      id: "manual-draft-recipe",
      name: "手填余量测试菜",
      ingredients: [{ name: ingredient, amount }],
      steps: [],
    });
    const rule = (factor: number) =>
      request("/api/unit-conversions", "POST", {
        ingredientName: ingredient,
        fromUnit: "个",
        toUnit: "g",
        factor,
      });
    await request("/api/recipes", "POST", recipe("200g"));
    await rule(100);
    const cook = "/api/cook/manual-draft-recipe";
    const preview = async () =>
      (await request(`${cook}/preview`, "POST", {})).data;
    const original = await preview();
    const commit = (plan: any, oldPlan: any) =>
      request(cook, "POST", {
        snapshot: plan.snapshot,
        deductions: [
          {
            inventoryId: "manual-draft-stock",
            inventoryVersion: oldPlan.items[0].inventoryVersion,
            deductionKey: oldPlan.items[0].deductionKey,
            remaining: "3",
            unit: "个",
          },
        ],
      });
    await request("/api/recipes/manual-draft-recipe", "PUT", recipe("300g"));
    const newDemand = await preview();
    expect(newDemand.items[0].inventoryVersion).toBe(
      original.items[0].inventoryVersion,
    );
    expect(newDemand.items[0].deductionKey).not.toBe(
      original.items[0].deductionKey,
    );
    expect((await commit(newDemand, original)).status).toBe(409);

    await rule(150);
    const newConversion = await preview();
    expect(newConversion.items[0].inventoryVersion).toBe(
      original.items[0].inventoryVersion,
    );
    expect(newConversion.items[0].convertedNeeded).toBe(
      original.items[0].convertedNeeded,
    );
    expect(newConversion.items[0].deductionKey).not.toBe(
      newDemand.items[0].deductionKey,
    );
    expect((await commit(newConversion, newDemand)).status).toBe(409);
    expect(
      (await request("/api/history")).data.filter(
        (entry: any) => entry.recipeId === "manual-draft-recipe",
      ),
    ).toEqual([]);
    expect((await commit(newConversion, newConversion)).status).toBe(200);
  });

  test("deducts matching count units without duplicating the unit", async () => {
    await request("/api/inventory", "POST", {
      id: "egg-stock",
      name: "鸡蛋",
      amount: "2",
      unit: "个",
      category: "蛋奶",
    });
    await request("/api/recipes", "POST", {
      id: "egg-recipe",
      name: "煎蛋",
      ingredients: [{ name: "鸡蛋", amount: "1个", optional: false }],
      steps: [],
    });

    const recipes = await request("/api/recipes");
    expect(
      recipes.data.find((item: any) => item.id === "egg-recipe").ingredients[0],
    ).toMatchObject({ amount: "1个", quantity: 1, unit: "个" });

    const preview = await request("/api/cook/egg-recipe/preview", "POST", {});
    expect(preview.data.items[0]).toMatchObject({
      status: "ready",
      remaining: "1",
    });
    expect((await request("/api/cook/egg-recipe", "POST", {})).status).toBe(
      200,
    );

    const inventory = await request("/api/inventory");
    expect(
      inventory.data.find((item: any) => item.id === "egg-stock"),
    ).toMatchObject({ amount: "1", unit: "个" });
  });

  test("blocks incompatible units until a reusable ingredient rule exists", async () => {
    await request("/api/inventory", "POST", {
      id: "tomato-stock",
      name: "番茄",
      amount: "3",
      unit: "个",
      category: "蔬菜",
    });
    await request("/api/recipes", "POST", {
      id: "tomato-recipe",
      name: "番茄汤",
      ingredients: [{ name: "番茄", amount: "200g", optional: false }],
      steps: [],
    });

    const unresolved = await request(
      "/api/cook/tomato-recipe/preview",
      "POST",
      {},
    );
    expect(unresolved.data.requiresConfirmation).toBe(true);
    expect(unresolved.data.items[0]).toMatchObject({
      status: "needs-conversion",
      conversionPrompt: { fromUnit: "个", toUnit: "g" },
    });
    expect((await request("/api/cook/tomato-recipe", "POST", {})).status).toBe(
      409,
    );

    expect(
      (
        await request("/api/unit-conversions", "POST", {
          ingredientName: "番茄",
          fromUnit: "个",
          toUnit: "g",
          factor: 100,
        })
      ).status,
    ).toBe(200);
    const converted = await request(
      "/api/cook/tomato-recipe/preview",
      "POST",
      {},
    );
    expect(converted.data.items[0]).toMatchObject({
      status: "ready",
      convertedNeeded: 2,
      remaining: "1",
      conversionSource: "custom",
    });
    expect((await request("/api/cook/tomato-recipe", "POST", {})).status).toBe(
      200,
    );

    const inventory = await request("/api/inventory");
    expect(
      inventory.data.find((item: any) => item.id === "tomato-stock"),
    ).toMatchObject({ amount: "1", unit: "个" });
  });

  test("converts universal units automatically", async () => {
    await request("/api/inventory", "POST", {
      id: "flour-stock",
      name: "面粉",
      amount: "1",
      unit: "kg",
      category: "主食",
    });
    await request("/api/recipes", "POST", {
      id: "flour-recipe",
      name: "面饼",
      ingredients: [{ name: "面粉", amount: "250g", optional: false }],
      steps: [],
    });
    const preview = await request("/api/cook/flour-recipe/preview", "POST", {});
    expect(preview.data.items[0]).toMatchObject({
      status: "ready",
      convertedNeeded: 0.25,
      remaining: "0.75",
      conversionSource: "universal",
    });
  });

  test("checks pantry seasonings without deducting them", async () => {
    await request("/api/inventory", "POST", {
      id: "soy-sauce-stock",
      name: "生抽",
      amount: "适量",
      unit: "",
      category: "调料",
    });
    await request("/api/recipes", "POST", {
      id: "soy-sauce-recipe",
      name: "生抽测试菜",
      ingredients: [{ name: "生抽", amount: "10ml", optional: false }],
      steps: [],
    });

    const preview = await request(
      "/api/cook/soy-sauce-recipe/preview",
      "POST",
      {},
    );
    expect(preview.data).toMatchObject({ requiresConfirmation: false });
    expect(preview.data.items[0]).toMatchObject({
      status: "pantry",
      skipDeduction: true,
      inventoryId: "soy-sauce-stock",
      remaining: "适量",
    });

    expect(
      (await request("/api/cook/soy-sauce-recipe", "POST", {})).status,
    ).toBe(200);
    expect(
      (
        await request("/api/cook/soy-sauce-recipe", "POST", {
          deductions: [
            {
              name: "生抽",
              inventoryId: "soy-sauce-stock",
              inventoryVersion: 0,
              remaining: "0",
              unit: "",
              remove: true,
            },
          ],
        })
      ).status,
    ).toBe(200);

    const inventory = await request("/api/inventory");
    expect(
      inventory.data.find((item: any) => item.id === "soy-sauce-stock"),
    ).toMatchObject({ amount: "适量", unit: "", category: "调料" });
  });

  test("does not match scallion to onion", async () => {
    await request("/api/inventory", "POST", {
      id: "onion-stock",
      name: "洋葱",
      amount: "2",
      unit: "个",
      category: "蔬菜",
    });
    await request("/api/recipes", "POST", {
      id: "scallion-recipe",
      name: "葱油菜",
      ingredients: [{ name: "葱", amount: "1个", optional: false }],
      steps: [],
    });
    const preview = await request(
      "/api/cook/scallion-recipe/preview",
      "POST",
      {},
    );
    expect(preview.data.items[0]).toMatchObject({
      status: "missing-inventory",
      inventoryId: null,
    });
  });

  test("requires confirmation for numeric ranges", async () => {
    await request("/api/inventory", "POST", {
      id: "range-egg",
      name: "鹌鹑蛋",
      amount: "8",
      unit: "个",
      category: "蛋奶",
    });
    await request("/api/recipes", "POST", {
      id: "range-recipe",
      name: "区间用量菜",
      ingredients: [{ name: "鹌鹑蛋", amount: "2-3个", optional: false }],
      steps: [],
    });
    const preview = await request("/api/cook/range-recipe/preview", "POST", {});
    expect(preview.data).toMatchObject({ requiresConfirmation: true });
    expect(preview.data.items[0].status).toBe("ambiguous-recipe");
    expect((await request("/api/cook/range-recipe", "POST", {})).status).toBe(
      409,
    );
  });

  test("rejects stale manual deductions", async () => {
    await request("/api/inventory", "POST", {
      id: "stale-stock",
      name: "土豆",
      amount: "5",
      unit: "个",
      category: "蔬菜",
    });
    await request("/api/recipes", "POST", {
      id: "stale-recipe",
      name: "土豆菜",
      ingredients: [{ name: "土豆", amount: "1个", optional: false }],
      steps: [],
    });
    const preview = await request("/api/cook/stale-recipe/preview", "POST", {});
    const item = preview.data.items[0];
    await request("/api/inventory/stale-stock", "PUT", {
      name: "土豆",
      amount: "6",
      unit: "个",
      category: "蔬菜",
    });
    const result = await request("/api/cook/stale-recipe", "POST", {
      deductions: [
        {
          name: "土豆",
          inventoryId: "stale-stock",
          inventoryVersion: item.inventoryVersion,
          remaining: "4",
          unit: "个",
          remove: false,
        },
      ],
    });
    expect(result.status).toBe(409);
    const inventory = await request("/api/inventory");
    expect(
      inventory.data.find((entry: any) => entry.id === "stale-stock").amount,
    ).toBe("6");
  });

  test("preserves an embedded inventory unit when cooking legacy data", async () => {
    await request("/api/inventory", "POST", {
      id: "legacy-embedded-stock",
      name: "带单位米",
      amount: "1kg",
      unit: "",
    });
    await request("/api/recipes", "POST", {
      id: "legacy-embedded-recipe",
      name: "带单位米饭",
      ingredients: [{ name: "带单位米", amount: "200g" }],
      steps: [],
    });
    const preview = (
      await request("/api/cook/legacy-embedded-recipe/preview", "POST", {})
    ).data;
    expect(preview.items[0]).toMatchObject({
      inventoryAmount: "1",
      inventoryUnit: "kg",
      remaining: "0.8",
    });
    expect(
      (await request("/api/cook/legacy-embedded-recipe", "POST", {})).status,
    ).toBe(200);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "legacy-embedded-stock",
      ),
    ).toMatchObject({ amount: "0.8", unit: "kg" });
  });
});

describe("whole-menu cooking", () => {
  beforeEach(async () => {
    await request("/api/menu", "DELETE");
  });

  async function menuRecipe(id: string, ingredients: any[]) {
    expect(
      (
        await request("/api/recipes", "POST", {
          id,
          name: id,
          ingredients,
          steps: [],
        })
      ).status,
    ).toBe(200);
    expect((await request(`/api/menu/${id}`, "POST")).status).toBe(200);
  }

  async function snapshot(ids: string[]) {
    const response = await request("/api/cook-batch/preview", "POST", {
      recipeIds: ids,
    });
    expect(response.status).toBe(200);
    return response.data;
  }

  test("aggregates mixed units across recipes and commits the entire menu once", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-flour",
      name: "批量面粉",
      amount: "1",
      unit: "kg",
    });
    await menuRecipe("batch-flour-a", [{ name: "批量面粉", amount: "200g" }]);
    await menuRecipe("batch-flour-b", [{ name: "批量面粉", amount: "0.3kg" }]);
    const ids = ["batch-flour-a", "batch-flour-b"];
    const preview = await snapshot(ids);
    expect(preview.items).toHaveLength(1);
    expect(preview.items[0]).toMatchObject({
      convertedNeeded: 0.5,
      remaining: "0.5",
    });
    expect((await request("/api/menu")).data).toHaveLength(2); // Preview has no side effects.
    const before = (await request("/api/history")).data.length;
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ids,
          snapshot: preview.snapshot,
        })
      ).status,
    ).toBe(200);
    expect((await request("/api/menu")).data).toHaveLength(0);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-flour",
      ).amount,
    ).toBe("0.5");
    expect((await request("/api/history")).data.length).toBe(before + 2);
    // A retry cannot cook the now-cleared menu a second time.
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ids,
          snapshot: preview.snapshot,
        })
      ).status,
    ).toBe(409);
    expect((await request("/api/history")).data.length).toBe(before + 2);
  });

  test("one unresolved item blocks all writes until explicitly confirmed", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-pepper",
      name: "批量青椒",
      amount: "4",
      unit: "个",
    });
    await menuRecipe("batch-pepper-a", [{ name: "批量青椒", amount: "1个" }]);
    await menuRecipe("batch-pepper-b", [{ name: "批量青椒", amount: "100g" }]);
    const ids = ["batch-pepper-a", "batch-pepper-b"];
    const preview = await snapshot(ids);
    expect(preview.items).toHaveLength(1);
    expect(preview.requiresConfirmation).toBe(true);
    const before = (await request("/api/history")).data.length;
    for (const deductions of [undefined, []]) {
      expect(
        (
          await request("/api/cook-batch", "POST", {
            recipeIds: ids,
            deductions,
          })
        ).status,
      ).toBe(409);
    }
    expect((await request("/api/history")).data.length).toBe(before);
    expect((await request("/api/menu")).data).toHaveLength(2);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-pepper",
      ).amount,
    ).toBe("4");
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ids,
          snapshot: preview.snapshot,
          deductions: [
            {
              inventoryId: "batch-pepper",
              remaining: "2.5",
              unit: "个",
              inventoryVersion: preview.items[0].inventoryVersion,
            },
          ],
        })
      ).status,
    ).toBe(200);
    expect((await request("/api/menu")).data).toHaveLength(0);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-pepper",
      ).amount,
    ).toBe("2.5");
  });

  test("reuses a saved piece-to-weight rule for the whole menu without rounding each dish up", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-tomato",
      name: "批量番茄",
      amount: "3",
      unit: "个",
    });
    await request("/api/unit-conversions", "POST", {
      ingredientName: "批量番茄",
      fromUnit: "个",
      toUnit: "g",
      factor: 200,
    });
    await menuRecipe("batch-tomato-a", [{ name: "批量番茄", amount: "100g" }]);
    await menuRecipe("batch-tomato-b", [{ name: "批量番茄", amount: "0.1kg" }]);
    const ids = ["batch-tomato-a", "batch-tomato-b"];
    const preview = await snapshot(ids);
    expect(preview.items[0]).toMatchObject({
      remaining: "2",
      convertedNeeded: 1,
    });
    expect(
      (await request("/api/cook-batch", "POST", { recipeIds: ids })).status,
    ).toBe(200);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-tomato",
      ).amount,
    ).toBe("2");
  });

  test("rejects a stale preview without recording any dishes", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-stale",
      name: "批量藕",
      amount: "1000",
      unit: "g",
    });
    await menuRecipe("batch-stale-a", [{ name: "批量藕", amount: "100g" }]);
    const ids = ["batch-stale-a"];
    const preview = await snapshot(ids);
    await request("/api/inventory/batch-stale", "PUT", {
      name: "批量藕",
      amount: "900",
      unit: "g",
    });
    const before = (await request("/api/history")).data.length;
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ids,
          snapshot: preview.snapshot,
        })
      ).status,
    ).toBe(409);
    expect((await request("/api/history")).data.length).toBe(before);
    expect((await request("/api/menu")).data).toHaveLength(1);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-stale",
      ).amount,
    ).toBe("900");
  });

  test("detects a changed menu and rejects duplicate recipe IDs", async () => {
    await menuRecipe("batch-menu-a", []);
    const preview = await snapshot(["batch-menu-a"]);
    await menuRecipe("batch-menu-b", []);
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ["batch-menu-a"],
          snapshot: preview.snapshot,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ["batch-menu-a", "batch-menu-a"],
        })
      ).status,
    ).toBe(400);
    expect((await request("/api/menu")).data).toHaveLength(2);
  });

  test("sums duplicate ingredients within a single dish for both preview and manual confirmation", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-duplicate",
      name: "重复食材",
      amount: "1000",
      unit: "g",
    });
    await menuRecipe("batch-duplicate-a", [
      { name: "重复食材", amount: "200g" },
      { name: "重复食材", amount: "300g" },
    ]);
    const preview = (
      await request("/api/cook/batch-duplicate-a/preview", "POST", {})
    ).data;
    expect(preview.items).toHaveLength(1);
    expect(preview.items[0].remaining).toBe("500");
    expect(
      (
        await request("/api/cook/batch-duplicate-a", "POST", {
          snapshot: preview.snapshot,
          deductions: [
            { inventoryId: "batch-duplicate", remaining: "500", unit: "g" },
          ],
        })
      ).status,
    ).toBe(200);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-duplicate",
      ).amount,
    ).toBe("500");
  });

  test("validates every manual remainder before applying any changes", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-valid",
      name: "校验萝卜",
      amount: "5",
      unit: "个",
    });
    await request("/api/inventory", "POST", {
      id: "batch-invalid",
      name: "校验白菜",
      amount: "5",
      unit: "个",
    });
    await menuRecipe("batch-validate-a", [
      { name: "校验萝卜", amount: "1个" },
      { name: "校验白菜", amount: "1个" },
    ]);
    expect(
      (
        await request("/api/cook-batch", "POST", {
          recipeIds: ["batch-validate-a"],
          deductions: [
            { inventoryId: "batch-valid", remaining: "4", unit: "个" },
            { inventoryId: "batch-invalid", remaining: "-1", unit: "个" },
          ],
        })
      ).status,
    ).toBe(400);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-valid",
      ).amount,
    ).toBe("5");
    expect((await request("/api/menu")).data).toHaveLength(1);
  });

  test("reports aggregate shortages instead of silently clamping each dish to zero", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-short",
      name: "短缺食材",
      amount: "3",
      unit: "个",
    });
    await menuRecipe("batch-short-a", [{ name: "短缺食材", amount: "2个" }]);
    await menuRecipe("batch-short-b", [{ name: "短缺食材", amount: "2个" }]);
    const ids = ["batch-short-a", "batch-short-b"];
    expect((await snapshot(ids)).items[0]).toMatchObject({
      insufficient: true,
      remaining: "0",
    });
    expect(
      (await request("/api/cook-batch", "POST", { recipeIds: ids })).status,
    ).toBe(409);
  });

  test("rolls back inventory, both cooking records and the menu on a database failure", async () => {
    await request("/api/inventory", "POST", {
      id: "batch-rollback",
      name: "回滚食材",
      amount: "1000",
      unit: "g",
    });
    await menuRecipe("batch-rollback-a", [
      { name: "回滚食材", amount: "100g" },
    ]);
    await menuRecipe("batch-rollback-b", [
      { name: "回滚食材", amount: "100g" },
    ]);
    const before = (await request("/api/history")).data.length;
    const connection = new Database(testDatabasePath);
    connection.exec(`CREATE TRIGGER simulate_cook_failure BEFORE INSERT ON cook_history
      WHEN NEW.recipe_id='batch-rollback-b' BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`);
    const originalError = console.error;
    try {
      console.error = () => {}; // This failure is intentional; verify its persisted effects below.
      const result = await request("/api/cook-batch", "POST", {
        recipeIds: ["batch-rollback-a", "batch-rollback-b"],
      });
      expect(result.status).toBe(500);
    } finally {
      console.error = originalError;
      connection.exec("DROP TRIGGER simulate_cook_failure");
      connection.close();
    }
    expect((await request("/api/menu")).data).toHaveLength(2);
    expect((await request("/api/history")).data.length).toBe(before);
    expect(
      (await request("/api/inventory")).data.find(
        (item: any) => item.id === "batch-rollback",
      ).amount,
    ).toBe("1000");
    const recipes = (await request("/api/recipes")).data;
    expect(
      recipes.find((item: any) => item.id === "batch-rollback-a").cookedDates,
    ).toEqual([]);
    expect(
      recipes.find((item: any) => item.id === "batch-rollback-b").cookedDates,
    ).toEqual([]);
  });

  test("keeps family batch cooking separate from personal inventory and records the actor", async () => {
    const member = await request("/api/auth/register", "POST", {
      username: "批量家庭成员",
      password: "test1234",
    });
    const memberToken = member.data.token;
    await request(
      "/api/family/create",
      "POST",
      { name: "批量测试家庭" },
      memberToken,
    );
    await request(
      "/api/inventory",
      "POST",
      {
        id: "batch-family-personal",
        name: "家庭测试食材",
        amount: "1000",
        unit: "g",
      },
      memberToken,
    );
    await request(
      "/api/inventory?scope=family",
      "POST",
      {
        id: "batch-family-shared",
        name: "家庭测试食材",
        amount: "500",
        unit: "g",
      },
      memberToken,
    );
    const ids = ["batch-family-a", "batch-family-b"];
    for (const id of ids) {
      await request(
        "/api/recipes?scope=family",
        "POST",
        {
          id,
          name: id,
          ingredients: [{ name: "家庭测试食材", amount: "100g" }],
          steps: [],
        },
        memberToken,
      );
      await request(`/api/menu/${id}?scope=family`, "POST", {}, memberToken);
    }
    const preview = await request(
      "/api/cook-batch/preview?scope=family",
      "POST",
      { recipeIds: ids },
      memberToken,
    );
    expect(preview.status).toBe(200);
    expect(
      (
        await request(
          "/api/cook-batch?scope=family",
          "POST",
          { recipeIds: ids, snapshot: preview.data.snapshot },
          memberToken,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          "/api/inventory?scope=family",
          "GET",
          undefined,
          memberToken,
        )
      ).data.find((item: any) => item.id === "batch-family-shared").amount,
    ).toBe("300");
    expect(
      (
        await request("/api/inventory", "GET", undefined, memberToken)
      ).data.find((item: any) => item.id === "batch-family-personal").amount,
    ).toBe("1000");
    expect(
      (await request("/api/menu?scope=family", "GET", undefined, memberToken))
        .data,
    ).toHaveLength(0);
    const history = (
      await request("/api/history?scope=family", "GET", undefined, memberToken)
    ).data;
    expect(history).toHaveLength(2);
    expect(
      history.every((record: any) => record.username === "批量家庭成员"),
    ).toBe(true);
  });
});

describe("cooking history API", () => {
  test("records a cook and can undo the matching legacy date", async () => {
    await request("/api/recipes", "POST", {
      id: "history-recipe",
      name: "历史测试菜",
      tags: ["家常"],
      ingredients: [],
      steps: [],
    });
    expect(
      (
        await request("/api/cook/history-recipe", "POST", {
          notes: "这次火候正好",
        })
      ).status,
    ).toBe(200);

    const history = await request("/api/history");
    const entry = history.data.find(
      (item: any) => item.recipeId === "history-recipe",
    );
    expect(entry).toMatchObject({
      recipeName: "历史测试菜",
      recipeTags: ["家常"],
      username: "测试用户",
      notes: "这次火候正好",
    });

    const recipeAfterCook = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "history-recipe",
    );
    expect(recipeAfterCook.cookedDates).toEqual([entry.cookedAt]);

    const updatedCookedAt = "2025-05-06T11:30:00.000Z";
    expect(
      (
        await request(`/api/history/${entry.id}`, "PATCH", {
          cookedAt: updatedCookedAt,
        })
      ).status,
    ).toBe(200);
    const paged = await request(
      `/api/history?view=records&page=1&pageSize=5&q=${encodeURIComponent("历史测试")}&from=2025-05-06T00:00:00.000Z&to=2025-05-06T23:59:59.999Z`,
    );
    expect(paged.data).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 5,
      totalPages: 1,
    });
    expect(paged.data.items[0]).toMatchObject({
      id: entry.id,
      cookedAt: updatedCookedAt,
    });

    const recipeAfterTimeEdit = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "history-recipe",
    );
    expect(recipeAfterTimeEdit.cookedDates).toEqual([updatedCookedAt]);

    const outsider = await request(
      "/api/auth/register",
      "POST",
      { username: "足迹旁观者", password: "test1234" },
      "",
    );
    expect(
      (
        await request(
          `/api/history/${entry.id}`,
          "PATCH",
          { cookedAt: "2025-05-07T11:30:00.000Z" },
          outsider.data.token,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await request(
          `/api/history/${entry.id}`,
          "DELETE",
          undefined,
          outsider.data.token,
        )
      ).status,
    ).toBe(404);
    expect((await request(`/api/history/${entry.id}`, "DELETE")).status).toBe(
      200,
    );
    expect(
      (await request("/api/history")).data.some(
        (item: any) => item.id === entry.id,
      ),
    ).toBe(false);

    const recipeAfterUndo = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "history-recipe",
    );
    expect(recipeAfterUndo.cookedDates).toEqual([]);
  });

  test("keeps family history separate and attributes new records", async () => {
    const registered = await request(
      "/api/auth/register",
      "POST",
      { username: "足迹家庭用户", password: "test1234" },
      "",
    );
    const familyToken = registered.data.token;
    expect(
      (
        await request(
          "/api/family/create",
          "POST",
          { name: "足迹家庭" },
          familyToken,
        )
      ).status,
    ).toBe(200);
    await request(
      "/api/recipes?scope=family",
      "POST",
      {
        id: "family-history-recipe",
        name: "家庭晚餐",
        ingredients: [],
        steps: [],
      },
      familyToken,
    );
    expect(
      (
        await request(
          "/api/cook/family-history-recipe?scope=family",
          "POST",
          {},
          familyToken,
        )
      ).status,
    ).toBe(200);

    const familyHistory = await request(
      "/api/history?scope=family",
      "GET",
      undefined,
      familyToken,
    );
    expect(
      familyHistory.data.find(
        (item: any) => item.recipeId === "family-history-recipe",
      ),
    ).toMatchObject({ recipeName: "家庭晚餐", username: "足迹家庭用户" });
    const personalHistory = await request(
      "/api/history",
      "GET",
      undefined,
      familyToken,
    );
    expect(
      personalHistory.data.some(
        (item: any) => item.recipeId === "family-history-recipe",
      ),
    ).toBe(false);
  });

  test("adds manual cooking records and keeps notes and recipe dates in sync", async () => {
    await request("/api/recipes", "POST", {
      id: "manual-history-recipe",
      name: "手动补记菜",
      tags: ["家常"],
      ingredients: [],
      steps: [],
    });
    const created = await request("/api/history", "POST", {
      recipeId: "manual-history-recipe",
      cookedAt: "2025-08-09T10:20:00.000Z",
      notes: "第一次做，少放盐更合适",
    });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({
      recipeId: "manual-history-recipe",
      recipeName: "手动补记菜",
      cookedAt: "2025-08-09T10:20:00.000Z",
      notes: "第一次做，少放盐更合适",
    });

    const updated = await request(`/api/history/${created.data.id}`, "PATCH", {
      cookedAt: "2025-08-10T11:30:00.000Z",
      notes: "第二天补充：火候正好",
    });
    expect(updated.status).toBe(200);
    const history = await request("/api/history");
    expect(
      history.data.find((item: any) => item.id === created.data.id),
    ).toMatchObject({
      cookedAt: "2025-08-10T11:30:00.000Z",
      notes: "第二天补充：火候正好",
    });
    const noteSearch = await request(
      `/api/history?view=records&q=${encodeURIComponent("火候正好")}`,
    );
    expect(noteSearch.data.items.map((item: any) => item.id)).toContain(
      created.data.id,
    );
    const recipe = (await request("/api/recipes")).data.find(
      (item: any) => item.id === "manual-history-recipe",
    );
    expect(recipe.cookedDates).toEqual(["2025-08-10T11:30:00.000Z"]);

    const custom = await request("/api/history", "POST", {
      recipeName: "没有菜谱的夜宵",
      cookedAt: "2025-08-11T12:00:00.000Z",
      notes: "临时发挥",
    });
    expect(custom.status).toBe(201);
    expect(custom.data).toMatchObject({
      recipeId: null,
      recipeName: "没有菜谱的夜宵",
      notes: "临时发挥",
    });

    await request("/api/history", "POST", {
      recipeName: "Sort B",
      cookedAt: "2025-08-13T12:00:00.000Z",
      notes: "排序测试",
    });
    await request("/api/history", "POST", {
      recipeName: "Sort A",
      cookedAt: "2025-08-12T12:00:00.000Z",
      notes: "排序测试",
    });
    const sortedByName = await request(
      "/api/history?view=records&q=Sort&sort=name&pageSize=20",
    );
    expect(sortedByName.data).toMatchObject({
      sort: "name",
      pageSize: 20,
      total: 2,
    });
    expect(sortedByName.data.items.map((item: any) => item.recipeName)).toEqual(
      ["Sort A", "Sort B"],
    );
    const sortedOldest = await request(
      "/api/history?view=records&q=Sort&sort=oldest&pageSize=20",
    );
    expect(sortedOldest.data.items.map((item: any) => item.recipeName)).toEqual(
      ["Sort A", "Sort B"],
    );
  });

  test("restores history from old backups without duplicating it", async () => {
    const backup = {
      recipes: [
        {
          id: "legacy-backup-recipe",
          name: "旧备份菜",
          ingredients: [],
          steps: [],
          cookedDates: ["2025-01-02T03:04:05.000Z", "2025-01-02T03:04:05.000Z"],
        },
      ],
      inventory: [],
      todayMenu: [],
      unitConversions: [],
    };
    const first = await request("/api/import", "POST", backup);
    const second = await request("/api/import", "POST", backup);
    expect(first.data.history).toBe(2);
    expect(second.data.history).toBe(0);
    const history = await request("/api/history");
    expect(
      history.data.filter(
        (item: any) => item.recipeId === "legacy-backup-recipe",
      ),
    ).toHaveLength(2);
  });
});

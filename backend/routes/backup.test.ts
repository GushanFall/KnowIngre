import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { startServerTests, stopServerTests, request } from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("safe import", () => {
  test("updates matching IDs and keeps unrelated data", async () => {
    await request("/api/recipes", "POST", {
      id: "import-existing",
      name: "旧名称",
      ingredients: [],
      steps: [],
    });
    await request("/api/recipes", "POST", {
      id: "import-unrelated",
      name: "保留菜谱",
      ingredients: [],
      steps: [],
    });
    const result = await request("/api/import", "POST", {
      recipes: [
        { id: "import-existing", name: "新名称", ingredients: [], steps: [] },
        { id: "import-new", name: "新增菜谱", ingredients: [], steps: [] },
      ],
      inventory: [
        {
          id: "import-stock",
          name: "牛奶",
          amount: "1L",
          unit: "L",
          category: "蛋奶",
        },
      ],
      todayMenu: ["import-new"],
      unitConversions: [],
    });
    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({
      recipesCreated: 1,
      recipesUpdated: 1,
      inventoryCreated: 1,
    });
    const recipes = await request("/api/recipes");
    expect(
      recipes.data.find((entry: any) => entry.id === "import-existing").name,
    ).toBe("新名称");
    expect(
      recipes.data.some((entry: any) => entry.id === "import-unrelated"),
    ).toBe(true);
    const inventory = await request("/api/inventory");
    expect(
      inventory.data.find((entry: any) => entry.id === "import-stock"),
    ).toMatchObject({ amount: "1", unit: "L" });
  });
});

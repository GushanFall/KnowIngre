import { expect, test } from "bun:test";
import { buildCookPlan } from "../../backend/cooking";
import { cookDrafts, cookDeductions, cookStockNotices } from "./cooking";
import type { CookItem, KitchenData } from "../types";
import {
  initialKitchenSnapshot,
  kitchenSnapshotReducer,
  refreshErrorMessage,
} from "../state/data";

const inventory = [
  {
    id: "stock",
    name: "番茄",
    amount: "3",
    unit: "个",
    category: "蔬菜",
    version: 4,
  },
];
const unresolved = () =>
  buildCookPlan([{ name: "番茄", amount: "300g" }], inventory, [])
    .items as CookItem[];
test("stock notices list ingredients shared by multiple recipes only once", () => {
  const items = buildCookPlan(
    [
      { name: "土豆", amount: "1个" },
      { name: "姜", amount: "1片" },
      { name: "土豆（去皮）", amount: "2个" },
      { name: "生抽", amount: "2勺" },
      { name: "姜", amount: "2片" },
    ],
    [{ id: "soy", name: "生抽", amount: "适量", category: "调料" }],
    [],
  ).items as CookItem[];
  const soy = items.find((item) => item.name === "生抽")!;
  expect(cookStockNotices([...items, { ...soy, name: "生 抽" }])).toEqual({
    missing: ["土豆", "姜"],
    pantry: ["生抽"],
  });
});
test("unresolved units require explicit remaining stock or keep/remove intent", () => {
  const items = unresolved();
  const drafts = cookDrafts(items);
  expect(() => cookDeductions(items, drafts)).toThrow("剩余量");
  drafts.stock.action = "skip";
  expect(cookDeductions(items, drafts)[0]).toMatchObject({
    inventoryId: "stock",
    inventoryVersion: 4,
    remaining: "",
    remove: false,
  });
  drafts.stock.action = "remove";
  expect(cookDeductions(items, drafts)[0].remove).toBe(true);
});
test("recalculation preserves explicit edits only when inventory version still matches", () => {
  const items = unresolved();
  const drafts = cookDrafts(items);
  drafts.stock = { ...drafts.stock, remaining: "1.5", edited: true };
  expect(cookDrafts(items, drafts).stock.remaining).toBe("1.5");
  expect(
    cookDrafts(
      items.map((item) => ({ ...item, inventoryVersion: 5 })),
      drafts,
    ).stock.remaining,
  ).toBe("");
});
test("a newly saved ingredient rule recomputes defaults rather than preserving a blank draft", () => {
  const drafts = cookDrafts(unresolved());
  drafts.stock.edited = true;
  const converted = buildCookPlan(
    [{ name: "番茄", amount: "300g" }],
    inventory,
    [{ ingredient_key: "番茄", from_unit: "个", to_unit: "g", factor: 200 }],
  ).items;
  expect(cookDrafts(converted, drafts).stock.remaining).toBe("1.5");
});
test("multiple recipes sharing inventory produce exactly one final deduction without rounding", () => {
  const items = buildCookPlan(
    [
      { name: "番茄", amount: "100g" },
      { name: "番茄", amount: "200g" },
    ],
    inventory,
    [{ ingredient_key: "番茄", from_unit: "个", to_unit: "g", factor: 200 }],
  ).items;
  const deductions = cookDeductions(items, cookDrafts(items));
  expect(deductions).toHaveLength(1);
  expect(deductions[0]).toMatchObject({
    inventoryId: "stock",
    remaining: "1.5",
    unit: "个",
  });
});
test("clearing a precomputed ready remainder cannot silently skip deduction", () => {
  const items = buildCookPlan(
    [{ name: "番茄", amount: "1个" }],
    inventory,
    [],
  ).items;
  const drafts = cookDrafts(items);
  drafts.stock.remaining = "  ";
  expect(() => cookDeductions(items, drafts)).toThrow("剩余量");
});

test("changing any grouped demand invalidates an edited remainder even if stock and converted total match", () => {
  const plan = (first: string, second: string) =>
    buildCookPlan(
      [
        { name: "番茄", amount: first },
        { name: "番茄", amount: second },
      ],
      inventory,
      [{ ingredient_key: "番茄", from_unit: "个", to_unit: "g", factor: 200 }],
    ).items;
  const original = plan("100g", "200g");
  const updated = plan("150g", "150g");
  expect(updated[0].convertedNeeded).toBe(original[0].convertedNeeded);
  expect(updated[0].inventoryVersion).toBe(original[0].inventoryVersion);
  const drafts = cookDrafts(original);
  drafts.stock = { ...drafts.stock, remaining: "2", edited: true };

  expect(cookDrafts(original, drafts).stock).toBe(drafts.stock);
  const recalculated = cookDrafts(updated, drafts);
  expect(recalculated.stock).toMatchObject({
    remaining: "",
    edited: false,
    needsReview: true,
  });
  expect(() => cookDeductions(updated, recalculated)).toThrow("剩余量");
  expect(cookDrafts(updated, recalculated).stock.remaining).toBe("");
});

test("changing a unit or conversion invalidates previously entered stock decisions", () => {
  const plan = (amount: string, factor?: number) =>
    buildCookPlan(
      [{ name: "番茄", amount }],
      inventory,
      factor
        ? [{ ingredient_key: "番茄", from_unit: "个", to_unit: "g", factor }]
        : [],
    ).items;
  const unresolved = plan("300g");
  const draft = cookDrafts(unresolved);
  draft.stock = { ...draft.stock, remaining: "2", edited: true };
  for (const updated of [plan("300ml"), plan("300g", 200)]) {
    expect(cookDrafts(updated, draft).stock).toMatchObject({
      remaining: "",
      needsReview: true,
    });
  }

  const original = plan("300g", 200);
  const converted = cookDrafts(original);
  converted.stock = { ...converted.stock, action: "skip", edited: true };
  const recalculated = cookDrafts(plan("300g", 300), converted);
  expect(recalculated.stock).toMatchObject({
    action: "deduct",
    remaining: "",
    needsReview: true,
  });
});

test("a failed refresh preserves the last snapshot and a post-write error survives a failed retry", () => {
  const data: KitchenData = {
    recipes: [],
    inventory: [],
    todayMenu: [],
    unitConversions: [],
    history: [],
    settings: { baseUrl: "", hasApiKey: false, model: "" },
  };
  const noSnapshot = kitchenSnapshotReducer(initialKitchenSnapshot, {
    type: "failed",
    message: "连接失败",
    kind: "refresh",
  });
  expect(noSnapshot.data).toBeNull();
  const ready = kitchenSnapshotReducer(noSnapshot, { type: "loaded", data });
  const pending = kitchenSnapshotReducer(ready, { type: "loading" });
  const failed = kitchenSnapshotReducer(pending, {
    type: "failed",
    message: "请求超时",
    kind: "after-write",
  });
  expect(failed.data).toBe(data);
  expect(failed.loading).toBe(false);
  expect(refreshErrorMessage(failed.error!)).toContain(
    "操作已保存，但数据刷新失败",
  );
  const retry = kitchenSnapshotReducer(
    kitchenSnapshotReducer(failed, { type: "loading" }),
    {
      type: "failed",
      message: "连接失败",
      kind: "refresh",
    },
  );
  expect(retry.data).toBe(data);
  expect(retry.error).toEqual({ message: "连接失败", kind: "after-write" });
  expect(
    kitchenSnapshotReducer(retry, { type: "loaded", data }).error,
  ).toBeNull();
});

test("a bootstrap response preserves any newer independently refreshed slice", () => {
  const data: KitchenData = {
    recipes: [],
    inventory: [],
    todayMenu: ["old"],
    unitConversions: [],
    history: [],
    settings: { baseUrl: "", hasApiKey: false, model: "" },
  };
  const ready = kitchenSnapshotReducer(initialKitchenSnapshot, {
    type: "loaded",
    data,
  });
  const patched = kitchenSnapshotReducer(ready, {
    type: "patch",
    data: { todayMenu: ["latest"] },
  });
  expect(patched.data?.recipes).toBe(data.recipes);
  const refreshed = kitchenSnapshotReducer(patched, {
    type: "loaded",
    data: { ...data, settings: { ...data.settings, model: "new" } },
    preserve: ["todayMenu"],
  });
  expect(refreshed.data?.todayMenu).toEqual(["latest"]);
  expect(refreshed.data?.settings.model).toBe("new");
});

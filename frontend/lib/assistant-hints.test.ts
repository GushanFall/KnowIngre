import { expect, test } from "bun:test";
import {
  assistantQuestionKey,
  buildAssistantHints,
  normalizeAssistantQuestions,
} from "./assistant-hints";
import type { HistoryEntry, Inventory, Recipe } from "../types";

const stock = (name: string, fields: Partial<Inventory> = {}): Inventory => ({
  id: name,
  name,
  unit: "g",
  amount: "500",
  category: "蔬菜",
  version: 1,
  ...fields,
});

const recipe = (name: string, fields: Partial<Recipe> = {}): Recipe => ({
  id: name,
  name,
  tags: [],
  ingredients: [],
  steps: [],
  notes: "",
  source: "manual",
  rating: 0,
  addedBy: "",
  updatedBy: "",
  cookedDates: [],
  ...fields,
});

const cooked = (recipeName: string, cookedAt: string): HistoryEntry => ({
  id: recipeName,
  recipeId: recipeName,
  recipeName,
  cookedAt,
  recipeTags: [],
  notes: "",
  username: null,
  userId: null,
});

function hints(
  overrides: Partial<Parameters<typeof buildAssistantHints>[0]> = {},
) {
  return buildAssistantHints({
    inventory: [],
    recipes: [],
    history: [],
    todayMenu: [],
    recentQuestions: [],
    useInventory: true,
    now: new Date(2026, 6, 23, 18),
    ...overrides,
  });
}

test("prioritizes usable low stock over newer full stock and excludes seasonings", () => {
  const result = hints({
    inventory: [
      stock("白菜", { updated_at: "2026-07-23T14:00:00Z" }),
      stock("猪肉", { amount: "60", updated_at: "2026-07-22T12:00:00Z" }),
      stock("鸡爪", { amount: "80", updated_at: "2026-07-23T10:00:00Z" }),
      stock("鸡爪", { amount: "30" }),
      stock("虾仁", { amount: "0" }),
      stock("生抽", { amount: "12", category: "调料" }),
    ],
  });
  expect(result.cards[0]).toEqual({
    label: "先用这些",
    prompt: "鸡爪、猪肉剩得不多了，怎么顺手用掉做一道家常菜？",
  });
  expect(result.placeholder).toContain("鸡爪");
});

test("otherwise suggests up to three most recently updated ingredients", () => {
  const { cards } = hints({
    inventory: [
      stock("土豆", { updated_at: "2026-07-19T00:00:00Z" }),
      stock("鸡蛋", { updated_at: "2026-07-23 00:00:00" }),
      stock("白菜", { updated_at: "2026-07-22T01:00:00Z" }),
      stock("猪肉", { updated_at: "2026-07-22T00:00:00Z" }),
    ],
  });
  expect(cards[0].prompt).toBe("手头还有鸡蛋、白菜、猪肉，能做哪些快手菜？");
});

test("uses today's menu ahead of history and suggests a complementary dish", () => {
  const result = hints({
    todayMenu: ["蛋炒饭", "unknown", "清蒸鱼"],
    recipes: [recipe("清蒸鱼"), recipe("蛋炒饭")],
    history: [cooked("番茄汤", "2026-07-22T18:00:00Z")],
  });
  expect(result.cards[1]).toEqual({
    label: "今日搭菜",
    prompt: "今天已经安排了蛋炒饭、清蒸鱼，再配一道汤或素菜，做什么合适？",
  });
  expect(result.placeholder).toContain("菜单");
});

test("uses the latest cooked dish when today's menu is empty", () => {
  const { cards } = hints({
    history: [
      cooked("蛋炒饭", "2026-07-09T12:00:00Z"),
      cooked("番茄汤", "2026-07-21T12:00:00Z"),
    ],
  });
  expect(cards[1].label).toBe("最近下厨");
  expect(cards[1].prompt).toContain("番茄汤");
});

test("finds the newest uncooked recipe and reserves a different recipe for exploration", () => {
  const { cards } = hints({
    recipes: [
      recipe("做过的菜", {
        created_at: "2026-07-23T00:00:00Z",
        cookedDates: ["2026-07-23"],
      }),
      recipe("最早的新菜", { created_at: "2026-07-14T00:00:00Z", rating: 4 }),
      recipe("最近的新菜", { created_at: "2026-07-21T00:00:00Z" }),
      recipe("其他新菜", { created_at: "2026-07-18T00:00:00Z", rating: 5 }),
    ],
  });
  expect(cards[1].label).toBe("新收菜谱");
  expect(cards[1].prompt).toContain("最近的新菜");
  expect(cards[2].label).toBe("菜谱探索");
  expect(cards[2].prompt).toContain("其他新菜");
});

test("remembers the latest distinct question, ignores invalid stored values, and caps history", () => {
  const recentQuestions = normalizeAssistantQuestions([
    "  怎么给汤调味？  ",
    "怎么给汤调味？",
    "Cook  fish",
    "cook fish",
    7,
    ...Array.from({ length: 10 }, (_, index) => `问题${index}`),
  ]);
  expect(recentQuestions).toHaveLength(8);
  expect(recentQuestions.slice(0, 2)).toEqual(["怎么给汤调味？", "Cook  fish"]);
  expect(normalizeAssistantQuestions({ questions: recentQuestions })).toEqual(
    [],
  );
  expect(hints({ recentQuestions }).cards[2]).toEqual({
    label: "上次问过",
    prompt: "怎么给汤调味？",
  });
  expect(assistantQuestionKey("a", null)).toEndWith(":personal");
  expect(assistantQuestionKey("a", "f1")).toEndWith(":family:f1");
  expect(
    new Set([
      assistantQuestionKey("a", "f1"),
      assistantQuestionKey("a", "f2"),
      assistantQuestionKey("b", "f1"),
    ]).size,
  ).toBe(3);
});

test("switching off inventory or having only seasonings uses a neutral fallback", () => {
  const turnedOff = hints({
    inventory: [stock("秘密食材")],
    useInventory: false,
  });
  const noMainIngredient = hints({
    inventory: [stock("盐", { category: "调料" })],
  });
  expect(turnedOff.cards[0]).toEqual(noMainIngredient.cards[0]);
  expect(JSON.stringify(turnedOff)).not.toContain("秘密食材");
  expect(turnedOff.cards[0].label).toBe("家常快手");
});

test.each([
  [4, "夜间备餐"],
  [5, "快手早餐"],
  [10, "午饭搭配"],
  [15, "今晚搭配"],
  [21, "夜间备餐"],
] as const)("uses the local time at %i:00 for the meal hint", (hour, label) => {
  expect(hints({ now: new Date(2026, 6, 23, hour) }).cards[3].label).toBe(
    label,
  );
});

test("provides four distinct helpful prompts and a placeholder for an empty kitchen", () => {
  const result = hints();
  expect(result.cards).toHaveLength(4);
  expect(new Set(result.cards.map(({ prompt }) => prompt)).size).toBe(4);
  expect(result.cards.map(({ label }) => label)).toEqual([
    "家常快手",
    "家常搭菜",
    "学个做法",
    "今晚搭配",
  ]);
  expect(result.placeholder).toContain("做法");
});

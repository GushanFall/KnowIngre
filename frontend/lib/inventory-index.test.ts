import { expect, test } from "bun:test";
import {
  ingredientNamesMatch,
  normalizeIngredientKey,
} from "../../shared/unit-conversion";
import type { Inventory } from "../types";
import { inventoryNameIndex } from "./utils";

test("index preserves exact, substring, and single-character stock matching", () => {
  const names = [
    "洋葱",
    " 大米（剩余） ",
    "新鲜香菇",
    "蛋",
    "菠菜",
    "生姜",
    "（略）",
  ];
  const items = names.map((name, index): Inventory => ({
    id: String(index),
    name,
    amount: "1",
    unit: "个",
    category: "其他",
    version: 1,
  }));
  const index = inventoryNameIndex(items);
  for (const query of [
    "葱",
    "洋葱",
    "大米",
    "米",
    "小米",
    "香菇",
    "鲜香菇",
    "鸡蛋",
    "新鲜菠菜",
    "姜",
    "白萝卜",
    "（略）",
  ]) {
    const expected = names.some(
      (name) =>
        normalizeIngredientKey(query) === normalizeIngredientKey(name) ||
        ingredientNamesMatch(query, name),
    );
    expect(index.has(query)).toBe(expected);
    expect(index.has(query)).toBe(expected);
  }
});

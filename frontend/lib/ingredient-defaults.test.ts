import { expect, test } from "bun:test";
import {
  categoryUnitPresets,
  inferIngredientDefaults,
} from "./ingredient-defaults";

test.each([
  ["鸡蛋", "蛋奶", "个"],
  ["牛奶", "蛋奶", "ml"],
  ["芝士", "蛋奶", "g"],
  ["五花肉", "肉类", "g"],
  ["鸡爪（冰鲜）", "肉类", "g"],
  ["大虾", "水产", "g"],
  ["带鱼", "水产", "条"],
  ["洋葱", "蔬菜", "个"],
  ["  香 葱 ", "蔬菜", "把"],
  ["胡萝卜", "蔬菜", "根"],
  ["豆腐", "豆制品", "块"],
  ["腐竹", "豆制品", "袋"],
  ["干腐竹", "干货", "袋"],
  ["干米粉", "主食", "g"],
  ["大米", "主食", "袋"],
  ["干辣椒", "干货", "袋"],
  ["生抽", "调料", "瓶"],
  ["冰糖", "调料", "袋"],
] as const)(
  "infers a kitchen category and unit for %s",
  (name, category, unit) => {
    expect(inferIngredientDefaults(name)).toEqual({ category, unit });
  },
);

test("leaves unknown names alone and supplies presets for legacy categories", () => {
  expect(inferIngredientDefaults("")).toBeNull();
  expect(inferIngredientDefaults("自家半成品")).toBeNull();
  expect(categoryUnitPresets("水产")).toEqual(["g", "条", "只", "斤"]);
  expect(categoryUnitPresets("调味料")).toEqual(categoryUnitPresets("调料"));
  expect(categoryUnitPresets("旧分类")).toEqual(categoryUnitPresets("其他"));
});

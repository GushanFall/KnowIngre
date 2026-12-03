import {
  ingredientKeysMatch,
  normalizeIngredientKey,
} from "../../shared/unit-conversion";
import type { HistoryEntry, Inventory, Recipe } from "../types";
export const categories = [
  "蔬菜",
  "肉类",
  "水产",
  "蛋奶",
  "豆制品",
  "熟食",
  "主食",
  "干货",
  "调料",
  "其他",
];
export const presetTags = [
  "家常菜",
  "快手菜",
  "下饭菜",
  "清淡",
  "素菜",
  "荤菜",
  "汤羹",
  "凉菜",
  "蒸菜",
  "炖菜",
  "炒菜",
  "烘焙",
  "早餐",
  "面食",
  "甜品",
  "健身",
  "减脂",
  "宴客",
  "周末",
  "一人食",
];
export const isPantry = (category: string) =>
  ["调料", "调味料", "调味品"].includes(category);
export function inventoryNameIndex(inventory: Inventory[]) {
  const exact = new Set(
    inventory.map((item) => normalizeIngredientKey(item.name)),
  );
  const endings = new Map<string, Set<string>>();
  const bigrams = new Map<string, Set<string>>();
  const cache = new Map<string, boolean>();

  function add(index: Map<string, Set<string>>, token: string, key: string) {
    let bucket = index.get(token);
    if (!bucket) index.set(token, (bucket = new Set()));
    bucket.add(key);
  }
  for (const key of exact) {
    add(endings, key.slice(-1), key);
    for (let i = 0; i + 1 < key.length; i++)
      add(bigrams, key.slice(i, i + 2), key);
  }

  return {
    has(name: string) {
      const key = normalizeIngredientKey(name);
      if (exact.has(key)) return true;
      const match = cache.get(key);
      if (match !== undefined) return match;

      // Substring matches share a bigram. One-character matches only apply
      // at the end of the longer name, subject to the same cooking rules.
      const suffix = key.slice(-1);
      const candidates = new Set(
        key.length === 1
          ? endings.get(suffix)
          : exact.has(suffix)
            ? [suffix]
            : [],
      );
      for (let i = 0; i + 1 < key.length; i++) {
        for (const candidate of bigrams.get(key.slice(i, i + 2)) ?? [])
          candidates.add(candidate);
      }
      const found = [...candidates].some((candidate) =>
        ingredientKeysMatch(key, candidate),
      );
      cache.set(key, found);
      return found;
    },
  };
}

export function missingIngredients(
  recipe: Recipe,
  inventory: ReturnType<typeof inventoryNameIndex>,
) {
  return recipe.ingredients.filter(
    (item) => !item.optional && !inventory.has(item.name),
  );
}
export function isLowStock(item: Inventory) {
  if (isPantry(item.category)) return false;
  const value = Number.parseFloat(item.amount);
  if (!Number.isFinite(value)) return false;
  const unit = (item.unit || "").toLowerCase();
  return (
    value <=
    (["g", "ml", "克", "毫升"].includes(unit)
      ? 100
      : ["kg", "l", "千克", "升"].includes(unit)
        ? 0.2
        : [
              "个",
              "只",
              "枚",
              "条",
              "块",
              "袋",
              "盒",
              "包",
              "斤",
              "把",
              "瓶",
            ].includes(unit)
          ? 1
          : 0)
  );
}
export function localDate(value: string | Date = new Date()) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function localDateTime(value: string | Date = new Date()) {
  const date = new Date(value);
  return `${localDate(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
export function relativeDate(value?: string) {
  if (!value) return "第一次尝试";
  const date = new Date(value);
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  return days <= 0
    ? "今天"
    : days === 1
      ? "昨天"
      : days < 30
        ? `${days} 天前`
        : date.toLocaleDateString("zh-CN");
}
export function historyStreak(items: HistoryEntry[]) {
  const days = [...new Set(items.map((item) => localDate(item.cookedAt)))]
    .sort()
    .reverse();
  if (!days.length) return 0;
  const today = new Date(`${localDate()}T00:00:00`);
  let cursor = new Date(`${days[0]}T00:00:00`);
  if (Math.round((+today - +cursor) / 86400000) > 1) return 0;
  let count = 1;
  for (const day of days.slice(1)) {
    cursor.setDate(cursor.getDate() - 1);
    if (localDate(cursor) !== day) break;
    count++;
  }
  return count;
}

const seasoningNames = [
  "盐",
  "糖",
  "酱油",
  "生抽",
  "老抽",
  "醋",
  "料酒",
  "蚝油",
  "味精",
  "鸡精",
  "胡椒粉",
  "花椒",
  "八角",
  "桂皮",
  "香叶",
  "淀粉",
  "香油",
  "芝麻油",
  "花椒油",
  "食用油",
  "菜籽油",
  "花生油",
  "大豆油",
  "色拉油",
  "猪油",
  "豆瓣酱",
  "黄豆酱",
  "甜面酱",
  "番茄酱",
  "辣椒酱",
  "蒜蓉酱",
  "姜",
  "葱",
  "蒜",
  "干辣椒",
  "小米辣",
  "白芝麻",
  "鸡粉",
  "十三香",
  "五香粉",
  "孜然",
  "咖喱",
];
export const isSeasoning = (name: string) =>
  seasoningNames.some((key) => normalizeIngredientKey(name).includes(key));

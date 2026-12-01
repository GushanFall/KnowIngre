import { expect, test } from "bun:test";
import { matchDishStyle } from "./dish-icon";

test.each([
  ["干锅花菜", [], "hotpot", "火锅／干锅", "cinnabar"],
  ["番茄牛腩汤", ["荤菜"], "soup", "汤煲／粥羹", "clay"],
  ["南昌炒粉", ["赣菜"], "noodle", "粉面", "wheat"],
  ["清蒸鲈鱼", ["海鲜"], "steam", "蒸菜", "bamboo"],
  ["拍黄瓜", [], "cold", "凉菜／小碟", "jade"],
  ["油焖大虾", [], "seafood", "海鲜水产", "celadon"],
  ["蛋炒饭", [], "rice", "饭类／主食", "rice"],
  ["生日蛋糕", [], "bake", "烘焙／甜品", "apricot"],
  ["水煮肉片", [], "spicy", "川湘香辣", "persimmon"],
  ["清炒时蔬", [], "veggie", "清炒／素菜", "moss"],
  ["红烧排骨", [], "meat", "炖煮／荤菜", "amber"],
  ["西红柿炒蛋", ["快手", "家常"], "default", "家常菜", "porcelain"],
] as const)(
  "matches the dish style for %s",
  (name, tags, kind, label, tone) => {
    expect(matchDishStyle({ name, tags: [...tags] })).toEqual({
      kind,
      label,
      tone,
    });
  },
);

test.each([
  ["麻婆豆腐", "spicy"],
  ["鱼香肉丝", "spicy"],
  ["剁椒鱼头", "seafood"],
  ["粉蒸排骨", "steam"],
  ["奶香面包", "bake"],
  ["腊味煲仔饭", "rice"],
  ["虾仁炒饭", "rice"],
  ["海鲜焗饭", "rice"],
  ["咖喱鸡盖浇饭", "rice"],
  ["鸡蛋羹", "soup"],
  ["鸡爪煲", "soup"],
  ["土豆烧排骨", "meat"],
  ["蛋挞", "bake"],
  ["蒸蛋糕", "bake"],
  ["汤种吐司", "bake"],
  ["手撕包菜", "veggie"],
  ["焖锅大虾", "hotpot"],
] as const)("distinguishes overlapping keywords in %s", (name, kind) => {
  expect(matchDishStyle({ name }).kind).toBe(kind);
});

test("uses category priority across both names and tags", () => {
  expect(matchDishStyle({ name: "南昌炒粉", tags: ["主食"] }).kind).toBe(
    "noodle",
  );
  expect(matchDishStyle({ name: "杂粮拼盘", tags: ["主食"] }).kind).toBe(
    "rice",
  );
  expect(matchDishStyle({ name: "豆腐", tags: ["家常", " 粉面 "] }).kind).toBe(
    "noodle",
  );
  expect(
    matchDishStyle({ name: "鱼香茄子", tags: ["湘菜", "海鲜"] }).kind,
  ).toBe("seafood");
});

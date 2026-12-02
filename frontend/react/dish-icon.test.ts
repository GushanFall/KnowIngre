import { expect, test } from "bun:test";
import { matchDishStyle } from "./dish-icon";

test.each([
  ["干锅花菜", "hotpot", "cinnabar"],
  ["番茄牛腩汤", "soup", "clay"],
  ["南昌炒粉", "noodle", "wheat"],
  ["小笼包", "steam", "bamboo"],
  ["拍黄瓜", "cold", "jade"],
  ["清蒸鲈鱼", "seafood", "celadon"],
  ["油焖大虾", "shrimp", "shell"],
  ["蛋炒饭", "rice", "rice"],
  ["生日蛋糕", "bake", "apricot"],
  ["水煮肉片", "spicy", "persimmon"],
  ["清炒时蔬", "veggie", "moss"],
  ["红烧排骨", "meat", "amber"],
  ["黄焖鸡", "poultry", "roast"],
  ["西红柿炒蛋", "egg", "yolk"],
  ["麻婆豆腐", "tofu", "soy"],
  ["水饺", "dumpling", "dough"],
  ["孜然烤串", "bbq", "ember"],
  ["酸梅汤", "drink", "tea"],
  ["皮蛋瘦肉粥", "porridge", "oat"],
  ["全家福拼盘", "default", "porcelain"],
] as const)("matches the dish style for %s", (name, kind, tone) => {
  expect(matchDishStyle({ name })).toMatchObject({ kind, tone });
});

test.each([
  ["鱼香肉丝", "spicy"],
  ["剁椒鱼头", "seafood"],
  ["酸菜鱼", "seafood"],
  ["香煎带鱼", "seafood"],
  ["凉拌海带丝", "cold"],
  ["粉蒸排骨", "steam"],
  ["灌汤包", "steam"],
  ["奶香面包", "bake"],
  ["腊味煲仔饭", "rice"],
  ["虾仁炒饭", "rice"],
  ["海鲜焗饭", "rice"],
  ["咖喱鸡盖浇饭", "rice"],
  ["鸡蛋羹", "egg"],
  ["丝瓜炒蛋", "egg"],
  ["荷包蛋", "egg"],
  ["皮蛋", "cold"],
  ["鸡爪煲", "soup"],
  ["菌菇炖鸡", "poultry"],
  ["白切鸡", "poultry"],
  ["啤酒鸭", "poultry"],
  ["红烧鸡翅", "poultry"],
  ["土豆烧排骨", "meat"],
  ["红烧猪蹄", "meat"],
  ["小炒黄牛肉", "meat"],
  ["蛋挞", "bake"],
  ["蒸蛋糕", "bake"],
  ["汤种吐司", "bake"],
  ["手撕包菜", "veggie"],
  ["蚝油生菜", "veggie"],
  ["蒜蓉粉丝蒸虾", "shrimp"],
  ["白灼虾", "shrimp"],
  ["三文鱼", "seafood"],
  ["焖锅大虾", "hotpot"],
  ["香辣花甲", "shrimp"],
  ["清蒸生蚝", "shrimp"],
  ["香煎鱿鱼", "shrimp"],
  ["砂锅豆腐", "tofu"],
  ["丝瓜豆腐汤", "soup"],
  ["韭菜锅贴", "dumpling"],
  ["鲜虾云吞", "dumpling"],
  ["芝麻汤圆", "dumpling"],
  ["铁板鱿鱼", "bbq"],
  ["空气炸锅烤翅", "bbq"],
  ["燕麦拿铁", "drink"],
  ["豆浆", "drink"],
  ["海鲜粥", "porridge"],
  ["白粥", "porridge"],
] as const)("distinguishes overlapping keywords in %s", (name, kind) => {
  expect(matchDishStyle({ name }).kind).toBe(kind);
});

test.each([
  "四季豆",
  "豆角",
  "丝瓜",
  "西葫芦",
  "茄子",
  "土豆丝",
  "莲藕",
  "蘑菇",
  "香菇",
  "金针菇",
  "木耳",
  "豆芽",
  "冬瓜",
  "苦瓜",
  "青椒",
  "花菜",
  "秋葵",
  "胡萝卜",
  "番茄",
])("recognizes the vegetable %s", (vegetable) => {
  expect(matchDishStyle({ name: `家常${vegetable}` }).kind).toBe("veggie");
});

test("uses tags as fallback for ambiguous names", () => {
  expect(matchDishStyle({ name: "南昌炒粉", tags: ["主食"] }).kind).toBe(
    "noodle",
  );
  expect(matchDishStyle({ name: "杂粮拼盘", tags: ["主食"] }).kind).toBe(
    "rice",
  );
  expect(
    matchDishStyle({ name: "杂粮拼盘", tags: ["主食", " 粉面 "] }).kind,
  ).toBe("noodle");
  expect(matchDishStyle({ name: "豆腐", tags: ["家常", " 粉面 "] }).kind).toBe(
    "tofu",
  );
  expect(
    matchDishStyle({ name: "鱼香茄子", tags: ["湘菜", "海鲜"] }).kind,
  ).toBe("spicy");
});

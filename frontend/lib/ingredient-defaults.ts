import { normalizeIngredientKey } from "../../shared/unit-conversion";

const unitPresets = {
  蔬菜: ["个", "颗", "把", "根", "g", "斤", "块"],
  肉类: ["g", "斤", "块", "盒"],
  水产: ["g", "条", "只", "斤"],
  蛋奶: ["个", "盒", "ml", "瓶", "g"],
  豆制品: ["块", "袋", "g", "盒", "张"],
  熟食: ["份", "盒", "g", "块"],
  主食: ["g", "袋", "kg", "碗"],
  干货: ["g", "袋", "盒", "朵"],
  调料: ["瓶", "袋", "g", "ml", "适量"],
  其他: ["g", "个", "袋", "盒", "瓶", "ml"],
} as const;

type Category = keyof typeof unitPresets;
type IngredientDefaults = { category: Category; unit: string };

const rules: readonly (readonly [RegExp, Category, string])[] = [
  [
    /生抽|老抽|酱油|蚝油|料酒|醋|食用油|花生油|菜籽油|橄榄油|香油|豆瓣酱|辣椒酱/,
    "调料",
    "瓶",
  ],
  [
    /^(?:食用?|精制)?盐$|海盐|细盐|冰糖|白糖|红糖|^糖$|八角|桂皮|香叶|花椒|胡椒|孜然|五香粉|味精|鸡精/,
    "调料",
    "袋",
  ],
  [/卤牛肉|烧鸭|烤鸭|熟食/, "熟食", "份"],
  [/鸡蛋|鸭蛋|鹌鹑蛋|鹅蛋|咸蛋|皮蛋|^蛋$/, "蛋奶", "个"],
  [/牛奶|鲜奶|羊奶|酸奶|淡奶油/, "蛋奶", "ml"],
  [/芝士|奶酪|黄油/, "蛋奶", "g"],
  [/大虾|河虾|虾仁|明虾|基围虾|蛤蜊|花蛤|生蚝|扇贝|鱿鱼|章鱼|蟹/, "水产", "g"],
  [/鲈鱼|带鱼|鲫鱼|鲤鱼|黄花鱼|鳕鱼|鲳鱼/, "水产", "条"],
  [
    /猪肉|五花肉|里脊|牛肉|牛腩|牛腱|排骨|鸡爪|鸡胸|鸡腿|鸡翅|羊肉|鸭肉/,
    "肉类",
    "g",
  ],
  [/米饭|米粉|米线|面条|面粉|面包粉|挂面|馒头|燕麦|糯米/, "主食", "g"],
  [/大米|小米|面饼/, "主食", "袋"],
  [/干腐竹|木耳|^(?:干)?香菇$|粉丝|干辣椒|银耳|干贝|海带干/, "干货", "袋"],
  [/豆腐|豆干|豆皮/, "豆制品", "块"],
  [/腐竹|千张/, "豆制品", "袋"],
  [
    /洋葱|番茄|西红柿|土豆|马铃薯|白菜|西兰花|花菜|青椒|甜椒|茄子/,
    "蔬菜",
    "个",
  ],
  [/青菜|菠菜|生菜|油麦菜|香菜|^小?葱$|香葱|大葱/, "蔬菜", "把"],
  [/胡萝卜|白萝卜|黄瓜|芹菜|玉米/, "蔬菜", "根"],
  [/^(?:生|老|嫩|鲜)?姜$|姜片/, "蔬菜", "块"],
  [/^(?:大|鲜)?蒜$|蒜头|蒜瓣/, "蔬菜", "颗"],
];

export function inferIngredientDefaults(
  name: string,
): IngredientDefaults | null {
  const ingredient = normalizeIngredientKey(name);
  const match = rules.find(([pattern]) => pattern.test(ingredient));
  return match ? { category: match[1], unit: match[2] } : null;
}

export function categoryUnitPresets(category: string): readonly string[] {
  const key =
    category === "调味料" || category === "调味品" ? "调料" : category;
  return Object.hasOwn(unitPresets, key)
    ? unitPresets[key as Category]
    : unitPresets.其他;
}

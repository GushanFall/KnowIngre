// Keep the categories in matching order. The exclusions protect compound dish
// names whose individual characters would otherwise match an earlier rule.
const categories = [
  {
    kind: "hotpot",
    label: "火锅／干锅",
    tone: "cinnabar",
    pattern: /火锅|干锅|香锅|冒菜|麻辣烫|寿喜锅|焖锅|锅仔|毛血旺/,
  },
  {
    kind: "soup",
    label: "汤煲／粥羹",
    tone: "clay",
    pattern: /汤(?!圆|种)|羹|煲(?!仔饭)|粥/,
  },
  {
    kind: "rice",
    label: "饭类／主食",
    tone: "rice",
    pattern:
      /炒饭|盖饭|盖浇饭|煲仔饭|焗饭|焖饭|拌饭|烩饭|手抓饭|饭团|寿司|米饭|主食/,
  },
  {
    kind: "noodle",
    label: "粉面",
    tone: "wheat",
    pattern: /粉(?!蒸)|面(?!包|筋|饼)|米线|乌冬/,
  },
  {
    kind: "steam",
    label: "蒸菜",
    tone: "bamboo",
    pattern: /蒸(?!蛋糕)|饺|(?<!面)包(?!菜|心菜)|烧卖/,
  },
  {
    kind: "cold",
    label: "凉菜／小碟",
    tone: "jade",
    pattern: /凉拌|凉菜|沙拉|皮蛋|拍黄瓜|卤|泡菜|小菜/,
  },
  {
    kind: "seafood",
    label: "海鲜水产",
    tone: "celadon",
    pattern: /虾|鱼(?!香)|蟹|贝|蛤|蚬|鱿|海鲜|水产/,
  },
  {
    kind: "bake",
    label: "烘焙／甜品",
    tone: "apricot",
    pattern:
      /烘焙|蛋糕|面包|甜品|甜点|布丁|蛋挞|曲奇|饼干|吐司|华夫|松饼|披萨|蛋卷|饼/,
  },
  {
    kind: "spicy",
    label: "川湘香辣",
    tone: "persimmon",
    pattern: /川菜|湘菜|赣菜|辣|麻|水煮|宫保|回锅|鱼香|剁椒|口水/,
  },
  {
    kind: "veggie",
    label: "清炒／素菜",
    tone: "moss",
    pattern:
      /素菜|青菜|时蔬|清炒|菠菜|西兰花|白菜|生菜|空心菜|蒜蓉|包菜|包心菜/,
  },
  {
    kind: "meat",
    label: "炖煮／荤菜",
    tone: "amber",
    pattern: /红烧|炖|排骨|牛腩|牛肉|五花肉|猪肉|鸡|鸭|鹅|羊|肉|荤菜|宴客/,
  },
] as const;

const fallback = {
  kind: "default",
  label: "家常菜",
  tone: "porcelain",
} as const;

export type DishStyle = Pick<
  (typeof categories)[number] | typeof fallback,
  "kind" | "label" | "tone"
>;

export function matchDishStyle(recipe: {
  name: string;
  tags?: string[];
}): DishStyle {
  const terms = [recipe.name, ...(recipe.tags ?? [])].map((term) =>
    term.replace(/\s+/g, ""),
  );
  // A broad tag like “主食” should not override a specific dish type.
  const specific = categories.find(({ pattern }) =>
    terms.some((term) => term !== "主食" && pattern.test(term)),
  );
  const match =
    specific ??
    categories.find(({ pattern }) => terms.some((term) => pattern.test(term)));
  if (!match) return { ...fallback };
  const { kind, label, tone } = match;
  return { kind, label, tone };
}

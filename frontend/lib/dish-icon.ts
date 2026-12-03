// Match distinctive dish names before general ingredients and category tags.
const categories = [
  {
    kind: "hotpot",
    label: "火锅／干锅",
    tone: "cinnabar",
    pattern: /火锅|干锅|香锅|冒菜|麻辣烫|寿喜锅|焖锅|锅仔|毛血旺/,
  },
  {
    kind: "drink",
    label: "饮品",
    tone: "tea",
    pattern: /奶茶|咖啡|果汁|豆浆|果茶|酸梅汤|柠檬茶|拿铁|饮品/,
  },
  {
    kind: "porridge",
    label: "粥品",
    tone: "oat",
    pattern: /粥/,
  },
  {
    kind: "dumpling",
    label: "饺子／馄饨",
    tone: "dough",
    pattern: /饺|锅贴|馄饨|抄手|云吞|汤圆/,
  },
  {
    kind: "rice",
    label: "饭类／主食",
    tone: "rice",
    pattern:
      /炒饭|盖饭|盖浇饭|煲仔饭|焗饭|焖饭|拌饭|烩饭|蛋包饭|手抓饭|饭团|寿司|米饭/,
  },
  {
    kind: "bake",
    label: "烘焙／甜品",
    tone: "apricot",
    pattern:
      /烘焙|蛋糕|面包|甜品|甜点|布丁|蛋挞|曲奇|饼干|吐司|华夫|松饼|披萨|蛋卷|饼/,
  },
  {
    kind: "egg",
    label: "蛋类",
    tone: "yolk",
    pattern:
      /炒[鸡鸭]?蛋|滑蛋|煎[鸡鸭]?蛋|荷包蛋|茶叶蛋|玉子烧|[鸡鸭]?蛋羹|蒸[鸡鸭]?蛋|煮[鸡鸭]蛋|蛋花|^[鸡鸭]蛋$/,
  },
  {
    kind: "soup",
    label: "汤煲／羹",
    tone: "clay",
    pattern: /汤(?!圆|种|包)|羹|煲(?!仔饭)/,
  },
  {
    kind: "noodle",
    label: "粉面",
    tone: "wheat",
    pattern: /粉(?!蒸|丝|末)|面(?!包|筋|饼)|米线|乌冬|^[炒拌]?粉丝$/,
  },
  {
    kind: "bbq",
    label: "烧烤／铁板",
    tone: "ember",
    pattern:
      /烧烤|烤串|烤肉|烤翅|炭烤|孜然|铁板|空气炸锅.*烤|烤(?:羊|鸡|鸭|排骨|鱼|虾)/,
  },
  {
    kind: "shrimp",
    label: "虾蟹／贝类",
    tone: "shell",
    pattern: /虾|蟹|花甲|蛤|贝|蛏|蚬|青口|干贝|瑶柱|生蚝|牡蛎|鱿|墨鱼|鲍鱼/,
  },
  {
    kind: "seafood",
    label: "鱼类",
    tone: "celadon",
    pattern: /鱼(?!香)/,
  },
  {
    kind: "steam",
    label: "蒸菜",
    tone: "bamboo",
    pattern: /蒸|包子|烧卖|小笼包|灌汤包|生煎包/,
  },
  {
    kind: "cold",
    label: "凉菜／小碟",
    tone: "jade",
    pattern: /凉拌|凉菜|沙拉|皮蛋|拍黄瓜|卤|泡菜|小菜/,
  },
  {
    kind: "tofu",
    label: "豆制品",
    tone: "soy",
    pattern: /豆腐|豆干|香干|腐竹|千张|豆皮|豆花/,
  },
  {
    kind: "spicy",
    label: "川湘香辣",
    tone: "persimmon",
    pattern: /水煮肉片|鱼香|回锅|宫保(?!鸡)|口水(?!鸡)/,
    tagPattern: /川菜|湘菜|赣菜|香辣|麻辣|剁椒/,
  },
  {
    kind: "poultry",
    label: "鸡鸭／家禽",
    tone: "roast",
    pattern: /鸡(?!蛋|精)|鸭(?!蛋)|鹅/,
  },
  {
    kind: "meat",
    label: "猪牛羊肉",
    tone: "amber",
    pattern: /排骨|牛腩|牛肉|牛腱|牛排|五花肉|猪肉|猪蹄|羊|里脊|肉(?!桂)/,
    tagPattern: /荤菜|宴客/,
  },
  {
    kind: "veggie",
    label: "清炒／素菜",
    tone: "moss",
    pattern:
      /素菜|青菜|时蔬|清炒|菠菜|西兰花|白菜|生菜|空心菜|包菜|包心菜|四季豆|豆角|丝瓜|西葫芦|茄子|土豆丝|莲藕|蘑菇|香菇|金针菇|木耳|豆芽|冬瓜|苦瓜|青椒|花菜|秋葵|胡萝卜|番茄|西红柿|芹菜|韭菜|莴笋|芦笋|油麦菜/,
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
  const name = recipe.name.replace(/\s+/g, "");
  const tags = recipe.tags?.map((tag) => tag.replace(/\s+/g, "")) ?? [];
  const match =
    categories.find(({ pattern }) => pattern.test(name)) ??
    categories.find((category) =>
      tags.some(
        (tag) =>
          category.pattern.test(tag) ||
          ("tagPattern" in category && category.tagPattern.test(tag)),
      ),
    ) ??
    (tags.includes("主食")
      ? categories.find(({ kind }) => kind === "rice")
      : undefined);
  if (!match) return { ...fallback };
  const { kind, label, tone } = match;
  return { kind, label, tone };
}

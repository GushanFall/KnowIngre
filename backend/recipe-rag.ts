import { readFileSync } from "node:fs";
import { loadRecipeMarkdownDirectory, type KnowledgeRecipe } from "./recipe-kb";

const knowledgeFile = new URL("./data/recipe-kb.json", import.meta.url);
const aliases = new Map(
  Object.entries({
    西红柿: "番茄",
    马铃薯: "土豆",
    洋芋: "土豆",
    鸡蛋: "蛋",
    鸡翅中: "鸡翅",
    包心菜: "卷心菜",
    圆白菜: "卷心菜",
    高丽菜: "卷心菜",
    荷兰芹: "欧芹",
    西兰花: "西蓝花",
    藕片: "莲藕片",
    猪肋排: "排骨",
  }),
);
const aliasPattern = new RegExp([...aliases.keys()].join("|"), "g");
const variantPrefix =
  /^(?:湖南家常|家常版?|经典版?|正宗版?|简易版?|简单版|懒人版|南派|北派|徽派|低油版|无糖版)/;
const commonSeasonings =
  /^(?:水|开水|清水|盐|糖|白糖|冰糖|食用油|油|生抽|老抽|酱油|料酒|味精|胡椒|鸡精|葱|姜|蒜)$/;

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(aliasPattern, (hit) => aliases.get(hit)!);
}

function coreName(name: string) {
  return name
    .replace(/(?:的(?:家常)?做法|制作方法)$/, "")
    .replace(variantPrefix, "");
}

function grams(text: string) {
  const letters = Array.from(text);
  return new Set(letters.slice(1).map((letter, i) => letters[i] + letter));
}

function similarity(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared++;
  return (2 * shared) / (a.size + b.size || 1);
}

function ingredientKeywords(ingredients: string[]) {
  const tokens = ingredients.map((line) =>
    normalize(line.split(/[\s：:（(=\d]/, 1)[0]),
  );
  return [
    ...new Set(
      tokens.filter(
        (token) =>
          (token === "蛋" || token.length >= 2) &&
          token.length <= 12 &&
          !commonSeasonings.test(token),
      ),
    ),
  ];
}

function indexRecipes(recipes: KnowledgeRecipe[]) {
  return recipes.map((recipe) => {
    const title = normalize(recipe.name);
    const core = coreName(title);
    return {
      recipe,
      title,
      core,
      grams: grams(core),
      keywords: ingredientKeywords(recipe.ingredients),
    };
  });
}

type IndexedRecipes = ReturnType<typeof indexRecipes>;
let builtin: IndexedRecipes | undefined;
let customIndex: IndexedRecipes = [];
let customPath: string | undefined;

function knowledgeIndex() {
  if (!builtin) {
    try {
      builtin = indexRecipes(JSON.parse(readFileSync(knowledgeFile, "utf8")));
    } catch {
      // Generating without references still works if the bundled data is absent.
      builtin = [];
    }
  }
  const configured = process.env.KNOWINGRE_CUSTOM_KB_DIR?.trim();
  if (configured !== customPath) {
    customPath = configured;
    customIndex = [];
    if (configured) {
      try {
        customIndex = indexRecipes(
          loadRecipeMarkdownDirectory(configured, true),
        );
      } catch {
        // Local notes are optional and must not block AI requests.
      }
    }
  }
  return [...customIndex, ...builtin];
}

function swappedFryIngredients(
  query: string,
  title: string,
  keywords: string[],
) {
  const q = query.split("炒");
  const t = title.split("炒");
  return (
    q.length === 2 &&
    t.length === 2 &&
    q[0] === t[1] &&
    q[1] === t[0] &&
    q.every((part) => keywords.includes(part))
  );
}

function recipeLimit(limit: number) {
  return Number.isFinite(limit)
    ? Math.max(0, Math.min(2, Math.trunc(limit)))
    : 0;
}

export function retrieveRecipesForDish(
  dishName: string,
  limit = 2,
): KnowledgeRecipe[] {
  const title = normalize(dishName);
  const core = coreName(title);
  const count = recipeLimit(limit);
  if (core.length < 2 || !count) return [];
  const queryGrams = grams(core);

  const candidates = knowledgeIndex()
    .flatMap((entry) => {
      const exact = title === entry.title;
      const substring =
        title.includes(entry.title) || entry.title.includes(title);
      const sameDish = core === entry.core;
      const reversed =
        !sameDish && swappedFryIngredients(core, entry.core, entry.keywords);
      // Shared bigrams and ingredients rank eligible matches. They never qualify
      // different dishes by themselves, even when the main ingredient matches.
      if (!exact && !sameDish && !reversed) return [];
      const nameScore = exact ? 3 : sameDish ? (substring ? 2 : 1.8) : 1;
      const ingredients = entry.keywords.filter((keyword) =>
        core.includes(keyword),
      );
      const score =
        nameScore +
        similarity(queryGrams, entry.grams) * 0.6 +
        Math.min(3, ingredients.length) * 0.08;
      return [{ entry, score }];
    })
    .sort((a, b) => b.score - a.score);

  const results = new Map<string, KnowledgeRecipe>();
  for (const { entry } of candidates) {
    if (!results.has(entry.title)) results.set(entry.title, entry.recipe);
    if (results.size === count) break;
  }
  return [...results.values()];
}

const questionPrefix =
  /^(?:(?:请问|请告诉我|想知道|我想知道|我想做|我想试试|今天想做|今晚想做|教我|想请教)(?:一下)?\s*)+/;
const questionTail =
  /(?:的?做法(?:是什么)?|该?怎么.+|怎样.+|如何.+|该?要?用?多少.+|要?煮多久|要?炖多久|用什么火.*|火候.*|需要.+|要焯水吗|怎么做菜谱)$/;
const leadingMethod =
  /^(?:应该)?(?:怎么做|如何做|怎样做|怎么煮|如何烹饪)\s*(?:一道)?/;

export function retrieveRecipesForQuestion(
  message: string,
  limit = 2,
): KnowledgeRecipe[] {
  const count = recipeLimit(limit);
  if (!count) return [];
  const parts = message
    .trim()
    .split(/[，,。！？!?；;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const named: string[] = [];
  for (const part of parts) {
    const question = part
      .replace(questionPrefix, "")
      .replace(/[《》「」【】“”"]/g, "")
      .trim();
    const dish = question
      .replace(leadingMethod, "")
      .replace(questionTail, "")
      .trim();
    if (dish !== question || parts.length === 1) named.push(dish);
    if (
      /(?:怎么|怎样|如何)炒糖色|^炒糖色(?:用什么火|要多久|火候)/.test(question)
    )
      named.push("炒糖色");
  }

  const results = new Map<string, KnowledgeRecipe>();
  for (const name of named) {
    for (const recipe of retrieveRecipesForDish(name, count))
      results.set(recipe.id, recipe);
    if (results.size >= count) break;
  }
  return [...results.values()].slice(0, count);
}

function clip(text: string, length: number) {
  if (length <= 0) return "";
  if (text.length <= length) return text;
  const end = text.slice(0, length - 1).replace(/[\uD800-\uDBFF]$/, "");
  return end + "…";
}

function summarizeSteps(steps: string[], budget: number) {
  const all = steps.join("；");
  if (all.length <= budget || steps.length <= 1) return clip(all, budget);
  const count = Math.min(steps.length, Math.max(2, Math.floor(budget / 58)));
  const perStep = Math.floor((budget - count + 1) / count);
  if (perStep <= 0) return clip(all, budget);
  return Array.from({ length: count }, (_, index) =>
    clip(
      steps[Math.round((index * (steps.length - 1)) / (count - 1))],
      perStep,
    ),
  ).join("；");
}

export function formatRecipeReferences(
  matches: KnowledgeRecipe[],
  maxChars = 1100,
): string {
  let remaining = Number.isFinite(maxChars)
    ? Math.max(0, Math.min(1100, Math.trunc(maxChars)))
    : 1100;
  const blocks: string[] = [];
  for (const [index, recipe] of matches.entries()) {
    const budget = Math.floor(remaining / (matches.length - index));
    const title = `《${recipe.name}》｜${recipe.category}`;
    const ingredients = clip(
      recipe.ingredients.join("；"),
      Math.floor(budget * 0.3),
    );
    const tips = clip(recipe.tips.join("；"), Math.floor(budget * 0.16));
    const steps = summarizeSteps(
      recipe.steps,
      budget -
        title.length -
        ingredients.length -
        tips.length -
        (tips ? 12 : 8),
    );
    const block = clip(
      [
        title,
        `食材：${ingredients}`,
        `做法：${steps}`,
        ...(tips ? [`要点：${tips}`] : []),
      ].join("\n"),
      budget,
    );
    if (!block) break;
    blocks.push(block);
    remaining -= block.length + 2;
  }
  return blocks.join("\n\n");
}

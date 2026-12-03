import type { HistoryEntry, Inventory, Recipe } from "../types";
import { isLowStock, isPantry, isSeasoning } from "./utils";

type Hint = { label: string; prompt: string };
type HintContext = {
  inventory: readonly Inventory[];
  recipes: readonly Recipe[];
  history: readonly HistoryEntry[];
  todayMenu: readonly string[];
  recentQuestions: readonly string[];
  useInventory: boolean;
  now: Date;
};

export function assistantQuestionKey(userId: string, familyId: string | null) {
  return `knowingre_assistant_questions:${userId}:${familyId ? `family:${familyId}` : "personal"}`;
}

export function normalizeAssistantQuestions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const questions: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const question = item.trim();
    const key = question.replace(/\s+/g, " ").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    questions.push(question);
    if (questions.length === 8) break;
  }
  return questions;
}

function timestamp(value?: string) {
  const date = value?.replace(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/,
    "$1T$2Z",
  );
  return Date.parse(date ?? "") || 0;
}

function mealHint(now: Date): Hint {
  const hour = now.getHours();
  if (hour >= 5 && hour < 10)
    return {
      label: "快手早餐",
      prompt: "早上只有十分钟，有什么热乎又省事的早餐？",
    };
  if (hour >= 10 && hour < 15)
    return {
      label: "午饭搭配",
      prompt: "午饭想吃得清爽些，主食和配菜怎么搭？",
    };
  if (hour >= 15 && hour < 21)
    return {
      label: "今晚搭配",
      prompt: "今晚想吃得均衡一点，有什么一荤一素的搭配？",
    };
  return { label: "夜间备餐", prompt: "今晚能提前备点什么，让明天做饭更快？" };
}

export function buildAssistantHints({
  inventory,
  recipes,
  history,
  todayMenu,
  recentQuestions,
  useInventory,
  now,
}: HintContext) {
  const stock = useInventory
    ? inventory
        .filter(
          ({ name, category, amount }) =>
            name.trim() &&
            !isPantry(category) &&
            !isSeasoning(name) &&
            !(Number.parseFloat(amount) <= 0),
        )
        .sort((a, b) => timestamp(b.updated_at) - timestamp(a.updated_at))
    : [];
  const low = stock.filter(isLowStock);
  const stockNames = [
    ...new Set((low.length ? low : stock).map(({ name }) => name.trim())),
  ].slice(0, 3);
  const inventoryHint: Hint = stockNames.length
    ? {
        label: low.length ? "先用这些" : "手头食材",
        prompt: low.length
          ? `${stockNames.join("、")}剩得不多了，怎么顺手用掉做一道家常菜？`
          : `手头还有${stockNames.join("、")}，能做哪些快手菜？`,
      }
    : { label: "家常快手", prompt: "只有十几分钟，能做什么省事的家常菜？" };

  const menuIds = new Set(todayMenu);
  const recipeNames = new Map(recipes.map(({ id, name }) => [id, name]));
  const menu = todayMenu
    .map((id) => recipeNames.get(id))
    .filter(Boolean)
    .slice(0, 2);
  const cooked = [...history].sort(
    (a, b) => timestamp(b.cookedAt) - timestamp(a.cookedAt),
  );
  const cookedIds = new Set(cooked.map(({ recipeId }) => recipeId));
  const cookedNames = new Set(cooked.map(({ recipeName }) => recipeName));
  const untried = recipes.filter(
    (recipe) =>
      !menuIds.has(recipe.id) &&
      !cookedIds.has(recipe.id) &&
      !cookedNames.has(recipe.name) &&
      !recipe.cookedDates.length,
  );
  const newRecipe = [...untried].sort(
    (a, b) => timestamp(b.created_at) - timestamp(a.created_at),
  )[0];
  const menuHint: Hint = menu.length
    ? {
        label: "今日搭菜",
        prompt: `今天已经安排了${menu.join("、")}，再配一道汤或素菜，做什么合适？`,
      }
    : cooked[0]
      ? {
          label: "最近下厨",
          prompt: `上次做了${cooked[0].recipeName}，今天想换个口味，有什么建议？`,
        }
      : newRecipe
        ? {
            label: "新收菜谱",
            prompt: `第一次做菜谱库里的${newRecipe.name}，有哪些火候和调味的坑？`,
          }
        : {
            label: "家常搭菜",
            prompt: "一荤一素再加一碗汤，有什么省事的搭配？",
          };

  const recent = normalizeAssistantQuestions(recentQuestions)[0];
  const explorable = recipes
    .filter(
      ({ id }) =>
        !menuIds.has(id) &&
        (menu.length || cooked.length || id !== newRecipe?.id),
    )
    .sort((a, b) => b.rating - a.rating);
  const untriedIds = new Set(untried.map(({ id }) => id));
  const suggested =
    explorable.find(({ id }) => untriedIds.has(id)) ??
    explorable[0] ??
    newRecipe;
  const recipeHint: Hint = recent
    ? { label: "上次问过", prompt: recent }
    : suggested
      ? {
          label: "菜谱探索",
          prompt: `菜谱库里的${suggested.name}怎么做更省事？`,
        }
      : {
          label: "学个做法",
          prompt: "家常炒菜怎么判断油温，才能炒得香又不糊？",
        };

  return {
    cards: [inventoryHint, menuHint, recipeHint, mealHint(now)],
    placeholder: menu.length
      ? "想给今天的菜单加点什么？"
      : stockNames.length
        ? `想用${stockNames[0]}做点什么？`
        : recent
          ? "想接着上次聊，还是换个口味？"
          : "聊聊想吃的口味，或拿不准的做法…",
  };
}

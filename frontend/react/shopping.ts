import { normalizeIngredientKey } from "../../unit-conversion";
import { ingredientReadiness } from "../menu-readiness.js";
import type { CookPlan, Recipe } from "./types";
import { isSeasoning, localDate } from "./utils";
export interface ShoppingItem {
  name: string;
  recipes: string[];
  amounts: string[];
  readiness: ReturnType<typeof ingredientReadiness>;
}
export function shoppingItems(
  recipes: Recipe[],
  plan: CookPlan | null,
  failed = false,
): ShoppingItem[] {
  const grouped = new Map<
    string,
    { name: string; recipes: string[]; amounts: string[] }
  >();
  for (const recipe of recipes)
    for (const ingredient of recipe.ingredients) {
      if (ingredient.optional) continue;
      const key = normalizeIngredientKey(ingredient.name);
      const row = grouped.get(key) || {
        name: ingredient.name,
        recipes: [],
        amounts: [],
      };
      row.recipes.push(recipe.name);
      row.amounts.push(ingredient.amount || "适量");
      grouped.set(key, row);
    }
  return [...grouped.values()].map((item) => ({
    ...item,
    readiness: ingredientReadiness(item.name, plan, failed),
  }));
}
const shoppingSections = [
  { kind: "main", label: "待备主材" },
  { kind: "seasonings", label: "葱姜蒜与调料" },
  { kind: "prepared", label: "已备齐" },
] as const;

export function groupShoppingItems(items: ShoppingItem[]) {
  const main: ShoppingItem[] = [];
  const seasonings: ShoppingItem[] = [];
  const prepared: ShoppingItem[] = [];
  for (const item of items) {
    const { status } = item.readiness;
    if (status === "ready" || status === "pantry") prepared.push(item);
    else if (isSeasoning(item.name)) seasonings.push(item);
    else main.push(item);
  }
  return { main, seasonings, prepared };
}

export function shoppingExport(items: ShoppingItem[], recipes: Recipe[]) {
  const groups = groupShoppingItems(items);
  return {
    date: localDate(),
    menu: recipes.map((recipe) => recipe.name).join("、"),
    sections: shoppingSections.flatMap(({ kind, label }) => {
      const rows = groups[kind].map(({ name, amounts, readiness }) => ({
        name,
        amount: amounts.join(" + "),
        label: readiness.label,
        status: readiness.status,
        detail: ["missing", "pantry"].includes(readiness.status)
          ? ""
          : readiness.detail,
      }));
      return rows.length ? [{ kind, label, rows }] : [];
    }),
  };
}

export function shoppingText(items: ShoppingItem[], recipes: Recipe[]) {
  const { date, menu, sections } = shoppingExport(items, recipes);
  return [
    `备料清单 · ${date}`,
    menu ? `菜单：${menu}` : "",
    ...sections.map(({ label, rows }) =>
      [
        `【${label} · ${rows.length} 项】`,
        ...rows.map((row) =>
          [
            `• ${row.name} · ${row.amount} 〔${row.label}〕`,
            row.detail ? `  ${row.detail}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        ),
      ].join("\n"),
    ),
    sections.length ? "" : "暂无备料条目",
  ]
    .filter(Boolean)
    .join("\n\n");
}

import {
  formatQuantity,
  getUnitDefinition,
  normalizeIngredientKey,
  parseQuantity,
} from "../../shared/unit-conversion";
import { ingredientReadiness } from "./menu-readiness.js";
import type { CookPlan, Recipe } from "../types";
import { isSeasoning, localDate } from "./utils";
export interface ShoppingItem {
  name: string;
  recipes: string[];
  amounts: string[];
  readiness: ReturnType<typeof ingredientReadiness>;
}

const countUnits =
  /^(勺|茶勺|碗|条|瓣|片|块|根|把|袋|包|盒|瓶|杯|份|撮|段|张|滴|粒|罐|串|棵|朵|卷|对)$/;

function readAmount(text: string) {
  const amount = text.trim();
  const approximate = /^(约|大概|近似)/.test(amount);
  const { value, unit, normalizedUnit, ambiguous } = parseQuantity(
    amount.replace(/^(约|大概|近似)\s*/, ""),
  );
  const unitDefinition = getUnitDefinition(unit);
  if (
    value === null ||
    ambiguous ||
    (unit && !unitDefinition && !countUnits.test(unit))
  )
    return null;
  const factor = unitDefinition?.toBase ?? 1;
  return {
    key: unitDefinition?.dimension ?? `unit:${normalizedUnit}`,
    value: value * factor,
    factor,
    unit,
    approximate,
  };
}

type Amount = NonNullable<ReturnType<typeof readAmount>>;

function displayAmount(amount: Amount) {
  const value = formatQuantity(amount.value / amount.factor);
  const space = /^[a-z]/i.test(amount.unit) ? " " : "";
  return `${amount.approximate ? "约" : ""}${value}${space}${amount.unit}`;
}

export function summarizeAmounts(amounts: string[]): string {
  const groups = new Map<
    string,
    | string
    | { original: string; count: number; main: Amount; estimate: Amount | null }
  >();
  for (const input of amounts) {
    const original = input.trim();
    if (!original) continue;
    const split = original.match(/^(.*?)\s*(?:（([^（）]+)）|\(([^()]+)\))$/);
    const main = readAmount(split ? split[1] : original);
    const estimate = split ? readAmount(split[2] ?? split[3]) : null;
    if (!main || (split && !estimate)) {
      groups.set(`text:${original}`, original);
      continue;
    }
    const key = JSON.stringify([main.key, estimate?.key]);
    const previous = groups.get(key);
    if (previous && typeof previous !== "string") {
      previous.main.value += main.value;
      previous.main.approximate ||= main.approximate;
      if (previous.estimate && estimate) {
        previous.estimate.value += estimate.value;
        previous.estimate.approximate ||= estimate.approximate;
      }
      previous.count += 1;
    } else {
      groups.set(key, { original, count: 1, main, estimate });
    }
  }
  return Array.from(groups.values(), (group) => {
    if (typeof group === "string") return group;
    if (group.count === 1) return group.original;
    const estimate = group.estimate
      ? `（${displayAmount(group.estimate)}）`
      : "";
    return displayAmount(group.main) + estimate;
  }).join(" + ");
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
        amount: summarizeAmounts(amounts),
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

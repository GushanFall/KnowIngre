import type { Database } from "bun:sqlite";
import { isDeepStrictEqual } from "node:util";
import { normalizeRecipeIngredients } from "./cooking";
import { ensureArray } from "./http";
import {
  loadRecipeImageDates, maxRecipeImages, normalizeRecipeImageIds, recipeImageIdPattern,
  recipeImageResponse, storedRecipeImageIds, type RecipeImageColumns,
} from "./recipe-images";

export type StoredRecipeRow = RecipeImageColumns & {
  id: string;
  user_id: string | null;
  created_by: string | null;
  creator_removed: number;
  updated_by: string | null;
  family_id: string | null;
  name: string;
  tags: string | null;
  ingredients: string | null;
  steps: string | null;
  notes: string;
  source: string;
  rating: number;
  cooked_dates: string | null;
  created_at: string;
  updated_at: string;
};

export type RecipeRow = StoredRecipeRow & {
  addedBy: string;
  updatedBy: string;
};

export function serializeRecipes(db: Database, rows: RecipeRow[]) {
  const recipes = rows.map(row => ({ row, imageIds: storedRecipeImageIds(row) }));
  const imageDates = loadRecipeImageDates(db, recipes.flatMap(({ imageIds }) => imageIds));
  return recipes.map(({ row: { created_by: _creatorId, creator_removed: _removed, updated_by: _editorId, ...row }, imageIds }) => ({
    ...row,
    ...recipeImageResponse(imageIds, imageDates),
    tags: JSON.parse(row.tags || "[]") as string[],
    ingredients: normalizeRecipeIngredients(JSON.parse(row.ingredients || "[]")),
    steps: JSON.parse(row.steps || "[]") as string[],
    cookedDates: JSON.parse(row.cooked_dates || "[]") as string[],
  }));
}

export function sameRecipeSyncContent(a: StoredRecipeRow, b: StoredRecipeRow) {
  return a.notes === b.notes && a.source === b.source && a.rating === b.rating &&
    isDeepStrictEqual(storedRecipeImageIds(a), storedRecipeImageIds(b)) &&
    (["tags", "ingredients", "steps"] as const).every(field =>
      isDeepStrictEqual(ensureArray(a[field]), ensureArray(b[field])),
    );
}

type RecipePayload = {
  name: string;
  tags: string[];
  ingredients: Array<{ name: string; amount: string; optional: boolean }>;
  steps: string[];
  notes: string;
  source: string;
  rating: number;
  cookedDates: string[];
  imageId?: string;
  imageIds?: string[];
};

export function validateRecipePayload(raw: any): { value?: RecipePayload; error?: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "菜谱数据格式不正确" };

  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || name.length > 100) return { error: "菜名不能为空且不能超过 100 个字符" };

  const rawTags = raw.tags ?? [];
  if (!Array.isArray(rawTags)) return { error: "菜谱标签格式不正确" };
  const tags = [...new Set(rawTags.map((tag: any) => typeof tag === "string" ? tag.trim() : "").filter(Boolean))];
  if (tags.length > 12 || tags.some(tag => tag.length > 30)) return { error: "菜谱标签过多或过长" };

  const rawIngredients = raw.ingredients ?? [];
  if (!Array.isArray(rawIngredients) || rawIngredients.length > 100) return { error: "食材列表格式不正确或数量过多" };
  const ingredients: RecipePayload["ingredients"] = [];
  for (const ingredient of rawIngredients) {
    if (!ingredient || typeof ingredient !== "object" || Array.isArray(ingredient)) return { error: "食材数据格式不正确" };
    const ingredientName = typeof ingredient.name === "string" ? ingredient.name.trim() : "";
    if (!ingredientName || ingredientName.length > 100) return { error: "食材名称不能为空且不能超过 100 个字符" };
    const amountSource = ingredient.amount ?? ingredient.quantity ?? "";
    const amount = typeof amountSource === "number" ? String(amountSource) : (typeof amountSource === "string" ? amountSource.trim() : "");
    const unit = typeof ingredient.unit === "string" ? ingredient.unit.trim() : "";
    const displayAmount = amount && unit && !amount.endsWith(unit) ? `${amount}${unit}` : amount;
    if (displayAmount.length > 100) return { error: `食材「${ingredientName}」的用量过长` };
    ingredients.push({ name: ingredientName, amount: displayAmount, optional: ingredient.optional === true });
  }

  const rawSteps = raw.steps ?? [];
  if (!Array.isArray(rawSteps) || rawSteps.length > 100) return { error: "步骤列表格式不正确或数量过多" };
  const steps: string[] = [];
  for (const step of rawSteps) {
    if (typeof step !== "string") return { error: "每条烹饪步骤都必须是文字" };
    const normalized = step.trim();
    if (!normalized) continue;
    if (normalized.length > 2000) return { error: "单条烹饪步骤不能超过 2000 个字符" };
    steps.push(normalized);
  }

  const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
  if (notes.length > 5000) return { error: "菜谱备注不能超过 5000 个字符" };
  const source = typeof raw.source === "string" && raw.source.trim() ? raw.source.trim().slice(0, 30) : "manual";
  const ratingNumber = Number(raw.rating ?? 0);
  const rating = Number.isFinite(ratingNumber) ? Math.max(0, Math.min(5, Math.round(ratingNumber))) : 0;

  const rawCookedDates = raw.cookedDates ?? raw.cooked_dates ?? [];
  if (!Array.isArray(rawCookedDates) || rawCookedDates.length > 10000) return { error: "烹饪日期格式不正确" };
  const cookedDates = rawCookedDates.filter((date: any) => typeof date === "string" && !Number.isNaN(new Date(date).getTime()));

  const imageId = raw.imageId;
  if (imageId !== undefined &&
    (typeof imageId !== "string" || (imageId !== "" && !recipeImageIdPattern.test(imageId)))) {
    return { error: "菜品图片 ID 无效" };
  }

  const rawImageIds = raw.imageIds;
  if (rawImageIds !== undefined && (!Array.isArray(rawImageIds) ||
    rawImageIds.length > maxRecipeImages ||
    rawImageIds.some(id => typeof id !== "string" || !recipeImageIdPattern.test(id)))) {
    return { error: "菜品照片最多保留 3 张，并且需要有效的图片 ID" };
  }
  return { value: { name, tags, ingredients, steps, notes, source, rating, cookedDates, imageId, imageIds: rawImageIds === undefined ? undefined : normalizeRecipeImageIds(rawImageIds) } };
}



type StoredRecipeContent = Pick<RecipeRow, "name" | "tags" | "ingredients" | "steps" | "notes" | "source">;

export function recipeContentChanged(current: StoredRecipeContent, next: RecipePayload) {
  const { value: previous } = validateRecipePayload({
    name: current.name,
    notes: current.notes,
    source: current.source,
    tags: ensureArray(current.tags),
    ingredients: ensureArray(current.ingredients),
    steps: ensureArray(current.steps),
  });
  return !previous ||
    previous.name !== next.name ||
    previous.notes !== next.notes ||
    previous.source !== next.source ||
    JSON.stringify(previous.tags) !== JSON.stringify(next.tags) ||
    JSON.stringify(previous.ingredients) !== JSON.stringify(next.ingredients) ||
    JSON.stringify(previous.steps) !== JSON.stringify(next.steps);
}

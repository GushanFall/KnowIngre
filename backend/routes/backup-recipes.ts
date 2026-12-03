import { randomUUID } from "node:crypto";
import { normalizeRecipeIngredients } from "../cooking";
import { db } from "../database";
import { ensureArray } from "../http";
import {
  normalizeRecipeImageIds,
  recipeImageCandidates,
  recipeImageExists,
  storedRecipeImageIds,
} from "../recipe-images";
import type { Scope } from "./context";
import { normalizeRecordId } from "./record-id";

export function restoreRecipes(
  body: { recipes: any[]; history?: unknown },
  scope: Scope,
) {
  const { filterCol, extraWhere, ownerId, userId } = scope;
  const recipeIdMap = new Map<string, string>();
  const stats = { recipesCreated: 0, recipesUpdated: 0, history: 0 };
  const replacedImages: string[] = [];
  for (const raw of body.recipes) {
    const originalId = String(raw.id || randomUUID());
    let id = normalizeRecordId(originalId);
    const existing = db
      .query(
        "SELECT user_id, family_id, image_id, image_ids FROM recipes WHERE id=?",
      )
      .get(id) as any;
    const belongsToScope =
      existing &&
      (scope.familyId
        ? existing.family_id === scope.familyId
        : existing.user_id === userId && existing.family_id === null);
    if (existing && !belongsToScope) id = randomUUID();
    recipeIdMap.set(originalId, id);

    const tags = ensureArray(raw.tags);
    const ingredients = normalizeRecipeIngredients(
      ensureArray(raw.ingredients),
    );
    const steps = ensureArray(raw.steps);
    const cookedDates = ensureArray(raw.cookedDates ?? raw.cooked_dates);
    const now = new Date().toISOString();
    const hasAlbum =
      Array.isArray(raw.imageIds) ||
      Array.isArray(raw.images) ||
      raw.image_ids !== undefined;
    const requestedCover = raw.imageId ?? raw.image_id;
    const album = Array.isArray(raw.imageIds)
      ? normalizeRecipeImageIds(raw.imageIds)
      : Array.isArray(raw.images)
        ? normalizeRecipeImageIds(raw.images.map((photo: any) => photo?.id))
        : hasAlbum || requestedCover !== undefined
          ? storedRecipeImageIds({
              image_id:
                typeof requestedCover === "string" ? requestedCover : "",
              image_ids: raw.image_ids,
            })
          : belongsToScope
            ? storedRecipeImageIds(existing)
            : [];
    const imageIds = album.filter((id) => recipeImageExists(db, id));
    const imageId = imageIds[0] ?? "";
    if (belongsToScope) {
      replacedImages.push(...recipeImageCandidates(existing));
      db.query(
        `UPDATE recipes SET name=?, tags=?, ingredients=?, steps=?, notes=?, source=?, rating=?, cooked_dates=?, image_id=?, image_ids=?, updated_at=?, updated_by=? WHERE id=?`,
      ).run(
        raw.name || "未命名菜谱",
        JSON.stringify(tags),
        JSON.stringify(ingredients),
        JSON.stringify(steps),
        raw.notes || "",
        raw.source || "manual",
        Number(raw.rating) || 0,
        JSON.stringify(cookedDates),
        imageId,
        JSON.stringify(imageIds),
        now,
        userId,
        id,
      );
      stats.recipesUpdated++;
    } else {
      db.query(
        `INSERT INTO recipes (id, user_id, family_id, created_by, name, tags, ingredients, steps, notes, source, rating, cooked_dates, image_id, image_ids, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        scope.familyId,
        userId,
        raw.name || "未命名菜谱",
        JSON.stringify(tags),
        JSON.stringify(ingredients),
        JSON.stringify(steps),
        raw.notes || "",
        raw.source || "manual",
        Number(raw.rating) || 0,
        JSON.stringify(cookedDates),
        imageId,
        JSON.stringify(imageIds),
        raw.created_at || now,
        now,
      );
      stats.recipesCreated++;
    }
  }

  const importedHistory = ensureArray(body.history);
  if (importedHistory.length) {
    for (const raw of importedHistory) {
      const originalRecipeId = raw.recipeId ?? raw.recipe_id;
      const recipeId = originalRecipeId
        ? recipeIdMap.get(String(originalRecipeId)) || String(originalRecipeId)
        : null;
      const recipe = recipeId
        ? (db
            .query(
              `SELECT id, name FROM recipes WHERE id=? AND ${filterCol}=?${extraWhere}`,
            )
            .get(recipeId, ownerId) as any)
        : null;
      const cookedAt = String(raw.cookedAt ?? raw.cooked_at ?? "").trim();
      const recipeName = String(
        raw.recipeName ?? raw.recipe_name ?? recipe?.name ?? "已删除的菜谱",
      ).trim();
      if (!cookedAt || !recipeName) continue;
      let historyUserId: string | null = scope.familyId ? null : userId;
      const sourceUserId = String(raw.userId ?? raw.user_id ?? "").trim();
      if (scope.familyId && sourceUserId) {
        const isMember = db
          .query("SELECT 1 FROM family_members WHERE family_id=? AND user_id=?")
          .get(scope.familyId, sourceUserId);
        if (isMember) historyUserId = sourceUserId;
      }
      const sourceId = String(
        raw.id || `${originalRecipeId || "deleted"}:${cookedAt}`,
      );
      const result = db
        .query(
          `INSERT OR IGNORE INTO cook_history
        (id, recipe_id, recipe_name, user_id, family_id, cooked_at, servings, notes, legacy_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          recipe?.id || null,
          recipeName,
          historyUserId,
          scope.familyId,
          cookedAt,
          Number.isFinite(Number(raw.servings)) ? Number(raw.servings) : null,
          String(raw.notes || ""),
          `import:${scope.ownerId}:${sourceId}`,
        );
      if (result.changes) stats.history++;
    }
  } else {
    // Old backups only contain recipes.cookedDates. Preserve every timestamp
    // without rewriting or deleting the legacy field.
    for (const raw of body.recipes) {
      const originalRecipeId = String(raw.id || "");
      const recipeId = recipeIdMap.get(originalRecipeId);
      if (!recipeId) continue;
      const dates = ensureArray(raw.cookedDates ?? raw.cooked_dates);
      dates.forEach((rawDate, index) => {
        if (typeof rawDate !== "string" || !rawDate.trim()) return;
        const result = db
          .query(
            `INSERT OR IGNORE INTO cook_history
          (id, recipe_id, recipe_name, user_id, family_id, cooked_at, legacy_key)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            randomUUID(),
            recipeId,
            String(raw.name || "未命名菜谱"),
            scope.familyId ? null : userId,
            scope.familyId,
            rawDate.trim(),
            `import-legacy:${scope.ownerId}:${originalRecipeId}:${index}:${rawDate.trim()}`,
          );
        if (result.changes) stats.history++;
      });
    }
  }

  return { recipeIdMap, replacedImages, stats };
}

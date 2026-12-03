import { getAccount } from "../auth";
import { normalizeRecipeIngredients } from "../cooking";
import { db } from "../database";
import { json } from "../http";
import {
  loadRecipeImageDates,
  normalizeRecipeImageIds,
  recipeImageCandidates,
  recipeImageExists,
  recipeImageIdPattern,
  recipeImageResponse,
  reclaimRecipeImages,
  storedRecipeImageIds,
  type RecipeImageColumns,
} from "../recipe-images";
import {
  recipeContentChanged,
  validateRecipePayload,
  type StoredRecipeRow,
} from "../recipes";
import { familyScopeInvalid, type ScopedRoute } from "./context";
import { readRecipe, readRecipes } from "./readers";
import { normalizeRecordId } from "./record-id";

export async function handleRecipes(route: ScopedRoute) {
  const { req, path, method, userId, familyChanged, url, scope } = route;
  const { filterCol, extraWhere, ownerId } = scope;

  if (method === "GET" && path === "/api/recipes") {
    return json(
      readRecipes(
        scope,
        url.searchParams.get("search") || "",
        url.searchParams.get("tag") || "",
      ),
    );
  }
  const recipeRoute = path.match(/^\/api\/recipes\/([^/]+)$/);
  if (method === "GET" && recipeRoute) {
    const recipe = readRecipe(scope, recipeRoute[1]);
    return recipe ? json(recipe) : json({ error: "菜谱不存在或无权访问" }, 404);
  }
  const recipeRatingRoute = path.match(/^\/api\/recipes\/([^/]+)\/rating$/);
  if (method === "PATCH" && recipeRatingRoute) {
    const payload = await req.json().catch(() => null);
    const rating: unknown = payload?.rating;
    if (
      typeof rating !== "number" ||
      !Number.isInteger(rating) ||
      rating < 0 ||
      rating > 5
    ) {
      return json({ error: "评分必须是 0 到 5 的整数" }, 400);
    }
    if (familyChanged()) return familyScopeInvalid();
    return db
      .transaction(() => {
        const id = recipeRatingRoute[1];
        const result = db
          .query(
            `UPDATE recipes SET rating=?, updated_at=? WHERE id=? AND ${filterCol}=?${extraWhere}`,
          )
          .run(rating, new Date().toISOString(), id, ownerId);
        if (!result.changes)
          return json({ error: "菜谱不存在或无权访问" }, 404);
        return json({ ok: true, ...readRecipe(scope, id) });
      })
      .immediate();
  }

  const recipeImageRoute = path.match(
    /^\/api\/recipes\/([^/]+)\/images(?:\/([^/]+))?$/,
  );
  if (recipeImageRoute && (method === "POST" || method === "DELETE")) {
    const [, recipeId, pathImageId] = recipeImageRoute;
    if (method === "POST" ? pathImageId : !pathImageId)
      return json({ error: "接口不存在" }, 404);
    const imageId =
      method === "POST"
        ? (await req.json().catch(() => null))?.imageId
        : pathImageId;
    if (familyChanged()) return familyScopeInvalid();
    if (typeof imageId !== "string" || !recipeImageIdPattern.test(imageId))
      return json({ error: "菜品图片 ID 无效" }, 400);
    return db
      .transaction(() => {
        const current = db
          .query<RecipeImageColumns, [string, string]>(
            `SELECT image_id, image_ids FROM recipes WHERE id=? AND ${filterCol}=?${extraWhere}`,
          )
          .get(recipeId, ownerId);
        if (!current) return json({ error: "菜谱不存在或无权访问" }, 404);
        if (method === "POST" && !recipeImageExists(db, imageId))
          return json({ error: "菜品图片不存在，请重新上传" }, 400);
        const ids = storedRecipeImageIds(current).filter(
          (id) => id !== imageId,
        );
        const next =
          method === "POST" ? normalizeRecipeImageIds([imageId, ...ids]) : ids;
        db.query(
          "UPDATE recipes SET image_id=?, image_ids=?, updated_at=? WHERE id=?",
        ).run(
          next[0] ?? "",
          JSON.stringify(next),
          new Date().toISOString(),
          recipeId,
        );
        reclaimRecipeImages(db, recipeImageCandidates(current));
        return json(recipeImageResponse(next, loadRecipeImageDates(db, next)));
      })
      .immediate();
  }

  if (method === "POST" && path === "/api/recipes") {
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    const parsed = validateRecipePayload(body);
    if (!parsed.value) return json({ error: parsed.error }, 400);
    const recipe = parsed.value;
    const id = normalizeRecordId(body.id);
    const imageIds =
      recipe.imageIds ?? normalizeRecipeImageIds([recipe.imageId]);
    return db
      .transaction(() => {
        const duplicate = db
          .query<{ id: string }, [string, string]>(
            `SELECT id FROM recipes WHERE name = ? COLLATE NOCASE AND ${filterCol} = ?${extraWhere}`,
          )
          .get(recipe.name, ownerId);
        if (duplicate)
          return json(
            {
              error: `菜谱库中已存在「${recipe.name}」`,
              existingId: duplicate.id,
            },
            409,
          );
        if (imageIds.some((id) => !recipeImageExists(db, id)))
          return json({ error: "菜品图片不存在，请重新上传" }, 400);
        const now = new Date().toISOString();
        db.query(
          `INSERT INTO recipes (id, user_id, family_id, created_by, name, tags, ingredients, steps, notes, source, rating, cooked_dates, image_id, image_ids, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?)`,
        ).run(
          id,
          userId,
          scope.familyId,
          userId,
          recipe.name,
          JSON.stringify(recipe.tags),
          JSON.stringify(normalizeRecipeIngredients(recipe.ingredients)),
          JSON.stringify(recipe.steps),
          recipe.notes,
          recipe.source,
          recipe.rating,
          imageIds[0] ?? "",
          JSON.stringify(imageIds),
          now,
          now,
        );
        return json(readRecipe(scope, id));
      })
      .immediate();
  }
  if (method === "PUT" && recipeRoute) {
    const id = recipeRoute[1];
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    const parsed = validateRecipePayload(body);
    return db
      .transaction(() => {
        const current = db
          .query<StoredRecipeRow, [string, string]>(
            `SELECT * FROM recipes WHERE id = ? AND ${filterCol} = ?${extraWhere}`,
          )
          .get(id, ownerId);
        if (!current) return json({ error: "菜谱不存在" }, 404);
        if (!parsed.value) return json({ error: parsed.error }, 400);
        const recipe = parsed.value;
        const duplicate = db
          .query<{ id: string }, [string, string, string]>(
            `SELECT id FROM recipes WHERE name = ? COLLATE NOCASE AND id <> ? AND ${filterCol} = ?${extraWhere}`,
          )
          .get(recipe.name, id, ownerId);
        if (duplicate)
          return json(
            {
              error: `菜谱库中已存在另一份「${recipe.name}」`,
              existingId: duplicate.id,
            },
            409,
          );
        const imageIds =
          recipe.imageIds ??
          (recipe.imageId === undefined
            ? storedRecipeImageIds(current)
            : normalizeRecipeImageIds([recipe.imageId]));
        if (imageIds.some((id) => !recipeImageExists(db, id)))
          return json({ error: "菜品图片不存在，请重新上传" }, 400);
        db.query(
          `UPDATE recipes SET name=?, tags=?, ingredients=?, steps=?, notes=?, source=?, rating=?, image_id=?, image_ids=?, created_by=COALESCE(created_by, ?), updated_at=?, updated_by=? WHERE id=? AND ${filterCol}=?${extraWhere}`,
        ).run(
          recipe.name,
          JSON.stringify(recipe.tags),
          JSON.stringify(normalizeRecipeIngredients(recipe.ingredients)),
          JSON.stringify(recipe.steps),
          recipe.notes,
          recipe.source,
          recipe.rating,
          imageIds[0] ?? "",
          JSON.stringify(imageIds),
          !current.created_by &&
            !current.creator_removed &&
            current.user_id &&
            getAccount(current.user_id)
            ? current.user_id
            : null,
          new Date().toISOString(),
          recipeContentChanged(current, recipe) ? userId : current.updated_by,
          id,
          ownerId,
        );
        reclaimRecipeImages(db, recipeImageCandidates(current));
        return json({ ok: true, ...readRecipe(scope, id) });
      })
      .immediate();
  }
  if (method === "DELETE" && recipeRoute) {
    const id = recipeRoute[1];
    db.transaction(() => {
      db.query(
        `DELETE FROM today_menu WHERE recipe_id = ? AND ${filterCol} = ?${extraWhere}`,
      ).run(id, ownerId);
      const deleted = db
        .query<RecipeImageColumns, [string, string]>(
          `DELETE FROM recipes WHERE id = ? AND ${filterCol} = ?${extraWhere} RETURNING image_id, image_ids`,
        )
        .all(id, ownerId);
      reclaimRecipeImages(db, deleted.flatMap(recipeImageCandidates));
    }).immediate();
    return json({ ok: true });
  }
}

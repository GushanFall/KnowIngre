import { randomUUID } from "node:crypto";
import { getAccount } from "../auth";
import { db } from "../database";
import { json } from "../http";
import {
  recipeImageCandidates,
  reclaimRecipeImages,
  storedRecipeImageIds,
} from "../recipe-images";
import { sameRecipeSyncContent, type StoredRecipeRow } from "../recipes";
import { familyScopeInvalid, type ScopedRoute } from "./context";

export function handleRecipeSync(route: ScopedRoute) {
  const { method, path } = route;
  if (method !== "POST") return;
  const syncOne = /^\/api\/recipes\/[^/]+\/sync$/.test(path);
  const syncAll = path === "/api/sync-all" || path === "/api/recipes/sync";
  if (syncOne || syncAll) return syncRecipes(route, syncOne);
}

async function syncRecipes(
  { req, path, userId, userFamily, familyChanged }: ScopedRoute,
  syncOne: boolean,
) {
  const { from, to } = await req.json();
  if (familyChanged(userFamily?.id ?? null)) return familyScopeInvalid();
  if (
    (to !== "family" && to !== "personal") ||
    (!syncOne && from !== (to === "family" ? "personal" : "family"))
  ) {
    return json({ error: syncOne ? "无效的目标范围" : "无效的同步方向" }, 400);
  }
  if (!userFamily) return json({ error: "你未加入任何家庭" }, 400);
  const targetFamily = to === "family" ? userFamily.id : null;
  const source = targetFamily
    ? "user_id = ? AND family_id IS NULL"
    : "family_id = ?";
  const target = targetFamily
    ? "family_id = ?"
    : "user_id = ? AND family_id IS NULL";
  const sourceOwner = targetFamily ? userId : userFamily.id;
  const targetOwner = targetFamily ?? userId;
  return db
    .transaction(() => {
      const selected = syncOne
        ? db
            .query<StoredRecipeRow, [string, string]>(
              `SELECT * FROM recipes WHERE ${source} AND id = ?`,
            )
            .all(sourceOwner, path.split("/")[3])
        : db
            .query<StoredRecipeRow, [string]>(
              `SELECT * FROM recipes WHERE ${source}`,
            )
            .all(sourceOwner);
      if (syncOne && !selected.length)
        return json(
          { error: `${targetFamily ? "个人" : "家庭"}菜谱不存在或无权访问` },
          404,
        );
      let created = 0,
        updated = 0,
        skipped = 0,
        lastId = "";
      const replacedImages: string[] = [];
      for (const recipe of selected) {
        const existing = db
          .query<StoredRecipeRow, [string, string]>(
            `SELECT * FROM recipes WHERE name = ? COLLATE NOCASE AND ${target}`,
          )
          .get(recipe.name, targetOwner);
        if (existing && sameRecipeSyncContent(existing, recipe)) {
          lastId = existing.id;
          skipped++;
          continue;
        }
        const sourceCreator = recipe.creator_removed
          ? null
          : (recipe.created_by ??
            (recipe.user_id && getAccount(recipe.user_id)
              ? recipe.user_id
              : null));
        const imageIds = storedRecipeImageIds(recipe);
        const content = [
          recipe.tags,
          recipe.ingredients,
          recipe.steps,
          recipe.notes,
          recipe.source,
          recipe.rating,
          imageIds[0] ?? "",
          JSON.stringify(imageIds),
        ];
        const now = new Date().toISOString();
        if (existing) {
          replacedImages.push(...recipeImageCandidates(existing));
          db.query(
            `UPDATE recipes SET tags=?, ingredients=?, steps=?, notes=?, source=?, rating=?, image_id=?, image_ids=?,
          created_by=COALESCE(created_by, ?), updated_at=?, updated_by=? WHERE id=?`,
          ).run(
            ...content,
            existing.creator_removed ? null : sourceCreator,
            now,
            userId,
            existing.id,
          );
          lastId = existing.id;
          updated++;
        } else {
          lastId = randomUUID();
          const creatorId = recipe.creator_removed
            ? null
            : (sourceCreator ?? userId);
          db.query(
            `INSERT INTO recipes (id, user_id, family_id, created_by, creator_removed, updated_by, name, tags,
          ingredients, steps, notes, source, rating, image_id, image_ids, cooked_dates, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
          ).run(
            lastId,
            userId,
            targetFamily,
            creatorId,
            recipe.creator_removed,
            recipe.updated_by,
            recipe.name,
            ...content,
            now,
            now,
          );
          created++;
        }
      }
      reclaimRecipeImages(db, replacedImages);
      return syncOne
        ? json({ id: lastId, updated: updated > 0, skipped: skipped > 0 })
        : json({ synced: created, updated, skipped });
    })
    .immediate();
}

import { randomUUID } from "node:crypto";
import {
  normalizeAmountForStorage,
  normalizeIngredientKey,
  normalizeUnit,
} from "../../shared/unit-conversion";
import { db } from "../database";
import { ensureArray, json } from "../http";
import { reclaimRecipeImages } from "../recipe-images";
import { restoreRecipes } from "./backup-recipes";
import {
  familyScopeInvalid,
  getConversionOwner,
  type ScopedRoute,
} from "./context";
import { normalizeRecordId } from "./record-id";

export async function handleBackup({
  req,
  method,
  path,
  userId,
  scope,
  familyChanged,
}: ScopedRoute) {
  const { filterCol, extraWhere, ownerId } = scope;

  // Transactional, non-destructive restore. Matching IDs in the active scope
  // are updated; new IDs are inserted; unrelated existing data is retained.
  if (method === "POST" && path === "/api/import") {
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    if (!Array.isArray(body.recipes) || !Array.isArray(body.inventory)) {
      return json(
        { error: "备份文件缺少有效的 recipes 或 inventory 数组" },
        400,
      );
    }
    const conversionOwner = getConversionOwner(scope);
    const stats = {
      recipesCreated: 0,
      recipesUpdated: 0,
      inventoryCreated: 0,
      inventoryUpdated: 0,
      conversions: 0,
      history: 0,
      menu: 0,
    };

    const restore = db.transaction(() => {
      const {
        recipeIdMap,
        replacedImages,
        stats: recipeStats,
      } = restoreRecipes(body, scope);
      Object.assign(stats, recipeStats);

      for (const raw of body.inventory) {
        let id = normalizeRecordId(raw.id);
        const existing = db
          .query("SELECT user_id, family_id FROM inventory WHERE id=?")
          .get(id) as any;
        const belongsToScope =
          existing &&
          (scope.familyId
            ? existing.family_id === scope.familyId
            : existing.user_id === userId && existing.family_id === null);
        if (existing && !belongsToScope) id = randomUUID();
        const unit = String(raw.unit || "").trim();
        const amount = normalizeAmountForStorage(raw.amount || "", unit);
        const now = new Date().toISOString();
        if (belongsToScope) {
          db.query(
            `UPDATE inventory SET user_id=?, family_id=?, name=?, amount=?, unit=?, category=?, version=COALESCE(version, 1)+1, updated_at=? WHERE id=?`,
          ).run(
            userId,
            scope.familyId,
            raw.name || "未命名食材",
            amount,
            unit,
            raw.category || "其他",
            now,
            id,
          );
          stats.inventoryUpdated++;
        } else {
          db.query(
            `INSERT INTO inventory (id, user_id, family_id, name, amount, unit, category, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            id,
            userId,
            scope.familyId,
            raw.name || "未命名食材",
            amount,
            unit,
            raw.category || "其他",
            now,
          );
          stats.inventoryCreated++;
        }
      }

      for (const raw of ensureArray(body.unitConversions)) {
        const ingredientName = String(
          raw.ingredient_name || raw.ingredientName || "",
        ).trim();
        const ingredientKey = normalizeIngredientKey(ingredientName);
        const fromUnit = normalizeUnit(
          String(raw.from_unit || raw.fromUnit || ""),
        );
        const toUnit = normalizeUnit(String(raw.to_unit || raw.toUnit || ""));
        const factor = Number(raw.factor);
        if (
          !ingredientKey ||
          !fromUnit ||
          !toUnit ||
          fromUnit === toUnit ||
          !Number.isFinite(factor) ||
          factor <= 0
        )
          continue;
        const existing = db
          .query(
            `SELECT id FROM ingredient_unit_conversions
          WHERE owner_type=? AND owner_id=? AND ingredient_key=? AND from_unit=? AND to_unit=?`,
          )
          .get(
            conversionOwner.type,
            conversionOwner.id,
            ingredientKey,
            fromUnit,
            toUnit,
          ) as any;
        if (existing) {
          db.query(
            "UPDATE ingredient_unit_conversions SET ingredient_name=?, factor=?, updated_at=? WHERE id=?",
          ).run(ingredientName, factor, new Date().toISOString(), existing.id);
        } else {
          db.query(
            `INSERT INTO ingredient_unit_conversions
            (id, owner_type, owner_id, ingredient_key, ingredient_name, from_unit, to_unit, factor, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            randomUUID(),
            conversionOwner.type,
            conversionOwner.id,
            ingredientKey,
            ingredientName,
            fromUnit,
            toUnit,
            factor,
            new Date().toISOString(),
          );
        }
        stats.conversions++;
      }

      for (const originalRecipeId of ensureArray(body.todayMenu)) {
        const recipeId =
          recipeIdMap.get(String(originalRecipeId)) || String(originalRecipeId);
        const allowedRecipe = db
          .query(
            `SELECT id FROM recipes WHERE id=? AND ${filterCol}=?${extraWhere}`,
          )
          .get(recipeId, ownerId);
        if (!allowedRecipe) continue;
        const result = db
          .query(
            "INSERT OR IGNORE INTO today_menu (user_id, family_id, recipe_id) VALUES (?, ?, ?)",
          )
          .run(userId, scope.familyId, recipeId);
        if (result.changes) stats.menu++;
      }

      const importedSettings = body.settings || {};
      if (
        !scope.familyId &&
        (importedSettings.baseUrl ||
          importedSettings.base_url ||
          importedSettings.model)
      ) {
        const existingSettings = db
          .query("SELECT api_key FROM settings WHERE user_id=?")
          .get(userId) as any;
        db.query(
          `INSERT INTO settings (user_id, base_url, api_key, model) VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET base_url=excluded.base_url, model=excluded.model`,
        ).run(
          userId,
          importedSettings.baseUrl ||
            importedSettings.base_url ||
            "https://api.deepseek.com/v1",
          existingSettings?.api_key || "",
          importedSettings.model || "deepseek-v4-flash",
        );
      }
      reclaimRecipeImages(db, replacedImages);
    });

    try {
      restore.immediate();
      return json({ ok: true, ...stats });
    } catch (error: any) {
      return json(
        { error: `导入失败，所有变更已回滚: ${error?.message || error}` },
        400,
      );
    }
  }
}

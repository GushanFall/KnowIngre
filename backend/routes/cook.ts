import { randomUUID } from "node:crypto";
import { cookRecipes, CookingError } from "../cook-actions";
import { db } from "../database";
import { ensureArray, json } from "../http";
import { familyScopeInvalid, type ScopedRoute } from "./context";
import { queryHistory } from "./history-reader";

export async function handleCook({
  req,
  url,
  method,
  path,
  userId,
  scope,
  familyChanged,
}: ScopedRoute) {
  const { filterCol, extraWhere, ownerId } = scope;

  if (method === "POST" && path === "/api/history") {
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    const recipeId = String(body.recipeId || "").trim();
    const requestedCookedAt = String(body.cookedAt || "").trim();
    const parsedCookedAt = new Date(requestedCookedAt);
    const notes = String(body.notes || "").trim();
    if (!requestedCookedAt || Number.isNaN(parsedCookedAt.getTime())) {
      return json({ error: "烹饪时间格式不正确" }, 400);
    }
    if (notes.length > 1000)
      return json({ error: "备注不能超过1000个字符" }, 400);

    const recipe = recipeId
      ? (db
          .query(
            `SELECT id, name, cooked_dates FROM recipes
          WHERE id = ? AND ${filterCol} = ?${extraWhere}`,
          )
          .get(recipeId, ownerId) as any)
      : null;
    if (recipeId && !recipe)
      return json({ error: "所选菜谱不存在或无权使用" }, 404);
    const recipeName = recipe?.name || String(body.recipeName || "").trim();
    if (!recipeName || recipeName.length > 100)
      return json({ error: "请输入有效的菜名" }, 400);

    const id = randomUUID();
    const cookedAt = parsedCookedAt.toISOString();
    const createHistory = db.transaction(() => {
      db.query(
        `INSERT INTO cook_history
        (id, recipe_id, recipe_name, user_id, family_id, cooked_at, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        recipe?.id || null,
        recipeName,
        userId,
        scope.familyId,
        cookedAt,
        notes,
      );
      if (!recipe) return;
      const dates = ensureArray(recipe.cooked_dates);
      dates.push(cookedAt);
      db.query(
        "UPDATE recipes SET cooked_dates=?, updated_at=? WHERE id=?",
      ).run(JSON.stringify(dates), new Date().toISOString(), recipe.id);
    });
    createHistory();
    return json(
      { id, recipeId: recipe?.id || null, recipeName, cookedAt, notes },
      201,
    );
  }
  if (method === "GET" && path === "/api/history") {
    return queryHistory(scope, url.searchParams);
  }

  if (method === "PATCH" && path.startsWith("/api/history/")) {
    const historyId = path.split("/")[3];
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    const requestedCookedAt = String(body.cookedAt || "").trim();
    const notes = String(body.notes || "").trim();
    const parsedCookedAt = new Date(requestedCookedAt);
    if (!requestedCookedAt || Number.isNaN(parsedCookedAt.getTime())) {
      return json({ error: "烹饪时间格式不正确" }, 400);
    }
    if (notes.length > 1000)
      return json({ error: "备注不能超过1000个字符" }, 400);
    const cookedAt = parsedCookedAt.toISOString();
    const history = db
      .query(
        `SELECT * FROM cook_history
      WHERE id = ? AND ${filterCol} = ?${extraWhere}`,
      )
      .get(historyId, ownerId) as any;
    if (!history) return json({ error: "记录不存在或无权修改" }, 404);

    const updateHistory = db.transaction(() => {
      db.query(
        "UPDATE cook_history SET cooked_at = ?, notes = ? WHERE id = ?",
      ).run(cookedAt, notes, historyId);
      if (!history.recipe_id) return;
      const recipe = db
        .query("SELECT cooked_dates FROM recipes WHERE id = ?")
        .get(history.recipe_id) as any;
      if (!recipe) return;
      const dates = ensureArray(recipe.cooked_dates);
      const matchingIndex = dates.indexOf(history.cooked_at);
      if (matchingIndex === -1) return;
      dates[matchingIndex] = cookedAt;
      db.query(
        "UPDATE recipes SET cooked_dates=?, updated_at=? WHERE id=?",
      ).run(JSON.stringify(dates), new Date().toISOString(), history.recipe_id);
    });
    updateHistory();
    return json({ ok: true, cookedAt, notes });
  }
  if (method === "DELETE" && path.startsWith("/api/history/")) {
    const historyId = path.split("/")[3];
    const history = db
      .query(
        `SELECT * FROM cook_history
      WHERE id = ? AND ${filterCol} = ?${extraWhere}`,
      )
      .get(historyId, ownerId) as any;
    if (!history) return json({ error: "记录不存在或无权撤销" }, 404);

    const removeHistory = db.transaction(() => {
      db.query("DELETE FROM cook_history WHERE id = ?").run(historyId);
      if (!history.recipe_id) return;
      const recipe = db
        .query("SELECT cooked_dates FROM recipes WHERE id = ?")
        .get(history.recipe_id) as any;
      if (!recipe) return;
      const dates = ensureArray(recipe.cooked_dates);
      const matchingIndex = dates.indexOf(history.cooked_at);
      if (matchingIndex === -1) return;
      dates.splice(matchingIndex, 1);
      db.query(
        "UPDATE recipes SET cooked_dates=?, updated_at=? WHERE id=?",
      ).run(JSON.stringify(dates), new Date().toISOString(), history.recipe_id);
    });
    removeHistory();
    return json({ ok: true });
  }

  // Single dishes and the entire menu share the same atomic cooking logic.
  if (
    method === "POST" &&
    (path.startsWith("/api/cook/") ||
      path === "/api/cook-batch" ||
      path === "/api/cook-batch/preview")
  ) {
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    const batch =
      path === "/api/cook-batch" || path === "/api/cook-batch/preview";
    const recipeIds = batch ? body?.recipeIds : [path.split("/")[3]];
    try {
      return json(
        cookRecipes(
          db,
          scope,
          recipeIds,
          body,
          path.endsWith("/preview"),
          batch,
        ),
      );
    } catch (error) {
      if (error instanceof CookingError)
        return json({ error: error.message, code: error.code }, error.status);
      console.error("Cooking transaction failed:", error);
      return json(
        { error: "做菜记录保存失败，本次变更已回滚，请稍后重试" },
        500,
      );
    }
  }
}

import { randomUUID } from "node:crypto";
import {
  formatQuantity,
  normalizeAmountForStorage,
  normalizeIngredientKey,
  normalizeUnit,
  parseQuantity,
} from "../../shared/unit-conversion";
import {
  normalizeAiBaseUrl,
  readAiSettings,
  readPublicSettings,
} from "../ai-settings";
import { db } from "../database";
import { json } from "../http";
import {
  familyScopeInvalid,
  getConversionOwner,
  type ScopedRoute,
} from "./context";
import { readHistory } from "./history-reader";
import {
  readConversions,
  readInventory,
  readRecipes,
  readTodayMenu,
} from "./readers";
import { normalizeRecordId } from "./record-id";

export async function handleWorkspace({
  req,
  method,
  path,
  userId,
  scope,
  familyChanged,
}: ScopedRoute) {
  const { filterCol, extraWhere, ownerId } = scope;

  if (method === "GET" && path === "/api/bootstrap") {
    const snapshot = db.transaction(() => ({
      recipes: readRecipes(scope),
      inventory: readInventory(scope),
      todayMenu: readTodayMenu(scope),
      unitConversions: readConversions(scope),
      history: readHistory(scope),
      settings: readPublicSettings(userId),
    }))();
    return json(snapshot);
  }

  if (method === "GET" && path === "/api/settings")
    return json(readPublicSettings(userId));
  if (method === "PUT" && path === "/api/settings") {
    const { baseUrl, apiKey, model } = await req.json();
    if (familyChanged()) return familyScopeInvalid();
    const normalizedBaseUrl = normalizeAiBaseUrl(baseUrl);
    if (!normalizedBaseUrl) {
      return json(
        { error: "AI 服务地址必须使用 HTTPS，且不能指向本机或内网地址" },
        400,
      );
    }
    const existing = readAiSettings(userId);
    const keyToStore =
      (typeof apiKey === "string" && apiKey.trim()) ||
      (existing && normalizedBaseUrl === normalizeAiBaseUrl(existing.base_url)
        ? existing.api_key
        : "");
    db.query(
      "INSERT INTO settings (user_id, base_url, api_key, model) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET base_url=excluded.base_url, api_key=excluded.api_key, model=excluded.model",
    ).run(userId, normalizedBaseUrl, keyToStore, model || "deepseek-v4-flash");
    return json({
      ok: true,
      base_url: normalizedBaseUrl,
      has_api_key: !!keyToStore,
    });
  }

  // Per-ingredient conversions bridge otherwise incompatible dimensions,
  // for example "1个鸡蛋 = 55g". These rules are scoped just like recipes
  // and inventory so family data does not leak into personal data.
  if (method === "GET" && path === "/api/unit-conversions")
    return json(readConversions(scope));
  if (method === "POST" && path === "/api/unit-conversions") {
    const body = await req.json().catch(() => ({}));
    if (familyChanged()) return familyScopeInvalid();
    const ingredientName = String(
      body.ingredientName || body.ingredient_name || "",
    ).trim();
    const ingredientKey = normalizeIngredientKey(ingredientName);
    const fromUnit = normalizeUnit(
      String(body.fromUnit || body.from_unit || ""),
    );
    const toUnit = normalizeUnit(String(body.toUnit || body.to_unit || ""));
    const factor = Number(body.factor);
    if (
      !ingredientKey ||
      !fromUnit ||
      !toUnit ||
      fromUnit === toUnit ||
      !Number.isFinite(factor) ||
      factor <= 0
    ) {
      return json(
        { error: "换算规则不完整，请填写有效的食材、单位和换算值" },
        400,
      );
    }
    const conversionOwner = getConversionOwner(scope);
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
    const id = existing?.id || randomUUID();
    if (existing) {
      db.query(
        `UPDATE ingredient_unit_conversions
        SET ingredient_name=?, factor=?, updated_at=? WHERE id=?`,
      ).run(ingredientName, factor, new Date().toISOString(), id);
    } else {
      db.query(
        `INSERT INTO ingredient_unit_conversions
        (id, owner_type, owner_id, ingredient_key, ingredient_name, from_unit, to_unit, factor, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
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
    const row = db
      .query(
        `SELECT id, ingredient_key, ingredient_name, from_unit, to_unit, factor, updated_at
      FROM ingredient_unit_conversions WHERE id=?`,
      )
      .get(id);
    return json(row);
  }
  if (method === "DELETE" && path.startsWith("/api/unit-conversions/")) {
    const id = path.split("/")[3];
    const conversionOwner = getConversionOwner(scope);
    db.query(
      `DELETE FROM ingredient_unit_conversions WHERE id=? AND owner_type=? AND owner_id=?`,
    ).run(id, conversionOwner.type, conversionOwner.id);
    return json({ ok: true });
  }

  if (method === "GET" && path === "/api/inventory")
    return json(readInventory(scope));
  if (method === "POST" && path === "/api/inventory") {
    const body = await req.json().catch(() => null);
    if (familyChanged()) return familyScopeInvalid();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ error: "请输入食材名称" }, 400);
    // Accumulate if same name AND same unit (including both empty). Different units → keep as separate rows.
    const bodyUnit = (body.unit || "").trim();
    const normalizedAmount = normalizeAmountForStorage(
      body.amount || "",
      bodyUnit,
    );
    const existing = db
      .query(
        `SELECT id, amount, unit FROM inventory
      WHERE name = ? AND ${filterCol} = ?${extraWhere} AND TRIM(COALESCE(unit, '')) = ?
      ORDER BY updated_at DESC LIMIT 1`,
      )
      .get(name, ownerId, bodyUnit) as any;
    if (existing && normalizedAmount) {
      const oldParsed = parseQuantity(existing.amount, existing.unit || "");
      const newParsed = parseQuantity(normalizedAmount, bodyUnit);
      const mergedAmount =
        oldParsed.value !== null && newParsed.value !== null
          ? formatQuantity(oldParsed.value + newParsed.value)
          : normalizedAmount;
      db.query(
        `UPDATE inventory SET amount=?, unit=?, category=?, version=COALESCE(version, 1)+1, updated_at=?
        WHERE id=? AND ${filterCol}=?${extraWhere}`,
      ).run(
        mergedAmount,
        bodyUnit,
        body.category || "其他",
        new Date().toISOString(),
        existing.id,
        ownerId,
      );
      return json({ id: existing.id, merged: true });
    }
    const id = normalizeRecordId(body.id);
    db.query(
      `INSERT INTO inventory (id, user_id, family_id, name, amount, unit, category, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      userId,
      scope.familyId,
      name,
      normalizedAmount,
      bodyUnit,
      body.category || "其他",
      new Date().toISOString(),
    );
    return json({ id, merged: false });
  }
  if (method === "PUT" && path.startsWith("/api/inventory/")) {
    const id = path.split("/")[3];
    const body = await req.json().catch(() => null);
    if (familyChanged()) return familyScopeInvalid();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ error: "请输入食材名称" }, 400);
    const unit = String(body.unit || "").trim();
    const amount = normalizeAmountForStorage(body.amount || "", unit);
    db.query(
      `UPDATE inventory SET name=?, amount=?, unit=?, category=?, version=COALESCE(version, 1)+1, updated_at=? WHERE id=? AND ${filterCol}=?${extraWhere}`,
    ).run(
      name,
      amount,
      unit,
      body.category || "其他",
      new Date().toISOString(),
      id,
      ownerId,
    );
    return json({ ok: true });
  }
  if (method === "DELETE" && path.startsWith("/api/inventory/")) {
    const id = path.split("/")[3];
    db.query(
      `DELETE FROM inventory WHERE id = ? AND ${filterCol} = ?${extraWhere}`,
    ).run(id, ownerId);
    return json({ ok: true });
  }

  // Today Menu
  if (method === "GET" && path === "/api/menu")
    return json(readTodayMenu(scope));
  if (method === "POST" && path.startsWith("/api/menu/")) {
    const recipeId = path.split("/")[3];
    const recipe = db
      .query(
        `SELECT id FROM recipes WHERE id=? AND ${filterCol}=?${extraWhere}`,
      )
      .get(recipeId, ownerId);
    if (!recipe) return json({ error: "菜谱不存在或无权加入菜单" }, 404);
    db.query(
      `INSERT OR IGNORE INTO today_menu (user_id, family_id, recipe_id) VALUES (?, ?, ?)`,
    ).run(userId, scope.familyId, recipeId);
    return json({ ok: true });
  }
  if (method === "DELETE" && path === "/api/menu") {
    db.query(`DELETE FROM today_menu WHERE ${filterCol} = ?${extraWhere}`).run(
      ownerId,
    );
    return json({ ok: true });
  }
  if (method === "DELETE" && path.startsWith("/api/menu/")) {
    const recipeId = path.split("/")[3];
    db.query(
      `DELETE FROM today_menu WHERE ${filterCol} = ?${extraWhere} AND recipe_id = ?`,
    ).run(ownerId, recipeId);
    return json({ ok: true });
  }
}

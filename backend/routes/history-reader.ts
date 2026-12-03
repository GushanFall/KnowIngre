import { db } from "../database";
import { ensureArray, json } from "../http";
import type { Scope } from "./context";

function historyScope(owner: Scope) {
  const where = [
    owner.familyId
      ? "h.family_id = ?"
      : "h.user_id = ? AND h.family_id IS NULL",
  ];
  const params: Array<string | number> = [owner.ownerId];
  return { where, params };
}

function historySelect(where: string[]) {
  return `SELECT h.id, h.recipe_id, h.recipe_name, h.user_id, h.family_id,
      h.cooked_at, h.servings, h.notes, u.username, r.tags AS recipe_tags
    FROM cook_history h
    LEFT JOIN users u ON u.id = h.user_id
    LEFT JOIN recipes r ON r.id = h.recipe_id
    WHERE ${where.join(" AND ")}`;
}

const mapRows = (rows: any[]) =>
  rows.map((row) => ({
    id: row.id,
    recipeId: row.recipe_id,
    recipeName: row.recipe_name,
    userId: row.user_id,
    username: row.username || null,
    familyId: row.family_id,
    cookedAt: row.cooked_at,
    servings: row.servings,
    notes: row.notes || "",
    recipeTags: ensureArray(row.recipe_tags),
  }));

function listHistory(selectSql: string, params: Array<string | number>) {
  return mapRows(
    db
      .query(
        `${selectSql}
      ORDER BY h.cooked_at DESC, h.created_at DESC`,
      )
      .all(...params) as any[],
  );
}

export function readHistory(scope: Scope) {
  const { where, params } = historyScope(scope);
  return listHistory(historySelect(where), params);
}

export function queryHistory(scope: Scope, paramsFromUrl: URLSearchParams) {
  const { where, params } = historyScope(scope);
  const from = paramsFromUrl.get("from");
  const to = paramsFromUrl.get("to");
  const query = String(paramsFromUrl.get("q") || "")
    .trim()
    .slice(0, 100);
  const recordsView = paramsFromUrl.get("view") === "records";
  if (from) {
    if (Number.isNaN(Date.parse(from)))
      return json({ error: "开始日期格式不正确" }, 400);
    where.push("h.cooked_at >= ?");
    params.push(from);
  }
  if (to) {
    if (Number.isNaN(Date.parse(to)))
      return json({ error: "结束日期格式不正确" }, 400);
    where.push("h.cooked_at <= ?");
    params.push(to);
  }
  if (query) {
    where.push(
      "(h.recipe_name LIKE ? COLLATE NOCASE OR h.notes LIKE ? COLLATE NOCASE OR COALESCE(u.username, '') LIKE ? COLLATE NOCASE)",
    );
    params.push(`%${query}%`, `%${query}%`, `%${query}%`);
  }
  const selectSql = historySelect(where);

  if (recordsView) {
    const requestedPage = Number.parseInt(paramsFromUrl.get("page") || "1", 10);
    const requestedPageSize = Number.parseInt(
      paramsFromUrl.get("pageSize") || "10",
      10,
    );
    const requestedSort = String(paramsFromUrl.get("sort") || "newest");
    const sort = ["newest", "oldest", "name"].includes(requestedSort)
      ? requestedSort
      : "newest";
    const orderBy =
      sort === "oldest"
        ? "h.cooked_at ASC, h.created_at ASC"
        : sort === "name"
          ? "h.recipe_name COLLATE NOCASE ASC, h.cooked_at DESC"
          : "h.cooked_at DESC, h.created_at DESC";
    const pageSize = Math.min(
      50,
      Math.max(5, Number.isFinite(requestedPageSize) ? requestedPageSize : 10),
    );
    const total = Number(
      (
        db
          .query(
            `SELECT COUNT(*) AS count
      FROM cook_history h
      LEFT JOIN users u ON u.id = h.user_id
      WHERE ${where.join(" AND ")}`,
          )
          .get(...params) as any
      )?.count || 0,
    );
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(
      totalPages,
      Math.max(1, Number.isFinite(requestedPage) ? requestedPage : 1),
    );
    const offset = (page - 1) * pageSize;
    const rows = db
      .query(
        `${selectSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, offset) as any[];
    return json({
      items: mapRows(rows),
      total,
      page,
      pageSize,
      totalPages,
      sort,
    });
  }

  return json(listHistory(selectSql, params));
}

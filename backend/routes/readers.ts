import { db } from "../database";
import { ensureArray } from "../http";
import { serializeRecipes, type RecipeRow } from "../recipes";
import { getConversionOwner, type Scope } from "./context";

function scopedRecipesQuery({ filterCol, familyId }: Scope) {
  return `SELECT r.*, COALESCE(creator.username, '') AS addedBy, COALESCE(editor.username, '') AS updatedBy
    FROM recipes r
    LEFT JOIN users creator ON r.creator_removed = 0 AND creator.id = COALESCE(r.created_by, r.user_id)
    LEFT JOIN users editor ON editor.id = r.updated_by
    WHERE r.${filterCol} = ?${familyId ? "" : " AND r.family_id IS NULL"}`;
}

export function readRecipe(scope: Scope, id: string) {
  const row = db
    .query<RecipeRow, [string, string]>(
      `${scopedRecipesQuery(scope)} AND r.id = ?`,
    )
    .get(scope.ownerId, id);
  return row ? serializeRecipes(db, [row])[0] : undefined;
}

export function readRecipes(scope: Scope, search = "", tag = "") {
  let rows = db
    .query<RecipeRow, [string]>(
      `${scopedRecipesQuery(scope)} ORDER BY r.updated_at DESC`,
    )
    .all(scope.ownerId);
  if (search) {
    const term = search.toLowerCase();
    rows = rows.filter(
      (row) =>
        row.name.toLowerCase().includes(term) ||
        ensureArray(row.tags).some((value: string) =>
          value.toLowerCase().includes(term),
        ) ||
        ensureArray(row.ingredients).some((ingredient: { name: string }) =>
          ingredient.name.toLowerCase().includes(term),
        ),
    );
  }
  if (tag) rows = rows.filter((row) => ensureArray(row.tags).includes(tag));
  return serializeRecipes(db, rows);
}

export function readInventory({ filterCol, extraWhere, ownerId }: Scope) {
  return db
    .query(
      `SELECT * FROM inventory WHERE ${filterCol} = ?${extraWhere} ORDER BY updated_at DESC`,
    )
    .all(ownerId);
}

export function readTodayMenu({ filterCol, extraWhere, ownerId }: Scope) {
  return db
    .query<{ recipe_id: string }, [string]>(
      `
      SELECT recipe_id, MAX(added_at) AS latest_added_at FROM today_menu
      WHERE ${filterCol} = ?${extraWhere}
      GROUP BY recipe_id ORDER BY latest_added_at DESC`,
    )
    .all(ownerId)
    .map((row) => row.recipe_id);
}

export function readConversions(scope: Scope) {
  const owner = getConversionOwner(scope);
  return db
    .query(
      `SELECT id, ingredient_key, ingredient_name, from_unit, to_unit, factor, updated_at
      FROM ingredient_unit_conversions WHERE owner_type = ? AND owner_id = ?
      ORDER BY ingredient_name, updated_at DESC`,
    )
    .all(owner.type, owner.id);
}

import type { Recipe, Scope } from "../types";
import { Icon } from "./Icon";

export function visibleRecipeContributors(
  recipe: Pick<Recipe, "addedBy" | "updatedBy"> | undefined,
  scope: Scope,
  username: string,
) {
  const { addedBy = "", updatedBy = "" } = recipe ?? {};
  if (scope === "family") return { creator: addedBy, editor: updatedBy };
  if (!addedBy || addedBy === username) return { creator: "", editor: "" };
  return {
    creator: addedBy,
    editor: updatedBy !== username && updatedBy !== addedBy ? updatedBy : "",
  };
}

export function RecipeAttribution({
  name,
  kind = "added",
}: {
  name: string;
  kind?: "added" | "edited" | "last-edit";
}) {
  const suffix = kind === "added" ? "添加" : "编辑";
  const lastEdit = kind === "last-edit";
  return (
    <span
      className="recipe-attribution"
      data-kind={kind === "added" ? "added" : "edited"}
      title={lastEdit ? `上次编辑：${name}` : `${name} ${suffix}`}
    >
      <Icon name={kind === "added" ? "user" : "edit"} />
      {lastEdit ? (
        <span className="recipe-attribution-action">上次编辑：</span>
      ) : null}
      <span className="recipe-attribution-name">{name}</span>
      {!lastEdit ? (
        <span className="recipe-attribution-action">{suffix}</span>
      ) : null}
    </span>
  );
}

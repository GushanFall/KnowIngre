import { useState } from "react";
import { matchDishStyle } from "../lib/dish-icon";
import type { Recipe } from "../types";
import { DishMark } from "./DishMark";

export function RecipeArt({
  recipe,
}: {
  recipe: Pick<Recipe, "name" | "tags" | "imageUrl">;
}) {
  const [failedUrl, setFailedUrl] = useState("");
  const { kind, tone } = matchDishStyle(recipe);
  return (
    <div className="recipe-card-art" aria-hidden="true">
      {recipe.imageUrl && recipe.imageUrl !== failedUrl ? (
        <img
          className="recipe-card-photo"
          src={recipe.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(recipe.imageUrl ?? "")}
        />
      ) : (
        <DishMark kind={kind} tone={tone} />
      )}
    </div>
  );
}

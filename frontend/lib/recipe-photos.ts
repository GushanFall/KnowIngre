import { api } from "./api";
import type { Recipe, RecipePhoto } from "../types";

export const recipePhotoLimit = 3;

export function recipePhotos(
  recipe?: Pick<Recipe, "images" | "imageId" | "imageUrl">,
): RecipePhoto[] {
  return (
    recipe?.images ??
    (recipe?.imageId && recipe.imageUrl
      ? [{ id: recipe.imageId, url: recipe.imageUrl, uploadedAt: null }]
      : [])
  );
}

export function recipePhotoPosition(
  photos: RecipePhoto[],
  activeId?: string,
  offset: -1 | 0 | 1 = 0,
) {
  if (!photos.length) return -1;
  const active = Math.max(
    0,
    photos.findIndex(({ id }) => id === activeId),
  );
  return (active + offset + photos.length) % photos.length;
}

export function formatRecipePhotoTime(uploadedAt: RecipePhoto["uploadedAt"]) {
  if (!uploadedAt) return "";
  const date = new Date(uploadedAt);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function recipePhotosPath(recipeId: string) {
  return `/api/recipes/${encodeURIComponent(recipeId)}/images`;
}

export async function uploadRecipePhoto(blob: Blob) {
  const form = new FormData();
  form.append(
    "file",
    blob,
    blob.type === "image/webp" ? "dish.webp" : "dish.jpg",
  );
  return api<RecipePhoto & { size: number }>("/api/recipe-images", {
    method: "POST",
    body: form,
  });
}

import { randomBytes } from "node:crypto";
import { accountUnavailable, getAccount } from "../auth";
import { db } from "../database";
import { json } from "../http";
import {
  ImageUploadError,
  loadRecipeImageDates,
  readRecipeImage,
  recipeImageIdPattern,
  recipeImageResponse,
} from "../recipe-images";
import type { RouteRequest } from "./context";

export function handlePublicRecipeImage({ method, path }: RouteRequest) {
  // An unguessable URL is the image capability, so same-origin <img> does not
  // need a bearer token or credentials embedded in the address.
  if (method === "GET" && path.startsWith("/api/recipe-images/")) {
    const id = path.slice("/api/recipe-images/".length);
    const image = recipeImageIdPattern.test(id)
      ? db
          .query<{ mime: string; data: Uint8Array<ArrayBuffer> }, [string]>(
            "SELECT mime, data FROM recipe_images WHERE id = ?",
          )
          .get(id)
      : null;
    if (!image) return json({ error: "菜品图片不存在" }, 404);
    return new Response(image.data, {
      headers: {
        "Content-Type": image.mime,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  }
}

export async function uploadRecipeImage(req: Request, userId: string) {
  try {
    const { data, mime } = await readRecipeImage(req);
    if (!getAccount(userId))
      return json({ error: accountUnavailable.error }, 401);
    const id = randomBytes(16).toString("hex");
    db.query(
      "INSERT INTO recipe_images (id, mime, data, size) VALUES (?, ?, ?, ?)",
    ).run(id, mime, data, data.length);
    const {
      images: [photo],
    } = recipeImageResponse([id], loadRecipeImageDates(db, [id]));
    return json({ ...photo, size: data.length });
  } catch (error) {
    if (error instanceof ImageUploadError)
      return json({ error: error.message }, error.status);
    return json({ error: "图片上传失败，请重试" }, 500);
  }
}

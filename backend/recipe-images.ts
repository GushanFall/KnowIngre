import type { Database } from "bun:sqlite";

export const recipeImageIdPattern = /^[a-f0-9]{32}$/;
export const maxRecipeImages = 3;
export type RecipeImageColumns = { image_id: string | null; image_ids: string | null };

const maxImageSize = 300 * 1024;

class ImageUploadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function tooLarge() {
  return new ImageUploadError("菜品图片不能超过 300 KB", 413);
}

export async function readRecipeImage(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  const multipart = /^multipart\/form-data\b/i.test(type);
  if (!multipart && !/^image\//i.test(type)) {
    throw new ImageUploadError("请上传 WebP、JPEG 或 PNG 图片", 415);
  }
  const limit = maxImageSize + (multipart ? 32 * 1024 : 0);
  if (Number(req.headers.get("content-length")) > limit) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new ImageUploadError("请选择要上传的图片", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let data = Buffer.concat(chunks, size);
  if (multipart) {
    const form = await new Response(data, { headers: { "Content-Type": type } })
      .formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ImageUploadError("请选择要上传的图片", 400);
    if (file.size > maxImageSize) throw tooLarge();
    data = Buffer.from(await file.arrayBuffer());
  }
  const mime = detectImageMime(data);
  if (!mime) throw new ImageUploadError("只支持有效的 WebP、JPEG 或 PNG 图片", 415);
  return { data, mime };
}

function detectImageMime(bytes: Buffer) {
  if (bytes.length >= 45 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString("latin1", 12, 16) === "IHDR" &&
    bytes.toString("latin1", bytes.length - 8, bytes.length - 4) === "IEND") return "image/png";
  if (bytes.length >= 16 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes[2] === 0xff && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9) return "image/jpeg";
  if (bytes.length >= 20 && bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.readUInt32LE(4) + 8 === bytes.length &&
    bytes.toString("latin1", 8, 12) === "WEBP" &&
    ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("latin1", 12, 16))) return "image/webp";
  return null;
}

export { ImageUploadError };

export function recipeImageExists(db: Database, id: string): boolean {
  return id === "" || !!db.query("SELECT 1 FROM recipe_images WHERE id = ?").get(id);
}

export function normalizeRecipeImageIds(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === "string" && recipeImageIdPattern.test(id)))].slice(0, maxRecipeImages)
    : [];
}

export function storedRecipeImageIds(row: RecipeImageColumns): string[] {
  let ids: string[] = [];
  try {
    ids = normalizeRecipeImageIds(JSON.parse(row.image_ids || "[]"));
  } catch {
    // A legacy row still has its cover ID if the album is unavailable.
  }
  return ids.length ? ids : normalizeRecipeImageIds([row.image_id]);
}

export function loadRecipeImageDates(db: Database, ids: string[]) {
  if (!ids.length) return new Map<string, string | null>();
  const rows = db.query<{ id: string; uploadedAt: string | null }, [string]>(`
    SELECT id, strftime('%Y-%m-%dT%H:%M:%fZ', created_at) AS uploadedAt
    FROM recipe_images
    WHERE id IN (SELECT value FROM json_each(?))
  `).all(JSON.stringify([...new Set(ids)]));
  return new Map(rows.map(({ id, uploadedAt }) => [id, uploadedAt]));
}

export function recipeImageResponse(ids: string[], dates: ReadonlyMap<string, string | null>) {
  const images = ids.map(id => ({
    id,
    url: `/api/recipe-images/${id}`,
    uploadedAt: dates.get(id) ?? null,
  }));
  return { imageId: images[0]?.id ?? "", imageUrl: images[0]?.url ?? "", images };
}

const noRecipeReferences = `
  NOT EXISTS (SELECT 1 FROM recipes WHERE image_id = recipe_images.id AND image_id <> '')
  AND NOT EXISTS (
    SELECT 1 FROM recipes r, json_each(CASE WHEN json_valid(r.image_ids) THEN r.image_ids ELSE '[]' END) album
    WHERE album.value = recipe_images.id
  )
`;

export function reclaimRecipeImages(db: Database, ids: Iterable<string | null | undefined>) {
  const imageIds = [...new Set([...ids].filter(Boolean))];
  if (!imageIds.length) return;
  db.query(`
    DELETE FROM recipe_images WHERE id IN (SELECT value FROM json_each(?))
      AND ${noRecipeReferences}
  `).run(JSON.stringify(imageIds));
}

export function expireUnusedUploads(db: Database) {
  db.query(`
    DELETE FROM recipe_images WHERE created_at < datetime('now', '-1 day')
      AND ${noRecipeReferences}
  `).run();
}

export function recipeImageCandidates(row: RecipeImageColumns) {
  return [...storedRecipeImageIds(row), row.image_id ?? ""];
}

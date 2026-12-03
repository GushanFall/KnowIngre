import { expect, test } from "bun:test";
import { encodeRecipeImage, fitImageDimensions } from "./image-compress";

const blob = (kb: number, type = "image/webp") =>
  new Blob([new Uint8Array(kb * 1024)], { type });

test("fits landscape, portrait, square and very thin images to an 800px edge", () => {
  expect(fitImageDimensions(4032, 3024)).toEqual({ width: 800, height: 600 });
  expect(fitImageDimensions(3024, 4032)).toEqual({ width: 600, height: 800 });
  expect(fitImageDimensions(1000, 1000)).toEqual({ width: 800, height: 800 });
  expect(fitImageDimensions(2000, 1)).toEqual({ width: 800, height: 1 });
  expect(fitImageDimensions(320, 200)).toEqual({ width: 320, height: 200 });
  expect(fitImageDimensions(320, 200, 100)).toEqual({ width: 100, height: 63 });
  expect(() => fitImageDimensions(0, 5)).toThrow();
});

test("steps quality down to the 150 KB target, preferring WebP", async () => {
  const attempts: [string, number][] = [];
  const image = await encodeRecipeImage(async (mime, quality) => {
    attempts.push([mime, quality]);
    return blob(quality > 0.58 ? 200 : 150, mime);
  });
  expect(image.size).toBe(150 * 1024);
  expect(attempts).toEqual([
    ["image/webp", 0.78],
    ["image/webp", 0.68],
    ["image/webp", 0.58],
  ]);
});

test("falls back to JPEG when the browser returns default PNG for WebP", async () => {
  const image = await encodeRecipeImage(async (mime) =>
    blob(100, mime === "image/webp" ? "image/png" : mime),
  );
  expect(image.type).toBe("image/jpeg");
});

test("keeps the smallest acceptable result and rejects even the lowest quality above the limit", async () => {
  const image = await encodeRecipeImage(async (mime, quality) =>
    blob(quality === 0.68 ? 180 : 230, mime),
  );
  expect(image.size).toBe(180 * 1024);
  await expect(
    encodeRecipeImage(async (mime) => blob(281, mime)),
  ).rejects.toThrow("280 KB");
});

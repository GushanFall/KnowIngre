import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RecipePhotoFrame } from "../components/RecipePhotos";
import { formatRecipePhotoTime, recipePhotoPosition } from "./recipe-photos";
import type { RecipePhoto } from "../types";

const uploadedAt = new Date(2026, 11, 2, 18, 5).toISOString();
const photos = [
  { id: "new", url: "/latest.webp", uploadedAt },
  { id: "middle", url: "/second.webp", uploadedAt },
  { id: "old", url: "/third.webp", uploadedAt },
];

const frame = (album: RecipePhoto[] = photos, activeId?: string) =>
  renderToStaticMarkup(
    <RecipePhotoFrame
      photos={album}
      activeId={activeId}
      name="番茄炒蛋"
      inputId="test-photos"
      disabled={false}
      uploading={false}
      onPick={() => {}}
      onSelect={() => {}}
      onRemove={() => {}}
    />,
  );

describe("recipe photo frame", () => {
  test("shows the full-size empty stage without slide actions", () => {
    const html = frame([]);
    expect(html).toContain("recipe-photo-stage--empty");
    expect(html).toContain("上传图片");
    expect(html).not.toContain("删除当前照片");
    expect(html).not.toContain("recipe-photo-count");
  });

  test("keeps upload and delete overlays for a single photo with no navigation", () => {
    const html = frame([photos[0]]);
    expect(html).toContain("recipe-photo-stage");
    expect(html).toContain("recipe-photo-upload");
    expect(html).toContain("删除当前照片");
    expect(html).not.toContain("上一张照片");
    expect(html).not.toContain("下一张照片");
    expect(html).not.toContain("recipe-photo-count");
  });

  test("renders the selected photo and an in-frame position when there are multiple photos", () => {
    const html = frame(photos, "middle");
    expect(html).toContain("translate3d(-100%, 0, 0)");
    expect(frame(photos, "old")).toContain("translate3d(-200%, 0, 0)");
    expect(frame()).toContain("translate3d(-0%, 0, 0)");
    expect(html.match(/class="recipe-photo-slide"/g)).toHaveLength(3);
    expect(html).toContain(
      'aria-hidden="false"><img class="recipe-view-photo" src="/second.webp"',
    );
    expect(html).toContain(`dateTime="${uploadedAt}"`);
    expect(html).toContain("2026/12/02 18:05");
    expect(html).toContain("上一张照片");
    expect(html).toContain("下一张照片");
    expect(html).toContain("2 / 3");
  });

  test("formats the upload time in the device timezone and skips unknown dates", () => {
    expect(formatRecipePhotoTime(uploadedAt)).toBe("2026/12/02 18:05");
    expect(formatRecipePhotoTime(null)).toBe("");
    expect(formatRecipePhotoTime("invalid")).toBe("");
    expect(frame([{ ...photos[0], uploadedAt: null }])).not.toContain(
      "recipe-photo-time",
    );
  });

  test("cycles at both ends and falls back to the newest after deletion", () => {
    expect(recipePhotoPosition(photos, "new", -1)).toBe(2);
    expect(recipePhotoPosition(photos, "old", 1)).toBe(0);
    expect(recipePhotoPosition(photos, "middle")).toBe(1);
    expect(recipePhotoPosition(photos.slice(1), "new")).toBe(0);
    expect(recipePhotoPosition([])).toBe(-1);
  });
});

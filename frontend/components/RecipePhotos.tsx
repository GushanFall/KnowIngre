import { useRef } from "react";
import {
  formatRecipePhotoTime,
  recipePhotoPosition,
} from "../lib/recipe-photos";
import type { RecipePhoto } from "../types";
import { Icon } from "./Icon";

export function RecipePhotoPicker({
  id,
  label,
  disabled,
  onPick,
  overlay = false,
}: {
  id?: string;
  label: string;
  disabled?: boolean;
  onPick: (file: File) => void;
  overlay?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/*"
        disabled={disabled}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
      <button
        className={
          overlay ? "recipe-photo-overlay recipe-photo-upload" : "btn btn-sm"
        }
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {overlay && <Icon name="plus" />}
        {label}
      </button>
    </>
  );
}

export function RecipePhotoFrame({
  photos,
  activeId,
  name,
  inputId,
  disabled,
  uploading,
  onPick,
  onSelect,
  onRemove,
}: {
  photos: RecipePhoto[];
  activeId?: string;
  name: string;
  inputId: string;
  disabled: boolean;
  uploading: boolean;
  onPick: (file: File) => void;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const index = recipePhotoPosition(photos, activeId);
  const photo = photos[index];
  const multiple = photos.length > 1;
  function move(offset: -1 | 1) {
    onSelect(photos[recipePhotoPosition(photos, activeId, offset)].id);
  }

  return (
    <div
      className={`recipe-photo-stage${photo ? "" : " recipe-photo-stage--empty"}`}
      role="group"
      aria-label="成品照片"
      onKeyDown={(event) => {
        if (
          !multiple ||
          disabled ||
          !["ArrowLeft", "ArrowRight"].includes(event.key)
        )
          return;
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }}
    >
      {photo ? (
        <>
          <div
            className="recipe-photo-track"
            style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
          >
            {photos.map((slide, position) => {
              const uploadedAt = formatRecipePhotoTime(slide.uploadedAt);
              return (
                <div
                  key={slide.id}
                  className="recipe-photo-slide"
                  aria-hidden={position !== index}
                >
                  <img
                    className="recipe-view-photo"
                    src={slide.url}
                    alt={name ? `${name}的成品照` : "成品照"}
                    loading={position === index ? "eager" : "lazy"}
                    decoding="async"
                  />
                  {uploadedAt && slide.uploadedAt && (
                    <time
                      className="recipe-photo-overlay recipe-photo-time"
                      dateTime={slide.uploadedAt}
                    >
                      {uploadedAt}
                    </time>
                  )}
                </div>
              );
            })}
          </div>
          <button
            className="recipe-photo-overlay recipe-photo-delete"
            aria-label="删除当前照片"
            type="button"
            disabled={disabled}
            onClick={() => onRemove(photo.id)}
          >
            <Icon name="trash" />
          </button>
          {multiple && (
            <>
              <button
                className="recipe-photo-overlay recipe-photo-prev"
                aria-label="上一张照片"
                type="button"
                disabled={disabled}
                onClick={() => move(-1)}
              >
                <Icon name="chevronLeft" />
              </button>
              <button
                className="recipe-photo-overlay recipe-photo-next"
                aria-label="下一张照片"
                type="button"
                disabled={disabled}
                onClick={() => move(1)}
              >
                <Icon name="chevronRight" />
              </button>
              <span
                className="recipe-photo-overlay recipe-photo-count"
                aria-live="polite"
              >
                {index + 1} / {photos.length}
              </span>
            </>
          )}
        </>
      ) : (
        <span className="recipe-photo-placeholder-icon">
          <Icon name="camera" />
        </span>
      )}
      <RecipePhotoPicker
        id={inputId}
        label={uploading ? "上传中…" : photo ? "上传照片" : "上传图片"}
        disabled={disabled}
        onPick={onPick}
        overlay={Boolean(photo)}
      />
      {!photo && <p>保留最近 3 次上传，自动压缩</p>}
    </div>
  );
}

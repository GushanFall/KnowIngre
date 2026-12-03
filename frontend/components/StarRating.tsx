import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { useKitchen } from "../state/data";
import { errorMessage, useFeedback } from "../state/feedback";

const stars = [1, 2, 3, 4, 5];

export function StarRating({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}) {
  const [preview, setPreview] = useState<number>();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = disabled ? value : (preview ?? value);
  return (
    <div
      className="recipe-rating"
      role="group"
      aria-label={`菜谱评分，${value ? `${value} 分，满分 5 分` : "未评分"}`}
      onPointerLeave={() => setPreview(undefined)}
    >
      {stars.map((score, index) => (
        <button
          ref={(button) => {
            buttons.current[index] = button;
          }}
          type="button"
          key={score}
          aria-label={
            score === value ? `${score} 分，点击清除评分` : `评 ${score} 分`
          }
          aria-pressed={score === value}
          aria-disabled={disabled}
          data-filled={score <= shown}
          onPointerEnter={(event) => {
            if (!disabled && event.pointerType === "mouse") setPreview(score);
          }}
          onClick={() => {
            if (disabled) return;
            setPreview(undefined);
            onChange(score === value ? 0 : score);
          }}
          onKeyDown={(event) => {
            const target = {
              ArrowLeft: (index + 4) % 5,
              ArrowRight: (index + 1) % 5,
              Home: 0,
              End: 4,
            }[event.key];
            if (target === undefined || disabled) return;
            event.preventDefault();
            setPreview(undefined);
            buttons.current[target]?.focus();
          }}
        >
          <Icon name={score <= shown ? "star" : "starEmpty"} />
        </button>
      ))}
    </div>
  );
}

export function recipeRatingPath(recipeId: string) {
  return `/api/recipes/${encodeURIComponent(recipeId)}/rating`;
}

export function SavedRecipeRating({
  recipeId,
  value,
  disabled,
}: {
  recipeId: string;
  value: number;
  disabled?: boolean;
}) {
  const { actions, state } = useKitchen();
  const { notify } = useFeedback();
  const [pending, setPending] = useState<number>();
  const lock = useRef(false);
  async function save(rating: number) {
    if (lock.current) return;
    lock.current = true;
    setPending(rating);
    try {
      await actions.write(recipeRatingPath(recipeId), "PATCH", { rating });
    } catch (error) {
      notify(`评分保存失败：${errorMessage(error)}`, "error");
    } finally {
      setPending(undefined);
      lock.current = false;
    }
  }
  return (
    <StarRating
      value={pending ?? value}
      disabled={disabled || pending !== undefined || state.scopeInvalid}
      onChange={(rating) => void save(rating)}
    />
  );
}

import type { ReactNode } from "react";
import type { DishStyle } from "../dish-icon";

const marks: Record<DishStyle["kind"], ReactNode> = {
  hotpot: (
    <>
      <path d="M8 18h20v5a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6zM8 20H5m23 0h3M6 18h24" />
      <path d="M13 14c-3-3 3-4 0-7m5 7c-3-3 3-4 0-7m5 7c-3-3 3-4 0-7" />
    </>
  ),
  soup: (
    <>
      <path d="M6 20h24a12 12 0 0 1-24 0Zm8 11h8M20 20l5-8" />
      <path d="M25 12c1-2 2-4 4-5 1-1 3 0 2 2-1 2-3 4-6 3ZM11 16c-2-2 2-3 0-6m5 6c-2-2 2-3 0-6" />
    </>
  ),
  noodle: (
    <>
      <path d="M5 21h26a13 13 0 0 1-26 0Zm9 11h8M11 10l20-5M12 13l19-3" />
      <path d="M15 12v3c0 1-1 1-1 2s1 2 1 4m4-8v2c0 1-1 1-1 2s1 2 1 4m4-9v3c0 1-1 1-1 2s1 2 1 4" />
    </>
  ),
  steam: (
    <>
      <path d="M15 12v-2a3 3 0 0 1 6 0v2M6 19a12 8 0 0 1 24 0M6 19h24v8H6zM6 23h24M12 19v8m6-8v8m6-8v8" />
    </>
  ),
  cold: (
    <>
      <ellipse cx="18" cy="23" rx="12" ry="6" />
      <path d="M10 22c4 0 5-5 9-6m0 8c4 0 7-3 8-7-4-1-8 0-9 3m0-4c1-3-1-7-5-8-2 4 0 8 3 9" />
    </>
  ),
  seafood: (
    <>
      <path d="M6 18c4-6 10-8 16-3l7-4v14l-7-4c-6 5-12 3-16-3Zm7 5c2-3 2-7 0-10m4 0 3-3 4 3" />
      <circle cx="10.5" cy="17.5" r=".65" fill="currentColor" stroke="none" />
    </>
  ),
  rice: (
    <>
      <path d="M6 19h24a12 12 0 0 1-24 0Zm8 11h8M8 19c0-3 2-5 5-5 1-3 3-4 5-4 3 0 5 2 6 4 3 0 5 2 5 5" />
      <path d="m17 9 13-4m-11 5 12-2M14 16l1-.5m4 .5 1 .5" />
    </>
  ),
  bake: (
    <>
      <path d="M7 23h22l-2 5H9zM10 23v-6a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v6M10 18c2 2 4 2 5 0 2 2 4 2 6 0 1 2 3 2 5 0M18 13v-3" />
      <path d="M18 10c-2-1-1-3 0-4 1 1 2 3 0 4Z" />
    </>
  ),
  spicy: (
    <>
      <path d="M25 13c-4-2-7 1-8 5-1 4-5 7-11 7l3 2c6 3 15-1 18-8 1-2 0-5-2-6Zm0 0c1-3 0-5-2-6" />
      <path d="M19 22c1-1 2-2 2-4" />
    </>
  ),
  veggie: (
    <>
      <path d="M18 29V16m0 8C9 24 6 18 6 12c7 0 12 4 12 11m0 1c9 0 12-6 12-12-7 0-12 4-12 11m0-6c-4-3-4-8 0-11 4 3 4 8 0 11Z" />
      <path d="m11 17 7 7 7-7" />
    </>
  ),
  meat: (
    <>
      <path d="M19 22c4 2 9 0 11-5s-1-9-5-9c-5 0-8 4-8 8 0 2 1 5 2 6Zm-2-3-6 5c-2-2-5 0-4 2 0 2 2 2 3 2 0 2 2 3 4 1 1-1 1-2 0-3l5-4m4-9c2-2 4-1 4 1" />
    </>
  ),
  default: (
    <>
      <circle cx="18" cy="18" r="11" />
      <circle cx="18" cy="18" r="7" />
    </>
  ),
};

export function DishMark({ kind, tone }: Pick<DishStyle, "kind" | "tone">) {
  return (
    <span className="dish-mark" data-tone={tone} aria-hidden="true">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {marks[kind]}
      </svg>
    </span>
  );
}

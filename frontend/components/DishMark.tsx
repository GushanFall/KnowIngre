import type { ReactNode } from "react";
import type { DishStyle } from "../lib/dish-icon";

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
      <path d="M8 13c3-3 7-5 12-4 4 0 7 2 9 5 2 4 0 9-4 11-4 3-9 2-12 0-2-1-6 0-7-4-1-3 0-6 2-8Zm2 2c3-2 5-4 9-3 4 0 7 2 7 5s-3 5-6 5-5-2-7-2m4-3 2-1m3 2 1-1" />
    </>
  ),
  shrimp: (
    <>
      <path d="M27 11c-5-5-13-5-17 0-4 6 0 13 7 13h4l3 4 1-5 4-2-5-2h-5c-4 0-5-4-2-6 2-2 5-1 7 0l3-2Z" />
      <path d="m24 9 4-3m-3 6 5-1M10 12l5 2m-6 3 5 1m-2 4 4-2m4 4v-5" />
      <circle cx="21" cy="10.5" r=".55" fill="currentColor" stroke="none" />
    </>
  ),
  poultry: (
    <>
      <path d="M15 21c-1-3 0-6 2-9 3-4 8-6 11-3s2 8-2 12c-3 2-6 3-9 2l-4 4a2.4 2.4 0 1 1-4 2.5 2.4 2.4 0 1 1-2.5-4l5-4.5Z" />
      <path d="M21 13c1-1 3-2 4-1m-11 9 3 2" />
    </>
  ),
  egg: (
    <>
      <path d="M9 15c4-1 4-6 9-6 4 0 7 3 8 6 2 3 5 3 5 7 0 5-6 6-10 5-4-2-7 2-12 0-5-2-6-9 0-12Z" />
      <circle cx="18.5" cy="17.5" r="4.5" />
    </>
  ),
  tofu: (
    <>
      <path d="m7 15 11-6 11 6v10l-11 5-11-5V15Zm0 0 11 5 11-5m-11 5v10m1-16 2 .8m-7 1 .8.3m10 5.4 1-.5" />
    </>
  ),
  dumpling: (
    <>
      <path d="M6 22c0-5 4-7 7-12 2 2 4 4 5 4s4-2 5-4c3 5 7 7 7 12 0 4-4 6-12 6S6 26 6 22Z" />
      <path d="M9 21c2 2 4 3 9 3s7-1 9-3m-15-5 2 2m4-3v3m6-2-2 2" />
    </>
  ),
  bbq: (
    <>
      <path d="m8 29 4-4m13-13 4-5M10 23l4-4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3l-4 4-4-4Zm7-7 4-4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3l-4 4-4-4ZM10 14c-2-2 2-4 0-6m5 3c-2-2 2-3 0-5m11 19c2 1 3 3 1 5" />
    </>
  ),
  drink: (
    <>
      <path d="m10 13 2 16h12l2-16M8 13h20m-19 0 2-4h14l2 4m-9-4 2-5 5-1m-13 17c4-2 8 2 13 0" />
    </>
  ),
  porridge: (
    <>
      <path d="M6 20h24a12 10 0 0 1-24 0Zm8 10h8M8 20c2-2 6-2 10-2m4-2 5-8m0 0c1-2 3-3 4-2 2 1 0 4-4 5m-15 4c-2-2 2-3 0-6m5 6c-2-2 2-3 0-6" />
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
    <span
      className="dish-mark"
      data-kind={kind}
      data-tone={tone}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 36 36"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {marks[kind]}
      </svg>
    </span>
  );
}

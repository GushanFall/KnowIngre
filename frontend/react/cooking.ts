import type { CookItem, Deduction } from "./types";
export interface CookDraft {
  remaining: string;
  unit: string;
  action: "deduct" | "skip" | "remove";
  edited: boolean;
  version?: number;
  deductionKey?: string;
  needsReview: boolean;
}
export function cookDrafts(
  items: CookItem[],
  previous: Record<string, CookDraft> = {},
) {
  return Object.fromEntries(
    items
      .filter((item) => item.inventoryId && !item.skipDeduction)
      .map((item) => {
        const old = previous[item.inventoryId!];
        const hasManualIntent =
          old?.edited && (old.action !== "deduct" || !!old.remaining.trim());
        const preserve =
          hasManualIntent &&
          old.version === item.inventoryVersion &&
          !!item.deductionKey &&
          old.deductionKey === item.deductionKey;
        const needsReview =
          !!old?.needsReview || (!!hasManualIntent && !preserve);
        return [
          item.inventoryId!,
          preserve
            ? old
            : {
                remaining:
                  item.status === "ready" && !needsReview
                    ? String(item.remaining ?? "")
                    : "",
                unit: item.inventoryUnit || "",
                action: "deduct",
                edited: false,
                version: item.inventoryVersion,
                deductionKey: item.deductionKey,
                needsReview,
              },
        ];
      }),
  ) as Record<string, CookDraft>;
}
export function cookDeductions(
  items: CookItem[],
  drafts: Record<string, CookDraft>,
): Deduction[] {
  return items
    .filter((item) => item.inventoryId && !item.skipDeduction)
    .map((item) => {
      const draft = drafts[item.inventoryId!];
      if (!draft || (draft.action === "deduct" && !draft.remaining.trim()))
        throw new Error(
          `请填写“${item.name}”的剩余量，或选择本次保持库存不变。`,
        );
      if (
        draft.version !== item.inventoryVersion ||
        draft.deductionKey !== item.deductionKey
      )
        throw new Error(`“${item.name}”的库存或扣减依据已变化，请重新计算。`);
      return {
        name: item.name,
        inventoryId: item.inventoryId!,
        inventoryVersion: draft.version,
        deductionKey: draft.deductionKey,
        remove: draft.action === "remove",
        remaining: draft.action === "skip" ? "" : draft.remaining.trim(),
        unit: draft.unit.trim(),
      };
    });
}

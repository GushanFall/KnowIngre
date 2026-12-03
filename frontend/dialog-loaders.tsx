import { lazy, useState, type ComponentType } from "react";

function preloadable<Props extends object>(
  importComponent: () => Promise<{ default: ComponentType<Props> }>,
) {
  let resolved: ComponentType<Props> | undefined;
  let pending: ReturnType<typeof importComponent> | undefined;
  const load = () =>
    (pending ??= importComponent()
      .then((module) => {
        resolved = module.default;
        return module;
      })
      .catch((error: unknown) => {
        pending = undefined;
        throw error;
      }));
  const Lazy = lazy(load);
  return {
    Component: function PreloadedComponent(props: Props) {
      const [Loaded] = useState(() => resolved ?? Lazy);
      return <Loaded {...props} />;
    },
    preload: () => {
      // Speculative loads do not surface errors before the user opens the screen.
      void load().catch(() => {});
    },
  };
}

export const { Component: RecipeDialog, preload: preloadRecipeDialog } =
  preloadable(() => import("./dialogs/RecipeDialog"));
export const { Component: InventoryDialog, preload: preloadInventoryDialog } =
  preloadable(() => import("./dialogs/InventoryDialog"));
export const { Component: SettingsDialog, preload: preloadSettingsDialog } =
  preloadable(() => import("./dialogs/SettingsDialog"));
export const { Component: AssistantDialog, preload: preloadAssistantDialog } =
  preloadable(() => import("./dialogs/AssistantDialog"));
export const { Component: History, preload: preloadHistoryPage } = preloadable(
  () => import("./pages/History"),
);
const loadHistoryDialogs = () => import("./dialogs/HistoryDialogs");
export const {
  Component: HistoryEntryDialog,
  preload: preloadHistoryEntryDialog,
} = preloadable(async () => ({
  default: (await loadHistoryDialogs()).HistoryEntryDialog,
}));
export const {
  Component: HistoryRecordsDialog,
  preload: preloadHistoryRecordsDialog,
} = preloadable(async () => ({
  default: (await loadHistoryDialogs()).HistoryRecordsDialog,
}));

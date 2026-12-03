import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  ApiError,
  scopedPath,
  streamAI,
  type RequestOptions,
} from "../lib/api";
import type { ActiveDialog, KitchenData, Scope } from "../types";
import { errorMessage, useFeedback } from "./feedback";

type RefreshKind = "refresh" | "after-write";
const refreshSlices = ["recipes", "todayMenu", "settings"] as const;
type RefreshSlice = (typeof refreshSlices)[number];
type WireSettings = { base_url: string; has_api_key: boolean; model: string };
type Bootstrap = Omit<KitchenData, "settings"> & { settings: WireSettings };

function kitchenSettings(raw: WireSettings): KitchenData["settings"] {
  return {
    baseUrl: raw.base_url,
    hasApiKey: raw.has_api_key,
    model: raw.model,
  };
}

function affectedSlice(path: string, method: string): RefreshSlice | null {
  if (method === "PATCH" && /^\/api\/recipes\/[^/]+\/rating$/.test(path))
    return "recipes";
  if (
    (method === "POST" || method === "DELETE") &&
    /^\/api\/menu(?:\/[^/]+)?$/.test(path)
  )
    return "todayMenu";
  if (method === "PUT" && path === "/api/settings") return "settings";
  return null;
}

interface KitchenSnapshot {
  data: KitchenData | null;
  loading: boolean;
  error: { message: string; kind: RefreshKind } | null;
}

export const initialKitchenSnapshot: KitchenSnapshot = {
  data: null,
  loading: true,
  error: null,
};

export function kitchenSnapshotReducer(
  state: KitchenSnapshot,
  action:
    | { type: "loading" }
    | { type: "loaded"; data: KitchenData; preserve?: RefreshSlice[] }
    | { type: "patch"; data: Partial<Pick<KitchenData, RefreshSlice>> }
    | { type: "failed"; message: string; kind: RefreshKind },
): KitchenSnapshot {
  switch (action.type) {
    case "loading":
      return { ...state, loading: true };
    case "loaded": {
      const previous = state.data;
      if (!previous || !action.preserve?.length)
        return { data: action.data, loading: false, error: null };
      const data = { ...action.data };
      if (action.preserve.includes("recipes")) data.recipes = previous.recipes;
      if (action.preserve.includes("todayMenu"))
        data.todayMenu = previous.todayMenu;
      if (action.preserve.includes("settings"))
        data.settings = previous.settings;
      return { data, loading: false, error: null };
    }
    case "patch":
      return state.data
        ? { ...state, data: { ...state.data, ...action.data } }
        : state;
    case "failed":
      return {
        ...state,
        loading: false,
        error: {
          message: action.message,
          kind:
            state.error?.kind === "after-write" ? "after-write" : action.kind,
        },
      };
  }
}

export function refreshErrorMessage(
  error: NonNullable<KitchenSnapshot["error"]>,
) {
  return error.kind === "after-write"
    ? `操作已保存，但数据刷新失败。请重新加载，勿重复提交。原因：${error.message}`
    : `数据刷新失败，当前保留上次加载的数据。原因：${error.message}`;
}

interface KitchenContextValue {
  state: KitchenSnapshot & {
    scope: Scope;
    familyId: string | null;
    scopeInvalid: boolean;
    dialog: ActiveDialog | null;
  };
  actions: {
    reload: (kind?: RefreshKind) => Promise<KitchenData>;
    write: <T = unknown>(
      path: string,
      method: string,
      body?: unknown,
    ) => Promise<T>;
    open: (dialog: ActiveDialog) => void;
    close: () => void;
    request: typeof api;
    stream: typeof streamAI;
  };
}
const KitchenContext = createContext<KitchenContextValue | null>(null);
const KitchenActionsContext = createContext<
  KitchenContextValue["actions"] | null
>(null);
export function useKitchenActions() {
  const actions = use(KitchenActionsContext);
  if (!actions) throw new Error("KitchenProvider missing");
  return actions;
}
export function useKitchen() {
  const value = use(KitchenContext);
  if (!value) throw new Error("KitchenProvider missing");
  return value;
}
export function useData() {
  const { state } = useKitchen();
  if (!state.data) throw new Error("Kitchen data not loaded");
  return state.data;
}
export function KitchenProvider({
  familyId,
  onFamilyInvalid,
  children,
}: {
  familyId: string | null;
  onFamilyInvalid: (familyId: string) => void;
  children: ReactNode;
}) {
  const [snapshot, dispatch] = useReducer(
    kitchenSnapshotReducer,
    initialKitchenSnapshot,
  );
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const [scopeInvalid, setScopeInvalid] = useState(false);
  const invalid = useRef<ApiError | null>(null);
  const { notify } = useFeedback();
  const sequence = useRef(0);
  const latestBootstrap = useRef(0);
  const applied = useRef({
    bootstrap: 0,
    recipes: 0,
    todayMenu: 0,
    settings: 0,
  });

  const scopedRequest = useCallback(
    async <T,>(path: string, send: (path: string) => Promise<T>) => {
      if (invalid.current) throw invalid.current;
      try {
        return await send(scopedPath(path, familyId));
      } catch (error) {
        if (
          familyId !== null &&
          error instanceof ApiError &&
          error.code === "FAMILY_SCOPE_INVALID" &&
          !invalid.current
        ) {
          invalid.current = error;
          setScopeInvalid(true);
          notify("家庭范围已失效，将安全切回个人范围。", "error");
        }
        throw error;
      }
    },
    [familyId, notify],
  );
  useEffect(() => {
    if (scopeInvalid && familyId !== null && !dialog) onFamilyInvalid(familyId);
  }, [scopeInvalid, familyId, dialog, onFamilyInvalid]);
  const request = useCallback(
    <T,>(path: string, options?: RequestOptions) =>
      scopedRequest(path, (url) => api<T>(url, options)),
    [scopedRequest],
  );
  const stream = useCallback<typeof streamAI>(
    (path, body, signal, onProgress, onReferences) =>
      scopedRequest(path, (url) =>
        streamAI(url, body, signal, onProgress, onReferences),
      ),
    [scopedRequest],
  );
  const reload = useCallback(
    async (kind: RefreshKind = "refresh") => {
      const requestId = ++sequence.current;
      latestBootstrap.current = requestId;
      dispatch({ type: "loading" });
      try {
        const raw = await request<Bootstrap>("/api/bootstrap");
        const result: KitchenData = {
          ...raw,
          settings: kitchenSettings(raw.settings),
        };
        if (requestId === latestBootstrap.current) {
          applied.current.bootstrap = requestId;
          dispatch({
            type: "loaded",
            data: result,
            preserve: refreshSlices.filter(
              (slice) => applied.current[slice] > requestId,
            ),
          });
        }
        return result;
      } catch (error) {
        if (requestId === sequence.current) {
          dispatch({ type: "failed", message: errorMessage(error), kind });
        }
        throw error;
      }
    },
    [request],
  );
  useEffect(() => {
    void reload().catch(() => {});
    return () => {
      latestBootstrap.current = ++sequence.current;
    };
  }, [reload]);
  const write = useCallback(
    async <T,>(url: string, method: string, body?: unknown) => {
      const result = await request<T>(url, { method, body });
      try {
        const slice = affectedSlice(url, method);
        if (!slice) {
          await reload("after-write");
        } else {
          const requestId = ++sequence.current;
          const patch =
            slice === "recipes"
              ? {
                  recipes:
                    await request<KitchenData["recipes"]>("/api/recipes"),
                }
              : slice === "todayMenu"
                ? {
                    todayMenu:
                      await request<KitchenData["todayMenu"]>("/api/menu"),
                  }
                : {
                    settings: kitchenSettings(
                      await request<WireSettings>("/api/settings"),
                    ),
                  };
          if (
            requestId >
            Math.max(applied.current.bootstrap, applied.current[slice])
          ) {
            applied.current[slice] = requestId;
            dispatch({ type: "patch", data: patch });
          }
        }
      } catch {
        notify("操作已保存，但数据刷新失败。请重新加载，勿重复提交。", "error");
      }
      return result;
    },
    [request, reload, notify],
  );
  const actions = useMemo(
    () => ({
      reload,
      write,
      open: setDialog,
      close: () => setDialog(null),
      request,
      stream,
    }),
    [reload, write, request, stream],
  );
  return (
    <KitchenContext
      value={{
        state: {
          ...snapshot,
          scope: familyId === null ? "personal" : "family",
          familyId,
          scopeInvalid,
          dialog,
        },
        actions,
      }}
    >
      <KitchenActionsContext value={actions}>{children}</KitchenActionsContext>
    </KitchenContext>
  );
}

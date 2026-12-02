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
} from "./api";
import type {
  ActiveDialog,
  Conversion,
  HistoryEntry,
  Inventory,
  KitchenData,
  Recipe,
  Scope,
} from "./types";
import { errorMessage, useFeedback } from "./feedback";

type RefreshKind = "refresh" | "after-write";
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
    | { type: "loaded"; data: KitchenData }
    | { type: "failed"; message: string; kind: RefreshKind },
): KitchenSnapshot {
  switch (action.type) {
    case "loading":
      return { ...state, loading: true };
    case "loaded":
      return { data: action.data, loading: false, error: null };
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
      dispatch({ type: "loading" });
      try {
        const [recipes, inventory, todayMenu, unitConversions, history, raw] =
          await Promise.all([
            request<Recipe[]>("/api/recipes"),
            request<Inventory[]>("/api/inventory"),
            request<string[]>("/api/menu"),
            request<Conversion[]>("/api/unit-conversions"),
            request<HistoryEntry[]>("/api/history"),
            api<{ base_url: string; has_api_key: boolean; model: string }>(
              "/api/settings",
            ),
          ]);
        const result: KitchenData = {
          recipes,
          inventory,
          todayMenu,
          unitConversions,
          history,
          settings: {
            baseUrl: raw.base_url,
            hasApiKey: raw.has_api_key,
            model: raw.model,
          },
        };
        if (requestId === sequence.current)
          dispatch({ type: "loaded", data: result });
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
      sequence.current++;
    };
  }, [reload]);
  const write = useCallback(
    async <T,>(url: string, method: string, body?: unknown) => {
      const result = await request<T>(url, { method, body });
      try {
        await reload("after-write");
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
      {children}
    </KitchenContext>
  );
}

import { BrandMark } from "./components/BrandMark";
import {
  Activity,
  Component,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, clearToken, getToken, USER_KEY } from "./lib/api";
import { KitchenProvider, refreshErrorMessage, useKitchen } from "./state/data";
import { FeedbackProvider, errorMessage, useFeedback } from "./state/feedback";
import { ChatProvider } from "./state/chat";
import type { ActiveDialog, FamilyInfo, Scope, Tab, User } from "./types";
import { Icon, type IconName } from "./components/Icon";
import { AsyncButton, ErrorNotice } from "./components/Controls";
import { Modal, ModalNoticeContext } from "./components/Modal";
import Menu from "./pages/Menu";
import Recipes from "./pages/Recipes";
import Inventory from "./pages/Inventory";
import CookDialog from "./dialogs/CookDialog";
import { DelayedFallback } from "./components/DelayedFallback";
import { SlidingIndicator } from "./components/SlidingIndicator";
import { tabSwitchScrollTop } from "./lib/tab-scroll";
import {
  AssistantDialog,
  History,
  HistoryEntryDialog,
  HistoryRecordsDialog,
  InventoryDialog,
  RecipeDialog,
  SettingsDialog,
  preloadAssistantDialog,
  preloadHistoryEntryDialog,
  preloadHistoryPage,
  preloadHistoryRecordsDialog,
  preloadInventoryDialog,
  preloadRecipeDialog,
  preloadSettingsDialog,
} from "./dialog-loaders";

function preloadHistory() {
  preloadHistoryPage();
  preloadHistoryEntryDialog();
  preloadHistoryRecordsDialog();
}

export default function App() {
  return (
    <ErrorBoundary>
      <FeedbackProvider>
        <ChatProvider>
          <AuthenticatedApp />
        </ChatProvider>
      </FeedbackProvider>
    </ErrorBoundary>
  );
}
type WorkspaceControls = {
  familyId: string | null;
  ready: boolean;
  loading: boolean;
  dialogOpen: boolean;
  blocked: boolean;
  open: (dialog: ActiveDialog) => void;
};

function AuthenticatedApp() {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [familyId, setFamilyId] = useState<string | null>(null);
  const scope = familyId === null ? "personal" : "family";
  const leaveInvalidScope = useCallback((invalidId: string) => {
    setFamilyId((current) => (current === invalidId ? null : current));
  }, []);
  const [tab, setTab] = useState<Tab>("menu");
  const pendingTabScroll = useRef<{ tab: Tab; top: number } | null>(null);
  const [switching, setSwitching] = useState(false);
  const [controls, setControls] = useState<WorkspaceControls>();
  const currentControls =
    controls?.familyId === familyId ? controls : undefined;
  function navigate(value: Tab) {
    if (value === tab) return;
    const tabBar = document.querySelector(".tab-bar");
    const header = document.querySelector(".app-header");
    const tabStyle = tabBar ? getComputedStyle(tabBar) : null;
    const collapseY =
      header && tabStyle?.position === "sticky"
        ? Math.max(
            0,
            header.getBoundingClientRect().height -
              (parseFloat(tabStyle.top) || 0),
          )
        : null;
    pendingTabScroll.current = {
      tab: value,
      top: tabSwitchScrollTop(window.scrollY, collapseY),
    };
    setTab(value);
  }
  useLayoutEffect(() => {
    const pending = pendingTabScroll.current;
    if (pending?.tab !== tab) return;
    pendingTabScroll.current = null;
    if (window.scrollY !== pending.top)
      window.scrollTo({ top: pending.top, behavior: "instant" });
  }, [tab]);
  useEffect(() => {
    if (!getToken()) {
      location.replace("/login.html");
      return;
    }
    const controller = new AbortController();
    void api<{ user: User }>("/api/auth/me", { signal: controller.signal })
      .then(({ user }) => {
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        setUser(user);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);
  async function changeScope(value: Scope) {
    if (switching || value === scope) return;
    setSwitching(true);
    try {
      if (value === "family") {
        const info = await api<FamilyInfo>("/api/family");
        if (!info.family)
          throw new Error(
            "还没有家庭厨房，先去右上角「设置 → 家庭」创建或加入一个吧",
          );
        setFamilyId(info.family.id);
      } else {
        setFamilyId(null);
      }
    } finally {
      setSwitching(false);
    }
  }
  if (error)
    return (
      <div className="app-load-screen">
        <ErrorNotice message={error}>
          <button className="btn" onClick={() => location.reload()}>
            重新加载
          </button>
        </ErrorNotice>
      </div>
    );
  if (!user)
    return (
      <div className="app-load-screen" role="status">
        正在打开你的厨房…
      </div>
    );
  return (
    <>
      {!currentControls?.blocked ? (
        <WorkspaceHeader
          user={user}
          scope={scope}
          tab={tab}
          navigate={navigate}
          controls={currentControls}
          switching={switching}
          changeScope={changeScope}
        />
      ) : null}
      <KitchenProvider
        key={familyId ?? "personal"}
        familyId={familyId}
        onFamilyInvalid={leaveInvalidScope}
      >
        <Workspace
          user={user}
          changeScope={changeScope}
          tab={tab}
          navigate={navigate}
          onControlsChange={setControls}
        />
      </KitchenProvider>
    </>
  );
}
function WorkspaceHeader({
  user,
  scope,
  tab,
  navigate,
  controls,
  switching,
  changeScope,
}: {
  user: User;
  scope: Scope;
  tab: Tab;
  navigate: (tab: Tab) => void;
  controls?: WorkspaceControls;
  switching: boolean;
  changeScope: (scope: Scope) => Promise<void>;
}) {
  const { notify } = useFeedback();
  const tabs: { key: Tab; name: string; icon: IconName }[] = [
    { key: "menu", name: "今日菜单", icon: "menu" },
    { key: "recipes", name: "菜谱库", icon: "book" },
    { key: "inventory", name: "食材库存", icon: "box" },
    { key: "history", name: "烹饪足迹", icon: "chart" },
  ];
  return (
    <div className="workspace-header">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <BrandMark />
            <div className="brand-text">
              <h1>
                知食分子 <span className="brand-en">KnowIngre</span>
              </h1>
              <span className="subtitle">吃，是一门学问</span>
            </div>
          </div>
          <div className="header-tools">
            <span id="headerUsername" title={user.username}>
              {user.username}
            </span>
            <div
              className="scope-toggle sliding-control"
              role="group"
              aria-label="数据范围"
              aria-busy={switching}
            >
              <SlidingIndicator activeKey={scope} />
              {(["personal", "family"] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={`scope-btn${scope === value ? " active" : ""}`}
                  aria-pressed={scope === value}
                  disabled={
                    switching ||
                    !controls ||
                    controls.dialogOpen ||
                    controls.loading
                  }
                  onClick={() =>
                    void changeScope(value).catch((error) =>
                      notify(errorMessage(error), "error"),
                    )
                  }
                >
                  <Icon name={value === "personal" ? "user" : "users"} />
                  {value === "personal" ? "个人" : "家庭"}
                </button>
              ))}
            </div>
            <button
              className="kitchen-fab"
              onPointerEnter={preloadAssistantDialog}
              onFocus={preloadAssistantDialog}
              title="厨房灵感"
              aria-label="打开厨房灵感"
              disabled={!controls?.ready}
              onClick={() => controls?.open({ kind: "assistant" })}
            >
              <span className="kitchen-fab-icon">
                <Icon name="sparkle" className="icon-lg" />
              </span>
              <span>厨房灵感</span>
            </button>
            <button
              className="btn-icon"
              aria-label="退出登录"
              title="退出登录"
              onClick={() => {
                clearToken();
                location.assign("/login.html");
              }}
            >
              <Icon name="logout" />
            </button>
            <button
              className="btn-icon"
              aria-label="设置"
              title="设置"
              onPointerEnter={preloadSettingsDialog}
              onFocus={preloadSettingsDialog}
              disabled={!controls?.ready}
              onClick={() => controls?.open({ kind: "settings" })}
            >
              <Icon name="settings" />
            </button>
          </div>
        </div>
      </header>
      <nav className="tab-bar" aria-label="主导航">
        <div className="tab-bar-inner sliding-control">
          <SlidingIndicator activeKey={tab} />
          {tabs.map((item) => (
            <button
              className={`tab${tab === item.key ? " active" : ""}`}
              key={item.key}
              aria-current={tab === item.key ? "page" : undefined}
              onPointerEnter={
                item.key === "history" ? preloadHistory : undefined
              }
              onFocus={item.key === "history" ? preloadHistory : undefined}
              onClick={() => navigate(item.key)}
            >
              <span className="tab-icon">
                <Icon name={item.icon} />
              </span>
              {item.name}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
function Workspace({
  user,
  changeScope,
  tab,
  navigate,
  onControlsChange,
}: {
  user: User;
  changeScope: (scope: Scope) => Promise<void>;
  tab: Tab;
  navigate: (tab: Tab) => void;
  onControlsChange: (controls: WorkspaceControls) => void;
}) {
  const { state, actions } = useKitchen();
  const { scope, familyId, loading } = state;
  const ready = !!state.data;
  const dialogOpen = !!state.dialog;
  const blocked = !ready && !!state.error;
  const { open } = actions;
  useLayoutEffect(() => {
    onControlsChange({ familyId, ready, loading, dialogOpen, blocked, open });
  }, [familyId, ready, loading, dialogOpen, blocked, open, onControlsChange]);
  useEffect(() => {
    const { dataset } = document.documentElement;
    const previous = dataset.scope;
    dataset.scope = scope;
    return () => {
      if (previous === undefined) delete dataset.scope;
      else dataset.scope = previous;
    };
  }, [scope]);
  useEffect(() => {
    if (!ready) return;
    const preloadDialogs = () => {
      preloadRecipeDialog();
      preloadInventoryDialog();
      preloadAssistantDialog();
      preloadSettingsDialog();
    };
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(preloadDialogs);
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(preloadDialogs, 250);
    return () => window.clearTimeout(timer);
  }, [ready]);
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set([tab]));
  const refreshNotice =
    state.error && state.data ? (
      <ErrorNotice message={refreshErrorMessage(state.error)}>
        <AsyncButton disabled={state.loading} onClick={() => actions.reload()}>
          重新加载数据
        </AsyncButton>
      </ErrorNotice>
    ) : null;
  const familyNotice = state.scopeInvalid ? (
    <ErrorNotice message="当前家庭状态已失效。如窗口里有未保存内容请先复制，关掉窗口后会自动切回个人厨房。" />
  ) : null;
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  if (!state.data && state.error)
    return (
      <div className="app-load-screen">
        <ErrorNotice message={state.error.message}>
          <AsyncButton
            disabled={state.loading}
            onClick={() => actions.reload()}
          >
            重新加载数据
          </AsyncButton>
        </ErrorNotice>
      </div>
    );
  return (
    <>
      <main className="content" aria-busy={state.loading}>
        {!state.data ? (
          <div
            className="page-skeleton"
            role="status"
            aria-label="正在加载厨房数据"
          >
            <span />
            <span />
            <span />
          </div>
        ) : (
          <>
            {familyNotice || refreshNotice}
            <Activity mode={tab === "menu" ? "visible" : "hidden"}>
              <Menu navigate={navigate} />
            </Activity>
            {visited.has("recipes") ? (
              <Activity mode={tab === "recipes" ? "visible" : "hidden"}>
                <Recipes username={user.username} />
              </Activity>
            ) : null}
            {visited.has("inventory") ? (
              <Activity mode={tab === "inventory" ? "visible" : "hidden"}>
                <Inventory />
              </Activity>
            ) : null}
            {visited.has("history") ? (
              <Activity mode={tab === "history" ? "visible" : "hidden"}>
                <ErrorBoundary
                  fallback={<ChunkNotice message="暂时无法打开烹饪足迹。" />}
                >
                  <Suspense
                    fallback={
                      <DelayedFallback>
                        <p role="status">正在打开烹饪足迹…</p>
                      </DelayedFallback>
                    }
                  >
                    <History />
                  </Suspense>
                </ErrorBoundary>
              </Activity>
            ) : null}
          </>
        )}
      </main>
      <footer className="status-bar">
        <span className="status-scope">
          <span className="status-dot" aria-hidden="true" />
          {state.scope === "family" ? "家庭" : "个人"}
        </span>
        {state.data ? (
          <>
            <span className="status-stat">
              {state.data.recipes.length} 份菜谱
            </span>
            <span className="status-stat">
              {state.data.inventory.length} 种食材
            </span>
            <span className="status-stat">
              {state.data.todayMenu.length} 道今日菜单
            </span>
          </>
        ) : null}
      </footer>
      {state.data && state.dialog ? (
        <ErrorBoundary
          key={state.dialog.kind}
          fallback={
            <Modal title="暂时无法打开窗口" onClose={actions.close}>
              <ChunkNotice message="重新加载后可再次打开此窗口。" />
            </Modal>
          }
        >
          <Suspense
            fallback={
              <DelayedFallback>
                <Modal title="正在打开…" onClose={actions.close}>
                  <p role="status">正在加载界面…</p>
                </Modal>
              </DelayedFallback>
            }
          >
            <ModalNoticeContext
              value={
                familyNotice ||
                (state.dialog.kind === "cook" ? null : refreshNotice)
              }
            >
              <Dialogs user={user} changeScope={changeScope} />
            </ModalNoticeContext>
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </>
  );
}
function Dialogs({
  user,
  changeScope,
}: {
  user: User;
  changeScope: (scope: Scope) => Promise<void>;
}) {
  const { state } = useKitchen();
  const dialog = state.dialog;
  if (!dialog) return null;
  switch (dialog.kind) {
    case "recipe":
      return (
        <RecipeDialog
          key={dialog.id || "new"}
          id={dialog.id}
          username={user.username}
        />
      );
    case "inventory":
      return (
        <InventoryDialog
          key={dialog.id || dialog.name || "new"}
          id={dialog.id}
          name={dialog.name}
        />
      );
    case "cook":
      return <CookDialog selection={dialog.selection} />;
    case "settings":
      return <SettingsDialog user={user} changeScope={changeScope} />;
    case "assistant":
      return (
        <AssistantDialog key={state.familyId ?? "personal"} userId={user.id} />
      );
    case "history-records":
      return <HistoryRecordsDialog />;
    case "history-entry":
      return (
        <HistoryEntryDialog
          key={dialog.entry?.id || "new"}
          entry={dialog.entry}
        />
      );
  }
}
function ChunkNotice({ message }: { message: string }) {
  return (
    <ErrorNotice message={message}>
      <button className="btn" onClick={() => location.reload()}>
        重新加载页面
      </button>
    </ErrorNotice>
  );
}
class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      this.props.fallback ?? (
        <div className="app-load-screen">
          <h1>页面出了点小状况</h1>
          <p>刷新一下就能恢复，刚才还没保存的内容可能需要重新填一下。</p>
          <button className="btn btn-primary" onClick={() => location.reload()}>
            重新加载
          </button>
        </div>
      )
    );
  }
}

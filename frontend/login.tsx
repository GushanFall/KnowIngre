import { SlidingIndicator } from "./components/SlidingIndicator";
import { BrandMark } from "./components/BrandMark";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, getToken, TOKEN_KEY, USER_KEY } from "./lib/api";
import type { User } from "./types";
import "./styles/base.css";
import "./styles/login.css";
import { registerPwa } from "./lib/pwa";
registerPwa();
function Login() {
  const [inviteCode, setInviteCode] = useState(
    () => new URLSearchParams(location.search).get("invite")?.trim() ?? "",
  );
  const [tab, setTab] = useState<"login" | "register">(() =>
    new URLSearchParams(location.search).has("invite") ? "register" : "login",
  );
  const [registration, setRegistration] = useState<{
    enabled: boolean;
    requiresInviteCode: boolean;
  } | null>(null);
  const enabled = registration?.enabled === true;
  const mode = enabled ? tab : "login";
  const needsInvite = mode === "register" && registration?.requiresInviteCode;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api<NonNullable<typeof registration>>(
      "/api/auth/registration-status",
      {
        signal: controller.signal,
      },
    )
      .then(setRegistration)
      .catch(() => {});
    if (getToken())
      void api("/api/auth/me", { signal: controller.signal })
        .then(() => location.replace("/"))
        .catch(() => {});
    return () => controller.abort();
  }, []);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ token: string; user: User }>(
        `/api/auth/${mode}`,
        {
          method: "POST",
          body: {
            username: username.trim(),
            password,
            ...(mode === "register" ? { inviteCode: inviteCode.trim() } : {}),
          },
        },
      );
      localStorage.setItem(TOKEN_KEY, result.token);
      localStorage.setItem(USER_KEY, JSON.stringify(result.user));
      location.assign("/");
    } catch (error) {
      setError(error instanceof Error ? error.message : "网络错误，请稍后重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <BrandMark />
          <h1>
            知食分子 <span className="brand-en">KnowIngre</span>
          </h1>
          <p>吃，是一门学问</p>
        </div>
        {enabled ? (
          <div
            className="login-tabs sliding-control"
            role="group"
            aria-label="登录方式"
          >
            <SlidingIndicator activeKey={mode} />
            {(["login", "register"] as const).map((value) => (
              <button
                key={value}
                className={`login-tab${mode === value ? " active" : ""}`}
                disabled={busy}
                aria-pressed={mode === value}
                onClick={() => {
                  setTab(value);
                  setError("");
                  setPassword("");
                }}
              >
                {value === "login" ? "登录" : "注册"}
              </button>
            ))}
          </div>
        ) : null}
        {error ? (
          <p className="login-error" role="alert">
            {error}
          </p>
        ) : null}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <fieldset disabled={busy} className="form-fields">
            <div className="login-field">
              <label htmlFor="login-user">用户名</label>
              <input
                id="login-user"
                autoComplete="username"
                placeholder="输入用户名"
                required
                minLength={mode === "register" ? 2 : undefined}
                maxLength={64}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>
            <div className="login-field">
              <label htmlFor="login-password">密码</label>
              <input
                id="login-password"
                type="password"
                placeholder={
                  mode === "register" ? "设置密码（至少 8 位）" : "输入密码"
                }
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required
                minLength={mode === "register" ? 8 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {needsInvite ? (
              <div className="login-field">
                <label htmlFor="login-invite">邀请码</label>
                <input
                  id="login-invite"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="输入管理员分享的邀请码"
                  required
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  onBlur={() => setInviteCode((code) => code.trim())}
                />
              </div>
            ) : null}
            <button className="btn btn-primary btn-full" type="submit">
              {busy
                ? mode === "login"
                  ? "登录中…"
                  : "注册中…"
                : mode === "login"
                  ? "登录"
                  : "注册"}
            </button>
          </fieldset>
        </form>
        <p className="login-footer">
          {enabled
            ? registration.requiresInviteCode
              ? "私人厨房空间，凭邀请码注册加入"
              : "首次使用可直接注册管理员账号"
            : "私人厨房空间"}
        </p>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Login />
  </StrictMode>,
);

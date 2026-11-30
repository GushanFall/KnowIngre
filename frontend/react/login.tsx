import { BrandMark } from "./components/BrandMark";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, getToken, TOKEN_KEY, USER_KEY } from "./api";
import type { User } from "./types";
import "./base.css";
import "./login.css";
function Login() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [enabled, setEnabled] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api<{ enabled: boolean }>("/api/auth/registration-status", {
      signal: controller.signal,
    })
      .then((result) => setEnabled(result.enabled))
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
        { method: "POST", body: { username: username.trim(), password } },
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
        <div className="login-tabs">
          {(["login", "register"] as const)
            .filter((value) => value === "login" || enabled)
            .map((value) => (
              <button
                key={value}
                className={`login-tab${mode === value ? " active" : ""}`}
                disabled={busy}
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value);
                  setError("");
                  setPassword("");
                }}
              >
                {value === "login" ? "登录" : "注册"}
              </button>
            ))}
        </div>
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
        <p className="login-footer">私人厨房空间，仅向受邀成员开放</p>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Login />
  </StrictMode>,
);

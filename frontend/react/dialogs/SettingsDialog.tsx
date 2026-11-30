import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { api, scopedPath } from "../api";
import { useData, useKitchen } from "../data";
import { errorMessage, useFeedback } from "../feedback";
import type { FamilyInfo, Scope, User } from "../types";
import { copyText, downloadBlob, downloadDatabaseBackup } from "../download";
import { localDate } from "../utils";
import { Modal } from "../components/Modal";
import { AsyncButton, ErrorNotice } from "../components/Controls";
type DraftGuard = RefObject<{ dirty: boolean; busy: boolean }>;
const discardSettings = {
  title: "放弃修改",
  message: "刚才改的设置还没保存，确定直接放弃吗？",
  confirmText: "放弃",
};
function useDraftGuard(guard: DraftGuard, dirty: boolean, busy: boolean) {
  useLayoutEffect(() => {
    guard.current = { dirty, busy };
    return () => {
      guard.current = { dirty: false, busy: false };
    };
  }, [guard, dirty, busy]);
}

export default function SettingsDialog({
  user,
  changeScope,
}: {
  user: User;
  changeScope: (scope: Scope) => Promise<void>;
}) {
  const { actions } = useKitchen();
  const { confirm } = useFeedback();
  const guard = useRef({ dirty: false, busy: false });
  const [tab, setTab] = useState("api");
  async function leaveTab(next: () => void) {
    if (guard.current.busy) return;
    if (!guard.current.dirty || (await confirm(discardSettings))) next();
  }
  const tabs = [
    ["api", "AI 配置"],
    ["family", "家庭"],
    ["data", "数据与备份"],
    ["password", "修改密码"],
    ...(user.isAdmin ? [["users", "用户管理"]] : []),
  ];
  return (
    <Modal
      title="设置"
      onClose={() => void leaveTab(actions.close)}
      contentClassName="settings-modal"
    >
      <div className="settings-tabs" role="group" aria-label="设置分类">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            className={`settings-tab${tab === value ? " active" : ""}`}
            aria-pressed={tab === value}
            onClick={() => {
              if (value !== tab) void leaveTab(() => setTab(value));
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "api" ? (
        <ApiSettings guard={guard} />
      ) : tab === "family" ? (
        <FamilySettings changeScope={changeScope} guard={guard} />
      ) : tab === "data" ? (
        <DataSettings user={user} guard={guard} />
      ) : tab === "password" ? (
        <PasswordSettings guard={guard} />
      ) : user.isAdmin ? (
        <AdminSettings guard={guard} />
      ) : null}
    </Modal>
  );
}
function ApiSettings({ guard }: { guard: DraftGuard }) {
  const data = useData();
  const { actions } = useKitchen();
  const { notify } = useFeedback();
  const [saved, setSaved] = useState(data.settings);
  const [form, setForm] = useState({ ...saved, apiKey: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useDraftGuard(
    guard,
    form.baseUrl !== saved.baseUrl ||
      form.model !== saved.model ||
      !!form.apiKey,
    busy,
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        void actions
          .write("/api/settings", "PUT", {
            baseUrl: form.baseUrl,
            model: form.model,
            apiKey: form.apiKey,
          })
          .then(() => {
            setSaved({ ...saved, baseUrl: form.baseUrl, model: form.model });
            setForm((previous) => ({ ...previous, apiKey: "" }));
            notify("AI 配置已保存", "success");
          })
          .catch((error) => setError(errorMessage(error)))
          .finally(() => setBusy(false));
      }}
    >
      <fieldset className="form-fields" disabled={busy}>
        <div className="form-group">
          <label htmlFor="api-base">API 地址</label>
          <input
            id="api-base"
            type="url"
            required
            value={form.baseUrl}
            onChange={(event) =>
              setForm((previous) => ({
                ...previous,
                baseUrl: event.target.value,
              }))
            }
          />
        </div>
        <div className="form-group">
          <label htmlFor="api-key">API Key</label>
          <input
            id="api-key"
            type="password"
            autoComplete="off"
            placeholder={
              data.settings.hasApiKey ? "已配置，留空保持不变" : "sk-…"
            }
            value={form.apiKey}
            onChange={(event) =>
              setForm((previous) => ({
                ...previous,
                apiKey: event.target.value,
              }))
            }
          />
        </div>
        <div className="form-group">
          <label htmlFor="api-model">模型名称</label>
          <input
            id="api-model"
            required
            value={form.model}
            onChange={(event) =>
              setForm((previous) => ({
                ...previous,
                model: event.target.value,
              }))
            }
          />
        </div>
        <button className="btn btn-primary" type="submit">
          {busy ? "保存中…" : "保存 AI 配置"}
        </button>
      </fieldset>
      {error ? <ErrorNotice message={error} /> : null}
    </form>
  );
}
function FamilySettings({
  changeScope,
  guard,
}: {
  changeScope: (scope: Scope) => Promise<void>;
  guard: DraftGuard;
}) {
  const { state, actions } = useKitchen();
  const { notify, confirm } = useFeedback();
  const [info, setInfo] = useState<FamilyInfo | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  useDraftGuard(guard, !!name || !!code, busy);
  async function updateFamily(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    try {
      setInfo(await actions.request<FamilyInfo>("/api/family"));
      setError("");
    } catch (error) {
      setError(errorMessage(error));
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void actions
      .request<FamilyInfo>("/api/family", { signal: controller.signal })
      .then(setInfo)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [actions.request]);
  return (
    <>
      {error ? (
        <ErrorNotice message={error}>
          <AsyncButton onClick={load}>重试</AsyncButton>
        </ErrorNotice>
      ) : !info ? (
        <p role="status">正在读取家庭信息…</p>
      ) : info.family ? (
        <>
          <h3>{info.family.name}</h3>
          <div className="family-code-row">
            <span>邀请码</span>
            <AsyncButton
              onClick={async () => {
                await copyText(info.family!.inviteCode);
                notify("已复制邀请码", "success");
              }}
            >
              {info.family.inviteCode} · 复制
            </AsyncButton>
          </div>
          <div className="member-list">
            {info.members.map((member) => (
              <div className="member-item" key={member.id}>
                <span className="member-avatar">
                  {member.username.slice(0, 1)}
                </span>
                <span className="member-name">{member.username}</span>
              </div>
            ))}
          </div>
          <AsyncButton
            className="btn btn-danger"
            onClick={() =>
              updateFamily(async () => {
                if (
                  !(await confirm({
                    title: "离开家庭",
                    message:
                      "退出后将不再共享这个家庭的菜谱与库存；你之前分享的内容仍会留给其他家人。",
                    confirmText: "离开",
                  }))
                )
                  return;
                if (state.scope === "family") {
                  await actions.request("/api/family/leave", {
                    method: "POST",
                  });
                } else {
                  await api(scopedPath("/api/family/leave", info.family!.id), {
                    method: "POST",
                  });
                }
                if (state.scope === "family") {
                  await changeScope("personal");
                } else {
                  await load();
                }
                notify("已离开家庭", "success");
              })
            }
          >
            离开家庭
          </AsyncButton>
        </>
      ) : (
        <>
          <p>
            建一个家庭厨房，或填邀请码加入，就能和家人一起共享菜谱、菜单和库存。
          </p>
          <section className="settings-section">
            <label htmlFor="family-name">家庭名称</label>
            <input
              id="family-name"
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
            <AsyncButton
              disabled={busy || !name.trim()}
              onClick={() =>
                updateFamily(async () => {
                  await actions.request("/api/family/create", {
                    method: "POST",
                    body: { name: name.trim() },
                  });
                  setName("");
                  setCode("");
                  await load();
                  notify("家庭已创建", "success");
                })
              }
            >
              创建家庭
            </AsyncButton>
          </section>
          <section className="settings-section">
            <label htmlFor="family-invite">家庭邀请码</label>
            <input
              id="family-invite"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <AsyncButton
              disabled={busy || !code.trim()}
              onClick={() =>
                updateFamily(async () => {
                  await actions.request("/api/family/join", {
                    method: "POST",
                    body: { code: code.trim() },
                  });
                  setName("");
                  setCode("");
                  await load();
                  notify("已加入家庭", "success");
                })
              }
            >
              加入家庭
            </AsyncButton>
          </section>
        </>
      )}
    </>
  );
}
function DataSettings({ user, guard }: { user: User; guard: DraftGuard }) {
  const data = useData();
  const { state, actions } = useKitchen();
  const { notify, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useDraftGuard(guard, false, busy);
  async function importFile(file: File) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const value = JSON.parse(await file.text());
      if (!Array.isArray(value.recipes) || !Array.isArray(value.inventory))
        throw new Error("备份文件需包含 recipes 和 inventory 字段");
      if (
        !(await confirm({
          title: "导入数据",
          message: `将导入到当前${state.scope === "family" ? "家庭" : "个人"}厨房：已有条目会按原记录更新，新增条目会合并进来，不会删掉其他数据。建议导入前先导出一份备份。`,
          confirmText: "安全导入",
        }))
      )
        return;
      const result = await actions.write<{
        recipesCreated: number;
        recipesUpdated: number;
        inventoryCreated: number;
        inventoryUpdated: number;
      }>("/api/import", "POST", value);
      notify(
        `导入完成：菜谱新增 ${result.recipesCreated}、更新 ${result.recipesUpdated}；库存新增 ${result.inventoryCreated}、更新 ${result.inventoryUpdated}`,
        "success",
      );
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="settings-section">
        <h3>导入与导出（JSON）</h3>
        <p>
          仅针对当前{state.scope === "family" ? "家庭" : "个人"}
          厨房的数据，方便迁移或留档。
        </p>
        <div className="inline-actions">
          <button
            className="btn"
            onClick={() =>
              downloadBlob(
                new Blob([JSON.stringify(data, null, 2)], {
                  type: "application/json",
                }),
                `knowingre-backup-${localDate()}.json`,
              )
            }
          >
            导出 JSON
          </button>
          <label className="btn file-import">
            {busy ? "导入中…" : "导入 JSON"}
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void importFile(file);
              }}
            />
          </label>
        </div>
      </section>
      {user.isAdmin ? (
        <section className="settings-section">
          <h3>完整数据库备份</h3>
          <p>
            包含所有账号、个人与家庭数据、AI
            配置与密钥，下载后请妥善保管（恢复步骤见 README）。
          </p>
          <AsyncButton
            className="btn btn-primary"
            onClick={async () => {
              await downloadDatabaseBackup();
              notify("备份已准备好，正在下载", "success");
            }}
          >
            下载完整数据库（.db）
          </AsyncButton>
        </section>
      ) : null}
      {data.unitConversions.length ? (
        <section className="settings-section">
          <h3>已保存的单位换算</h3>
          {data.unitConversions.map((rule) => (
            <div className="conversion-rule" key={rule.id}>
              <span>
                {rule.ingredient_name}：1 {rule.from_unit} = {rule.factor}{" "}
                {rule.to_unit}
              </span>
              <AsyncButton
                className="btn btn-xs"
                onClick={async () => {
                  if (
                    await confirm({
                      title: "删除换算规则",
                      message: "删掉后，下次遇到这两个单位时需要重新确认换算。",
                      confirmText: "删除",
                    })
                  )
                    await actions.write(
                      `/api/unit-conversions/${rule.id}`,
                      "DELETE",
                    );
                }}
              >
                删除
              </AsyncButton>
            </div>
          ))}
        </section>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
    </>
  );
}
function PasswordSettings({ guard }: { guard: DraftGuard }) {
  const { notify } = useFeedback();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useDraftGuard(guard, !!oldPassword || !!newPassword, busy);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        void api("/api/auth/password", {
          method: "PUT",
          body: { oldPassword, newPassword },
        })
          .then(() => {
            setOldPassword("");
            setNewPassword("");
            notify("密码已修改", "success");
          })
          .catch((error) => setError(errorMessage(error)))
          .finally(() => setBusy(false));
      }}
    >
      <fieldset className="form-fields" disabled={busy}>
        <div className="form-group">
          <label htmlFor="old-password">当前密码</label>
          <input
            id="old-password"
            type="password"
            autoComplete="current-password"
            required
            value={oldPassword}
            onChange={(event) => setOldPassword(event.target.value)}
          />
        </div>
        <div className="form-group">
          <label htmlFor="new-password">新密码</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </div>
        <button className="btn btn-primary" type="submit">
          {busy ? "保存中…" : "修改密码"}
        </button>
      </fieldset>
      {error ? <ErrorNotice message={error} /> : null}
    </form>
  );
}
function AdminSettings({ guard }: { guard: DraftGuard }) {
  const [users, setUsers] = useState<
    { id: string; username: string; is_admin: number }[]
  >([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const { notify, confirm } = useFeedback();
  useDraftGuard(guard, !!password, busy);
  useEffect(() => {
    const controller = new AbortController();
    void api<typeof users>("/api/admin/users", { signal: controller.signal })
      .then(setUsers)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);
  return (
    <>
      {error ? <ErrorNotice message={error} /> : null}
      {users.map((user) => (
        <section className="settings-section" key={user.id}>
          <div className="flex-between">
            <strong>
              {user.username}
              {user.is_admin ? " · 管理员" : ""}
            </strong>
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                if (
                  editing === user.id ||
                  (password && !(await confirm(discardSettings)))
                )
                  return;
                setEditing(user.id);
                setPassword("");
              }}
            >
              重置密码
            </button>
          </div>
          {editing === user.id ? (
            <div className="inline-actions">
              <label className="sr-only" htmlFor="reset-password">
                为 {user.username} 设置新密码
              </label>
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                placeholder="新密码，至少 8 位"
                value={password}
                disabled={busy}
                onChange={(event) => setPassword(event.target.value)}
              />
              <AsyncButton
                disabled={password.length < 8}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api("/api/admin/reset-password", {
                      method: "POST",
                      body: { userId: user.id, newPassword: password },
                    });
                    setEditing("");
                    setPassword("");
                    notify("密码已重置", "success");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                确认重置
              </AsyncButton>
            </div>
          ) : null}
        </section>
      ))}
    </>
  );
}

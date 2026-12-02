import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { api, scopedPath } from "../api";
import { useData, useKitchen } from "../data";
import { errorMessage, useFeedback } from "../feedback";
import type { FamilyInfo, Scope, User } from "../types";
import { copyText, downloadBlob, downloadDatabaseBackup } from "../download";
import { localDate } from "../utils";
import { installPwa, pwaInstallState, subscribePwaInstall } from "../pwa";
import { Modal } from "../components/Modal";
import { Icon, type IconName } from "../components/Icon";
import {
  aiAddressKey,
  aiModelOptions,
  aiProviders,
  matchAiProvider,
  modelForProvider,
} from "../ai-providers";
import { Select } from "../components/Select";
import { SlidingIndicator } from "../components/SlidingIndicator";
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
  const tabs: [string, string, IconName][] = [
    ["api", "AI 配置", "sparkle"],
    ["family", "家庭", "home"],
    ["data", "数据与备份", "export"],
    ["password", "修改密码", "lock"],
  ];
  if (user.isAdmin) tabs.push(["users", "用户管理", "users"]);
  return (
    <Modal
      title="设置"
      onClose={() => void leaveTab(actions.close)}
      contentClassName="settings-modal"
    >
      <div className="settings-layout">
        <aside className="settings-sidebar">
          <div
            className="settings-tabs sliding-control"
            role="group"
            aria-label="设置分类"
          >
            <SlidingIndicator activeKey={tab} />
            {tabs.map(([value, label, icon]) => (
              <button
                type="button"
                key={value}
                className={`settings-tab${tab === value ? " active" : ""}`}
                aria-pressed={tab === value}
                onClick={() => {
                  if (value !== tab) void leaveTab(() => setTab(value));
                }}
              >
                <Icon name={icon} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </aside>
        <div className="settings-panel" key={tab}>
          {tab === "api" ? (
            <ApiSettings guard={guard} />
          ) : tab === "family" ? (
            <FamilySettings changeScope={changeScope} guard={guard} />
          ) : tab === "data" ? (
            <DataSettings user={user} guard={guard} />
          ) : tab === "password" ? (
            <PasswordSettings guard={guard} />
          ) : user.isAdmin ? (
            <AdminSettings currentUserId={user.id} guard={guard} />
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
function SettingsSection({
  title,
  badge,
  description,
  children,
}: {
  title: string;
  badge?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="settings-section settings-section--card">
      <div className="settings-section-heading">
        <div className="settings-section-title">
          <h3>{title}</h3>
          {badge != null ? (
            <span className="settings-section-badge">{badge}</span>
          ) : null}
        </div>
        {description ? <p>{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function MemberIdentity({
  username,
  admin,
}: {
  username: string;
  admin?: boolean;
}) {
  return (
    <div className="settings-member-identity">
      <span className="member-avatar" aria-hidden="true">
        {Array.from(username)[0]}
      </span>
      <span className="member-name">{username}</span>
      {admin ? <span className="settings-member-role">管理员</span> : null}
    </div>
  );
}

function ApiSettings({ guard }: { guard: DraftGuard }) {
  const data = useData();
  const { actions } = useKitchen();
  const { notify } = useFeedback();
  const [saved, setSaved] = useState(data.settings);
  const [form, setForm] = useState({
    baseUrl: saved.baseUrl,
    model: saved.model,
    apiKey: "",
  });
  const provider = matchAiProvider(form.baseUrl);
  const sameAddress =
    aiAddressKey(form.baseUrl) === aiAddressKey(saved.baseUrl);
  const [fetched, setFetched] = useState<string[]>([]);
  const [manualModel, setManualModel] = useState(provider.value === "custom");
  const [busy, setBusy] = useState<"save" | "models" | null>(null);
  const [error, setError] = useState("");
  const [modelStatus, setModelStatus] = useState("");
  const addressInput = useRef<HTMLInputElement>(null);
  const manual = manualModel || (!provider.models.length && !fetched.length);
  const options = aiModelOptions(
    provider,
    fetched,
    form.model,
    saved.model,
    sameAddress,
  );

  useDraftGuard(
    guard,
    form.baseUrl !== saved.baseUrl ||
      form.model !== saved.model ||
      !!form.apiKey,
    busy !== null,
  );

  function clearModelFeedback() {
    setFetched([]);
    setModelStatus("");
    setError("");
  }

  async function fetchModels() {
    if (busy || !addressInput.current?.reportValidity()) return;
    setBusy("models");
    setError("");
    setModelStatus("");
    try {
      const { models } = await api<{ models: string[] }>("/api/ai/models", {
        method: "POST",
        body: { baseUrl: form.baseUrl, apiKey: form.apiKey },
      });
      setFetched(models);
      if (models.length) setManualModel(false);
      setModelStatus(
        models.length
          ? `已获取 ${models.length} 个模型`
          : "服务商返回的列表为空，可以手动输入模型。",
      );
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SettingsSection
      title="接口与模型"
      description="选择常用服务商或填写自定义地址，用于厨房灵感对话与 AI 起草菜谱。"
    >
      <form
        className="settings-form settings-ai-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || !form.model.trim()) return;
          setBusy("save");
          setError("");
          const model = form.model.trim();
          void actions
            .write<{ base_url: string; has_api_key: boolean }>(
              "/api/settings",
              "PUT",
              {
                baseUrl: form.baseUrl,
                model,
                apiKey: form.apiKey,
              },
            )
            .then((result) => {
              setSaved({
                baseUrl: result.base_url,
                model,
                hasApiKey: result.has_api_key,
              });
              setForm({ baseUrl: result.base_url, model, apiKey: "" });
              notify("AI 配置已保存", "success");
            })
            .catch((error) => setError(errorMessage(error)))
            .finally(() => setBusy(null));
        }}
      >
        <fieldset className="form-fields" disabled={busy !== null}>
          <div className="form-group">
            <label htmlFor="ai-provider">服务商</label>
            <Select
              id="ai-provider"
              label="服务商"
              value={provider.value}
              options={aiProviders}
              onChange={(value) => {
                const next = aiProviders.find((entry) => entry.value === value);
                if (!next) return;
                clearModelFeedback();
                setManualModel(next.value === "custom");
                setForm({
                  baseUrl: next.baseUrl,
                  model: modelForProvider(form.model, provider, next),
                  apiKey: "",
                });
              }}
            />
          </div>
          <div className="form-group">
            <label htmlFor="api-base">API 地址</label>
            <input
              ref={addressInput}
              id="api-base"
              type="url"
              required
              placeholder="https://…"
              value={form.baseUrl}
              onChange={(event) => {
                const baseUrl = event.target.value;
                const changed =
                  aiAddressKey(baseUrl) !== aiAddressKey(form.baseUrl);
                if (changed) clearModelFeedback();
                setForm({
                  ...form,
                  baseUrl,
                  apiKey: changed ? "" : form.apiKey,
                });
              }}
            />
          </div>
          <div className="form-group">
            <label htmlFor="api-key">API Key</label>
            <input
              id="api-key"
              type="password"
              autoComplete="off"
              placeholder={
                !sameAddress
                  ? "请填写此地址对应的新密钥"
                  : saved.hasApiKey
                    ? "已配置，留空保持不变"
                    : "填写服务商提供的 API Key"
              }
              value={form.apiKey}
              onChange={(event) => {
                clearModelFeedback();
                setForm({ ...form, apiKey: event.target.value });
              }}
            />
          </div>
          <div className="form-group">
            <div className="settings-model-heading">
              <label htmlFor="api-model">模型名称</label>
              {provider.models.length || fetched.length ? (
                <button
                  className="settings-model-mode"
                  type="button"
                  onClick={() => setManualModel(!manual)}
                >
                  {manual ? "从列表选择" : "手动输入"}
                </button>
              ) : null}
            </div>
            <div className="settings-model-row">
              {manual ? (
                <input
                  id="api-model"
                  required
                  value={form.model}
                  onChange={(event) =>
                    setForm({ ...form, model: event.target.value })
                  }
                />
              ) : (
                <Select
                  id="api-model"
                  label="模型"
                  value={form.model.trim()}
                  options={options}
                  searchable={options.length > 8}
                  onChange={(model) => setForm({ ...form, model })}
                />
              )}
              <button
                className="btn"
                type="button"
                onClick={() => void fetchModels()}
              >
                {busy === "models" ? "获取中…" : "获取模型"}
              </button>
            </div>
          </div>
          <div className="settings-ai-actions">
            <button
              className="btn btn-primary"
              type="submit"
              disabled={!form.model.trim()}
            >
              {busy === "save" ? "保存中…" : "保存 AI 配置"}
            </button>
            {modelStatus ? (
              <p className="settings-model-status" role="status">
                {modelStatus}
              </p>
            ) : null}
          </div>
        </fieldset>
        {error ? <ErrorNotice message={error} /> : null}
      </form>
    </SettingsSection>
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
          <SettingsSection
            title={info.family.name}
            description="和家人共享菜谱、今日菜单与库存，各自下厨也会记录到家庭足迹里。"
          >
            <div className="family-code-row">
              <span>邀请码</span>
              <AsyncButton
                className="btn btn-sm settings-invite-code"
                aria-label="复制家庭邀请码"
                onClick={async () => {
                  await copyText(info.family!.inviteCode);
                  notify("已复制邀请码", "success");
                }}
              >
                <strong>{info.family.inviteCode}</strong>
                <span>复制</span>
              </AsyncButton>
            </div>
            <div className="settings-members">
              <div className="settings-section-title">
                <h4>家庭成员</h4>
                <span className="settings-section-badge">
                  {info.members.length} 位
                </span>
              </div>
              <ul className="settings-member-list">
                {info.members.map((member) => (
                  <li className="settings-member-row" key={member.id}>
                    <MemberIdentity username={member.username} />
                  </li>
                ))}
              </ul>
            </div>
          </SettingsSection>
          <SettingsSection
            title="离开家庭"
            description="退出后将回到个人厨房，你此前分享的菜谱与记录仍会保留给家人。"
          >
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
                    await api(
                      scopedPath("/api/family/leave", info.family!.id),
                      {
                        method: "POST",
                      },
                    );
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
          </SettingsSection>
        </>
      ) : (
        <>
          <SettingsSection
            title="创建家庭"
            description="建一个家庭厨房或填邀请码加入，就能和家人一起共享菜谱、菜单与库存。"
          >
            <div className="form-group">
              <label htmlFor="family-name">家庭名称</label>
              <input
                id="family-name"
                value={name}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <AsyncButton
              className="btn btn-primary"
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
          </SettingsSection>
          <SettingsSection
            title="加入家庭"
            description="向家人索取邀请码，即可加入已有的家庭厨房。"
          >
            <div className="form-group">
              <label htmlFor="family-invite">家庭邀请码</label>
              <input
                id="family-invite"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
            <AsyncButton
              className="btn btn-primary"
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
          </SettingsSection>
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
      <SettingsSection
        title="导入与导出（JSON）"
        description={`导出或导入当前${state.scope === "family" ? "家庭" : "个人"}厨房的菜谱、库存与足迹，方便留档或迁移。`}
      >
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
      </SettingsSection>
      {user.isAdmin ? (
        <SettingsSection
          title="完整数据库备份"
          description="打包下载整站 SQLite 数据库（含全部账号、菜谱、库存与 AI 配置），请妥善保管。"
        >
          <AsyncButton
            className="btn btn-primary"
            onClick={async () => {
              await downloadDatabaseBackup();
              notify("备份已准备好，正在下载", "success");
            }}
          >
            下载完整数据库（.db）
          </AsyncButton>
        </SettingsSection>
      ) : null}
      {data.unitConversions.length ? (
        <SettingsSection
          title="已保存的单位换算"
          description="做菜时记住的单位换算会列在这里，删掉后下次遇到会重新提示确认。"
        >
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
        </SettingsSection>
      ) : null}
      <InstallSettings />
      {error ? <ErrorNotice message={error} /> : null}
    </>
  );
}
function InstallSettings() {
  const install = useSyncExternalStore(subscribePwaInstall, pwaInstallState);
  if (!install) return null;
  return (
    <SettingsSection
      title="安装到桌面或主屏幕"
      description={
        install === "standalone"
          ? "已以应用模式运行。"
          : install === "safari"
            ? "在 Safari 底部点击分享，再选择「添加到主屏幕」。"
            : "从桌面或主屏幕直接打开知食分子。"
      }
    >
      {install === "prompt" ? (
        <AsyncButton className="btn" onClick={installPwa}>
          安装应用
        </AsyncButton>
      ) : null}
    </SettingsSection>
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
    <SettingsSection
      title="登录密码"
      description="定期更新密码以保护私人厨房数据，新密码需至少 8 位。"
    >
      <form
        className="settings-form"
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
            {busy ? "保存中…" : "保存新密码"}
          </button>
        </fieldset>
        {error ? <ErrorNotice message={error} /> : null}
      </form>
    </SettingsSection>
  );
}
type InviteCode = {
  id: string;
  code: string;
  max_uses: number;
  remaining: number;
};

const inviteCodesPath = "/api/admin/invite-codes";

function InviteCodeSettings() {
  const [invites, setInvites] = useState<InviteCode[]>([]);
  const [uses, setUses] = useState("1");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const { notify, confirm } = useFeedback();

  useEffect(() => {
    const controller = new AbortController();
    void api<InviteCode[]>(inviteCodesPath, { signal: controller.signal })
      .then(setInvites)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  function stepUses(direction: number) {
    setUses((current) =>
      String(
        Math.max(
          1,
          Math.min(100, Math.trunc(Number(current) || 1) + direction),
        ),
      ),
    );
  }

  async function create() {
    if (loading || creating) return;
    setCreating(true);
    try {
      const invite = await api<InviteCode>(inviteCodesPath, {
        method: "POST",
        body: { maxUses: Number(uses) },
      });
      setInvites((current) => [invite, ...current]);
      notify("邀请码已生成", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setCreating(false);
    }
  }

  return (
    <SettingsSection
      title="注册邀请码"
      description="随机生成可设次数的邀请码发给家人朋友，凭码即可注册新账号。"
    >
      <form
        className="settings-invite-form"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <label htmlFor="registration-invite-uses">可用次数</label>
        <div className="number-stepper">
          <button
            type="button"
            aria-label="减少可用次数"
            disabled={Number(uses) <= 1}
            onClick={() => stepUses(-1)}
          >
            −
          </button>
          <input
            id="registration-invite-uses"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            step={1}
            required
            value={uses}
            onChange={(event) => setUses(event.target.value)}
          />
          <button
            type="button"
            aria-label="增加可用次数"
            disabled={Number(uses) >= 100}
            onClick={() => stepUses(1)}
          >
            +
          </button>
        </div>
        <span aria-hidden="true">次</span>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={loading || creating}
        >
          {creating ? "生成中…" : "生成邀请码"}
        </button>
      </form>
      {loading ? (
        <p className="settings-invite-empty" role="status">
          正在加载邀请码…
        </p>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
      {!loading && !error && !invites.length ? (
        <p className="settings-invite-empty">还没有注册邀请码。</p>
      ) : null}
      {invites.length ? (
        <ul className="settings-member-list">
          {invites.map((invite) => (
            <li
              className="settings-member-row settings-invite-row"
              key={invite.id}
            >
              <div className="settings-invite-summary">
                <code>{invite.code}</code>
                <span
                  className={`settings-invite-status${invite.remaining ? "" : " is-exhausted"}`}
                >
                  {invite.remaining
                    ? `剩余 ${invite.remaining}/${invite.max_uses} 次`
                    : "已用完"}
                </span>
              </div>
              <div className="settings-invite-actions">
                <AsyncButton
                  className="btn btn-sm"
                  onClick={async () => {
                    await copyText(invite.code);
                    notify("邀请码已复制", "success");
                  }}
                >
                  复制邀请码
                </AsyncButton>
                <AsyncButton
                  className="btn btn-sm"
                  onClick={async () => {
                    const link = new URL("/login.html", location.href);
                    link.searchParams.set("invite", invite.code);
                    await copyText(link.href);
                    notify("邀请链接已复制", "success");
                  }}
                >
                  复制链接
                </AsyncButton>
                <AsyncButton
                  className="btn btn-sm btn-danger"
                  onClick={async () => {
                    const accepted = await confirm({
                      title: "删除邀请码",
                      message: `删除后，${invite.code} 将无法继续用于注册。`,
                      confirmText: "删除邀请码",
                      intent: "danger",
                    });
                    if (!accepted) return;
                    await api(
                      `${inviteCodesPath}/${encodeURIComponent(invite.id)}`,
                      {
                        method: "DELETE",
                      },
                    );
                    setInvites((current) =>
                      current.filter(({ id }) => id !== invite.id),
                    );
                    notify("邀请码已删除", "success");
                  }}
                >
                  删除
                </AsyncButton>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </SettingsSection>
  );
}

type SiteMember = { id: string; username: string; is_admin: number };
const memberPageSize = 9;

function AdminSettings({
  guard,
  currentUserId,
}: {
  guard: DraftGuard;
  currentUserId: string;
}) {
  const [users, setUsers] = useState<SiteMember[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const { notify, confirm } = useFeedback();
  const search = useRef<HTMLInputElement>(null);
  const filter = query.trim().toLowerCase();
  const visible =
    users?.filter(({ username }) => username.toLowerCase().includes(filter)) ??
    [];
  const pageCount = Math.max(1, Math.ceil(visible.length / memberPageSize));
  const currentPage = Math.min(page, pageCount);
  const firstMember = (currentPage - 1) * memberPageSize;
  const pageMembers = visible.slice(firstMember, firstMember + memberPageSize);
  const allPageSelected =
    pageMembers.length > 0 && pageMembers.every(({ id }) => selected.has(id));
  const deleteReason = selected.has(currentUserId)
    ? "不能删除当前登录的管理员账号"
    : users && !users.some(({ id, is_admin }) => is_admin && !selected.has(id))
      ? "至少需保留一位管理员"
      : "";
  useDraftGuard(guard, !!password, busy);

  useEffect(() => {
    const controller = new AbortController();
    void api<SiteMember[]>("/api/admin/users", { signal: controller.signal })
      .then(setUsers)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  function closePasswordEditor() {
    setEditing(false);
    setPassword("");
  }

  function changeSelection(ids: string[], checked: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    if (!next.size) closePasswordEditor();
    setSelected(next);
  }

  async function resetPasswords() {
    if (busy || password.length < 8 || !selected.size) return;
    setBusy(true);
    try {
      const { count } = await api<{ count: number }>(
        "/api/admin/reset-password",
        {
          method: "POST",
          body: { userIds: [...selected], newPassword: password },
        },
      );
      closePasswordEditor();
      notify(`已重置 ${count} 位成员的密码`, "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelected() {
    if (busy || deleteReason || !selected.size) return;
    const targets = [...selected];
    const accepted = await confirm({
      title: "删除成员",
      message: `将删除所选的 ${targets.length} 位成员及其个人厨房数据。家庭共享内容仍会保留。`,
      confirmText: "确认删除",
      intent: "danger",
    });
    if (!accepted) return;
    setBusy(true);
    try {
      const { deleted } = await api<{ deleted: number }>(
        "/api/admin/users/delete",
        {
          method: "POST",
          body: { userIds: targets },
        },
      );
      setUsers(
        (current) => current?.filter(({ id }) => !selected.has(id)) ?? null,
      );
      const remaining = visible.filter(({ id }) => !selected.has(id)).length;
      setPage((value) =>
        Math.min(value, Math.max(1, Math.ceil(remaining / memberPageSize))),
      );
      setSelected(new Set());
      closePasswordEditor();
      notify(`已删除 ${deleted} 位成员`, "success");
      setUsers(await api<SiteMember[]>("/api/admin/users"));
      setError("");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <InviteCodeSettings />
      <SettingsSection
        title="站点成员"
        badge={users ? `${users.length} 位` : null}
        description="搜索并选择站点成员，可批量重置密码或删除账号。"
      >
        {error ? <ErrorNotice message={error} /> : null}
        {users ? (
          <>
            <div className="settings-member-toolbar">
              <div className="settings-member-search">
                <Icon name="search" />
                <input
                  ref={search}
                  type="search"
                  aria-label="搜索用户名"
                  placeholder="搜索用户名…"
                  value={query}
                  disabled={busy}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                />
                {query ? (
                  <button
                    className="settings-member-search-clear"
                    type="button"
                    aria-label="清空成员搜索"
                    disabled={busy}
                    onClick={() => {
                      setQuery("");
                      setPage(1);
                      search.current?.focus();
                    }}
                  >
                    <Icon name="xmark" />
                  </button>
                ) : null}
              </div>
              <button
                className="btn btn-sm"
                type="button"
                disabled={busy || !pageMembers.length}
                onClick={() =>
                  changeSelection(
                    pageMembers.map(({ id }) => id),
                    !allPageSelected,
                  )
                }
              >
                {pageCount > 1
                  ? allPageSelected
                    ? "取消本页"
                    : "全选本页"
                  : allPageSelected
                    ? "取消全选"
                    : "全选"}
              </button>
            </div>
            {pageMembers.length ? (
              <ul className="settings-member-grid" aria-label="站点成员">
                {pageMembers.map((member) => {
                  const self = member.id === currentUserId;
                  return (
                    <li key={member.id}>
                      <label className="settings-member-tile">
                        <input
                          type="checkbox"
                          aria-label={`${member.username}${member.is_admin ? "，管理员" : ""}${self ? "，当前账号" : ""}`}
                          checked={selected.has(member.id)}
                          disabled={busy}
                          onChange={(event) =>
                            changeSelection([member.id], event.target.checked)
                          }
                        />
                        <span
                          className="settings-member-name"
                          title={member.username}
                        >
                          {member.username}
                        </span>
                        {member.is_admin ? (
                          <span
                            className="settings-member-role"
                            aria-hidden="true"
                            title="管理员"
                          >
                            管
                          </span>
                        ) : null}
                        {self ? (
                          <span
                            className="settings-member-role"
                            aria-hidden="true"
                            title="当前账号"
                          >
                            我
                          </span>
                        ) : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="settings-invite-empty" role="status">
                没有匹配的成员。
              </p>
            )}
            {pageCount > 1 ? (
              <nav className="settings-member-pagination" aria-label="成员分页">
                <span role="status">
                  第 {currentPage} / {pageCount} 页 · 共 {visible.length} 人
                </span>
                <div>
                  <button
                    className="btn btn-sm"
                    type="button"
                    disabled={busy || currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    上一页
                  </button>
                  <button
                    className="btn btn-sm"
                    type="button"
                    disabled={busy || currentPage === pageCount}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    下一页
                  </button>
                </div>
              </nav>
            ) : null}
            {selected.size ? (
              <div className="settings-member-batch">
                <div className="settings-member-batch-bar">
                  <span role="status">已选 {selected.size} 位成员</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-expanded={editing}
                    aria-controls={editing ? "settings-batch-reset" : undefined}
                    disabled={busy}
                    onClick={async () => {
                      if (!editing) setEditing(true);
                      else if (!password || (await confirm(discardSettings)))
                        closePasswordEditor();
                    }}
                  >
                    重置密码
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    aria-describedby={
                      deleteReason ? "settings-member-delete-reason" : undefined
                    }
                    disabled={busy || !!deleteReason}
                    onClick={() => void deleteSelected()}
                  >
                    删除成员
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={async () => {
                      if (!password || (await confirm(discardSettings))) {
                        setSelected(new Set());
                        closePasswordEditor();
                      }
                    }}
                  >
                    取消
                  </button>
                </div>
                {deleteReason ? (
                  <p id="settings-member-delete-reason">{deleteReason}</p>
                ) : null}
                {editing ? (
                  <form
                    id="settings-batch-reset"
                    className="settings-member-edit"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void resetPasswords();
                    }}
                  >
                    <label className="sr-only" htmlFor="reset-password">
                      所选成员的新密码
                    </label>
                    <input
                      id="reset-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      placeholder="新密码，至少 8 位"
                      value={password}
                      disabled={busy}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={busy || password.length < 8}
                    >
                      确认重置
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </>
        ) : !error ? (
          <p className="settings-invite-empty" role="status">
            正在加载成员…
          </p>
        ) : null}
      </SettingsSection>
    </>
  );
}

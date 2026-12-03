import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { copyText } from "../../lib/download";
import { errorMessage, useFeedback } from "../../state/feedback";
import { Icon } from "../../components/Icon";
import { AsyncButton, ErrorNotice } from "../../components/Controls";
import {
  discardSettings,
  SettingsSection,
  useDraftGuard,
  type DraftGuard,
} from "./shared";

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

export default function AdminSettings({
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

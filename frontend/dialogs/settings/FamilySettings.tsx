import { useEffect, useState } from "react";
import { api, scopedPath } from "../../lib/api";
import { copyText } from "../../lib/download";
import { useKitchen } from "../../state/data";
import { errorMessage, useFeedback } from "../../state/feedback";
import type { FamilyInfo, Scope } from "../../types";
import { AsyncButton, ErrorNotice } from "../../components/Controls";
import { SettingsSection, useDraftGuard, type DraftGuard } from "./shared";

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

export default function FamilySettings({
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

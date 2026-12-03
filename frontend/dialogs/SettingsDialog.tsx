import { useRef, useState } from "react";
import { useKitchen } from "../state/data";
import { useFeedback } from "../state/feedback";
import type { Scope, User } from "../types";
import { Modal } from "../components/Modal";
import { Icon, type IconName } from "../components/Icon";
import { SlidingIndicator } from "../components/SlidingIndicator";
import AdminSettings from "./settings/AdminSettings";
import ApiSettings from "./settings/ApiSettings";
import DataSettings from "./settings/DataSettings";
import FamilySettings from "./settings/FamilySettings";
import PasswordSettings from "./settings/PasswordSettings";
import { discardSettings } from "./settings/shared";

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

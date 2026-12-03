import { useState } from "react";
import { api } from "../../lib/api";
import { errorMessage, useFeedback } from "../../state/feedback";
import { ErrorNotice } from "../../components/Controls";
import { SettingsSection, useDraftGuard, type DraftGuard } from "./shared";

export default function PasswordSettings({ guard }: { guard: DraftGuard }) {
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

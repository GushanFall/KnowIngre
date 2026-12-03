import { useState, useSyncExternalStore } from "react";
import { downloadBlob, downloadDatabaseBackup } from "../../lib/download";
import {
  installPwa,
  pwaInstallState,
  subscribePwaInstall,
} from "../../lib/pwa";
import { localDate } from "../../lib/utils";
import { useData, useKitchen } from "../../state/data";
import { errorMessage, useFeedback } from "../../state/feedback";
import type { User } from "../../types";
import { AsyncButton, ErrorNotice } from "../../components/Controls";
import { SettingsSection, useDraftGuard, type DraftGuard } from "./shared";

export default function DataSettings({
  user,
  guard,
}: {
  user: User;
  guard: DraftGuard;
}) {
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

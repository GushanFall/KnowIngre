import { useRef, useState } from "react";
import { api } from "../../lib/api";
import {
  aiAddressKey,
  aiModelOptions,
  aiProviders,
  matchAiProvider,
  modelForProvider,
} from "../../lib/ai-providers";
import { useData, useKitchen } from "../../state/data";
import { errorMessage, useFeedback } from "../../state/feedback";
import { Select } from "../../components/Select";
import { ErrorNotice } from "../../components/Controls";
import { SettingsSection, useDraftGuard, type DraftGuard } from "./shared";

export default function ApiSettings({ guard }: { guard: DraftGuard }) {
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

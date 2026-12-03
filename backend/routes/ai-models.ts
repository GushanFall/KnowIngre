import { AiModelsAddressError, getAiModels } from "../ai-models";
import { normalizeAiBaseUrl, readAiSettings } from "../ai-settings";
import { json } from "../http";

export async function listAiModels(req: Request, userId: string) {
  const body = await req.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    (body.baseUrl !== undefined && typeof body.baseUrl !== "string") ||
    (body.apiKey !== undefined && typeof body.apiKey !== "string")
  ) {
    return json({ error: "请填写有效的 AI 服务地址与 API Key" }, 400);
  }
  const saved = readAiSettings(userId);
  const baseUrl = normalizeAiBaseUrl(body.baseUrl?.trim() || saved?.base_url);
  const addressError = "AI 服务地址必须使用 HTTPS，且不能指向本机或内网地址";
  if (!baseUrl) return json({ error: addressError }, 400);
  const apiKey =
    body.apiKey?.trim() ||
    (saved && baseUrl === normalizeAiBaseUrl(saved.base_url)
      ? saved.api_key
      : "");
  if (!apiKey) return json({ error: "请先填写 API Key 再获取模型列表" }, 400);
  const signal = AbortSignal.timeout(10000);
  try {
    const { status, models } = await getAiModels(
      baseUrl,
      apiKey,
      signal,
      process.env.ALLOW_LOCAL_AI_URLS === "1",
    );
    if (models) return json({ models });
    if (status === 401 || status === 403) {
      return json(
        { error: "服务商未授权，请检查 API Key 或模型列表访问权限" },
        502,
      );
    }
    if (status === 404) {
      return json(
        { error: "服务商没有提供模型列表，请检查 API 地址或手动输入模型" },
        502,
      );
    }
    return json(
      { error: "服务商未返回可读取的模型列表，可以手动输入模型" },
      502,
    );
  } catch (error) {
    if (error instanceof AiModelsAddressError)
      return json({ error: addressError }, 400);
    if (
      signal.aborted ||
      (error instanceof Error && error.name === "TimeoutError")
    ) {
      return json({ error: "获取模型列表超时，请稍后重试" }, 504);
    }
    return json({ error: "无法连接 AI 服务，请检查 API 地址或稍后重试" }, 502);
  }
}

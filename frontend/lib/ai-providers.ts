const customProvider = {
  value: "custom",
  label: "自定义服务商",
  baseUrl: "",
  models: [],
} as const;

export const aiProviders = [
  {
    value: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-flash", "deepseek-v4-pro", "deepseek-v4-flash"],
  },
  {
    value: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-5-mini", "gpt-5-nano"],
  },
  {
    value: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["openai/gpt-5-mini", "google/gemini-2.5-flash"],
  },
  {
    value: "siliconflow",
    label: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    models: ["Qwen/Qwen3-8B", "deepseek-ai/DeepSeek-V3.2"],
  },
  {
    value: "qwen",
    label: "通义千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-plus", "qwen-flash", "qwen-max"],
  },
  {
    value: "zhipu",
    label: "智谱清言",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4.7-flash", "glm-5"],
  },
  {
    value: "kimi",
    label: "月之暗面 Kimi",
    baseUrl: "https://api.moonshot.cn/v1",
    models: ["kimi-k2.5", "kimi-k2.6"],
  },
  customProvider,
] as const;

type AiProvider = (typeof aiProviders)[number];

export function aiAddressKey(value: string): string {
  const trimmed = value.trim();
  try {
    return new URL(trimmed).href.replace(/\/+$/, "");
  } catch {
    return trimmed;
  }
}

export function matchAiProvider(baseUrl: string): AiProvider {
  const address = aiAddressKey(baseUrl);
  return (
    aiProviders.find((provider) => provider.baseUrl === address) ??
    customProvider
  );
}

export function modelForProvider(
  currentModel: string,
  currentProvider: AiProvider,
  nextProvider: AiProvider,
): string {
  const recommendations: readonly string[] = currentProvider.models;
  if (currentModel && !recommendations.includes(currentModel))
    return currentModel;
  return nextProvider.models[0] ?? currentModel;
}

export function aiModelOptions(
  provider: AiProvider,
  fetched: readonly string[],
  current: string,
  savedModel: string,
  sameAddress: boolean,
) {
  const base = fetched.length ? fetched : provider.models;
  const models = new Map<string, string | undefined>(
    base.map((model) => [model, undefined]),
  );
  const saved = sameAddress ? savedModel.trim() : "";
  if (saved) models.set(saved, "当前配置");
  const draft = current.trim();
  if (draft && !models.has(draft)) models.set(draft, "自定义");
  return Array.from(models, ([value, tag]) => ({
    value,
    label: value,
    ...(tag ? { tag } : {}),
  }));
}

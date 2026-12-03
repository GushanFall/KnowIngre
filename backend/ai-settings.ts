import { isPrivateAiHost } from "./ai-models";
import { db } from "./database";

export function normalizeAiBaseUrl(value: unknown): string | null {
  const raw = String(value || "https://api.deepseek.com/v1").trim();
  try {
    const parsed = new URL(raw);
    const allowHttp = process.env.ALLOW_INSECURE_AI_URLS === "1";
    const allowLocal = process.env.ALLOW_LOCAL_AI_URLS === "1";
    if (
      parsed.protocol !== "https:" &&
      !(allowHttp && parsed.protocol === "http:")
    )
      return null;
    if (
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      (!allowLocal && isPrivateAiHost(parsed.hostname))
    )
      return null;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

type SavedAiSettings = { base_url: string; api_key: string; model: string };
export const readAiSettings = (userId: string) =>
  db
    .query<SavedAiSettings, [string]>(
      "SELECT base_url, api_key, model FROM settings WHERE user_id = ?",
    )
    .get(userId);
export const readPublicSettings = (userId: string) => {
  const row = readAiSettings(userId);
  return row
    ? { base_url: row.base_url, has_api_key: !!row.api_key, model: row.model }
    : {
        base_url: "https://api.deepseek.com/v1",
        has_api_key: false,
        model: "deepseek-v4-flash",
      };
};

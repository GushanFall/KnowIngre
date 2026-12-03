import type { ChatTurn } from "../types";
export const TOKEN_KEY = "knowingre_token";
export const USER_KEY = "knowingre_user";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}
export function scopedPath(path: string, familyId: string | null) {
  const url = new URL(path, window.location.origin);
  if (familyId !== null) {
    url.searchParams.set("scope", "family");
    url.searchParams.set("familyId", familyId);
  }
  return url.pathname + url.search;
}
export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}
export async function apiResponse(path: string, options: RequestOptions = {}) {
  const { body, ...rest } = options;
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart)
    headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    ...rest,
    headers,
    body: multipart
      ? body
      : body === undefined
        ? undefined
        : JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401 && !path.startsWith("/api/auth/login")) {
      clearToken();
      window.location.assign("/login.html");
    }
    throw new ApiError(
      error.error || `请求失败（${response.status}）`,
      response.status,
      error.code,
    );
  }
  return response;
}
export async function api<T>(
  path: string,
  options?: RequestOptions,
): Promise<T> {
  return (await apiResponse(path, options)).json();
}
export function decodeRecipeReferences(header: string | null): string[] {
  return (header ?? "").split(",").flatMap((value) => {
    try {
      const name = decodeURIComponent(value).trim();
      return name ? [name] : [];
    } catch {
      return [];
    }
  });
}

export async function streamAI(
  path: string,
  body: unknown,
  signal: AbortSignal,
  onProgress: (text: string) => void,
  onReferences?: (names: string[]) => void,
) {
  const url = new URL(path, location.origin);
  url.searchParams.set("stream", "1");
  const response = await apiResponse(url.pathname + url.search, {
    method: "POST",
    body,
    signal,
  });
  if (!response.body) throw new Error("AI 返回内容为空");
  onReferences?.(
    decodeRecipeReferences(response.headers.get("X-KnowIngre-Rag-Refs")),
  );
  return readAIStream(response.body, signal, onProgress);
}

export async function readAIStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onProgress: (text: string) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let full = "";
  let finished = false;
  function consume(line: string) {
    if (!line.startsWith("data:")) return;
    const value = line.slice(5).trim();
    if (!value) return;
    if (value === "[DONE]") {
      finished = true;
      return;
    }
    let chunk;
    try {
      chunk = JSON.parse(value);
    } catch {
      throw new Error("AI 返回的流式数据格式不正确");
    }
    if (chunk?.error)
      throw new Error(
        typeof chunk.error === "string"
          ? chunk.error
          : chunk.error.message || "AI 请求失败",
      );
    const choice = chunk?.choices?.[0];
    if (typeof choice?.delta?.content === "string") {
      full += choice.delta.content;
      onProgress(full);
    }
    if (
      choice?.finish_reason === "length" ||
      choice?.finish_reason === "content_filter"
    )
      throw new Error("AI 回复未能完整生成");
  }
  try {
    while (!finished) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        consume(pending + decoder.decode());
        break;
      }
      const lines = (pending + decoder.decode(value, { stream: true })).split(
        "\n",
      );
      pending = lines.pop() || "";
      for (const line of lines) {
        consume(line);
        if (finished) break;
      }
    }
    if (!finished) throw new Error("AI 回复意外中断，请重试");
    if (!full.trim()) throw new Error("AI 返回内容为空，请重试");
    return full;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export const conversationPayload = (turns: ChatTurn[]) =>
  turns
    .filter((turn) => turn.status === "completed" && turn.answer.trim())
    .slice(-4)
    .flatMap((turn) => [
      { role: "user" as const, content: turn.question },
      { role: "assistant" as const, content: turn.answer },
    ]);

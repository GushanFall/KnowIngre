// ===== CORS =====
export function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
  };
}

export const compressionMinimum = 1024;

export function preferredEncoding<T extends string>(
  header: string | null,
  supported: readonly T[],
): T | null {
  const weights = new Map<string, number>();
  for (const item of header?.split(",") ?? []) {
    const [name, ...parameters] = item
      .toLowerCase()
      .split(";")
      .map((part) => part.trim());
    const weight = parameters.find((part) => /^q\s*=/.test(part));
    const quality =
      weight === undefined ? 1 : Number(weight.split("=")[1].trim());
    weights.set(name, quality >= 0 && quality <= 1 ? quality : 0);
  }
  let selected: T | null = null;
  let highest = 0;
  for (const encoding of supported) {
    const quality = weights.get(encoding) ?? weights.get("*") ?? 0;
    if (quality > highest) {
      selected = encoding;
      highest = quality;
    }
  }
  return selected;
}

export function json(obj: unknown, status = 200): Response {
  const body = JSON.stringify(obj);
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Content-Length": String(Buffer.byteLength(body)),
      ...corsHeaders(),
    },
  });
}

export async function compressJson(
  response: Response,
  acceptEncoding: string | null,
) {
  if (
    !response.headers.get("Content-Type")?.startsWith("application/json") ||
    response.headers.has("Content-Encoding") ||
    Number(response.headers.get("Content-Length")) < compressionMinimum
  )
    return response;

  response.headers.append("Vary", "Accept-Encoding");
  if (!preferredEncoding(acceptEncoding, ["gzip"])) return response;

  const compressed = Bun.gzipSync(new Uint8Array(await response.arrayBuffer()));
  response.headers.set("Content-Encoding", "gzip");
  response.headers.set("Content-Length", String(compressed.length));
  return new Response(compressed, {
    status: response.status,
    headers: response.headers,
  });
}

export function ensureArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

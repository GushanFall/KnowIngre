import dns from "node:dns";
import http, { type RequestOptions } from "node:http";
import https from "node:https";
import { isIP } from "node:net";

export function isPrivateAiHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (host === "localhost" || /\.(?:localhost|local|internal)$/.test(host))
    return true;
  return isBlockedAiIp(host, false);
}

// Proxies can return a synthetic address for a public DNS name. Only DNS
// answers get this exception; a URL containing the literal still gets blocked.
function isBlockedResolvedAiIp(address: string): boolean {
  return !isIP(address) || isBlockedAiIp(address, true);
}

function isBlockedAiIp(address: string, allowFakeIp: boolean): boolean {
  const family = isIP(address);
  if (family === 6) return !/^[23][\da-f]{3}:/i.test(address);
  if (family !== 4) return false;
  const [a, b] = address.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (!allowFakeIp && a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export class AiModelsAddressError extends Error {}

// Pin the socket to the checked answer. The request still uses the original
// hostname for TLS verification, and neither transport follows redirects.
const lookupPublicAiHost: NonNullable<RequestOptions["lookup"]> = (
  host,
  options,
  callback,
) => {
  dns.lookup(
    host,
    { all: true, family: options.family },
    (error, addresses) => {
      if (error) return callback(error, "", 0);
      if (
        !addresses.length ||
        addresses.some(({ address }) => isBlockedResolvedAiIp(address))
      ) {
        return callback(new AiModelsAddressError(), "", 0);
      }
      const { address, family } = addresses[0];
      if (options.all) callback(null, addresses);
      else callback(null, address, family);
    },
  );
};

export function getAiModels(
  baseUrl: string,
  apiKey: string,
  signal: AbortSignal,
  allowLocal: boolean,
) {
  const transport = baseUrl.startsWith("https:") ? https : http;
  return new Promise<{ status: number; models: string[] | null }>(
    (resolve, reject) => {
      const request = transport.get(
        `${baseUrl}/models`,
        {
          agent: false,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
          signal,
          lookup: allowLocal ? undefined : lookupPublicAiHost,
        },
        async (response) => {
          const status = response.statusCode ?? 502;
          if (status < 200 || status >= 300) {
            resolve({ status, models: null });
            response.destroy();
            return;
          }
          try {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of response) {
              const buffer = Buffer.from(chunk);
              size += buffer.length;
              if (size > 4 * 1024 * 1024) {
                resolve({ status, models: null });
                return;
              }
              chunks.push(buffer);
            }
            const body: unknown = JSON.parse(
              Buffer.concat(chunks).toString("utf8"),
            );
            const models = parseModels(body);
            resolve({ status, models });
          } catch (error) {
            if (error instanceof SyntaxError) resolve({ status, models: null });
            else reject(error);
          }
        },
      );
      request.on("error", reject);
    },
  );
}

function parseModels(body: unknown): string[] | null {
  if (!body || typeof body !== "object") return null;
  const { data, models } = body as { data?: unknown; models?: unknown };
  const entries: unknown[] | null = Array.isArray(data)
    ? data
    : Array.isArray(models)
      ? models
      : null;
  if (!entries) return null;
  const ids = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const { id, name } = entry as { id?: unknown; name?: unknown };
    const model =
      (typeof id === "string" && id.trim()) ||
      (!Array.isArray(data) && typeof name === "string" && name.trim());
    if (model) ids.add(model);
  }
  return [...ids].sort();
}

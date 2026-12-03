import { expect } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const testDirectory = mkdtempSync(join(tmpdir(), "knowingre-server-"));
export const testDatabasePath = join(testDirectory, "data.db");

export let handle: (request: Request) => Promise<Response>;
export let token = "";
export let emptyRegistrationStatus: Awaited<ReturnType<typeof request>>;
let initialized: Promise<void> | undefined;
let previousOpenRegistration: string | undefined;

function restoreEnv(name: string, previous: string | undefined) {
  if (previous === undefined) delete process.env[name];
  else process.env[name] = previous;
}

export async function request(
  path: string,
  method = "GET",
  body?: unknown,
  authToken = token,
  clientIp?: string,
) {
  const headers: Record<string, string> = {};
  if (clientIp) headers["x-forwarded-for"] = clientIp;
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await handle(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: response.status, data: (await response.json()) as any };
}

export async function startServerTests() {
  previousOpenRegistration = process.env.OPEN_REGISTRATION;
  process.env.OPEN_REGISTRATION = "1";
  // The server loads one SQLite connection per process. Share the same
  // temporary database and seeded administrator across the route suites.
  await (initialized ??= initialize());
}

export function stopServerTests() {
  restoreEnv("OPEN_REGISTRATION", previousOpenRegistration);
}

async function initialize() {
  const previousDatabasePath = process.env.KNOWINGRE_DB_PATH;
  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.KNOWINGRE_DB_PATH = testDatabasePath;
  process.env.JWT_SECRET = "integration-test-secret";
  try {
    ({ handle } = await import("../../server"));
  } finally {
    restoreEnv("KNOWINGRE_DB_PATH", previousDatabasePath);
    restoreEnv("JWT_SECRET", previousJwtSecret);
  }
  delete process.env.OPEN_REGISTRATION;
  try {
    emptyRegistrationStatus = await request(
      "/api/auth/registration-status",
      "GET",
      undefined,
      "",
    );
    const registered = await request("/api/auth/register", "POST", {
      username: "测试用户",
      password: "test1234",
    });
    expect(registered.status).toBe(200);
    expect(registered.data.user.isAdmin).toBe(true);
    token = registered.data.token;
  } finally {
    process.env.OPEN_REGISTRATION = "1";
  }
}

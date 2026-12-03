import { randomUUID } from "node:crypto";

const SAFE_RECORD_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
export function normalizeRecordId(value: unknown): string {
  const candidate = String(value ?? "").trim();
  return SAFE_RECORD_ID.test(candidate) ? candidate : randomUUID();
}

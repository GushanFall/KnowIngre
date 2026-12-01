import { apiResponse } from "./api";
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export async function downloadDatabaseBackup() {
  const response = await apiResponse("/api/admin/database-backup");
  downloadBlob(
    await response.blob(),
    response.headers
      .get("Content-Disposition")
      ?.match(/filename="([^"]+)"/)?.[1] || "knowingre-backup.db",
  );
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.position = "fixed";
    field.style.opacity = "0";
    field.readOnly = true;
    const previous = document.activeElement;
    const container = previous?.closest("dialog[open]") ?? document.body;
    container.append(field);
    try {
      field.select();
      if (!document.execCommand("copy"))
        throw new Error("无法复制，请检查浏览器剪贴板权限");
    } finally {
      field.remove();
      if (previous instanceof HTMLElement)
        previous.focus({ preventScroll: true });
    }
  }
}

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let promptEvent: InstallPrompt | null = null;
const installChange = new EventTarget();
const displayMode = "(display-mode: standalone)";

export function registerPwa() {
  if (
    !import.meta.env.PROD ||
    !window.isSecureContext ||
    !navigator.serviceWorker
  )
    return;
  const register = () => {
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .catch(() => {});
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

export function watchPwaInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as InstallPrompt;
    installChange.dispatchEvent(new Event("change"));
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    installChange.dispatchEvent(new Event("change"));
  });
}

export function subscribePwaInstall(listener: () => void) {
  const mode = window.matchMedia(displayMode);
  mode.addEventListener("change", listener);
  installChange.addEventListener("change", listener);
  return () => {
    mode.removeEventListener("change", listener);
    installChange.removeEventListener("change", listener);
  };
}

export function pwaInstallState() {
  if (
    window.matchMedia(displayMode).matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  )
    return "standalone";
  if (promptEvent) return "prompt";
  const ua = navigator.userAgent;
  const appleMobile =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return appleMobile && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
    ? "safari"
    : null;
}

export async function installPwa() {
  const event = promptEvent;
  promptEvent = null;
  installChange.dispatchEvent(new Event("change"));
  if (event) await event.prompt();
}

import { useLayoutEffect, type ReactNode, type RefObject } from "react";

export type DraftGuard = RefObject<{ dirty: boolean; busy: boolean }>;

export const discardSettings = {
  title: "放弃修改",
  message: "刚才改的设置还没保存，确定直接放弃吗？",
  confirmText: "放弃",
};

export function useDraftGuard(
  guard: DraftGuard,
  dirty: boolean,
  busy: boolean,
) {
  useLayoutEffect(() => {
    guard.current = { dirty, busy };
    return () => {
      guard.current = { dirty: false, busy: false };
    };
  }, [guard, dirty, busy]);
}

export function SettingsSection({
  title,
  badge,
  description,
  children,
}: {
  title: string;
  badge?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="settings-section settings-section--card">
      <div className="settings-section-heading">
        <div className="settings-section-title">
          <h3>{title}</h3>
          {badge != null ? (
            <span className="settings-section-badge">{badge}</span>
          ) : null}
        </div>
        {description ? <p>{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

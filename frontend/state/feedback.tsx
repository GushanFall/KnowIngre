import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Modal } from "../components/Modal";
import { Icon } from "../components/Icon";
interface Confirmation {
  title: string;
  message: ReactNode;
  description?: string;
  confirmText?: string;
  intent?: "default" | "danger";
}
interface Feedback {
  notify: (message: string, type?: "success" | "error" | "info") => void;
  confirm: (options: Confirmation) => Promise<boolean>;
}
const FeedbackContext = createContext<Feedback | null>(null);
export function useFeedback() {
  const value = use(FeedbackContext);
  if (!value) throw new Error("FeedbackProvider missing");
  return value;
}
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<
    { id: number; text: string; type: string }[]
  >([]);
  const [confirmation, setConfirmation] = useState<
    (Confirmation & { resolve: (answer: boolean) => void }) | null
  >(null);
  const pending = useRef<((answer: boolean) => void) | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const nextId = useRef(0);
  const toastLayer = useRef<HTMLDivElement>(null);
  const confirmationDescriptionId = useId();
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const layer = toastLayer.current;
    if (!layer) return;
    if (layer.matches(":popover-open")) layer.hidePopover();
    if (toasts.length) layer.showPopover();
  }, [toasts]);
  const notify = useCallback<Feedback["notify"]>((text, type = "info") => {
    const id = ++nextId.current;
    setToasts((previous) => [...previous, { id, text, type }]);
    const timer = setTimeout(
      () => {
        setToasts((previous) => previous.filter((item) => item.id !== id));
        timers.current.delete(timer);
      },
      type === "error" ? 6000 : 3000,
    );
    timers.current.add(timer);
  }, []);
  const confirm = useCallback<Feedback["confirm"]>(
    (options) =>
      new Promise((resolve) => {
        pending.current?.(false);
        pending.current = resolve;
        setConfirmation({ ...options, resolve });
      }),
    [],
  );
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      pending.current?.(false);
    },
    [],
  );
  function answer(value: boolean) {
    confirmation?.resolve(value);
    pending.current = null;
    setConfirmation(null);
  }
  return (
    <FeedbackContext value={{ notify, confirm }}>
      {children}
      <div
        id="toastContainer"
        ref={toastLayer}
        popover="manual"
        className="toast-container"
        role="status"
        aria-live="polite"
      >
        {toasts.map((item) => (
          <div className={`toast toast--${item.type}`} key={item.id}>
            <Icon name={item.type === "error" ? "warning" : "check"} />
            {item.text}
          </div>
        ))}
      </div>
      {confirmation ? (
        <Modal
          title={confirmation.title}
          onClose={() => answer(false)}
          className={`confirmation-overlay confirmation--${confirmation.intent || "default"}`}
          descriptionId={confirmationDescriptionId}
          initialFocusRef={cancelButton}
          headerIcon={
            confirmation.intent === "danger" ? (
              <span className="confirmation-symbol">
                <Icon name="trash" />
              </span>
            ) : undefined
          }
          footer={
            <>
              <button
                ref={cancelButton}
                className="btn"
                onClick={() => answer(false)}
              >
                取消
              </button>
              <button
                className={`btn ${confirmation.intent === "danger" ? "btn-destructive" : "btn-primary"}`}
                onClick={() => answer(true)}
              >
                {confirmation.confirmText || "确定"}
              </button>
            </>
          }
        >
          <div id={confirmationDescriptionId} className="confirmation-copy">
            <p className="confirmation-message">{confirmation.message}</p>
            {confirmation.description ? (
              <p className="confirmation-description">
                {confirmation.description}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </FeedbackContext>
  );
}

import {
  createContext,
  use,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

const openDialogs = new Set<HTMLDialogElement>();
let pageOverflow = "";

export const ModalNoticeContext = createContext<ReactNode>(null);

export function Modal({
  title,
  onClose,
  children,
  footer,
  bodyHeader,
  headerIcon,
  descriptionId,
  initialFocusRef,
  className = "",
  contentClassName = "",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  bodyHeader?: ReactNode;
  headerIcon?: ReactNode;
  descriptionId?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
  contentClassName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const overlayPress = useRef(false);
  const titleId = useId();
  const notice = use(ModalNoticeContext);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    initialFocusRef?.current?.focus();
    if (!openDialogs.size) {
      pageOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openDialogs.add(dialog);
    return () => {
      const wasTop = Array.from(openDialogs).at(-1) === dialog;
      openDialogs.delete(dialog);
      dialog.close();
      if (!openDialogs.size) document.body.style.overflow = pageOverflow;
      if (wasTop && previous?.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [initialFocusRef]);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={`react-dialog ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        overlayPress.current =
          event.isPrimary &&
          event.button === 0 &&
          event.target === event.currentTarget;
      }}
      onPointerUp={(event) => {
        if (event.target !== event.currentTarget) overlayPress.current = false;
      }}
      onPointerCancel={() => {
        overlayPress.current = false;
      }}
      onClick={(event) => {
        const startedOnOverlay = overlayPress.current;
        overlayPress.current = false;
        if (
          startedOnOverlay &&
          event.detail > 0 &&
          event.target === event.currentTarget
        )
          onClose();
      }}
    >
      <div className={`modal ${contentClassName}`}>
        <header className="modal-header">
          <h2 id={titleId}>
            {headerIcon}
            {title}
          </h2>
          <button
            type="button"
            className="btn-icon modal-close"
            onClick={onClose}
            aria-label={`关闭${title}`}
          >
            <Icon name="xmark" />
          </button>
        </header>
        {bodyHeader ? (
          <div className="modal-body-header">{bodyHeader}</div>
        ) : null}
        <div className="modal-body">
          {notice}
          {children}
        </div>
        {footer ? (
          <footer className="react-modal-footer">{footer}</footer>
        ) : null}
      </div>
    </dialog>,
    document.body,
  );
}

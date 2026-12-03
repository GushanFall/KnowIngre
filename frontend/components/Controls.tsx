import {
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { errorMessage, useFeedback } from "../state/feedback";
import { Icon } from "./Icon";
export function AsyncButton({
  onClick,
  children,
  className = "btn",
  disabled,
  pendingContent = "处理中…",
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onClick: () => Promise<unknown>;
  pendingContent?: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const { notify } = useFeedback();
  return (
    <button
      type="button"
      {...props}
      className={className}
      disabled={disabled || pending}
      aria-busy={pending}
      onClick={async () => {
        if (locked.current) return;
        locked.current = true;
        setPending(true);
        try {
          await onClick();
        } catch (error) {
          notify(errorMessage(error), "error");
        } finally {
          locked.current = false;
          setPending(false);
        }
      }}
    >
      {pending ? pendingContent : children}
    </button>
  );
}
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div className="page-heading">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}
export function EmptyState({
  title,
  description,
  children,
  illustration = <Icon name="leaf" className="icon-lg" />,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  illustration?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {illustration}
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {children}
    </div>
  );
}
export function ErrorNotice({
  message,
  children,
}: {
  message: string;
  children?: ReactNode;
}) {
  return (
    <div className="cook-error" role="alert">
      <p>{message}</p>
      {children}
    </div>
  );
}

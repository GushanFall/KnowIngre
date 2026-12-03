import { useEffect, useState, type ReactNode } from "react";

export function DelayedFallback({ children }: { children: ReactNode }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 150);
    return () => clearTimeout(timer);
  }, []);
  return show ? children : null;
}

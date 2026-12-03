import { useLayoutEffect, useRef } from "react";

const activeSelector =
  ':scope > button:is([aria-current="page"], [aria-pressed="true"], .active)';

export function SlidingIndicator({ activeKey }: { activeKey: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const indicator = ref.current;
    const container = indicator?.parentElement;
    if (!indicator || !container) return;

    const position = () => {
      const active = container.querySelector<HTMLButtonElement>(activeSelector);
      if (!active) {
        delete indicator.dataset.positioned;
        return;
      }
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = active;
      // A native dialog may still be hidden when its children's layout effects run.
      if (!offsetWidth || !offsetHeight) return;
      indicator.style.transform = `translate3d(${offsetLeft}px, ${offsetTop}px, 0)`;
      indicator.style.width = `${offsetWidth}px`;
      indicator.style.height = `${offsetHeight}px`;
      if (indicator.dataset.positioned === undefined) {
        // Commit the initial geometry before enabling transitions.
        void indicator.offsetWidth;
        indicator.dataset.positioned = "";
      }
    };

    position();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(position);
    observer.observe(container);
    for (const button of container.querySelectorAll(":scope > button"))
      observer.observe(button);
    return () => observer.disconnect();
  }, [activeKey]);

  return <span ref={ref} className="sliding-indicator" aria-hidden="true" />;
}

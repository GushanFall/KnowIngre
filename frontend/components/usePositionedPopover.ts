import { useLayoutEffect, type RefObject } from "react";
import { placePicker } from "../lib/date-picker";

export function usePositionedPopover(
  open: boolean,
  trigger: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  { heightLimit = Infinity, anchorMinWidth = false } = {},
) {
  useLayoutEffect(() => {
    const anchor = trigger.current;
    const popup = panel.current;
    if (!open || !anchor || !popup) return;
    const viewport = window.visualViewport;
    const position = (event?: Event) => {
      if (event?.target === popup) return;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? window.innerHeight;
      const inset = width < 350 ? 4 : 12;
      const horizontalInset = anchorMinWidth ? 0 : inset;
      const availableWidth = Math.max(0, width - horizontalInset * 2);
      const rect = anchor.getBoundingClientRect();
      const anchorWidth = Math.min(rect.width, availableWidth);
      if (anchorMinWidth) {
        popup.style.setProperty("--popover-anchor-width", `${anchorWidth}px`);
        popup.style.setProperty(
          "--popover-available-width",
          `${availableWidth}px`,
        );
      } else {
        popup.style.maxWidth = `${availableWidth}px`;
      }
      const { left, top, maxHeight } = placePicker(
        rect,
        {
          width: anchorMinWidth
            ? Math.max(anchorWidth, popup.getBoundingClientRect().width)
            : popup.offsetWidth,
          height: Math.min(
            heightLimit,
            popup.scrollHeight + popup.offsetHeight - popup.clientHeight,
          ),
        },
        {
          left: x + horizontalInset,
          right: x + width - horizontalInset,
          top: y + inset,
          bottom: y + height - inset,
        },
        !anchorMinWidth,
      );
      popup.style.left = `${left}px`;
      popup.style.top = `${top}px`;
      popup.style.maxHeight = `${Math.min(maxHeight, heightLimit)}px`;
      popup.dataset.positioned = "";
    };
    const onAncestorTransition = (event: TransitionEvent) => {
      if (
        event.propertyName === "transform" &&
        event.target instanceof Element &&
        event.target.contains(anchor)
      ) {
        position();
      }
    };
    position();
    const resize =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => position())
        : undefined;
    resize?.observe(anchor);
    resize?.observe(popup);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    if (anchorMinWidth) {
      document.addEventListener("transitionend", onAncestorTransition, true);
      document.addEventListener("transitioncancel", onAncestorTransition, true);
    }
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      delete popup.dataset.positioned;
      resize?.disconnect();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      if (anchorMinWidth) {
        document.removeEventListener(
          "transitionend",
          onAncestorTransition,
          true,
        );
        document.removeEventListener(
          "transitioncancel",
          onAncestorTransition,
          true,
        );
      }
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open, trigger, panel, heightLimit, anchorMinWidth]);
}

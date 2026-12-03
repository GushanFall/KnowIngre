import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Icon } from "./Icon";
import { usePositionedPopover } from "./usePositionedPopover";

type Option<Value extends string> = {
  value: Value;
  label: string;
  tag?: string;
};

export function Select<Value extends string>({
  id,
  label,
  value,
  options,
  onChange,
  compact = false,
  disabled = false,
  searchable = false,
}: {
  id?: string;
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
  compact?: boolean;
  disabled?: boolean;
  searchable?: boolean;
}) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listbox = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listboxId = `${menuId}-options`;
  const initialIndex = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const selected = options.findIndex((option) => option.value === value);
  const filtered = query.trim().toLowerCase();
  const visible = filtered
    ? options.filter(
        (option) =>
          option.label.toLowerCase().includes(filtered) ||
          option.tag?.toLowerCase().includes(filtered),
      )
    : options;
  const activeId = open && visible[active] ? `${menuId}-${active}` : undefined;
  usePositionedPopover(open, trigger, menu, {
    heightLimit: compact ? 246 : 280,
    anchorMinWidth: true,
  });

  useLayoutEffect(() => {
    if (open)
      (search.current ?? listbox.current)?.focus({ preventScroll: true });
  }, [open]);
  useLayoutEffect(() => {
    const popup = menu.current;
    const option = listbox.current?.children[active];
    if (!open || !popup || !option) return;
    const bounds = popup.getBoundingClientRect();
    const optionBounds = option.getBoundingClientRect();
    const minimum =
      search.current?.getBoundingClientRect().bottom ?? bounds.top;
    if (optionBounds.top < minimum)
      popup.scrollTop += optionBounds.top - minimum;
    else if (optionBounds.bottom > bounds.bottom)
      popup.scrollTop += optionBounds.bottom - bounds.bottom;
  }, [open, active, query]);

  function close() {
    menu.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function choose(index: number) {
    if (disabled) return;
    const option = visible[index];
    if (!option) return;
    close();
    if (option.value !== value) onChange(option.value);
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement | HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (
      event.target === search.current &&
      ["Home", "End", " "].includes(event.key)
    )
      return;
    switch (event.key) {
      case "ArrowUp":
      case "ArrowDown":
        setActive((index) =>
          Math.min(
            Math.max(0, visible.length - 1),
            Math.max(0, index + (event.key === "ArrowUp" ? -1 : 1)),
          ),
        );
        break;
      case "Home":
        setActive(0);
        break;
      case "End":
        setActive(Math.max(0, visible.length - 1));
        break;
      case "Enter":
      case " ":
        choose(active);
        break;
      case "Escape":
        close();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div
      className={
        compact ? "custom-select custom-select--compact" : "custom-select"
      }
    >
      <button
        ref={trigger}
        id={id}
        className="custom-select-trigger"
        type="button"
        disabled={disabled || !options.length}
        aria-label={
          options[selected] ? `${label}：${options[selected].label}` : label
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        popoverTarget={menuId}
        onKeyDown={(event) => {
          if (open) return;
          if (event.key === "Home") initialIndex.current = 0;
          else if (event.key === "End")
            initialIndex.current = options.length - 1;
          else if (event.key === "ArrowUp" || event.key === "ArrowDown")
            initialIndex.current =
              selected >= 0
                ? selected
                : event.key === "ArrowUp"
                  ? options.length - 1
                  : 0;
          else return;
          event.preventDefault();
          event.currentTarget.click();
        }}
      >
        <span>{options[selected]?.label ?? "请选择"}</span>
        <span className="custom-select-chevron" aria-hidden="true" />
      </button>
      <div
        id={menuId}
        ref={menu}
        className="custom-select-menu"
        popover="auto"
        onToggle={(event) => {
          const shown = event.currentTarget.matches(":popover-open");
          if (shown) {
            setQuery("");
            setActive(initialIndex.current ?? Math.max(0, selected));
          }
          initialIndex.current = null;
          setOpen(shown);
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (
            next instanceof HTMLElement &&
            !event.currentTarget.contains(next) &&
            event.currentTarget.matches(":popover-open")
          ) {
            event.currentTarget.hidePopover();
          }
        }}
        onKeyDown={handleKeys}
      >
        {searchable ? (
          <div className="custom-select-search">
            <input
              ref={search}
              type="search"
              role="combobox"
              aria-label={`搜索${label}`}
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-activedescendant={activeId}
              placeholder="搜索模型"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
            />
          </div>
        ) : null}
        <div
          ref={listbox}
          id={listboxId}
          className="custom-select-listbox"
          role="listbox"
          aria-label={label}
          aria-activedescendant={searchable ? undefined : activeId}
          tabIndex={searchable ? undefined : -1}
        >
          {visible.map((option, index) => (
            <div
              id={`${menuId}-${index}`}
              key={option.value}
              className="custom-select-option"
              role="option"
              aria-selected={option.value === value}
              data-active={open && index === active ? "" : undefined}
              onClick={() => choose(index)}
            >
              <span className="custom-select-option-label" title={option.label}>
                {option.label}
              </span>
              {option.tag ? (
                <span className="custom-select-option-tag">{option.tag}</span>
              ) : null}
              {option.value === value ? <Icon name="check" /> : null}
            </div>
          ))}
        </div>
        {!visible.length ? (
          <div className="custom-select-empty" role="status">
            没有匹配的选项
          </div>
        ) : null}
      </div>
    </div>
  );
}

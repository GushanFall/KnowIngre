import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  calendarDays,
  formatPickerValue,
  movePickerDay,
  movePickerMonth,
  pickerWeekday,
} from "../lib/date-picker";
import { localDate, localDateTime } from "../lib/utils";
import { Icon } from "./Icon";
import { Select } from "./Select";
import { usePositionedPopover } from "./usePositionedPopover";

type PickerProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

const numbers = (size: number) =>
  Array.from({ length: size }, (_, index) => {
    const value = String(index).padStart(2, "0");
    return { value, label: value };
  });
const hours = numbers(24);
const minutes = numbers(60);
const weekdays = ["一", "二", "三", "四", "五", "六", "日"];

export function DatePicker(props: PickerProps) {
  return <CalendarPicker {...props} />;
}

export function DateTimePicker(props: PickerProps) {
  return <CalendarPicker {...props} withTime />;
}

function CalendarPicker({
  id,
  value,
  onChange,
  disabled,
  withTime = false,
}: PickerProps & { withTime?: boolean }) {
  const panelId = useId();
  const titleId = useId();
  const valueId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => value.slice(0, 10) || localDate());
  const today = localDate();
  const selected = value.slice(0, 10);
  const time = value.slice(11) || localDateTime().slice(11);
  const month = cursor.slice(0, 7);
  const displayValue = formatPickerValue(value);
  const previousMonth = movePickerMonth(cursor, -1);
  const nextMonth = movePickerMonth(cursor, 1);

  usePositionedPopover(open, trigger, panel);

  useLayoutEffect(() => {
    if (open && focusDay.current) {
      focusDay.current = false;
      panel.current
        ?.querySelector<HTMLButtonElement>("[data-picker-day][tabindex='0']")
        ?.focus({ preventScroll: true });
    }
  }, [open, cursor]);

  function close() {
    panel.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function selectDay(day: string) {
    setCursor(day);
    onChange(withTime ? `${day}T${time}` : day);
    if (!withTime) close();
  }

  function onCalendarKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (
      !(event.target instanceof HTMLElement) ||
      !event.target.hasAttribute("data-picker-day")
    )
      return;
    const moves: Record<string, () => string> = {
      ArrowLeft: () => movePickerDay(cursor, -1),
      ArrowRight: () => movePickerDay(cursor, 1),
      ArrowUp: () => movePickerDay(cursor, -7),
      ArrowDown: () => movePickerDay(cursor, 7),
      Home: () => movePickerDay(cursor, -pickerWeekday(cursor)),
      End: () => movePickerDay(cursor, 6 - pickerWeekday(cursor)),
      PageUp: () => movePickerMonth(cursor, -1),
      PageDown: () => movePickerMonth(cursor, 1),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const next = move();
    if (next !== cursor) {
      focusDay.current = true;
      setCursor(next);
    }
  }

  return (
    <div className="date-picker">
      <button
        id={id}
        ref={trigger}
        type="button"
        className="date-picker-trigger"
        aria-haspopup="dialog"
        aria-controls={panelId}
        aria-describedby={valueId}
        popoverTarget={panelId}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (!panel.current?.matches(":popover-open")) {
            focusDay.current = true;
            setCursor(displayValue ? selected : today);
          }
        }}
      >
        <Icon name={withTime ? "clock" : "calendar"} />
        <span
          id={valueId}
          className={displayValue ? undefined : "date-picker-placeholder"}
        >
          {displayValue || (withTime ? "选择日期和时间" : "选择日期")}
        </span>
      </button>
      <div
        id={panelId}
        ref={panel}
        className="date-picker-popover"
        role="dialog"
        aria-labelledby={titleId}
        popover="auto"
        onToggle={(event) =>
          setOpen(event.currentTarget.matches(":popover-open"))
        }
        onKeyDown={onCalendarKey}
      >
        <div className="date-picker-header">
          <button
            type="button"
            className="date-picker-nav"
            aria-label="上个月"
            disabled={previousMonth === cursor}
            onClick={() => setCursor(previousMonth)}
          >
            <Icon name="chevronLeft" />
          </button>
          <strong id={titleId} aria-live="polite">
            {Number(month.slice(0, 4))}年{Number(month.slice(5))}月
          </strong>
          <button
            type="button"
            className="date-picker-nav"
            aria-label="下个月"
            disabled={nextMonth === cursor}
            onClick={() => setCursor(nextMonth)}
          >
            <Icon name="chevronRight" />
          </button>
        </div>
        <div className="date-picker-grid" role="group" aria-label="选择日期">
          {weekdays.map((day) => (
            <span key={day} aria-hidden="true">
              {day}
            </span>
          ))}
          {calendarDays(cursor).map((day, index) => (
            <button
              key={day.value || index}
              type="button"
              className="date-picker-day"
              data-picker-day=""
              data-outside={day.inMonth ? undefined : ""}
              disabled={!day.value}
              aria-label={formatPickerValue(day.value)}
              aria-current={day.value === today ? "date" : undefined}
              aria-pressed={!!day.value && day.value === selected}
              tabIndex={day.value === cursor ? 0 : -1}
              onFocus={() => {
                if (day.inMonth && day.value !== cursor) setCursor(day.value);
              }}
              onClick={() => selectDay(day.value)}
            >
              {day.value ? day.day : ""}
            </button>
          ))}
        </div>
        {withTime ? (
          <div className="date-picker-time">
            <Icon name="clock" />
            <div className="date-picker-time-field">
              <Select
                compact
                value={time.slice(0, 2)}
                label="小时"
                options={hours}
                onChange={(hour) =>
                  onChange(`${selected || cursor}T${hour}:${time.slice(3)}`)
                }
              />
              <span>时</span>
            </div>
            <div className="date-picker-time-field">
              <Select
                compact
                value={time.slice(3)}
                label="分钟"
                options={minutes}
                onChange={(minute) =>
                  onChange(
                    `${selected || cursor}T${time.slice(0, 2)}:${minute}`,
                  )
                }
              />
              <span>分</span>
            </div>
          </div>
        ) : null}
        <div className="date-picker-actions">
          {withTime ? (
            <button
              className="btn btn-sm"
              type="button"
              onClick={() => {
                onChange(localDateTime());
                close();
              }}
            >
              此刻
            </button>
          ) : null}
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => selectDay(localDate())}
          >
            今天
          </button>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => {
              onChange("");
              close();
            }}
          >
            清空
          </button>
          {withTime ? (
            <button
              className="btn btn-sm btn-primary"
              type="button"
              onClick={() => {
                if (!value) onChange(`${cursor}T${time}`);
                close();
              }}
            >
              完成
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

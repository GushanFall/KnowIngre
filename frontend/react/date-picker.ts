const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const dateTimePattern = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const pad = (value: number) => String(value).padStart(2, "0");

function utcDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function dateKey(date: Date) {
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function parseDate(value: string) {
  const match = datePattern.exec(value);
  if (!match || match[1] === "0000") return null;
  const date = utcDate(Number(match[1]), Number(match[2]), Number(match[3]));
  return dateKey(date) === value ? date : null;
}

export function formatPickerValue(value: string) {
  const dateTime = dateTimePattern.exec(value);
  const date = parseDate(dateTime?.[1] ?? value);
  if (!date) return "";
  const label = `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
  return dateTime ? `${label} ${dateTime[2]}:${dateTime[3]}` : label;
}

export function parsePickerDateTime(value: string) {
  const match = dateTimePattern.exec(value);
  const day = match && parseDate(match[1]);
  if (!match || !day) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const date = new Date(0);
  date.setFullYear(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  date.setHours(hour, minute, 0, 0);
  return date.getDate() === day.getUTCDate() &&
    date.getMonth() === day.getUTCMonth() &&
    date.getFullYear() === day.getUTCFullYear() &&
    date.getHours() === hour &&
    date.getMinutes() === minute
    ? date
    : null;
}

export function movePickerDay(value: string, delta: number) {
  const day = parseDate(value);
  if (!day) return value;
  day.setUTCDate(day.getUTCDate() + delta);
  return boundedDate(day, value);
}

export function movePickerMonth(value: string, delta: number) {
  const day = parseDate(value);
  if (!day) return value;
  const year = day.getUTCFullYear();
  const month = day.getUTCMonth() + 1 + delta;
  const last = utcDate(year, month + 1, 0).getUTCDate();
  return boundedDate(
    utcDate(year, month, Math.min(day.getUTCDate(), last)),
    value,
  );
}

function boundedDate(date: Date, fallback: string) {
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? dateKey(date) : fallback;
}

export function pickerWeekday(value: string) {
  const day = parseDate(value);
  return day ? (day.getUTCDay() + 6) % 7 : 0;
}

export function calendarDays(value: string) {
  const start = parseDate(value);
  if (!start) return [];
  start.setUTCDate(1);
  const month = start.getUTCMonth();
  const first = start.getUTCDate() - pickerWeekday(dateKey(start));
  return Array.from({ length: 42 }, (_, index) => {
    const date = utcDate(start.getUTCFullYear(), month + 1, first + index);
    return {
      value: boundedDate(date, ""),
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === month,
    };
  });
}

type PickerBounds = Pick<DOMRectReadOnly, "left" | "top" | "right" | "bottom">;

export function placePicker(
  anchor: PickerBounds,
  popup: { width: number; height: number },
  viewport: PickerBounds,
  allowSide = true,
) {
  const gap = 8;
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(value, max));
  const left = clamp(anchor.left, viewport.left, viewport.right - popup.width);
  const below = clamp(anchor.bottom + gap, viewport.top, viewport.bottom);
  const above = clamp(anchor.top - gap, viewport.top, viewport.bottom);
  const belowSpace = viewport.bottom - below;
  const aboveSpace = above - viewport.top;

  if (popup.height <= belowSpace)
    return { left, top: below, maxHeight: belowSpace };
  if (popup.height <= aboveSpace)
    return { left, top: above - popup.height, maxHeight: aboveSpace };

  const rightSide = anchor.right + gap;
  const leftSide = anchor.left - gap - popup.width;
  const side =
    rightSide + popup.width <= viewport.right
      ? Math.max(rightSide, viewport.left)
      : leftSide >= viewport.left
        ? Math.min(leftSide, viewport.right - popup.width)
        : null;
  if (allowSide && side !== null) {
    const maxHeight = viewport.bottom - viewport.top;
    const top = clamp(anchor.top, viewport.top, viewport.bottom - popup.height);
    return { left: side, top, maxHeight };
  }

  // Keep the trigger visible even if the panel needs to scroll internally.
  return belowSpace >= aboveSpace
    ? { left, top: below, maxHeight: belowSpace }
    : { left, top: viewport.top, maxHeight: aboveSpace };
}

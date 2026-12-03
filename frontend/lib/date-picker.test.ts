import { expect, test } from "bun:test";
import {
  calendarDays,
  formatPickerValue,
  movePickerDay,
  movePickerMonth,
  parsePickerDateTime,
  placePicker,
} from "./date-picker";

test("formats date and minute-precision local date-time values in Chinese", () => {
  expect(formatPickerValue("2026-12-01")).toBe("2026年12月1日");
  expect(formatPickerValue("2026-12-01T13:30")).toBe("2026年12月1日 13:30");
  expect(formatPickerValue("2026-02-29")).toBe("");
  expect(formatPickerValue("2026-12-01T24:00")).toBe("");
});

test("keeps the trigger clear when a picker fits below, flips up, or must scroll", () => {
  const viewport = { left: 12, right: 1268, top: 12, bottom: 788 };
  const trigger = { left: 320, right: 960, top: 366, bottom: 406 };
  expect(placePicker(trigger, { width: 344, height: 340 }, viewport)).toEqual({
    left: 320,
    top: 414,
    maxHeight: 374,
  });
  expect(
    placePicker(
      { ...trigger, top: 440, bottom: 480 },
      { width: 344, height: 340 },
      viewport,
    ),
  ).toEqual({ left: 320, top: 92, maxHeight: 420 });
  expect(placePicker(trigger, { width: 344, height: 415 }, viewport)).toEqual({
    left: 320,
    top: 414,
    maxHeight: 374,
  });
  expect(
    placePicker(
      { ...trigger, right: 650 },
      { width: 344, height: 415 },
      viewport,
    ),
  ).toEqual({ left: 658, top: 366, maxHeight: 776 });
});

test("keeps a select aligned with its trigger when the list must scroll", () => {
  const viewport = { left: 0, right: 390, top: 12, bottom: 376 };
  const trigger = { left: 24.5, right: 144, top: 170, bottom: 214 };
  const popup = { width: 119.5, height: 246 };
  expect(placePicker(trigger, popup, viewport, false)).toEqual({
    left: 24.5,
    top: 222,
    maxHeight: 154,
  });
  expect(
    placePicker(
      { ...trigger, left: 340, right: 459.5 },
      popup,
      viewport,
      false,
    ),
  ).toEqual({ left: 270.5, top: 222, maxHeight: 154 });
});

test("clamps a select that grows wider than its trigger near the right edge", () => {
  const viewport = { left: 0, right: 390, top: 12, bottom: 376 };
  const trigger = { left: 333, right: 389, top: 70, bottom: 114 };
  expect(
    placePicker(trigger, { width: 81.5, height: 88 }, viewport, false),
  ).toEqual({ left: 308.5, top: 122, maxHeight: 254 });
});

test("parses present, valid local date-times and rejects empty or impossible dates", () => {
  const date = parsePickerDateTime("2024-02-29T07:05");
  expect([
    date?.getFullYear(),
    date?.getMonth(),
    date?.getDate(),
    date?.getHours(),
    date?.getMinutes(),
  ]).toEqual([2024, 1, 29, 7, 5]);
  expect(parsePickerDateTime("2023-02-29T07:05")).toBeNull();
  expect(parsePickerDateTime("")).toBeNull();
});

test("builds six Monday-first weeks with neighboring months and leap days", () => {
  const days = calendarDays("2024-02-18");
  expect(days).toHaveLength(42);
  expect(days[0]).toMatchObject({ value: "2024-01-29", inMonth: false });
  expect(days.at(-1)).toMatchObject({ value: "2024-03-10", inMonth: false });
  expect(days.filter((day) => day.inMonth)).toHaveLength(29);
});

test("steps across months and years without overflowing the last valid day", () => {
  expect(movePickerDay("2026-12-31", 1)).toBe("2027-01-01");
  expect(movePickerMonth("2024-01-31", 1)).toBe("2024-02-29");
  expect(movePickerMonth("2026-03-31", -1)).toBe("2026-02-28");
  expect(movePickerMonth("0001-01-01", -1)).toBe("0001-01-01");
});

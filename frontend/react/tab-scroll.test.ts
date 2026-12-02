import { expect, test } from "bun:test";
import { tabSwitchScrollTop } from "./tab-scroll";

test("desktop always starts the new tab at the top", () => {
  expect(tabSwitchScrollTop(900, null)).toBe(0);
});

test("mobile preserves a fully or partially visible brand header", () => {
  expect(tabSwitchScrollTop(0, 108)).toBe(0);
  expect(tabSwitchScrollTop(-10, 108)).toBe(0);
  expect(tabSwitchScrollTop(46, 108)).toBe(46);
});

test("mobile resets deep scroll to the header collapse point", () => {
  expect(tabSwitchScrollTop(108, 108)).toBe(108);
  expect(tabSwitchScrollTop(900, 108)).toBe(108);
  expect(tabSwitchScrollTop(900, 108.5)).toBe(109);
});

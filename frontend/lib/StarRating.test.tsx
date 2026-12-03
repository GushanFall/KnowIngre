import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StarRating } from "../components/StarRating";

test("exposes the current rating as a pressed button and fills all preceding stars", () => {
  const html = renderToStaticMarkup(
    <StarRating value={3} onChange={() => {}} />,
  );
  expect(html).toContain('role="group" aria-label="菜谱评分，3 分，满分 5 分"');
  expect(html.match(/<button/g)).toHaveLength(5);
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="3 分，点击清除评分" aria-pressed="true"');
  expect(html.match(/data-filled="true"/g)).toHaveLength(3);
});

test("announces an unrated dish and exposes the disabled state on each star", () => {
  const html = renderToStaticMarkup(
    <StarRating value={0} disabled onChange={() => {}} />,
  );
  expect(html).toContain('aria-label="菜谱评分，未评分"');
  expect(html.match(/aria-disabled="true"/g)).toHaveLength(5);
  expect(html).not.toContain('data-filled="true"');
});

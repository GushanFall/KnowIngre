import { expect, test } from "bun:test";
import {
  conversationPayload,
  decodeRecipeReferences,
  readAIStream,
} from "./api";
import type { ChatTurn } from "../types";

function stream(...parts: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}
const delta = 'data: {"choices":[{"delta":{"content":"可以清蒸"}}]}\r\n\r\n';

test("SSE requires a terminal event before a partial answer can become completed", async () => {
  const progress: string[] = [];
  const signal = new AbortController().signal;
  await expect(
    readAIStream(stream(delta), signal, (text) => progress.push(text)),
  ).rejects.toThrow("意外中断");
  expect(progress).toEqual(["可以清蒸"]);
  expect(
    await readAIStream(stream(delta, "data: [DO", "NE]\n\n"), signal, () => {}),
  ).toBe("可以清蒸");
  await expect(
    readAIStream(stream("data: [DONE]\n\n"), signal, () => {}),
  ).rejects.toThrow("内容为空");
  await expect(
    readAIStream(
      stream(
        delta,
        'data: {"choices":[{"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
      ),
      signal,
      () => {},
    ),
  ).rejects.toThrow("未能完整生成");
});

test("chat context contains only complete question-and-answer pairs", () => {
  const turn = (
    id: string,
    status: ChatTurn["status"],
    answer: string,
  ): ChatTurn => ({ id, question: id, useInventory: true, status, answer });
  expect(
    conversationPayload([
      turn("成功提问", "completed", "完整回复"),
      turn("失败提问", "error", "残缺回复"),
      turn("中止提问", "aborted", "残缺回复"),
      turn("正在生成", "streaming", "残缺回复"),
      turn("空回复", "completed", " "),
    ]),
  ).toEqual([
    { role: "user", content: "成功提问" },
    { role: "assistant", content: "完整回复" },
  ]);
});

test("decodes recipe reference headers and ignores malformed entries", () => {
  expect(decodeRecipeReferences(null)).toEqual([]);
  expect(
    decodeRecipeReferences(
      [
        `%0`,
        encodeURIComponent("麻婆, 豆腐"),
        encodeURIComponent("可乐鸡翅"),
      ].join(","),
    ),
  ).toEqual(["麻婆, 豆腐", "可乐鸡翅"]);
});

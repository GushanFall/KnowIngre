import { describe, expect, test } from "bun:test";
import {
  aiModelOptions,
  aiProviders,
  matchAiProvider,
  modelForProvider,
} from "./ai-providers";

describe("AI provider presets", () => {
  test.each(aiProviders.filter(({ baseUrl }) => Boolean(baseUrl)))(
    "matches an exact normalized endpoint for $label",
    ({ baseUrl, value, models }) => {
      expect(matchAiProvider(` ${baseUrl}/// `).value).toBe(value);
      expect(models.length).toBeGreaterThan(0);
    },
  );

  test("keeps unfamiliar addresses and lookalike domains custom", () => {
    expect(matchAiProvider("https://API.OPENAI.COM:443/v1/").value).toBe(
      "openai",
    );
    for (const address of [
      "",
      "https://api.openai.com.example.com/v1",
      "https://api.openai.com/v2",
      "https://api.openai.com/v1?mirror=true",
    ]) {
      expect(matchAiProvider(address).value).toBe("custom");
    }
  });

  test("uses the next default for preset models and preserves manual models", () => {
    const [deepseek, openai] = aiProviders;
    expect(modelForProvider("deepseek-v4-flash", deepseek, openai)).toBe(
      openai.models[0],
    );
    expect(modelForProvider("private-model", deepseek, openai)).toBe(
      "private-model",
    );
  });
});

describe("AI model options", () => {
  const deepseek = aiProviders[0];
  const fetched = ["deepseek-flash", "deepseek-v4-pro"];

  test("only uses presets before a nonempty fetch", () => {
    const option = (value: string) => ({ value, label: value });
    expect(aiModelOptions(deepseek, [], "", "", true)).toEqual(
      deepseek.models.map(option),
    );
    expect(aiModelOptions(deepseek, fetched, "", "", true)).toEqual(
      fetched.map(option),
    );
  });

  test("tags a saved model already in the fetched list in place", () => {
    expect(
      aiModelOptions(
        deepseek,
        fetched,
        "deepseek-flash",
        "deepseek-flash",
        true,
      ),
    ).toEqual([
      { value: "deepseek-flash", label: "deepseek-flash", tag: "当前配置" },
      { value: "deepseek-v4-pro", label: "deepseek-v4-pro" },
    ]);
  });

  test("appends a saved model omitted by the provider only once", () => {
    expect(
      aiModelOptions(
        deepseek,
        fetched,
        "deepseek-v4-flash",
        "deepseek-v4-flash",
        true,
      ),
    ).toEqual([
      { value: "deepseek-flash", label: "deepseek-flash" },
      { value: "deepseek-v4-pro", label: "deepseek-v4-pro" },
      {
        value: "deepseek-v4-flash",
        label: "deepseek-v4-flash",
        tag: "当前配置",
      },
    ]);
  });

  test("appends a manual draft after the saved model and labels it custom", () => {
    expect(
      aiModelOptions(
        deepseek,
        fetched,
        "  local-model  ",
        "deepseek-v4-flash",
        true,
      ).slice(-2),
    ).toEqual([
      {
        value: "deepseek-v4-flash",
        label: "deepseek-v4-flash",
        tag: "当前配置",
      },
      { value: "local-model", label: "local-model", tag: "自定义" },
    ]);
  });

  test("ignores the old saved model after switching addresses", () => {
    const openai = aiProviders[1];
    const options = aiModelOptions(
      openai,
      ["gpt-5-mini"],
      "gpt-5-mini",
      "deepseek-v4-flash",
      false,
    );
    expect(options).toEqual([{ value: "gpt-5-mini", label: "gpt-5-mini" }]);
    expect(
      aiModelOptions(openai, ["gpt-5-mini"], "old-custom", "old-custom", false),
    ).toEqual([
      { value: "gpt-5-mini", label: "gpt-5-mini" },
      { value: "old-custom", label: "old-custom", tag: "自定义" },
    ]);
  });
});

import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRecipeMarkdown } from "./recipe-kb";
import {
  formatRecipeReferences,
  retrieveRecipesForDish,
  retrieveRecipesForQuestion,
} from "./recipe-rag";

test("loads exact titles, familiar aliases, and controlled title variants", () => {
  expect(retrieveRecipesForDish("可乐鸡翅")[0]).toMatchObject({
    name: "可乐鸡翅",
    category: "荤菜",
    difficulty: 3,
  });
  expect(retrieveRecipesForDish("西红柿炒鸡蛋").map((r) => r.name)).toEqual([
    "西红柿炒鸡蛋",
  ]);
  expect(retrieveRecipesForDish("番茄炒蛋").map((r) => r.name)).toEqual([
    "西红柿炒鸡蛋",
  ]);
  expect(retrieveRecipesForDish("鸡蛋炒番茄").map((r) => r.name)).toEqual([
    "西红柿炒鸡蛋",
  ]);
  expect(retrieveRecipesForDish("酸辣马铃薯丝")[0]?.name).toBe("酸辣土豆丝");
  expect(retrieveRecipesForDish("红烧肉").map((r) => r.name)).toHaveLength(2);
  expect(retrieveRecipesForDish("红烧肉", 1)).toHaveLength(1);
  expect(retrieveRecipesForDish("红烧肉", 0)).toEqual([]);
});

test.each([
  "可乐鸡脖",
  "太空可乐鸡翅",
  "紫苏可乐鸡翅",
  "西红柿炒鸭蛋",
  "巧克力炒盐",
  "红烧排骨",
])(
  "requires stronger evidence than shared ingredient tokens or bigrams in %s",
  (name) => expect(retrieveRecipesForDish(name)).toEqual([]),
);

test("answers specific technique and dish questions without matching generic chat", () => {
  for (const question of [
    "可乐鸡翅怎么做？",
    "请问怎么做可乐鸡翅？",
    "《可乐鸡翅》火候怎么掌握？",
  ])
    expect(retrieveRecipesForQuestion(question)[0]?.name).toBe("可乐鸡翅");
  expect(retrieveRecipesForQuestion("红烧排骨怎么炒糖色")[0]?.name).toBe(
    "简易版炒糖色",
  );
  for (const question of [
    "今晚吃啥",
    "冰箱里有啥",
    "推荐几道菜",
    "火候怎么掌握",
    "太空可乐鸡翅怎么做",
    "可乐鸡翅蛋糕怎么做",
  ])
    expect(retrieveRecipesForQuestion(question)).toEqual([]);
});

test("keeps both useful references under the requested and hard character budgets", () => {
  const matches = retrieveRecipesForDish("红烧肉");
  const short = formatRecipeReferences(matches, 240);
  expect(short.length).toBeLessThanOrEqual(240);
  expect(short).toContain(`《${matches[0].name}》`);
  expect(short).toContain(`《${matches[1].name}》`);
  const long = formatRecipeReferences(
    Array.from({ length: 4 }, () => matches).flat(),
    9000,
  );
  expect(long.length).toBeLessThanOrEqual(1100);
  expect(long).toContain("食材：");
  expect(long).toContain("做法：");
  expect(formatRecipeReferences(matches, 0)).toBe("");
  expect(formatRecipeReferences([])).toBe("");
});

test("parses measured ingredients and steps while stripping Markdown media and boilerplate", () => {
  const source = [
    "# 山胡椒拌青瓜的做法",
    "预估烹饪难度：★★",
    "## 必备原料和工具",
    "- 黄瓜",
    "- 工具：菜刀",
    "## 计算",
    "- 黄瓜 250g",
    "- 山胡椒油 4ml",
    "## 操作",
    "![预览](photo.png)",
    "1. 把黄瓜切成 **2cm*2cm** 大小的块。",
    "2. 拌入[山胡椒油](https://example.com)，在冰箱里放 5 分钟。",
    "## 附加内容",
    "如果您遵循本指南，请提出 Issue。",
    "可冷藏后再拌，口感更爽脆。",
  ].join("\n");
  expect(
    parseRecipeMarkdown(source, "vegetable_dish/山胡椒拌青瓜", "素菜"),
  ).toMatchObject({
    id: "vegetable_dish/山胡椒拌青瓜",
    name: "山胡椒拌青瓜",
    difficulty: 2,
    ingredients: ["黄瓜 250g", "山胡椒油 4ml"],
    steps: [
      "把黄瓜切成 2cm*2cm 大小的块。",
      "拌入山胡椒油，在冰箱里放 5 分钟。",
    ],
    tips: ["可冷藏后再拌，口感更爽脆。"],
  });
  expect(
    parseRecipeMarkdown("# 菜谱目录\n没有食材和步骤", "readme", "素菜"),
  ).toBeUndefined();
});

test("lazily loads alongside the bundle from a configured custom directory", () => {
  const directory = mkdtempSync(join(tmpdir(), "knowingre-rag-"));
  const previous = process.env.KNOWINGRE_CUSTOM_KB_DIR;
  const name = "家传紫苏栗子";
  try {
    writeFileSync(
      join(directory, "家传栗子.md"),
      `# ${name}的做法\n## 食材\n- 栗子 300 克\n- 紫苏 5 片\n## 做法\n1. 栗子上锅蒸熟，去壳再与紫苏拌匀。\n`,
    );
    process.env.KNOWINGRE_CUSTOM_KB_DIR = directory;
    expect(retrieveRecipesForDish(name)[0]?.id).toBe("custom/家传栗子");
    expect(
      retrieveRecipesForQuestion(`${name}怎么做`)[0]?.ingredients,
    ).toContain("紫苏 5 片");
    expect(retrieveRecipesForDish("可乐鸡翅")[0]?.name).toBe("可乐鸡翅");
    delete process.env.KNOWINGRE_CUSTOM_KB_DIR;
    expect(retrieveRecipesForDish(name)).toEqual([]);
  } finally {
    if (previous === undefined) delete process.env.KNOWINGRE_CUSTOM_KB_DIR;
    else process.env.KNOWINGRE_CUSTOM_KB_DIR = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});

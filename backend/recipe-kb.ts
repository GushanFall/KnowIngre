import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface KnowledgeRecipe {
  id: string;
  name: string;
  category: string;
  difficulty?: number;
  ingredients: string[];
  steps: string[];
  tips: string[];
}

const categories = new Map(
  Object.entries({
    aquatic: "水产",
    breakfast: "早餐",
    condiment: "调料",
    dessert: "甜品",
    drink: "饮品",
    meat_dish: "荤菜",
    "semi-finished": "半成品",
    soup: "汤羹",
    staple: "主食",
    vegetable_dish: "素菜",
  }),
);

function clean(line: string) {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)|!\[[^\]]*\]\[[^\]]*\]/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)|\[([^\]]+)\]\[[^\]]*\]/g, "$1$2")
    .replace(/<[^>]*>|\bhttps?:\/\/\S+/gi, "")
    .replace(/^\s*(?:>\s*)?(?:[-*+]\s+|\d+[.)、]\s*|>\s*)/, "")
    .replace(/`/g, "")
    .replace(/\*\*(?=\S)([^\n]*?\S)\*\*/g, "$1")
    .replace(/(?<![\p{L}\p{N}])\*(\S(?:[^*]*?\S)?)\*(?![\p{L}\p{N}])/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function shortLines(lines: string[], count: number, width: number) {
  return [...new Set(lines)]
    .slice(0, count)
    .map((line) =>
      line.length > width ? `${line.slice(0, width - 1)}…` : line,
    );
}

export function parseRecipeMarkdown(
  markdown: string,
  id: string,
  category: string,
): KnowledgeRecipe | undefined {
  const lines = markdown
    .replace(/<!--[^]*?-->|^\s*```[^\n]*\n[^]*?^\s*```[^\n]*/gm, "")
    .split(/\r?\n/);
  let section = "";
  let name = "";
  let difficulty: number | undefined;
  let serving = "";
  const ingredients: string[] = [];
  const amounts: string[] = [];
  const steps: string[] = [];
  const tips: string[] = [];
  for (const line of lines) {
    const heading = /^\s*(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      if (heading[1] === "#") {
        if (!name)
          name = clean(heading[2]).replace(
            /(?:的(?:家常)?做法|制作方法|制作教程)\s*$/,
            "",
          );
      } else if (heading[1] === "##") {
        const title = clean(heading[2]);
        if (/原料|食材|用料|配料|材料/.test(title)) section = "ingredients";
        else if (/计算|用量|份量/.test(title)) section = "amounts";
        else if (/操作|步骤|做法|制作/.test(title)) section = "steps";
        else if (/附加|提示|技巧|要点|注意|备注/.test(title)) section = "tips";
        else section = "";
      } else if (/^###\s+(?:参考|成品|图片|流程图)/.test(line)) {
        section = section === "steps" ? "skip-steps" : "skip";
      } else if (section === "skip-steps") {
        section = "steps";
      }
      continue;
    }
    const text = clean(line);
    if (!text || !/[\p{Script=Han}a-z]/iu.test(text)) continue;
    if (!section) {
      const value = /^(?:预估烹饪)?难度[：:]\s*(★{1,5}|[1-5](?!\d))/.exec(
        text,
      )?.[1];
      if (value)
        difficulty = value.startsWith("★") ? value.length : Number(value);
      continue;
    }
    if (
      /Issue|Pull Request|^如果您遵循|^注[：:]|^工具[：:]|^参考资料|^\[[^\]]+\]:|^成品[图如下：:]|^预估卡路里/i.test(
        text,
      )
    )
      continue;

    if (section === "ingredients" || section === "amounts") {
      const row = text.startsWith("|")
        ? text
            .split("|")
            .map((cell) => cell.trim())
            .filter(Boolean)
            .join(" ")
        : text;
      if (
        section === "amounts" &&
        !serving &&
        /一份(?:正好|约|可)|按(?:照)?\s*\d+\s*(?:人|盘|份)|每份[：:]?$/.test(
          row,
        )
      ) {
        serving = row
          .replace(/^[^。]*。(?=一份)/, "")
          .split("。")[0]
          .slice(0, 50);
      }
      if (
        !row ||
        /^(?:食材|原料|材料)\s+(?:用量|数量)|^(?:每次制作|每份|每人|按照|一份|总量)[：:，。\s]?|^如果只有/.test(
          row,
        )
      )
        continue;
      if (section === "amounts") {
        if (
          /^\s*(?:[-*+]|\d+[.)、])\s|^\s*\|/.test(line) ||
          /(?:\d\s*(?:克|毫升|个|只|根|片|勺|斤|g\b|kg\b|ml\b)|适量|少许)/i.test(
            row,
          )
        )
          amounts.push(row);
      } else if (/^(?:主料|辅料|调料|配料)[：:]/.test(row)) {
        ingredients.push(
          ...row
            .replace(/^[^：:]+[：:]\s*/, "")
            .split(/[、，,]/)
            .map((item) => item.trim())
            .filter(Boolean),
        );
      } else {
        ingredients.push(row);
      }
    } else if (section === "steps") {
      if (text.length >= 4) steps.push(text);
    } else if (section === "tips" && text.length >= 5) {
      tips.push(text);
    }
  }

  const measured = amounts.filter((line) => /\d|适量|少许|没过/.test(line));
  const items = measured.length
    ? [
        ...measured,
        ...amounts.filter(
          (line) => !measured.includes(line) && !ingredients.includes(line),
        ),
      ]
    : [...ingredients, ...amounts];
  if (
    name.length < 2 ||
    name.length > 80 ||
    !items.length ||
    steps.join("").length < 12
  )
    return;
  return {
    id,
    name,
    category,
    ...(difficulty ? { difficulty } : {}),
    ingredients: shortLines(serving ? [serving, ...items] : items, 24, 100),
    steps: shortLines(steps, 22, 155),
    tips: shortLines(tips, 5, 110),
  };
}

export function loadRecipeMarkdownDirectory(
  root: string,
  custom = false,
): KnowledgeRecipe[] {
  const recipes: KnowledgeRecipe[] = [];
  function visit(dir: string, segments: string[]) {
    const entries = readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name.startsWith(".") || /^template$/i.test(entry.name))
        continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (custom || segments.length || categories.has(entry.name))
          visit(path, [...segments, entry.name]);
      } else if (
        entry.isFile() &&
        /\.md$/i.test(entry.name) &&
        !/^(readme|license)\.md$/i.test(entry.name)
      ) {
        const category = categories.get(segments[0]) ?? (custom ? "家常" : "");
        if (!category) continue;
        const id = [
          ...(custom ? ["custom"] : []),
          ...segments,
          entry.name.slice(0, -3),
        ]
          .join("/")
          .normalize("NFC");
        const recipe = parseRecipeMarkdown(
          readFileSync(path, "utf8"),
          id,
          category,
        );
        if (recipe) recipes.push(recipe);
      }
    }
  }
  visit(root, []);
  return recipes;
}

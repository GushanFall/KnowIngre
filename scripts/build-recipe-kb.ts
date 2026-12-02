import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadRecipeMarkdownDirectory } from "../backend/recipe-kb";

const source = resolve(process.argv[2] ?? "/tmp/howtocook-src");
const root = existsSync(join(source, "dishes"))
  ? join(source, "dishes")
  : source;
const recipes = loadRecipeMarkdownDirectory(root);
if (!recipes.length) throw new Error(`在 ${root} 找不到有效的 HowToCook 菜谱`);

const directory = new URL("../backend/data/", import.meta.url);
mkdirSync(directory, { recursive: true });
const json = JSON.stringify(recipes) + "\n";
writeFileSync(new URL("recipe-kb.json", directory), json);
console.log(
  `写入 ${recipes.length} 份菜谱，共 ${(Buffer.byteLength(json) / 1024).toFixed(1)} KiB`,
);

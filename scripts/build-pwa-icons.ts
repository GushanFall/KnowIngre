import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const brand = readFileSync(
  new URL("../assets/brand-icon.svg", import.meta.url),
  "utf8",
);
const mark = brand.match(/<g\b[^]*?<\/g>/)?.[0];
if (!mark) throw new Error("brand-icon.svg 中没有找到品牌标识");

const rsvg = Bun.which("rsvg-convert");
const sips = Bun.which("sips");
if (!rsvg && !sips)
  throw new Error("生成 PNG 需安装 rsvg-convert，或使用 macOS 自带的 sips");

const output = fileURLToPath(new URL("../public/icons/", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "knowingre-icons-"));
try {
  mkdirSync(output, { recursive: true });
  const input = join(scratch, "brand.svg");
  for (const [name, size, scale] of [
    ["icon-192.png", 192, 0.88],
    ["icon-512.png", 512, 0.88],
    ["icon-maskable-512.png", 512, 0.72],
    ["apple-touch-icon.png", 180, 0.85],
  ] as const) {
    writeFileSync(
      input,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}">
  <rect width="128" height="128" fill="#f7f8f5"/>
  <g transform="translate(64 64) scale(${scale}) translate(-64 -64)">${mark}</g>
</svg>`,
    );
    const path = join(output, name);
    const result = Bun.spawnSync(
      rsvg
        ? [rsvg, "--output", path, input]
        : [sips!, "-s", "format", "png", input, "--out", path],
    );
    if (!result.success)
      throw new Error(new TextDecoder().decode(result.stderr));
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

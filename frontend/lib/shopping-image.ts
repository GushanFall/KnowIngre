import brandIconUrl from "../../assets/brand-icon.svg";
import { downloadBlob } from "./download";
import { shoppingExport, type ShoppingItem } from "./shopping";
import type { Recipe } from "../types";

const ink = "#203c30";
const softInk = "#4c6356";
const mutedInk = "#607265";
const bodyFont = '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const displayFont = '"Songti SC", "Noto Serif SC", Georgia, serif';

const icons = {
  main: "M3 10h18l-2 9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM7 10l4-7m6 7-4-7M9 14v3m6-3v3",
  seasonings: "M4 20c1-5 4-8 8-11m-7 7C3 9 8 4 20 4c0 9-5 14-13 12",
  prepared: "m5 12 4 4L19 6",
};
const sectionColors = {
  main: { background: "#f7eee0", tint: "#efdec4", ink: "#79521f" },
  seasonings: { background: "#edf2e5", tint: "#e0e8d4", ink: "#4f653d" },
  prepared: { background: "#e9f2ec", tint: "#dcebe1", ink: "#35634b" },
};

export async function shoppingImage(items: ShoppingItem[], recipes: Recipe[]) {
  if (!items.length) throw new Error("清单为空");
  const { menu, date, sections } = shoppingExport(items, recipes);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持图片导出");
  const brandIcon = new Image(128, 128);
  brandIcon.src = brandIconUrl;
  try {
    await brandIcon.decode();
  } catch {
    throw new Error("网站图标加载失败，请重试");
  }

  const width = 540;
  const gutter = 34;
  const right = width - gutter;
  const contentWidth = right - gutter;
  const paper = "#fcfcf6";

  function layout(context: CanvasRenderingContext2D, paint: boolean) {
    function box(
      x: number,
      y: number,
      w: number,
      h: number,
      radius: number,
      fill: string,
    ) {
      if (!paint) return;
      context.beginPath();
      context.roundRect(x, y, w, h, radius);
      context.fillStyle = fill;
      context.fill();
    }

    function icon(
      kind: keyof typeof icons,
      x: number,
      y: number,
      size: number,
      color: string,
    ) {
      if (!paint) return;
      context.save();
      context.translate(x, y);
      context.scale(size / 24, size / 24);
      context.strokeStyle = color;
      context.lineWidth = 1.65;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.stroke(new Path2D(icons[kind]));
      context.restore();
    }

    function wrap(value: string, maxWidth: number) {
      const lines: string[] = [];
      let line = "";
      for (const char of value.replace(/\s+/g, " ").trim()) {
        if (line && context.measureText(line + char).width > maxWidth) {
          lines.push(line.trimEnd());
          line = "";
        }
        if (line || char !== " ") line += char;
      }
      if (line) lines.push(line);
      return lines;
    }

    function text(
      value: string | string[],
      x: number,
      y: number,
      maxWidth: number,
      size: number,
      color: string,
      weight = 400,
      family = bodyFont,
    ) {
      context.font = `${weight} ${size}px ${family}`;
      context.fillStyle = color;
      context.textBaseline = "alphabetic";
      const lineHeight = Math.ceil(size * 1.55);
      for (const line of typeof value === "string"
        ? wrap(value, maxWidth)
        : value) {
        if (paint) context.fillText(line, x, y + size);
        y += lineHeight;
      }
      return y;
    }

    const header = 33;
    box(gutter, header, 50, 50, 15, "#e5eee2");
    if (paint) context.drawImage(brandIcon, gutter + 3, header + 3, 44, 44);
    text(
      "备料清单",
      gutter + 64,
      header - 3,
      contentWidth - 64,
      29,
      ink,
      700,
      displayFont,
    );
    text(
      `知食分子 · ${date}`,
      gutter + 65,
      header + 34,
      contentWidth - 65,
      13,
      mutedInk,
    );

    let y = 104;
    if (menu) {
      context.font = `400 16px ${bodyFont}`;
      const lines = wrap(menu, contentWidth - 28);
      box(gutter, y, contentWidth, 42 + lines.length * 25, 9, "#eff3eb");
      text(
        "今日菜单",
        gutter + 14,
        y + 9,
        contentWidth - 28,
        12,
        mutedInk,
        600,
      );
      y = text(lines, gutter + 14, y + 31, contentWidth - 28, 16, softInk) + 27;
    }

    for (const { kind, label, rows } of sections) {
      const tone = sectionColors[kind];
      box(gutter, y, contentWidth, 42, 9, tone.background);
      box(gutter + 9, y + 8, 26, 26, 8, tone.tint);
      icon(kind, gutter + 14, y + 13, 16, tone.ink);
      text(label, gutter + 44, y + 9, contentWidth - 120, 16, tone.ink, 650);
      const count = `${rows.length} 项`;
      context.font = `500 13px ${bodyFont}`;
      const countWidth = Math.ceil(context.measureText(count).width);
      text(
        count,
        right - 12 - countWidth,
        y + 11,
        countWidth,
        13,
        tone.ink,
        500,
      );
      y += 50;

      rows.forEach((row, index) => {
        const badgeTone = ["missing", "short"].includes(row.status)
          ? sectionColors.main
          : ["ready", "pantry"].includes(row.status)
            ? sectionColors.prepared
            : { tint: "#e9edf1", ink: "#4e617a" };
        const badgeWidth = 72;
        const badgeX = right - badgeWidth - 10;
        box(badgeX, y + 4, badgeWidth, 25, 12, badgeTone.tint);
        context.font = `600 12px ${bodyFont}`;
        const labelWidth = Math.ceil(context.measureText(row.label).width);
        text(
          row.label,
          badgeX + (badgeWidth - labelWidth) / 2,
          y + 7,
          labelWidth,
          12,
          badgeTone.ink,
          600,
        );

        y = text(
          row.name,
          gutter + 10,
          y + 2,
          badgeX - gutter - 22,
          18,
          ink,
          600,
        );
        y = text(row.amount, gutter + 10, y, contentWidth - 20, 14, mutedInk);
        if (row.detail)
          y = text(row.detail, gutter + 10, y, contentWidth - 20, 13, softInk);
        y += 9;
        if (paint && index < rows.length - 1) {
          context.save();
          context.strokeStyle = "#dfe6d9";
          context.setLineDash([3, 4]);
          context.beginPath();
          context.moveTo(gutter + 10, y);
          context.lineTo(right - 10, y);
          context.stroke();
          context.restore();
        }
        y += 7;
      });
      y += 8;
    }
    return y + 15;
  }

  const height = layout(ctx, false);
  // Bound pixel dimensions for long lists and high-density displays.
  const ratio = Math.min(devicePixelRatio || 1, 2, 8192 / height);
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  ctx.scale(ratio, ratio);
  ctx.fillStyle = "#e9eee5";
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.roundRect(12, 12, width - 24, height - 24, 18);
  ctx.fillStyle = paper;
  ctx.fill();
  layout(ctx, true);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("生成图片失败");
  downloadBlob(blob, `备料清单-${date}.png`);
}

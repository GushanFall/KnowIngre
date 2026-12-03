const preferredSize = 150 * 1024;
const maximumSize = 280 * 1024;
const qualities = [0.78, 0.68, 0.58, 0.48] as const;
type ImageMime = "image/webp" | "image/jpeg";

export function fitImageDimensions(
  width: number,
  height: number,
  maxEdge = 800,
) {
  if (
    ![width, height, maxEdge].every(
      (value) => Number.isFinite(value) && value >= 1,
    )
  ) {
    throw new Error("无法读取这张图片的尺寸");
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function encodeRecipeImage(
  encode: (mime: ImageMime, quality: number) => Promise<Blob | null>,
) {
  let best: Blob | undefined;
  for (const mime of ["image/webp", "image/jpeg"] as const) {
    for (const quality of qualities) {
      const blob = await encode(mime, quality);
      if (!blob || blob.type !== mime || !blob.size) break;
      if (blob.size <= preferredSize) return blob;
      if (!best || blob.size < best.size) best = blob;
    }
    if (best && best.size <= maximumSize) return best;
  }
  if (!best) throw new Error("浏览器无法编码这张图片，请换一张试试");
  throw new Error("图片压缩后仍超过 280 KB，请裁剪图片或换一张试试");
}

async function openImage(file: Blob) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Some browsers only decode certain local formats through HTMLImageElement.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("无法打开这张图片，请选择常见照片格式");
  }
}

export async function compressRecipeImage(file: File) {
  if (file.type === "image/svg+xml" || /\.svgz?$/i.test(file.name)) {
    throw new Error("请选择照片或位图，菜品图片不支持 SVG");
  }
  const image = await openImage(file);
  try {
    const { width, height } = fitImageDimensions(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器无法压缩图片");
    context.imageSmoothingQuality = "high";
    context.drawImage(image.source, 0, 0, width, height);
    let opaque = false;
    return await encodeRecipeImage((mime, quality) => {
      if (mime === "image/jpeg" && !opaque) {
        context.save();
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        context.restore();
        opaque = true;
      }
      return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
    });
  } finally {
    image.close();
  }
}

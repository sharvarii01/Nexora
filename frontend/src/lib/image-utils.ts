export interface CropRect {
  /** Normalized coordinates (0..1) relative to the rotated image */
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image preview."));
    img.src = src;
  });
}

/**
 * Rotates an image by multiples of 90°, crops to normalized cropRect,
 * resizes so the longest side is <= maxDim, and compresses to JPEG.
 */
export async function renderCroppedRotatedImage(
  src: string,
  rotationDeg: number,
  crop: CropRect = FULL_CROP,
  maxDim = 1600,
  quality = 0.82
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const img = await loadImage(src);
  const normRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normRot === 90 || normRot === 270;

  const rotW = swap ? img.naturalHeight : img.naturalWidth;
  const rotH = swap ? img.naturalWidth : img.naturalHeight;

  // Step 1: draw rotated image to offscreen canvas
  const rotCanvas = document.createElement("canvas");
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rctx = rotCanvas.getContext("2d");
  if (!rctx) throw new Error("Canvas context unavailable.");

  rctx.fillStyle = "#ffffff";
  rctx.fillRect(0, 0, rotW, rotH);
  rctx.translate(rotW / 2, rotH / 2);
  rctx.rotate((normRot * Math.PI) / 180);
  rctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  // Step 2: crop + scale to maxDim
  const sx = Math.max(0, Math.min(rotW - 1, Math.round(crop.x * rotW)));
  const sy = Math.max(0, Math.min(rotH - 1, Math.round(crop.y * rotH)));
  const sw = Math.max(1, Math.min(rotW - sx, Math.round(crop.w * rotW)));
  const sh = Math.max(1, Math.min(rotH - sy, Math.round(crop.h * rotH)));

  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext("2d");
  if (!octx) throw new Error("Canvas context unavailable.");

  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, outW, outH);
  octx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

  const dataUrl = outCanvas.toDataURL("image/jpeg", quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to compress image."))),
      "image/jpeg",
      quality
    );
  });

  return { blob, dataUrl, width: outW, height: outH };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

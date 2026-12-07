export const MAX_IMAGE_WIDTH = 1200;
export const WEBP_QUALITY = 0.82;
export const WEBP_SKIP_MAX_BYTES = 300 * 1024;

export interface OptimizeImageOptions {
  maxWidth?: number;
  quality?: number;
  skipWebpMaxBytes?: number;
}

export function isGifFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'image/gif' || /\.gif$/i.test(file.name);
}

export function isSvgFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

export function isWebpFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'image/webp' || /\.webp$/i.test(file.name);
}

export function replaceExtensionWithWebp(filename: string): string {
  const trimmed = filename.trim() || 'image';
  if (/\.[^/.]+$/.test(trimmed)) {
    return trimmed.replace(/\.[^/.]+$/, '.webp');
  }
  return `${trimmed}.webp`;
}

export function calculateTargetDimensions(
  width: number,
  height: number,
  maxWidth = MAX_IMAGE_WIDTH
): { width: number; height: number; resized: boolean } {
  if (width <= 0 || height <= 0) {
    return { width, height, resized: false };
  }
  if (width <= maxWidth) {
    return { width, height, resized: false };
  }
  return {
    width: maxWidth,
    height: Math.max(1, Math.round((height * maxWidth) / width)),
    resized: true,
  };
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('이미지를 불러올 수 없습니다.'));
    };

    img.src = objectUrl;
  });
}

function canvasToWebpBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
  });
}

/**
 * Optimizes an image File on the client using HTML5 Canvas:
 * - Skips GIF and SVG files untouched to preserve animation and vector fidelity.
 * - Skips WebP files that are already <= 1200px wide and <= 300KB.
 * - Resizes images wider than 1200px down to 1200px while preserving aspect ratio.
 * - Encodes output as image/webp (quality 0.82) with a .webp filename extension.
 */
export async function optimizeImageFile(
  file: File,
  options: OptimizeImageOptions = {}
): Promise<File> {
  const maxWidth = options.maxWidth ?? MAX_IMAGE_WIDTH;
  const quality = options.quality ?? WEBP_QUALITY;
  const skipWebpMaxBytes = options.skipWebpMaxBytes ?? WEBP_SKIP_MAX_BYTES;

  if (isGifFile(file) || isSvgFile(file)) {
    return file;
  }

  // Non-image files or environments without Canvas/DOM fall back cleanly
  if (
    (file.type && !file.type.startsWith('image/')) ||
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return file;
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageElement(file);
  } catch {
    return file;
  }

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return file;
  }

  const webpSource = isWebpFile(file);
  if (webpSource && naturalWidth <= maxWidth && file.size <= skipWebpMaxBytes) {
    return file;
  }

  const target = calculateTargetDimensions(naturalWidth, naturalHeight, maxWidth);
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return file;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, target.width, target.height);

  const webpBlob = await canvasToWebpBlob(canvas, quality);
  if (!webpBlob || webpBlob.type !== 'image/webp') {
    return file;
  }

  // If an already-WebP file wasn't resized and re-encoding didn't shrink it, keep original
  if (webpSource && !target.resized && webpBlob.size >= file.size) {
    return file;
  }

  return new File([webpBlob], replaceExtensionWithWebp(file.name), {
    type: 'image/webp',
    lastModified: Date.now(),
  });
}

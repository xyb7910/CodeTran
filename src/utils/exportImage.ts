import { toCanvas, toJpeg, toPng, toSvg } from 'html-to-image';

export type ExportFormat = 'png' | 'svg' | 'jpeg';
export type PaginationMode = 'single' | 'a4-pages';

export interface ExportOptions {
  format: ExportFormat;
  scale: 1 | 2 | 3 | 4;
  transparent: boolean;
  fileName: string;
  pagination: PaginationMode;
}

export function sanitizeExportFileName(raw: string | undefined, fallback = 'yanpb-codetransit'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/\.(png|jpe?g|svg|webp)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^-+|-+$/g, '')
    .trim();
  return cleaned || fallback;
}

function triggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function waitForPaintReady(): Promise<void> {
  try {
    if (document.fonts && 'ready' in document.fonts) {
      await document.fonts.ready;
    }
  } catch {
    // ignore font readiness errors
  }
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function getCaptureMetrics(node: HTMLElement): { width: number; height: number } {
  const rect = node.getBoundingClientRect();
  const width = Math.ceil(Math.max(node.scrollWidth, node.offsetWidth, rect.width));
  const height = Math.ceil(Math.max(node.scrollHeight, node.offsetHeight, rect.height));
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function exportNodeToImage(node: HTMLElement, options: ExportOptions): Promise<void> {
  await waitForPaintReady();
  const { width, height } = getCaptureMetrics(node);

  const baseOptions = {
    pixelRatio: options.scale,
    cacheBust: true,
    width,
    height,
    style: {
      margin: '0',
      transform: 'none',
      maxWidth: 'none',
      maxHeight: 'none',
    },
    backgroundColor:
      options.transparent && options.format !== 'jpeg'
        ? undefined
        : options.format === 'jpeg'
          ? '#0B0E14'
          : undefined,
    filter: (el: HTMLElement) => {
      if (el?.dataset?.exportIgnore === 'true') return false;
      return true;
    },
  };

  const safeBaseName = sanitizeExportFileName(options.fileName, 'yanpb-codetransit');

  if (options.format === 'svg') {
    const dataUrl = await toSvg(node, baseOptions);
    triggerDownload(dataUrl, `${safeBaseName}.svg`);
    return;
  }

  if (options.format === 'jpeg') {
    const dataUrl = await toJpeg(node, { ...baseOptions, quality: 0.95, backgroundColor: '#0F172A' });
    triggerDownload(dataUrl, `${safeBaseName}.jpg`);
    return;
  }

  // PNG (single or A4 paginated)
  const fullPngUrl = await toPng(node, baseOptions);

  if (options.pagination === 'single') {
    triggerDownload(fullPngUrl, `${safeBaseName}.png`);
    return;
  }

  // A4 Pagination slice (A4 ratio = 1 : 1.4142)
  const img = await loadImage(fullPngUrl);
  const pageWidth = img.width;
  const pageHeight = Math.round(pageWidth * 1.4142);

  if (img.height <= pageHeight) {
    triggerDownload(fullPngUrl, `${safeBaseName}-p1.png`);
    return;
  }

  const totalPages = Math.ceil(img.height / pageHeight);
  for (let p = 0; p < totalPages; p++) {
    const sy = p * pageHeight;
    const sliceH = Math.min(pageHeight, img.height - sy);
    const canvas = document.createElement('canvas');
    canvas.width = pageWidth;
    canvas.height = pageHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    if (!options.transparent) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, pageWidth, pageHeight);
    }
    ctx.drawImage(img, 0, sy, pageWidth, sliceH, 0, 0, pageWidth, sliceH);
    const pageUrl = canvas.toDataURL('image/png');
    triggerDownload(pageUrl, `${safeBaseName}-p${p + 1}.png`);
  }
}

export async function copyNodeImageToClipboard(
  node: HTMLElement,
  scale: 1 | 2 | 3 | 4 = 2
): Promise<boolean> {
  try {
    if (!navigator.clipboard || !('write' in navigator.clipboard)) {
      return false;
    }

    await waitForPaintReady();
    const { width, height } = getCaptureMetrics(node);

    const canvas = await toCanvas(node, {
      pixelRatio: scale,
      cacheBust: true,
      width,
      height,
      style: {
        margin: '0',
        transform: 'none',
        maxWidth: 'none',
        maxHeight: 'none',
      },
      filter: (el: HTMLElement) => el?.dataset?.exportIgnore !== 'true',
    });

    const blob = await new Promise<Blob>((resolve, reject) => {
      if (canvas.toBlob) {
        canvas.toBlob(
          (b) => {
            if (b && b.size > 0) {
              resolve(b);
            } else {
              try {
                resolve(dataUrlToBlob(canvas.toDataURL('image/png')));
              } catch (err) {
                reject(err);
              }
            }
          },
          'image/png',
          1
        );
      } else {
        try {
          resolve(dataUrlToBlob(canvas.toDataURL('image/png')));
        } catch (err) {
          reject(err);
        }
      }
    });

    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}


import { getFontEmbedCSS, toCanvas, toSvg } from 'html-to-image';

export type ExportFormat = 'png' | 'svg' | 'jpeg';
export type PaginationMode = 'single' | 'a4-pages';

export interface ExportOptions {
  format: ExportFormat;
  scale: 1 | 2 | 3 | 4;
  transparent: boolean;
  fileName: string;
  pagination: PaginationMode;
}

const fontCssPromiseCache = new Map<string, Promise<string>>();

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

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function waitForFastPaint(): Promise<void> {
  try {
    if (document.fonts && document.fonts.status !== 'loaded' && 'ready' in document.fonts) {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
      ]);
    }
  } catch {
    // ignore font readiness errors
  }
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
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

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  quality = 1
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob(
        (b) => {
          if (b && b.size > 0) {
            resolve(b);
            return;
          }
          try {
            resolve(dataUrlToBlob(canvas.toDataURL(mime, quality)));
          } catch (err) {
            reject(err);
          }
        },
        mime,
        quality
      );
      return;
    }
    try {
      resolve(dataUrlToBlob(canvas.toDataURL(mime, quality)));
    } catch (err) {
      reject(err);
    }
  });
}

function detectFontCacheKey(node: HTMLElement): string {
  const hasKatex = Boolean(node.querySelector('.katex'));
  const codeBlock = node.querySelector('pre, code') as HTMLElement | null;
  const codeFont = codeBlock ? getComputedStyle(codeBlock).fontFamily : '';
  const rootFont = getComputedStyle(node).fontFamily;
  return `${document.styleSheets.length}|${hasKatex ? 'k1' : 'k0'}|${rootFont.slice(0, 48)}|${codeFont.slice(0, 48)}`;
}

export async function getFastFontEmbedCss(node: HTMLElement): Promise<string> {
  const key = detectFontCacheKey(node);
  const existing = fontCssPromiseCache.get(key);
  if (existing) {
    return existing;
  }

  const work = Promise.race<string>([
    getFontEmbedCSS(node, {
      cacheBust: false,
      preferredFontFormat: 'woff2',
    }).catch(() => ''),
    new Promise<string>((resolve) => window.setTimeout(() => resolve(''), 1400)),
  ]).then((css) => {
    // Strip unused KaTeX font-faces when node has no formulas to keep SVG/foreignObject light
    if (css && !node.querySelector('.katex')) {
      return css.replace(/@font-face\s*\{[^}]*KaTeX_[^}]*\}/gi, '');
    }
    return css;
  });

  fontCssPromiseCache.set(key, work);
  // Evict cache entry if timeout resolved empty so a later retry can succeed
  void work.then((val) => {
    if (!val) {
      fontCssPromiseCache.delete(key);
    }
  });
  return work;
}

export function prewarmExportFontCache(node: HTMLElement | null): void {
  if (!node || typeof window === 'undefined') return;
  const run = () => {
    void getFastFontEmbedCss(node);
  };
  const win = window as Window & { requestIdleCallback?: (cb: () => void) => number };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run);
  } else {
    globalThis.setTimeout(run, 40);
  }
}

export async function exportNodeToImage(node: HTMLElement, options: ExportOptions): Promise<void> {
  await waitForFastPaint();
  const [{ width, height }, fontEmbedCSS] = await Promise.all([
    Promise.resolve(getCaptureMetrics(node)),
    getFastFontEmbedCss(node),
  ]);

  const baseOptions = {
    pixelRatio: options.scale,
    cacheBust: false,
    preferredFontFormat: 'woff2' as const,
    fontEmbedCSS: fontEmbedCSS || undefined,
    skipFonts: !fontEmbedCSS,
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
          ? '#0F172A'
          : undefined,
    filter: (el: HTMLElement) => el?.dataset?.exportIgnore !== 'true',
  };

  const safeBaseName = sanitizeExportFileName(options.fileName, 'yanpb-codetransit');

  if (options.format === 'svg') {
    const dataUrl = await toSvg(node, baseOptions);
    triggerDataUrlDownload(dataUrl, `${safeBaseName}.svg`);
    return;
  }

  const canvas = await toCanvas(node, baseOptions);

  if (options.format === 'jpeg') {
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
    triggerBlobDownload(blob, `${safeBaseName}.jpg`);
    return;
  }

  if (options.pagination === 'single') {
    const blob = await canvasToBlob(canvas, 'image/png', 1);
    triggerBlobDownload(blob, `${safeBaseName}.png`);
    return;
  }

  // A4 Pagination slice directly from rendered canvas (avoids PNG encode + Image decode roundtrip)
  const pageWidth = canvas.width;
  const pageHeight = Math.round(pageWidth * 1.4142);

  if (canvas.height <= pageHeight) {
    const blob = await canvasToBlob(canvas, 'image/png', 1);
    triggerBlobDownload(blob, `${safeBaseName}-p1.png`);
    return;
  }

  const totalPages = Math.ceil(canvas.height / pageHeight);
  for (let p = 0; p < totalPages; p++) {
    const sy = p * pageHeight;
    const sliceH = Math.min(pageHeight, canvas.height - sy);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = pageWidth;
    pageCanvas.height = pageHeight;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) continue;
    if (!options.transparent) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, pageWidth, pageHeight);
    }
    ctx.drawImage(canvas, 0, sy, pageWidth, sliceH, 0, 0, pageWidth, sliceH);
    const pageBlob = await canvasToBlob(pageCanvas, 'image/png', 1);
    triggerBlobDownload(pageBlob, `${safeBaseName}-p${p + 1}.png`);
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

    await waitForFastPaint();
    const [{ width, height }, fontEmbedCSS] = await Promise.all([
      Promise.resolve(getCaptureMetrics(node)),
      getFastFontEmbedCss(node),
    ]);

    const canvas = await toCanvas(node, {
      pixelRatio: scale,
      cacheBust: false,
      preferredFontFormat: 'woff2',
      fontEmbedCSS: fontEmbedCSS || undefined,
      skipFonts: !fontEmbedCSS,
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

    const blob = await canvasToBlob(canvas, 'image/png', 1);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

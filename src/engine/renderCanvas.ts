import type { RedactAnnotation, RedactStrength, RedactStyle, RenderOptions } from '../types';

function applyRedaction(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  style: RedactStyle,
  strength: RedactStrength
): void {
  const x = Math.round(rx);
  const y = Math.round(ry);
  const w = Math.round(rw);
  const h = Math.round(rh);
  if (w < 2 || h < 2) return;

  if (style === 'solid' || style === 'stamp') {
    ctx.save();
    ctx.fillStyle = '#111318';
    ctx.fillRect(x, y, w, h);

    if (style === 'stamp' && w >= 42 && h >= 18) {
      const fontSize = Math.max(9, Math.min(18, Math.round(h * 0.44)));
      ctx.fillStyle = '#e5484d';
      ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = w >= fontSize * 6 ? 'REDACTED' : '•••';
      ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    }
    ctx.restore();
    return;
  }

  if (style === 'noise') {
    const imgData = ctx.createImageData(w, h);
    const data = imgData.data;
    let seed = ((x * 73856093) ^ (y * 19349663) ^ (w * 83492791)) >>> 0;
    const step = strength === 'light' ? 2 : strength === 'medium' ? 4 : 6;

    for (let py = 0; py < h; py += step) {
      for (let px = 0; px < w; px += step) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const lum = 22 + (seed % 185);
        for (let dy = 0; dy < step && py + dy < h; dy += 1) {
          for (let dx = 0; dx < step && px + dx < w; dx += 1) {
            const idx = ((py + dy) * w + (px + dx)) * 4;
            data[idx] = lum;
            data[idx + 1] = lum;
            data[idx + 2] = lum + 4;
            data[idx + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(imgData, x, y);
    return;
  }

  if (style === 'pixelate') {
    const factor = strength === 'light' ? 0.14 : strength === 'medium' ? 0.24 : 0.36;
    const minBlock = strength === 'light' ? 6 : strength === 'medium' ? 10 : 16;
    const blockSize = Math.max(minBlock, Math.round(Math.min(w, h) * factor));
    const tinyW = Math.max(2, Math.round(w / blockSize));
    const tinyH = Math.max(2, Math.round(h / blockSize));

    const tiny = document.createElement('canvas');
    tiny.width = tinyW;
    tiny.height = tinyH;
    const tCtx = tiny.getContext('2d');
    if (tCtx) {
      tCtx.imageSmoothingEnabled = true;
      tCtx.drawImage(source, x, y, w, h, 0, 0, tinyW, tinyH);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tiny, 0, 0, tinyW, tinyH, x, y, w, h);
      ctx.restore();
      return;
    }
  }

  // Blur style (padded clip so edges never leak sharp pixels)
  const blurPx = strength === 'light' ? 8 : strength === 'medium' ? 16 : 28;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.filter = `blur(${blurPx}px)`;
  const pad = blurPx + 8;
  const sx = Math.max(0, x - pad);
  const sy = Math.max(0, y - pad);
  const sw = Math.min(source.width - sx, w + pad * 2);
  const sh = Math.min(source.height - sy, h + pad * 2);
  ctx.drawImage(source, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(17, 19, 24, 0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export function renderRedactedScreenshot(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  redacts: RedactAnnotation[],
  options: RenderOptions = {}
): { width: number; height: number } {
  const imgW = image.naturalWidth || image.width || 1280;
  const imgH = image.naturalHeight || image.height || 760;

  canvas.width = imgW;
  canvas.height = imgH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: imgW, height: imgH };

  const baseCopy = document.createElement('canvas');
  baseCopy.width = imgW;
  baseCopy.height = imgH;
  const baseCtx = baseCopy.getContext('2d');
  if (baseCtx) {
    baseCtx.drawImage(image, 0, 0, imgW, imgH);
  }

  ctx.clearRect(0, 0, imgW, imgH);
  ctx.drawImage(image, 0, 0, imgW, imgH);

  if (options.peekOriginal) {
    return { width: imgW, height: imgH };
  }

  for (const r of redacts) {
    applyRedaction(
      ctx,
      baseCopy,
      r.x * imgW,
      r.y * imgH,
      r.width * imgW,
      r.height * imgH,
      r.style,
      r.strength
    );
  }

  if (options.draftRedact) {
    const d = options.draftRedact;
    applyRedaction(
      ctx,
      baseCopy,
      d.x * imgW,
      d.y * imgH,
      d.width * imgW,
      d.height * imgH,
      d.style,
      d.strength
    );
  }

  if (!options.forExport) {
    for (const r of redacts) {
      if (options.selectedId === r.id) {
        const rx = r.x * imgW;
        const ry = r.y * imgH;
        const rw = r.width * imgW;
        const rh = r.height * imgH;

        ctx.save();
        ctx.strokeStyle = '#2e6be6';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(rx - 2, ry - 2, rw + 4, rh + 4);

        // Four crisp corner resize handles
        ctx.setLineDash([]);
        const handleSize = 9;
        const half = handleSize / 2;
        const corners = [
          [rx, ry],
          [rx + rw, ry],
          [rx, ry + rh],
          [rx + rw, ry + rh],
        ];
        for (const [cx, cy] of corners) {
          ctx.fillStyle = '#f6f8fc';
          ctx.fillRect(cx - half, cy - half, handleSize, handleSize);
          ctx.strokeStyle = '#2e6be6';
          ctx.lineWidth = 2;
          ctx.strokeRect(cx - half, cy - half, handleSize, handleSize);
        }
        ctx.restore();
      }
    }
  }

  return { width: imgW, height: imgH };
}

export async function exportCleanPngBlob(
  image: HTMLImageElement,
  redacts: RedactAnnotation[]
): Promise<Blob> {
  const offscreen = document.createElement('canvas');
  renderRedactedScreenshot(offscreen, image, redacts, { forExport: true });
  return await new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode clean PNG blob.'));
      },
      'image/png',
      1
    );
  });
}

export async function copyPngBlobToClipboard(blobPromise: Promise<Blob>): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Clipboard image copy is not supported in this browser.');
  }
  const item = new ClipboardItem({
    'image/png': blobPromise,
  });
  await navigator.clipboard.write([item]);
}

export function downloadBlob(blob: Blob, filename = 'nishan-redacted.png'): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

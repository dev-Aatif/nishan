import type { RedactAnnotation, RedactStrength, RedactStyle, ResizeHandle } from '../types';

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function createRedact(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  style: RedactStyle,
  strength: RedactStrength = 'medium'
): RedactAnnotation | null {
  const cx1 = clamp01(x1);
  const cy1 = clamp01(y1);
  const cx2 = clamp01(x2);
  const cy2 = clamp01(y2);

  const minX = Math.min(cx1, cx2);
  const minY = Math.min(cy1, cy2);
  const width = Math.abs(cx2 - cx1);
  const height = Math.abs(cy2 - cy1);

  if (width < 0.008 || height < 0.008) {
    return null;
  }

  return {
    id,
    x: minX,
    y: minY,
    width,
    height,
    style,
    strength,
  };
}

export function hitTestRedact(
  redacts: RedactAnnotation[],
  x: number,
  y: number
): string | null {
  for (let i = redacts.length - 1; i >= 0; i -= 1) {
    const r = redacts[i];
    if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
      return r.id;
    }
  }
  return null;
}

export function moveRedact(ann: RedactAnnotation, dx: number, dy: number): RedactAnnotation {
  return {
    ...ann,
    x: Math.max(0, Math.min(1 - ann.width, ann.x + dx)),
    y: Math.max(0, Math.min(1 - ann.height, ann.y + dy)),
  };
}

const MIN_REDACT_SIZE = 0.015;

export function hitTestResizeHandle(
  ann: RedactAnnotation,
  x: number,
  y: number,
  imageAspect = 1.6
): ResizeHandle | null {
  const safeAspect = Number.isFinite(imageAspect) && imageAspect > 0 ? imageAspect : 1.6;
  const hitRadius = 0.022;
  const corners: Array<{ handle: ResizeHandle; cx: number; cy: number }> = [
    { handle: 'nw', cx: ann.x, cy: ann.y },
    { handle: 'ne', cx: ann.x + ann.width, cy: ann.y },
    { handle: 'sw', cx: ann.x, cy: ann.y + ann.height },
    { handle: 'se', cx: ann.x + ann.width, cy: ann.y + ann.height },
  ];

  let best: ResizeHandle | null = null;
  let bestDist = Infinity;

  for (const corner of corners) {
    const dx = x - corner.cx;
    const dy = (y - corner.cy) / safeAspect;
    const dist = Math.hypot(dx, dy);
    if (dist <= hitRadius && dist < bestDist) {
      bestDist = dist;
      best = corner.handle;
    }
  }

  return best;
}

export function resizeRedact(
  ann: RedactAnnotation,
  handle: ResizeHandle,
  x: number,
  y: number
): RedactAnnotation {
  const cx = clamp01(x);
  const cy = clamp01(y);

  let left = ann.x;
  let top = ann.y;
  let right = ann.x + ann.width;
  let bottom = ann.y + ann.height;

  if (handle === 'nw' || handle === 'sw') {
    left = clamp01(Math.min(cx, right - MIN_REDACT_SIZE));
  }
  if (handle === 'ne' || handle === 'se') {
    right = clamp01(Math.max(cx, left + MIN_REDACT_SIZE));
  }
  if (handle === 'nw' || handle === 'ne') {
    top = clamp01(Math.min(cy, bottom - MIN_REDACT_SIZE));
  }
  if (handle === 'sw' || handle === 'se') {
    bottom = clamp01(Math.max(cy, top + MIN_REDACT_SIZE));
  }

  return {
    ...ann,
    x: left,
    y: top,
    width: Math.max(MIN_REDACT_SIZE, right - left),
    height: Math.max(MIN_REDACT_SIZE, bottom - top),
  };
}

import { describe, expect, it } from 'vitest';
import {
  createRedact,
  hitTestRedact,
  hitTestResizeHandle,
  moveRedact,
  resizeRedact,
} from './annotations';

describe('redaction engine', () => {
  it('normalizes dragged coordinates and rejects tiny accidental clicks', () => {
    expect(createRedact('tiny', 0.5, 0.5, 0.502, 0.502, 'pixelate', 'medium')).toBeNull();

    const rect = createRedact('r1', 0.8, 0.6, 0.3, 0.2, 'stamp', 'heavy');
    expect(rect).not.toBeNull();
    expect(rect?.x).toBeCloseTo(0.3);
    expect(rect?.y).toBeCloseTo(0.2);
    expect(rect?.width).toBeCloseTo(0.5);
    expect(rect?.height).toBeCloseTo(0.4);
    expect(rect?.style).toBe('stamp');
    expect(rect?.strength).toBe('heavy');
  });

  it('hit-tests overlapping redaction boxes in topmost order', () => {
    const r1 = createRedact('r1', 0.1, 0.1, 0.6, 0.6, 'solid', 'medium')!;
    const r2 = createRedact('r2', 0.3, 0.3, 0.8, 0.8, 'noise', 'medium')!;

    expect(hitTestRedact([r1, r2], 0.4, 0.4)).toBe('r2');
    expect(hitTestRedact([r1, r2], 0.15, 0.15)).toBe('r1');
    expect(hitTestRedact([r1, r2], 0.95, 0.95)).toBeNull();
  });

  it('moves redactions while clamping safely inside [0, 1]', () => {
    const rect = createRedact('r1', 0.2, 0.2, 0.4, 0.4, 'blur', 'light')!;
    const moved = moveRedact(rect, 0.9, 0.9);
    expect(moved.x).toBeCloseTo(0.8);
    expect(moved.y).toBeCloseTo(0.8);

    const movedNeg = moveRedact(rect, -0.5, -0.5);
    expect(movedNeg.x).toBe(0);
    expect(movedNeg.y).toBe(0);
  });

  it('hit-tests all four corner resize handles without triggering in the center', () => {
    const rect = createRedact('r1', 0.2, 0.2, 0.6, 0.6, 'solid', 'medium')!;
    expect(hitTestResizeHandle(rect, 0.2, 0.2)).toBe('nw');
    expect(hitTestResizeHandle(rect, 0.6, 0.2)).toBe('ne');
    expect(hitTestResizeHandle(rect, 0.2, 0.6)).toBe('sw');
    expect(hitTestResizeHandle(rect, 0.6, 0.6)).toBe('se');
    expect(hitTestResizeHandle(rect, 0.4, 0.4)).toBeNull();
  });

  it('resizes all four corners and enforces minimum size and [0, 1] bounds', () => {
    const rect = createRedact('r1', 0.3, 0.3, 0.7, 0.7, 'pixelate', 'medium')!;

    const nw = resizeRedact(rect, 'nw', -0.2, 0.1);
    expect(nw.x).toBe(0);
    expect(nw.y).toBeCloseTo(0.1);
    expect(nw.width).toBeCloseTo(0.7);
    expect(nw.height).toBeCloseTo(0.6);

    const ne = resizeRedact(rect, 'ne', 0.85, 0.35);
    expect(ne.x).toBeCloseTo(0.3);
    expect(ne.y).toBeCloseTo(0.35);
    expect(ne.width).toBeCloseTo(0.55);
    expect(ne.height).toBeCloseTo(0.35);

    const sw = resizeRedact(rect, 'sw', 0.4, 1.4);
    expect(sw.x).toBeCloseTo(0.4);
    expect(sw.y).toBeCloseTo(0.3);
    expect(sw.width).toBeCloseTo(0.3);
    expect(sw.height).toBeCloseTo(0.7);

    // Dragging SE past NW clamps cleanly to minimum 0.015 dimensions
    const seMin = resizeRedact(rect, 'se', 0.1, 0.1);
    expect(seMin.width).toBeCloseTo(0.015);
    expect(seMin.height).toBeCloseTo(0.015);
  });
});

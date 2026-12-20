import { describe, expect, it } from 'vitest';
import { injectPngTextChunks, inspectImageMetadata } from './metadata';

function buildMinimalPng(): Uint8Array {
  // Valid PNG signature + minimal 13-byte IHDR + empty IEND
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
    0xae, 0x42, 0x60, 0x82,
  ]);
}

describe('metadata inspector', () => {
  it('injects and parses PNG tEXt metadata chunks accurately', () => {
    const basePng = buildMinimalPng();
    const withMeta = injectPngTextChunks(basePng, [
      ['Software', 'macOS Screencapture'],
      ['Author', 'sara.khan@acme.io'],
    ]);

    const report = inspectImageMetadata(withMeta.buffer as ArrayBuffer);
    expect(report.format).toBe('PNG');
    expect(report.entries).toEqual([
      { key: 'Software', value: 'macOS Screencapture', category: 'text' },
      { key: 'Author', value: 'sara.khan@acme.io', category: 'text' },
    ]);
  });

  it('detects JPEG APP1 EXIF/GPS and XMP segments', () => {
    const enc = new TextEncoder();
    const exifPayload = enc.encode('Exif\0\0MM\0*GPS');
    const xmpPayload = enc.encode('http://ns.adobe.com/xap/1.0/\0<x/>');

    const seg1Len = 2 + exifPayload.length;
    const seg2Len = 2 + xmpPayload.length;

    const jpeg = new Uint8Array(2 + 2 + seg1Len + 2 + seg2Len + 2);
    let p = 0;
    jpeg[p++] = 0xff;
    jpeg[p++] = 0xd8;
    // APP1 EXIF
    jpeg[p++] = 0xff;
    jpeg[p++] = 0xe1;
    jpeg[p++] = (seg1Len >> 8) & 0xff;
    jpeg[p++] = seg1Len & 0xff;
    jpeg.set(exifPayload, p);
    p += exifPayload.length;
    // APP1 XMP
    jpeg[p++] = 0xff;
    jpeg[p++] = 0xe1;
    jpeg[p++] = (seg2Len >> 8) & 0xff;
    jpeg[p++] = seg2Len & 0xff;
    jpeg.set(xmpPayload, p);
    p += xmpPayload.length;
    // SOS
    jpeg[p++] = 0xff;
    jpeg[p++] = 0xda;

    const report = inspectImageMetadata(jpeg.buffer);
    expect(report.format).toBe('JPEG');
    expect(report.entries.some((e) => e.category === 'gps')).toBe(true);
    expect(report.entries.some((e) => e.key === 'XMP Packet')).toBe(true);
  });

  it('detects WebP RIFF EXIF and XMP chunks', () => {
    const enc = new TextEncoder();
    const exifBody = enc.encode('ExifData');
    const buf = new Uint8Array(12 + 8 + exifBody.length);
    buf.set(enc.encode('RIFF'), 0);
    buf.set(enc.encode('WEBP'), 8);
    buf.set(enc.encode('EXIF'), 12);
    buf[16] = exifBody.length;
    buf.set(exifBody, 20);

    const report = inspectImageMetadata(buf.buffer);
    expect(report.format).toBe('WEBP');
    expect(report.entries).toHaveLength(1);
    expect(report.entries[0].key).toBe('WebP EXIF');
  });

  it('returns empty entries for clean PNG or unknown buffers', () => {
    const cleanPng = buildMinimalPng();
    expect(inspectImageMetadata(cleanPng.buffer as ArrayBuffer).entries).toEqual([]);

    const unknown = new Uint8Array([1, 2, 3, 4]);
    const report = inspectImageMetadata(unknown.buffer);
    expect(report.format).toBe('UNKNOWN');
    expect(report.entries).toEqual([]);
  });
});

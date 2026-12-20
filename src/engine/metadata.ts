import type { MetadataEntry, MetadataReport } from '../types';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i += 1) {
    const code = bytes[i];
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function containsSubAscii(bytes: Uint8Array, start: number, length: number, needle: string): boolean {
  const end = Math.min(bytes.length, start + length);
  const first = needle.charCodeAt(0);
  for (let i = start; i <= end - needle.length; i += 1) {
    if (bytes[i] !== first) continue;
    let match = true;
    for (let j = 1; j < needle.length; j += 1) {
      if (bytes[i + j] !== needle.charCodeAt(j)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function parsePngMetadata(bytes: Uint8Array): MetadataEntry[] {
  const entries: MetadataEntry[] = [];
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    if (dataStart + length + 4 > bytes.length) break;

    if (type === 'tEXt') {
      let nullIdx = -1;
      for (let i = dataStart; i < dataStart + length; i += 1) {
        if (bytes[i] === 0) {
          nullIdx = i;
          break;
        }
      }
      if (nullIdx !== -1) {
        const key = readAscii(bytes, dataStart, nullIdx - dataStart) || 'Text';
        const val = readAscii(bytes, nullIdx + 1, dataStart + length - (nullIdx + 1));
        entries.push({ key, value: val || '(empty)', category: 'text' });
      }
    } else if (type === 'iTXt' || type === 'zTXt') {
      const keyword = readAscii(bytes, dataStart, Math.min(length, 79)) || type;
      entries.push({
        key: keyword,
        value: `${type} embedded text (${length} bytes)`,
        category: 'text',
      });
    } else if (type === 'tIME' && length === 7) {
      const year = readUint16BE(bytes, dataStart);
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${year}-${pad(bytes[dataStart + 2])}-${pad(bytes[dataStart + 3])} ${pad(
        bytes[dataStart + 4]
      )}:${pad(bytes[dataStart + 5])}:${pad(bytes[dataStart + 6])} UTC`;
      entries.push({ key: 'Timestamp (tIME)', value: stamp, category: 'time' });
    } else if (type === 'pHYs' && length === 9) {
      const ppuX = readUint32BE(bytes, dataStart);
      const unit = bytes[dataStart + 8];
      if (unit === 1 && ppuX > 0) {
        const dpi = Math.round(ppuX * 0.0254);
        entries.push({ key: 'Resolution (pHYs)', value: `${dpi} DPI`, category: 'other' });
      }
    } else if (type === 'eXIf') {
      entries.push({
        key: 'Embedded EXIF',
        value: `${length} bytes of camera/device EXIF`,
        category: 'exif',
      });
    } else if (type === 'iCCP') {
      const profileName = readAscii(bytes, dataStart, Math.min(length, 79)) || 'ICC Profile';
      entries.push({ key: 'Color Profile (iCCP)', value: profileName, category: 'profile' });
    } else if (type === 'IEND') {
      break;
    }

    offset = dataStart + length + 4;
  }

  return entries;
}

function parseJpegMetadata(bytes: Uint8Array): MetadataEntry[] {
  const entries: MetadataEntry[] = [];
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;

    // SOS (Start of Scan) or EOI: metadata markers precede scan data
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 2 > bytes.length) break;

    const segLen = readUint16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) break;
    const dataStart = offset + 2;
    const dataLen = segLen - 2;

    if (marker === 0xe1) {
      const head = readAscii(bytes, dataStart, Math.min(dataLen, 32));
      if (head.startsWith('Exif')) {
        const hasGps = containsSubAscii(bytes, dataStart, dataLen, 'GPS');
        entries.push({
          key: hasGps ? 'EXIF + GPS Tags' : 'EXIF Metadata',
          value: `${dataLen} bytes (camera, device & timestamps)`,
          category: hasGps ? 'gps' : 'exif',
        });
      } else if (head.includes('ns.adobe.com/xap')) {
        entries.push({
          key: 'XMP Packet',
          value: `${dataLen} bytes of Adobe/editor XMP`,
          category: 'text',
        });
      } else {
        entries.push({
          key: 'APP1 Segment',
          value: `${dataLen} bytes`,
          category: 'other',
        });
      }
    } else if (marker === 0xe2 && containsSubAscii(bytes, dataStart, Math.min(dataLen, 20), 'ICC_PROFILE')) {
      entries.push({
        key: 'ICC Color Profile',
        value: `${dataLen} bytes`,
        category: 'profile',
      });
    } else if (marker === 0xed) {
      entries.push({
        key: 'IPTC / Photoshop',
        value: `${dataLen} bytes`,
        category: 'other',
      });
    } else if (marker === 0xfe) {
      const comment = readAscii(bytes, dataStart, dataLen).trim();
      entries.push({
        key: 'JPEG Comment',
        value: comment || `${dataLen} bytes`,
        category: 'text',
      });
    }

    offset += segLen;
  }

  return entries;
}

function parseWebpMetadata(bytes: Uint8Array): MetadataEntry[] {
  const entries: MetadataEntry[] = [];
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCC = readAscii(bytes, offset, 4);
    const chunkSize = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;

    if (fourCC === 'EXIF') {
      entries.push({
        key: 'WebP EXIF',
        value: `${chunkSize} bytes of device/camera data`,
        category: 'exif',
      });
    } else if (fourCC === 'XMP ') {
      entries.push({
        key: 'WebP XMP',
        value: `${chunkSize} bytes of embedded XMP`,
        category: 'text',
      });
    } else if (fourCC === 'ICCP') {
      entries.push({
        key: 'Color Profile (ICCP)',
        value: `${chunkSize} bytes`,
        category: 'profile',
      });
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (dataStart + paddedSize > bytes.length) break;
    offset = dataStart + paddedSize;
  }

  return entries;
}

export function inspectImageMetadata(buffer: ArrayBuffer): MetadataReport {
  const bytes = new Uint8Array(buffer);
  const fileSizeBytes = bytes.byteLength;

  if (hasPngSignature(bytes)) {
    return {
      format: 'PNG',
      fileSizeBytes,
      entries: parsePngMetadata(bytes),
    };
  }

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return {
      format: 'JPEG',
      fileSizeBytes,
      entries: parseJpegMetadata(bytes),
    };
  }

  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return {
      format: 'WEBP',
      fileSizeBytes,
      entries: parseWebpMetadata(bytes),
    };
  }

  return {
    format: 'UNKNOWN',
    fileSizeBytes,
    entries: [],
  };
}

// Standard IEEE 802.3 CRC-32 for valid PNG chunk injection
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(typeBytes: Uint8Array, dataBytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < typeBytes.length; i += 1) {
    c = CRC_TABLE[(c ^ typeBytes[i]) & 0xff] ^ (c >>> 8);
  }
  for (let i = 0; i < dataBytes.length; i += 1) {
    c = CRC_TABLE[(c ^ dataBytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function encodePngChunk(type: string, data: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const typeBytes = encoder.encode(type.slice(0, 4));
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);

  view.setUint32(0, data.length, false);
  out.set(typeBytes, 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(typeBytes, data), false);
  return out;
}

export function injectPngTextChunks(
  pngBytes: Uint8Array,
  entries: Array<[string, string]>
): Uint8Array {
  if (!hasPngSignature(pngBytes) || entries.length === 0) {
    return pngBytes;
  }

  // Locate IEND chunk start
  let offset = 8;
  let iendOffset = -1;
  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = readAscii(pngBytes, offset + 4, 4);
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset += 12 + length;
  }

  if (iendOffset === -1) return pngBytes;

  const encoder = new TextEncoder();
  const newChunks = entries.map(([key, value]) => {
    const kBytes = encoder.encode(key);
    const vBytes = encoder.encode(value);
    const data = new Uint8Array(kBytes.length + 1 + vBytes.length);
    data.set(kBytes, 0);
    data[kBytes.length] = 0;
    data.set(vBytes, kBytes.length + 1);
    return encodePngChunk('tEXt', data);
  });

  const extraLength = newChunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(pngBytes.length + extraLength);
  result.set(pngBytes.subarray(0, iendOffset), 0);

  let writePos = iendOffset;
  for (const chunk of newChunks) {
    result.set(chunk, writePos);
    writePos += chunk.length;
  }
  result.set(pngBytes.subarray(iendOffset), writePos);

  return result;
}

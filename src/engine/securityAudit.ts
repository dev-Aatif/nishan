import type { PrivacyReceipt, RedactAnnotation, SecurityAudit } from '../types';
import { inspectImageMetadata } from './metadata';

export function isWeakRedaction(redact: RedactAnnotation): boolean {
  if (redact.style === 'pixelate') {
    return redact.strength !== 'heavy';
  }
  if (redact.style === 'blur') {
    return redact.strength === 'light';
  }
  return false;
}

export function auditRedactionSecurity(
  redacts: RedactAnnotation[],
  metadataCount: number,
  willStripMetadata: boolean
): SecurityAudit {
  if (metadataCount > 0 && !willStripMetadata) {
    return {
      grade: 'exposed',
      weakCount: redacts.filter(isWeakRedaction).length,
      message: `${metadataCount} metadata tag${metadataCount === 1 ? '' : 's'} will remain in download.`,
    };
  }

  const weakCount = redacts.filter(isWeakRedaction).length;
  if (weakCount > 0) {
    return {
      grade: 'moderate',
      weakCount,
      message: `${weakCount} box${weakCount === 1 ? ' uses' : 'es use'} light blur/pixelate (Depix risk on text).`,
    };
  }

  return {
    grade: 'hardened',
    weakCount: 0,
    message:
      redacts.length > 0
        ? 'Irreversible pixel wipe + metadata scrub active.'
        : 'Metadata scrub active. Draw or scan to redact secrets.',
  };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Deterministic fallback hash when WebCrypto subtle is unavailable
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ bytes[i], 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function shortHash(hex: string): string {
  if (hex.length <= 14) return hex;
  return `${hex.slice(0, 6)}...${hex.slice(-4)}`;
}

export async function verifyCleanExport(
  originalBuffer: ArrayBuffer | null,
  originalMetaCount: number,
  cleanBlob: Blob,
  redactedCount: number
): Promise<PrivacyReceipt> {
  const cleanBuffer = await cleanBlob.arrayBuffer();
  const cleanReport = inspectImageMetadata(cleanBuffer);
  const [originalHash, cleanHash] = await Promise.all([
    originalBuffer ? computeSha256Hex(originalBuffer) : Promise.resolve('000000000000'),
    computeSha256Hex(cleanBuffer),
  ]);

  return {
    originalHash: shortHash(originalHash),
    cleanHash: shortHash(cleanHash),
    originalMetaCount,
    cleanMetaCount: cleanReport.entries.length,
    redactedCount,
  };
}

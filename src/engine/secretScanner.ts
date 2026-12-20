import type { DetectedSecret, SecretCategory } from '../types';

export interface OcrWordBox {
  text: string;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
}

interface SecretClassification {
  category: SecretCategory;
  categoryLabel: string;
}

const API_KEY_REGEX =
  /(?:sk_live_|sk_test_|pk_live_|pk_test_|rk_live_|ghp_|gho_|ghu_|github_pat_|xox[baprs]-|AKIA[0-9A-Z]{10,}|AIza[A-Za-z0-9_-]{18,}|re_[A-Za-z0-9_]{12,})[A-Za-z0-9_.-]*/;

const DB_URI_REGEX = /(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis|amqp):\/\/\S+/i;
const JWT_REGEX = /eyJ[A-Za-z0-9_-]{6,}(?:\.[A-Za-z0-9_-]{4,})?/;
const BEARER_REGEX = /^Bearer\s+[A-Za-z0-9._-]{10,}$/i;
const EMAIL_REGEX = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_REGEX =
  /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}(?!\d)/;
const EXACT_PHONE_REGEX =
  /^(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}$/;
const IPV4_REGEX = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/;
const ACCOUNT_ID_REGEX = /\b(?:acct|cus|org|usr|key)_[A-Za-z0-9]{5,}\b/;
const CARD_REGEX = /\b(?:\d{4}[- ]?){3}\d{4}\b/;
const EXACT_CARD_REGEX = /^(?:\d{4}[- ]?){3}\d{4}$/;

function stripWrappingPunctuation(raw: string): string {
  const trimmed = raw.trim().replace(/^['"`,;]+|['"`),;]+$/g, '');
  if (trimmed.startsWith('(') && !/^\(\d{3}\)/.test(trimmed)) {
    return trimmed.slice(1);
  }
  return trimmed;
}

export function classifySecretText(raw: string): SecretClassification | null {
  const text = stripWrappingPunctuation(raw);
  if (text.length < 6) return null;

  if (DB_URI_REGEX.test(text)) {
    return { category: 'db_uri', categoryLabel: 'Database URI' };
  }
  if (API_KEY_REGEX.test(text)) {
    return { category: 'api_key', categoryLabel: 'API Key' };
  }
  if (BEARER_REGEX.test(text) || JWT_REGEX.test(text)) {
    return { category: 'token', categoryLabel: 'Auth Token' };
  }
  if (EMAIL_REGEX.test(text)) {
    return { category: 'email', categoryLabel: 'Email' };
  }
  if (IPV4_REGEX.test(text)) {
    return { category: 'ip', categoryLabel: 'IP Address' };
  }
  if (ACCOUNT_ID_REGEX.test(text)) {
    return { category: 'account_id', categoryLabel: 'Account ID' };
  }
  if (CARD_REGEX.test(text)) {
    return { category: 'card', categoryLabel: 'Card Number' };
  }
  if (PHONE_REGEX.test(text)) {
    return { category: 'phone', categoryLabel: 'Phone Number' };
  }

  return null;
}

export function maskSecretPreview(raw: string): string {
  const clean = stripWrappingPunctuation(raw);

  const emailAt = clean.indexOf('@');
  if (emailAt > 0 && EMAIL_REGEX.test(clean)) {
    const local = clean.slice(0, emailAt);
    const domain = clean.slice(emailAt + 1);
    const prefix = local.slice(0, Math.min(3, local.length));
    return `${prefix}***@${domain}`;
  }

  if (IPV4_REGEX.test(clean)) {
    const parts = clean.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.***.${parts[3]}`;
    }
  }

  const phoneMatch = clean.match(
    /^((?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-])\d{3}([\s.-]\d{4})$/
  );
  if (phoneMatch && !CARD_REGEX.test(clean)) {
    return `${phoneMatch[1]}***${phoneMatch[2]}`;
  }

  if (clean.length <= 12) {
    return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
  }

  return `${clean.slice(0, 8)}...${clean.slice(-4)}`;
}

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;

  const overlapX = Math.max(0, Math.min(ax2, bx2) - Math.max(a.x, b.x));
  const overlapY = Math.max(0, Math.min(ay2, by2) - Math.max(a.y, b.y));
  const overlapArea = overlapX * overlapY;
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return minArea > 0 && overlapArea / minArea > 0.45;
}

function normalizeBox(
  bbox: { x0: number; y0: number; x1: number; y1: number },
  imgW: number,
  imgH: number
) {
  const padX = 6;
  const padY = 4;
  const x0 = Math.max(0, bbox.x0 - padX);
  const y0 = Math.max(0, bbox.y0 - padY);
  const x1 = Math.min(imgW, bbox.x1 + padX);
  const y1 = Math.min(imgH, bbox.y1 + padY);
  return {
    x: x0 / imgW,
    y: y0 / imgH,
    width: Math.max(0.01, (x1 - x0) / imgW),
    height: Math.max(0.01, (y1 - y0) / imgH),
  };
}

export function detectSecretsFromWords(
  words: OcrWordBox[],
  imgW: number,
  imgH: number
): DetectedSecret[] {
  if (imgW <= 0 || imgH <= 0 || words.length === 0) return [];

  const found: DetectedSecret[] = [];
  const pushHit = (
    rawText: string,
    classification: SecretClassification,
    bbox: { x0: number; y0: number; x1: number; y1: number }
  ) => {
    const norm = normalizeBox(bbox, imgW, imgH);
    const duplicate = found.some((existing) => boxesOverlap(existing, norm));
    if (duplicate) return;

    found.push({
      id: `sec-${found.length + 1}`,
      category: classification.category,
      categoryLabel: classification.categoryLabel,
      maskedText: maskSecretPreview(rawText),
      ...norm,
    });
  };

  // Pass 1: Adjacent same-line multi-word spans (phone numbers, split cards, Bearer tokens)
  for (const spanLen of [4, 3, 2]) {
    for (let i = 0; i <= words.length - spanLen; i += 1) {
      const slice = words.slice(i, i + spanLen);
      let adjacent = true;
      for (let j = 0; j < slice.length - 1; j += 1) {
        const a = slice[j];
        const b = slice[j + 1];
        const sameLine = Math.abs(a.bbox.y0 - b.bbox.y0) <= 18;
        const closeX = b.bbox.x0 - a.bbox.x1 <= 36 && b.bbox.x0 >= a.bbox.x0;
        if (!sameLine || !closeX) {
          adjacent = false;
          break;
        }
      }
      if (!adjacent) continue;

      const spanText = slice.map((w) => w.text).join(' ');
      const cleanSpan = stripWrappingPunctuation(spanText);
      const isMultiWordSecret =
        (spanLen === 2 && BEARER_REGEX.test(cleanSpan)) ||
        EXACT_CARD_REGEX.test(cleanSpan) ||
        EXACT_PHONE_REGEX.test(cleanSpan);

      if (isMultiWordSecret) {
        const hit = classifySecretText(cleanSpan);
        if (hit) {
          pushHit(cleanSpan, hit, {
            x0: Math.min(...slice.map((w) => w.bbox.x0)),
            y0: Math.min(...slice.map((w) => w.bbox.y0)),
            x1: Math.max(...slice.map((w) => w.bbox.x1)),
            y1: Math.max(...slice.map((w) => w.bbox.y1)),
          });
        }
      }
    }
  }

  // Pass 2: Individual OCR tokens
  for (const w of words) {
    const hit = classifySecretText(w.text);
    if (hit) {
      pushHit(w.text, hit, w.bbox);
    }
  }

  return found;
}

function prepareOcrCanvas(image: HTMLImageElement): HTMLCanvasElement {
  const imgW = image.naturalWidth || image.width || 1280;
  const imgH = image.naturalHeight || image.height || 760;

  const canvas = document.createElement('canvas');
  canvas.width = imgW;
  canvas.height = imgH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(image, 0, 0, imgW, imgH);
  const imgData = ctx.getImageData(0, 0, imgW, imgH);
  const data = imgData.data;

  // Sample average luminance; invert dark-mode UIs for crisp Tesseract recognition
  let lumSum = 0;
  let samples = 0;
  const stride = 4 * 16;
  for (let i = 0; i < data.length; i += stride) {
    lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    samples += 1;
  }
  const avgLum = samples > 0 ? lumSum / samples : 255;

  if (avgLum < 115) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];
      data[i + 1] = 255 - data[i + 1];
      data[i + 2] = 255 - data[i + 2];
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

export async function scanImageForSecrets(
  image: HTMLImageElement,
  onProgress?: (pct: number) => void
): Promise<DetectedSecret[]> {
  const { createWorker } = await import('tesseract.js');
  const prepCanvas = prepareOcrCanvas(image);
  const imgW = prepCanvas.width;
  const imgH = prepCanvas.height;

  onProgress?.(10);
  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        onProgress?.(Math.min(98, Math.max(15, Math.round(15 + msg.progress * 83))));
      }
    },
  });

  try {
    const result = await worker.recognize(prepCanvas);
    const data = result.data as unknown as { words?: OcrWordBox[] };
    const words = Array.isArray(data.words) ? data.words : [];
    onProgress?.(100);
    return detectSecretsFromWords(words, imgW, imgH);
  } finally {
    await worker.terminate();
  }
}

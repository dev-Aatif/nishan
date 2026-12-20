import { describe, expect, it } from 'vitest';
import {
  classifySecretText,
  detectSecretsFromWords,
  maskSecretPreview,
} from './secretScanner';

describe('secretScanner', () => {
  it('classifies API keys, DB URIs, JWTs, emails, IPs, and account IDs', () => {
    expect(classifySecretText('sk_live_51Nx92kL8vQp04mR7wZ2aB')?.category).toBe('api_key');
    expect(classifySecretText('re_8xKm4pQ9_7vL2nR5wT1yB6cF3')?.category).toBe('api_key');
    expect(
      classifySecretText('postgres://prod_admin:pass@db.internal:5432/app')?.category
    ).toBe('db_uri');
    expect(classifySecretText('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')?.category).toBe('token');
    expect(classifySecretText('sara.khan@meridian-labs.io')?.category).toBe('email');
    expect(classifySecretText('198.51.100.44')?.category).toBe('ip');
    expect(classifySecretText('acct_1Nq8L2P9x')?.category).toBe('account_id');
    expect(classifySecretText('4532-8810-4421-9012')?.category).toBe('card');
    expect(classifySecretText('+1 (415) 555-0194')?.category).toBe('phone');
    expect(classifySecretText('(415) 555-0194')?.category).toBe('phone');
    expect(classifySecretText('415-555-0194')?.category).toBe('phone');
    expect(classifySecretText('Deployment')?.category).toBeUndefined();
  });

  it('masks sensitive previews safely without echoing full secrets', () => {
    expect(maskSecretPreview('sara.khan@acme.io')).toBe('sar***@acme.io');
    expect(maskSecretPreview('198.51.100.44')).toBe('198.51.***.44');
    expect(maskSecretPreview('+1 (415) 555-0194')).toBe('+1 (415) ***-0194');
    expect(maskSecretPreview('(415) 555-0194')).toBe('(415) ***-0194');
    expect(maskSecretPreview('sk_live_51Nx92kL8vQp04mR7wZ2')).toBe('sk_live_...7wZ2');
  });

  it('merges 3-token phone spans and 4-token split cards without swallowing labels', () => {
    const words = [
      { text: 'Phone', bbox: { x0: 40, y0: 100, x1: 95, y1: 120 } },
      { text: '+1', bbox: { x0: 120, y0: 100, x1: 145, y1: 120 } },
      { text: '(415)', bbox: { x0: 152, y0: 100, x1: 200, y1: 120 } },
      { text: '555-0194', bbox: { x0: 208, y0: 100, x1: 295, y1: 120 } },
      { text: '4532', bbox: { x0: 120, y0: 200, x1: 165, y1: 220 } },
      { text: '8810', bbox: { x0: 173, y0: 200, x1: 218, y1: 220 } },
      { text: '4421', bbox: { x0: 226, y0: 200, x1: 271, y1: 220 } },
      { text: '9012', bbox: { x0: 279, y0: 200, x1: 324, y1: 220 } },
    ];

    const hits = detectSecretsFromWords(words, 1000, 500);
    expect(hits).toHaveLength(2);
    expect(hits[0].category).toBe('card');
    expect(hits[1].category).toBe('phone');
    expect(hits[1].maskedText).toBe('+1 (415) ***-0194');
    // Label "Phone" at x0=40 must not be included in phone hit box
    expect(hits[1].x).toBeGreaterThan(0.1);
  });

  it('extracts normalized padded bounding boxes and detects adjacent Bearer JWT pairs', () => {
    const words = [
      { text: 'Status:', bbox: { x0: 40, y0: 40, x1: 110, y1: 60 } },
      { text: 'Bearer', bbox: { x0: 120, y0: 100, x1: 180, y1: 120 } },
      { text: 'eyJhbGciOiJIUzI1NiIsInR5', bbox: { x0: 188, y0: 100, x1: 420, y1: 120 } },
      { text: 'ops@acme.io', bbox: { x0: 120, y0: 200, x1: 260, y1: 220 } },
    ];

    const hits = detectSecretsFromWords(words, 1000, 500);
    expect(hits).toHaveLength(2);
    expect(hits[0].category).toBe('token');
    expect(hits[0].x).toBeLessThan(0.12);
    expect(hits[0].width).toBeGreaterThan(0.28);
    expect(hits[1].category).toBe('email');
    expect(hits[1].maskedText).toBe('ops***@acme.io');
  });
});

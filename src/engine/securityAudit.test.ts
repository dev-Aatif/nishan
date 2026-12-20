import { describe, expect, it } from 'vitest';
import { auditRedactionSecurity, computeSha256Hex } from './securityAudit';
import type { RedactAnnotation } from '../types';

function makeRedact(
  style: RedactAnnotation['style'],
  strength: RedactAnnotation['strength']
): RedactAnnotation {
  return {
    id: 'r1',
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.08,
    style,
    strength,
  };
}

describe('securityAudit', () => {
  it('flags light/medium pixelate and light blur as Depix moderate risk', () => {
    const audit = auditRedactionSecurity(
      [makeRedact('pixelate', 'medium'), makeRedact('solid', 'medium')],
      0,
      true
    );
    expect(audit.grade).toBe('moderate');
    expect(audit.weakCount).toBe(1);
  });

  it('flags unstripped metadata as exposed', () => {
    const audit = auditRedactionSecurity([makeRedact('solid', 'medium')], 3, false);
    expect(audit.grade).toBe('exposed');
  });

  it('reports hardened when all redactions are solid/noise/stamp/heavy and metadata is stripped', () => {
    const audit = auditRedactionSecurity(
      [makeRedact('solid', 'medium'), makeRedact('pixelate', 'heavy'), makeRedact('noise', 'light')],
      4,
      true
    );
    expect(audit.grade).toBe('hardened');
    expect(audit.weakCount).toBe(0);
  });

  it('computes deterministic SHA-256 hex digests', async () => {
    const buf = new TextEncoder().encode('nishan-clean-export').buffer;
    const h1 = await computeSha256Hex(buf);
    const h2 = await computeSha256Hex(buf);
    expect(h1).toBe(h2);
    expect(h1.length).toBeGreaterThanOrEqual(16);
  });
});

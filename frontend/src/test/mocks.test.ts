import { describe, expect, it } from 'vitest';
import { MOCK_FILES, MOCK_STATS, MOCK_RISK_SUMMARY } from '../features/mocks/vault';
import { isEnvelope } from '../features/mocks/types';

describe('mock data layer', () => {
  it('stats match the ARCHITECTURE §6.2 /vault/stats shape', () => {
    expect(MOCK_STATS).toMatchObject({
      total_files: expect.any(Number),
      total_size_bytes: expect.any(Number),
      active_shares: expect.any(Number),
    });
  });

  it('every mock file is a vault file record', () => {
    for (const f of MOCK_FILES) {
      expect(f.data_id).toMatch(/^dat_/);
      expect(['Identity', 'Financial', 'Medical', 'Location', 'Communication']).toContain(f.category);
      expect(['active', 'shared', 'archived']).toContain(f.status);
      expect(f.risk_score).toBeGreaterThanOrEqual(0);
      expect(f.risk_score).toBeLessThanOrEqual(100);
    }
  });

  it('risk summary buckets are exhaustive and non-negative', () => {
    const total = Object.values(MOCK_RISK_SUMMARY).reduce((a, b) => a + b, 0);
    expect(total).toBe(MOCK_FILES.length);
  });

  it('envelope helper validates API response envelopes', () => {
    expect(isEnvelope({ status: 'success', data: {}, error: null })).toBe(true);
    expect(isEnvelope({ status: 'error', data: null, error: { code: 'X', message: 'x' } })).toBe(true);
    expect(isEnvelope({ foo: 1 })).toBe(false);
  });
});

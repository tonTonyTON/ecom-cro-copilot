import { describe, expect, it } from 'vitest';
import { analyzeFunnel, describeFunnelForPrompt, hasFunnelData } from '../server/services/funnel.ts';
import { buildSystemInstruction } from '../server/services/prompt.ts';

describe('analyzeFunnel', () => {
  it('computes step rates and overall CR', () => {
    const a = analyzeFunnel({ sessions: 10000, productViews: 6000, addToCart: 600, checkoutStart: 300, purchases: 165 });
    expect(a.steps.map((s) => s.rate)).toEqual([0.6, 0.1, 0.5, 0.55]);
    expect(a.overallConversionRate).toBe(0.0165);
    expect(a.bottleneck).toBeUndefined(); // exactly at benchmark everywhere
  });

  it('finds the bottleneck and estimates extra revenue', () => {
    const a = analyzeFunnel({
      sessions: 10000, productViews: 6000, addToCart: 600, checkoutStart: 150, purchases: 80, avgOrderValue: 200, currency: 'PLN',
    });
    expect(a.bottleneck?.key).toBe('checkoutStart'); // 25% vs 50% benchmark
    // purchases * (0.5/0.25 - 1) = 80 extra purchases → 16 000 PLN
    expect(a.bottleneck?.potentialAdditionalPurchases).toBe(80);
    expect(a.bottleneck?.potentialAdditionalRevenue).toBe(16000);
    expect(a.currency).toBe('PLN');
  });

  it('omits revenue without avgOrderValue and skips steps with missing/zero inputs', () => {
    const a = analyzeFunnel({ sessions: 1000, productViews: 0, addToCart: 0, purchases: 10 });
    expect(a.steps.map((s) => s.key)).toEqual(['productViews']);
    expect(a.bottleneck?.rate).toBe(0);
    expect(a.bottleneck?.potentialAdditionalRevenue).toBeUndefined();
  });

  it('hasFunnelData ignores empty input', () => {
    expect(hasFunnelData(undefined)).toBe(false);
    expect(hasFunnelData({ currency: 'PLN' })).toBe(false);
    expect(hasFunnelData({ sessions: 5 })).toBe(true);
  });

  it('feeds the bottleneck into the system prompt', () => {
    const a = analyzeFunnel({ sessions: 10000, productViews: 6000, addToCart: 300, checkoutStart: 150, purchases: 80 });
    expect(describeFunnelForPrompt(a)).toContain('MAIN BOTTLENECK');
    const system = buildSystemInstruction({ category: 'standalone', platformName: 'Standalone Store' }, a);
    expect(system).toContain('Product View → Add to Cart');
    expect(buildSystemInstruction({ category: 'standalone', platformName: 'Standalone Store' })).not.toContain(
      'QUANTITATIVE FUNNEL DATA',
    );
  });
});

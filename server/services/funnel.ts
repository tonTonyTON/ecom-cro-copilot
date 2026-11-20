import type {
  FunnelAnalysis,
  FunnelBottleneck,
  FunnelInput,
  FunnelStepKey,
  FunnelStepResult,
} from '../../src/types/audit.ts';

/** Ordered funnel: Sessions → Product View → Add to Cart → Checkout → Purchase. */
const STEP_CHAIN: ReadonlyArray<{ key: FunnelStepKey; from: keyof FunnelInput }> = [
  { key: 'productViews', from: 'sessions' },
  { key: 'addToCart', from: 'productViews' },
  { key: 'checkoutStart', from: 'addToCart' },
  { key: 'purchases', from: 'checkoutStart' },
];

/**
 * Reference step-to-step benchmarks for B2C e-commerce (≈1.6% overall CR). Rough orientation values,
 * NOT an absolute norm: B2B, high-ticket, subscription or niche stores can legitimately differ a lot.
 */
export const FUNNEL_BENCHMARKS: Readonly<Record<FunnelStepKey, number>> = {
  productViews: 0.6, // session → product page view
  addToCart: 0.1, // product view → add to cart
  checkoutStart: 0.5, // cart → checkout start
  purchases: 0.55, // checkout start → purchase
};

function numberOf(input: FunnelInput, key: keyof FunnelInput): number | undefined {
  const value = input[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Whether the input holds at least one usable funnel number. */
export function hasFunnelData(input: FunnelInput | undefined): input is FunnelInput {
  if (!input) return false;
  return (['sessions', 'productViews', 'addToCart', 'checkoutStart', 'purchases'] as const).some(
    (k) => numberOf(input, k) !== undefined,
  );
}

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Pure funnel maths. A step is computed only when both adjacent counts are given and the previous one is > 0.
 * The bottleneck is the step with the largest relative shortfall vs benchmark; because downstream rates stay
 * unchanged, that is also the step whose fix yields the most extra purchases/revenue.
 */
export function analyzeFunnel(input: FunnelInput): FunnelAnalysis {
  const steps: FunnelStepResult[] = [];
  for (const { key, from } of STEP_CHAIN) {
    const fromValue = numberOf(input, from);
    const toValue = numberOf(input, key);
    if (fromValue === undefined || toValue === undefined || fromValue === 0) continue;
    steps.push({
      key,
      from: fromValue,
      to: toValue,
      rate: round(toValue / fromValue, 4),
      benchmark: FUNNEL_BENCHMARKS[key],
    });
  }

  const sessions = numberOf(input, 'sessions');
  const purchases = numberOf(input, 'purchases');
  const avgOrderValue = numberOf(input, 'avgOrderValue');
  const currency = input.currency?.trim() || undefined;

  let bottleneck: FunnelBottleneck | undefined;
  let worstRatio = 1;
  for (const step of steps) {
    const ratio = step.rate / step.benchmark;
    if (ratio < worstRatio) {
      worstRatio = ratio;
      bottleneck = { key: step.key, rate: step.rate, benchmark: step.benchmark };
    }
  }

  if (bottleneck && purchases !== undefined && purchases > 0 && bottleneck.rate > 0) {
    const extraPurchases = purchases * (bottleneck.benchmark / bottleneck.rate - 1);
    bottleneck.potentialAdditionalPurchases = round(extraPurchases, 1);
    if (avgOrderValue !== undefined && avgOrderValue > 0) {
      bottleneck.potentialAdditionalRevenue = Math.round(extraPurchases * avgOrderValue);
    }
  }

  return {
    steps,
    ...(sessions !== undefined && sessions > 0 && purchases !== undefined
      ? { overallConversionRate: round(purchases / sessions, 4) }
      : {}),
    ...(bottleneck ? { bottleneck } : {}),
    ...(avgOrderValue !== undefined ? { avgOrderValue } : {}),
    ...(currency ? { currency } : {}),
  };
}

const STEP_LABELS_EN: Record<FunnelStepKey, string> = {
  productViews: 'Sessions → Product View',
  addToCart: 'Product View → Add to Cart',
  checkoutStart: 'Add to Cart → Checkout Start',
  purchases: 'Checkout Start → Purchase',
};

const pct = (fraction: number): string => `${(fraction * 100).toFixed(2)}%`;

/** Plain-text funnel facts for the LLM system prompt (numbers only — no user free text). */
export function describeFunnelForPrompt(analysis: FunnelAnalysis): string {
  const lines: string[] = [
    'QUANTITATIVE FUNNEL DATA supplied by the store owner (trusted metrics, same period).',
    'NOTE: benchmarks below are reference values for B2C e-commerce, not an absolute norm for every niche; present them as such and account for the store\'s niche/price level.',
  ];
  for (const s of analysis.steps) {
    lines.push(
      `- ${STEP_LABELS_EN[s.key]}: ${pct(s.rate)} (${s.to} of ${s.from}); B2C e-commerce reference benchmark ${pct(s.benchmark)}`,
    );
  }
  if (analysis.overallConversionRate !== undefined) {
    lines.push(`- Overall Sessions → Purchase conversion rate: ${pct(analysis.overallConversionRate)}`);
  }
  const b = analysis.bottleneck;
  if (b) {
    const money = analysis.currency ?? '';
    lines.push(
      `- MAIN BOTTLENECK: "${STEP_LABELS_EN[b.key]}" at ${pct(b.rate)} vs B2C e-commerce reference benchmark ${pct(b.benchmark)}.` +
        (b.potentialAdditionalRevenue !== undefined
          ? ` Estimated upside if fixed to the reference benchmark: ~${b.potentialAdditionalRevenue} ${money} extra revenue per period.`
          : ''),
    );
    lines.push(
      'INSTRUCTION: focus criticalFrictionPoints, quickWins and the A/B hypothesis primarily on the funnel stage of the MAIN BOTTLENECK, because that is where the store loses the most money. Mention the funnel numbers in the executiveSummary. Do not invent funnel numbers beyond those listed.',
    );
  } else {
    lines.push(
      '- No step falls below its B2C reference benchmark; prioritize the weakest pillar and AOV upside, and mention the funnel is healthy.',
    );
  }
  return lines.join('\n');
}

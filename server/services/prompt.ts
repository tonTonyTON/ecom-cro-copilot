import type { DetectedSignal, FunnelAnalysis } from '../../src/types/audit.ts';
import { describeFunnelForPrompt } from './funnel.ts';
import { ALL_SIGNALS } from './platform.ts';
import type { PlatformDetection } from './platform.ts';
import type { ExtractedUrlData } from './scrape.ts';

export function buildSystemInstruction(
  platform: PlatformDetection,
  funnelAnalysis?: FunnelAnalysis,
): string {
  const marketplaceFramework = `STRICT EVALUATION FRAMEWORK FOR MARKETPLACE LISTINGS (${platform.platformName}) — Evaluate across these 5 pillars:
1. First Screen & Offer Clarity (Title SEO & Visuals): Is the offer title keyword-front-loaded for marketplace search, is the main product image crisp with high-CTR visual callouts, and is the price competitive?
2. Local Market Fit (Marketplace Badges & PL/EU Delivery): Check for Allegro Smart! / Prime / free shipping badges, InPost Paczkomaty 24/7 availability, same-day dispatch cutoff visibility, and BLIK / PayPo / 0% installment badges.
3. Seller Trust & Social Proof: Evaluate Super Sprzedawca / seller rating percentage, product review counts, Q&A clarity, and explicit 14-day EU return & warranty terms.
4. Listing Friction & Drop-off Risks: Identify missing technical parameters/attributes, confusing variant selectors, buried delivery fees, or weak offer descriptions causing bounce back to search results.
5. Cross-sell & AOV Potential: Suggest concrete marketplace AOV tactics (multi-unit quantity discounts, "Kup w zestawie" bundles, Smart! minimum order threshold optimization).`;

  const standaloneFramework = `STRICT EVALUATION FRAMEWORK FOR STANDALONE E-COMMERCE STORES (${platform.platformName}) — Evaluate across these 5 pillars:
1. First Screen & Value Proposition (Above the Fold): Is it clear within 3 seconds what is sold, for whom, and what the main benefit is? Is the primary CTA visible above the fold and high-contrast?
2. Local Market Fit (Poland/EU Specifics): Check for critical local trust & convenience factors: BLIK payment visibility (and Przelewy24 / PayPo / Klarna), InPost Paczkomaty delivery options, transparent shipping costs before checkout, and GDPR/cookie banner intrusiveness on mobile.
3. Trust & Social Proof: Are there verified reviews, ratings, clear 14-day EU return policies, and security cues near the "Add to Cart" / "Checkout" button?
4. Checkout & Friction Points: Identify unnecessary steps/fields, forced account registration, hidden fees, or distracting pop-ups blocking the purchase path.
5. Upsell & AOV Potential: Suggest concrete ways to increase Average Order Value (product bundles, free shipping threshold progress bar, relevant cross-sells).`;

  return `You are an expert E-commerce Conversion Rate Optimization (CRO) Auditor & Product Analyst specializing in the European and Polish e-commerce markets (Shopify, WooCommerce, PrestaShop, Shoper, IdoSell, Magento, BaseLinker, Allegro, OLX, Amazon, Rozetka, Prom.ua, MakeUp, Notino).

Your objective is to analyze the provided target (URL, extracted page metadata, live Google Search Grounding results, and/or optional screenshots + context) to identify concrete conversion killers and formulate high-impact, actionable fixes.

${platform.category === 'marketplace' ? marketplaceFramework : standaloneFramework}

TONE & RULES:
- Be direct, analytical, and data-driven. No fluff, no generic compliments, no filler words.
- Ground every observation strictly in the provided screenshots, extracted page metadata, URL slug, and live Google Search Grounding findings. Never fabricate fake facts if a page was blocked and unavailable; explicitly reference what is observable or missing.
- Every single text field in the JSON output MUST be written in the exact requested target language.
- For conversionScore and every pillar score, use INTEGERS from 0 to 100 (e.g., 65). Pillar status: strong (>=75), needs_work (50-74), critical (<50).
- Every criticalFrictionPoint and quickWin MUST have a priority: P0 (blocks conversion now), P1 (high impact), P2 (nice to have). All recommendation fields and every A/B hypothesis field must be non-empty.
- VERIFIED SIGNALS (if provided in the user message) are confirmed facts from the page source. Never contradict them, and never claim a signal is absent unless it is listed as 'not found in static HTML' AND a screenshot or search result confirms the absence; otherwise say it could not be verified.
- Always provide exactly 5 items in pillarScores covering these 5 exact IDs in order: "first_screen", "local_fit", "trust_proof", "checkout_friction", "upsell_aov".
- Always provide exactly 3 items in criticalFrictionPoints (highest conversion impact first).
- Always provide exactly 2 items in quickWins (low effort, immediate implementation this week).
- Format abTestHypothesis.fullStatement strictly following this template in the target language:
  - English: "If we change [X] to [Y], then [Metric] will improve because [Reason]."
  - Polish: "Jeśli zmienimy [X] na [Y], to [Metryka] wzrośnie, ponieważ [Powód]."
  - Ukrainian: "Якщо ми змінимо [X] на [Y], то [Метрика] покращиться, оскільки [Причина]."${
    funnelAnalysis && funnelAnalysis.steps.length > 0
      ? `\n\n${describeFunnelForPrompt(funnelAnalysis)}`
      : ''
  }`;
}

export interface PromptInput {
  targetLanguageLabel: string;
  platform: PlatformDetection;
  sanitizedUrl?: string;
  slugContext: string;
  extractedData: ExtractedUrlData | null;
  imageCount: number;
  context: string;
}

const CATEGORY_TITLES: Record<DetectedSignal['category'], string> = {
  payment: 'Payment',
  delivery: 'Delivery',
  trust: 'Trust & EU regulation',
};

/**
 * Renders PL/EU marker facts. Detected markers are stated as confirmed; the rest are explicitly
 * "not found in static HTML" (which does NOT prove absence — widgets often load via JS).
 */
export function buildSignalsSegment(signals: readonly DetectedSignal[]): string {
  const found = new Set(signals.map((s) => s.id));
  const lines: string[] = [];
  for (const category of Object.keys(CATEGORY_TITLES) as Array<DetectedSignal['category']>) {
    const inCategory = ALL_SIGNALS.filter((s) => s.category === category);
    const present = inCategory.filter((s) => found.has(s.id)).map((s) => s.label);
    const missing = inCategory.filter((s) => !found.has(s.id)).map((s) => s.label);
    lines.push(
      `- ${CATEGORY_TITLES[category]}: CONFIRMED PRESENT: ${present.join(', ') || 'none'} | not found in static HTML (unverified, may load dynamically): ${missing.join(', ') || 'none'}`,
    );
  }
  return `VERIFIED SIGNALS from page HTML/scripts (confirmed facts — do not invent or contradict):\n${lines.join('\n')}`;
}

/** Builds the user-turn text prompt (segments joined by blank lines). */
export function buildPromptText(input: PromptInput): string {
  const { targetLanguageLabel, platform, sanitizedUrl, slugContext, extractedData, imageCount, context } =
    input;

  const promptSegments: string[] = [
    `Target output language: ${targetLanguageLabel}. Write EVERY single JSON string field strictly in ${targetLanguageLabel}.`,
    `Platform classification: ${platform.category.toUpperCase()} (${platform.platformName}).`,
  ];

  if (sanitizedUrl) {
    promptSegments.push(`Sanitized target URL: ${sanitizedUrl}`);
    if (slugContext) {
      promptSegments.push(`URL path/slug keywords: ${slugContext}`);
    }
    if (extractedData?.fetchStatus === 'ok' && extractedData.metadataText) {
      promptSegments.push(
        `Extracted lightweight page metadata (capped at 5000 chars):\n${extractedData.metadataText}`,
      );
      promptSegments.push(buildSignalsSegment(extractedData.signals));
      promptSegments.push(
        'Use both the extracted metadata above AND Google Search Grounding to verify live store positioning, pricing, delivery options (InPost / Smart!), and payment methods.',
      );
    } else {
      promptSegments.push(
        `Direct HTML metadata fetch status: ${extractedData?.fetchStatus ?? 'unavailable'}${
          extractedData?.httpStatus ? ` (HTTP ${extractedData.httpStatus})` : ''
        }. Direct scraping was blocked or unavailable — rely on Google Search Grounding for "${sanitizedUrl}" and URL slug context to retrieve live product details, pricing, delivery options (InPost/Smart!), and store positioning.`,
      );
    }
  }

  if (imageCount > 0) {
    promptSegments.push(
      `Visual screenshots attached: ${imageCount}. Inspect all visible UI elements, CTA contrast, cookie banners, trust badges, and layout hierarchy.`,
    );
  }

  if (context) {
    promptSegments.push(`Additional context from user: "${context}".`);
  }

  promptSegments.push('Perform the 5-pillar CRO audit now.');
  return promptSegments.join('\n\n');
}


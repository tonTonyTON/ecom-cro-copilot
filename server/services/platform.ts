import type { DetectedSignal, PlatformCategory, SignalCategory } from '../../src/types/audit.ts';

export interface PlatformDetection {
  category: PlatformCategory;
  platformName: string;
}

interface HostRule {
  name: string;
  category: PlatformCategory;
  test: (h: string) => boolean;
}

const isHost = (h: string, domain: string): boolean => h === domain || h.endsWith(`.${domain}`);

/** Hostname-based detection (marketplaces and well-known retailers). Order matters. */
const HOST_RULES: readonly HostRule[] = [
  { name: 'Allegro', category: 'marketplace', test: (h) => h.includes('allegro.') },
  { name: 'OLX', category: 'marketplace', test: (h) => isHost(h, 'olx.pl') || isHost(h, 'olx.ua') },
  { name: 'Amazon', category: 'marketplace', test: (h) => h.includes('amazon.') },
  { name: 'Rozetka', category: 'marketplace', test: (h) => isHost(h, 'rozetka.com.ua') },
  { name: 'Prom.ua', category: 'marketplace', test: (h) => isHost(h, 'prom.ua') },
  { name: 'Empik Marketplace', category: 'marketplace', test: (h) => isHost(h, 'empik.com') },
  { name: 'Erli', category: 'marketplace', test: (h) => isHost(h, 'erli.pl') },
  { name: 'Ceneo', category: 'marketplace', test: (h) => isHost(h, 'ceneo.pl') },
  { name: 'MakeUp', category: 'standalone', test: (h) => isHost(h, 'makeup.com.ua') || isHost(h, 'makeup.ua') },
  { name: 'Notino', category: 'standalone', test: (h) => h.startsWith('notino.') || h.includes('.notino.') },
  { name: 'Shopify', category: 'standalone', test: (h) => isHost(h, 'myshopify.com') },
];

const OTHER_MARKETPLACE_FRAGMENTS = ['aliexpress.', 'temu.com', 'ebay.', 'etsy.com', 'vinted.'];

interface HtmlRule {
  name: string;
  patterns: readonly RegExp[];
}

/** Ordered HTML fingerprints; first match wins. Applied to lower-cased raw HTML. */
const HTML_RULES: readonly HtmlRule[] = [
  { name: 'Shopify', patterns: [/cdn\.shopify\.com/, /shopify\.shop/, /window\.shopify\b/] },
  { name: 'WooCommerce', patterns: [/woocommerce/, /wp-content\/plugins\/woocommerce/] },
  { name: 'PrestaShop', patterns: [/prestashop/, /\/modules\/ps_/] },
  { name: 'Magento', patterns: [/magento/, /mage\/cookies/, /\/static\/version\d+\//, /data-mage-init/] },
  { name: 'Shoper', patterns: [/shoper\.pl/, /shoperapp/, /shoper-cdn/, /\/userdata\/public\/gfx\//] },
  { name: 'IdoSell', patterns: [/iai-shop/, /idosell/, /iai\.pl/] },
  { name: 'BaseLinker', patterns: [/baselinker/] },
];

export function detectPlatformFromHtml(lowerHtml: string): string | null {
  for (const rule of HTML_RULES) {
    if (rule.patterns.some((p) => p.test(lowerHtml))) return rule.name;
  }
  return null;
}

export function detectPlatform(hostname: string, htmlHint?: string | null): PlatformDetection {
  const h = hostname.toLowerCase();

  for (const rule of HOST_RULES) {
    if (rule.test(h)) return { category: rule.category, platformName: rule.name };
  }
  if (OTHER_MARKETPLACE_FRAGMENTS.some((f) => h.includes(f))) {
    return { category: 'marketplace', platformName: hostname };
  }
  if (htmlHint) {
    return { category: 'standalone', platformName: htmlHint };
  }
  return { category: 'standalone', platformName: 'Standalone Store' };
}

// ---------------------------------------------------------------------------
// Local PL/EU e-commerce markers
// ---------------------------------------------------------------------------

interface SignalRule {
  id: string;
  label: string;
  category: SignalCategory;
  pattern: RegExp;
}

const SIGNAL_RULES: readonly SignalRule[] = [
  // Payments
  { id: 'blik', label: 'BLIK', category: 'payment', pattern: /\bblik\b/ },
  { id: 'paypo', label: 'PayPo', category: 'payment', pattern: /paypo/ },
  { id: 'klarna', label: 'Klarna', category: 'payment', pattern: /klarna/ },
  { id: 'p24', label: 'Przelewy24 (P24)', category: 'payment', pattern: /przelewy\s?24|\bp24[._-]/ },
  { id: 'payu', label: 'PayU', category: 'payment', pattern: /\bpayu\b/ },
  { id: 'apple_pay', label: 'Apple Pay', category: 'payment', pattern: /apple[\s_-]?pay/ },
  { id: 'google_pay', label: 'Google Pay', category: 'payment', pattern: /google[\s_-]?pay|googlepay|\bgpay\b/ },
  // Delivery
  { id: 'inpost', label: 'InPost / Paczkomaty', category: 'delivery', pattern: /inpost|paczkomat/ },
  { id: 'dpd', label: 'DPD', category: 'delivery', pattern: /\bdpd\b/ },
  { id: 'dhl', label: 'DHL', category: 'delivery', pattern: /\bdhl\b/ },
  { id: 'orlen_paczka', label: 'Orlen Paczka', category: 'delivery', pattern: /orlen[\s_-]?paczka/ },
  {
    id: 'free_shipping_threshold',
    label: 'Free shipping threshold',
    category: 'delivery',
    pattern:
      /(?:darmow\w+|bezpłatn\w+)\s+(?:dostaw\w+|wysyłk\w+)\s+(?:już\s+)?(?:od|przy\s+zamówieniach\s+od|powyżej)\s*\d|free\s+(?:shipping|delivery)\s+(?:over|from|above|on\s+orders\s+over)\s*\D{0,3}\d|безкоштовн\w+\s+доставк\w+\s+(?:від|при|понад)\s*\d/,
  },
  // Trust & regulation (Omnibus / EU)
  {
    id: 'omnibus',
    label: 'Omnibus (lowest price from 30 days)',
    category: 'trust',
    pattern:
      /najniższ\w+\s+cen\w+[^.<>]{0,40}30\s*dni|lowest\s+price[^.<>]{0,40}30\s+days|omnibus|найнижч\w+\s+цін\w+[^.<>]{0,40}30/,
  },
  { id: 'rodo_gdpr', label: 'RODO / GDPR', category: 'trust', pattern: /\brodo\b|\bgdpr\b|2016\/679/ },
  {
    id: 'returns_14d',
    label: 'Returns: 14 days',
    category: 'trust',
    pattern:
      /\b14\s*(?:dni|days|днів|дн)\b[^.<>]{0,60}(?:zwrot|odstąpi|return|повернен)|(?:zwrot|odstąpi|return|повернен)[^.<>]{0,60}\b14\s*(?:dni|days|днів|дн)\b/,
  },
  {
    id: 'returns_30d',
    label: 'Returns: 30 days',
    category: 'trust',
    pattern:
      /\b30\s*(?:dni|days|днів|дн)\b[^.<>]{0,60}(?:zwrot|odstąpi|return|повернен)|(?:zwrot|odstąpi|return|повернен)[^.<>]{0,60}\b30\s*(?:dni|days|днів|дн)\b/,
  },
  { id: 'nip_regon', label: 'NIP / REGON', category: 'trust', pattern: /\b(?:nip|regon)\b/ },
];

/** Every marker the detector can report, for "checked but not found" listings. */
export const ALL_SIGNALS: readonly DetectedSignal[] = SIGNAL_RULES.map(({ id, label, category }) => ({
  id,
  label,
  category,
}));

/** Scans lower-cased HTML + visible text and returns the markers that are present. */
export function detectLocalMarkers(lowerText: string): DetectedSignal[] {
  return SIGNAL_RULES.filter((rule) => rule.pattern.test(lowerText)).map(
    ({ id, label, category }) => ({ id, label, category }),
  );
}

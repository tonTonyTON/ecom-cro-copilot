import type { FunnelInput } from '../types/audit.ts';

/** Raw text values of the optional funnel form (kept as strings so inputs stay editable). */
export interface FunnelFormValues {
  sessions: string;
  productViews: string;
  addToCart: string;
  checkoutStart: string;
  purchases: string;
  avgOrderValue: string;
  currency: string;
}

export const EMPTY_FUNNEL_FORM: FunnelFormValues = {
  sessions: '',
  productViews: '',
  addToCart: '',
  checkoutStart: '',
  purchases: '',
  avgOrderValue: '',
  currency: 'PLN',
};

const NUMERIC_KEYS = ['sessions', 'productViews', 'addToCart', 'checkoutStart', 'purchases', 'avgOrderValue'] as const;

function parseNonNegative(raw: string): number | undefined {
  const normalized = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (normalized === '') return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Returns a non-empty message when a typed value is not a valid non-negative number. */
export function funnelFormError(form: FunnelFormValues): string | null {
  for (const key of NUMERIC_KEYS) {
    if (form[key].trim() !== '' && parseNonNegative(form[key]) === undefined) {
      return 'Funnel values must be non-negative numbers.';
    }
  }
  const order = NUMERIC_KEYS.slice(0, 5);
  for (let i = 1; i < order.length; i++) {
    const prev = parseNonNegative(form[order[i - 1]]);
    const next = parseNonNegative(form[order[i]]);
    if (prev !== undefined && next !== undefined && next > prev) {
      return 'Each funnel step cannot be larger than the step before it.';
    }
  }
  return null;
}

/** Converts form strings to the API payload; `undefined` when nothing (valid) was entered. */
export function funnelFormToInput(form: FunnelFormValues): FunnelInput | undefined {
  const input: FunnelInput = {};
  for (const key of NUMERIC_KEYS) {
    const value = parseNonNegative(form[key]);
    if (value !== undefined) input[key] = value;
  }
  if (Object.keys(input).length === 0) return undefined;
  const currency = form.currency.trim();
  if (currency) input.currency = currency;
  return input;
}

import type { AuditLanguage, FunnelInput } from '../../src/types/audit.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_CONTEXT_LENGTH,
  MAX_IMAGES,
  MAX_IMAGE_BYTES,
  MAX_URL_LENGTH,
  TRACKING_QUERY_PARAMS,
} from '../config.ts';
import { isBlockedHostnameSyntax } from './ssrf.ts';

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface ValidatedImage {
  mimeType: AllowedImageMimeType;
  /** Raw base64 without data URL prefix. */
  data: string;
}

export interface ValidatedAuditRequest {
  rawUrl: string;
  images: ValidatedImage[];
  context: string;
  language: AuditLanguage;
  funnel?: FunnelInput;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAllowedMimeType(value: string): value is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

function isAuditLanguage(value: unknown): value is AuditLanguage {
  return value === 'pl' || value === 'uk' || value === 'en';
}

/** Detects the real image type from magic bytes. */
function detectMimeFromMagicBytes(buf: Buffer): AllowedImageMimeType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function validateImage(raw: unknown): ValidationResult<ValidatedImage> {
  const invalidPayload = 'Invalid screenshot payload. Please re-upload your image(s).';
  if (!isRecord(raw) || typeof raw.data !== 'string' || typeof raw.mimeType !== 'string') {
    return { ok: false, error: invalidPayload };
  }
  const { data, mimeType } = raw;
  if (data === '' || mimeType === '') {
    return { ok: false, error: invalidPayload };
  }

  const normalizedMime = mimeType.toLowerCase();
  if (!isAllowedMimeType(normalizedMime)) {
    return { ok: false, error: 'Unsupported image type. Allowed: JPEG, PNG, WEBP.' };
  }

  if (data.length % 4 !== 0 || !BASE64_PATTERN.test(data)) {
    return { ok: false, error: invalidPayload };
  }

  // Check size before allocating the decoded buffer.
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  const decodedSize = (data.length / 4) * 3 - padding;
  if (decodedSize > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Each screenshot must be 4 MB or smaller.' };
  }

  const buffer = Buffer.from(data, 'base64');
  const detected = detectMimeFromMagicBytes(buffer);
  if (detected === null || detected !== normalizedMime) {
    return { ok: false, error: 'Screenshot content does not match its declared image type.' };
  }

  return { ok: true, value: { mimeType: normalizedMime, data } };
}

const FUNNEL_COUNT_KEYS = ['sessions', 'productViews', 'addToCart', 'checkoutStart', 'purchases'] as const;
const MAX_FUNNEL_VALUE = 1_000_000_000_000;

function readNonNegative(source: Record<string, unknown>, key: string): ValidationResult<number | undefined> {
  const raw = source[key];
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined };
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > MAX_FUNNEL_VALUE) {
    return { ok: false, error: `Funnel field "${key}" must be a non-negative number.` };
  }
  return { ok: true, value: raw };
}

/** Validates the optional funnel block. Returns `undefined` when absent or empty. */
function validateFunnel(raw: unknown): ValidationResult<FunnelInput | undefined> {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!isRecord(raw)) return { ok: false, error: 'Funnel data must be an object.' };

  const funnel: FunnelInput = {};
  for (const key of FUNNEL_COUNT_KEYS) {
    const result = readNonNegative(raw, key);
    if (!result.ok) return result;
    if (result.value !== undefined) funnel[key] = result.value;
  }
  const aov = readNonNegative(raw, 'avgOrderValue');
  if (!aov.ok) return aov;
  if (aov.value !== undefined) funnel.avgOrderValue = aov.value;

  // A later step cannot exceed the step right before it.
  for (let i = 1; i < FUNNEL_COUNT_KEYS.length; i++) {
    const prev = funnel[FUNNEL_COUNT_KEYS[i - 1]];
    const next = funnel[FUNNEL_COUNT_KEYS[i]];
    if (prev !== undefined && next !== undefined && next > prev) {
      return {
        ok: false,
        error: `Funnel field "${FUNNEL_COUNT_KEYS[i]}" cannot exceed "${FUNNEL_COUNT_KEYS[i - 1]}".`,
      };
    }
  }

  if (raw.currency !== undefined && raw.currency !== null && raw.currency !== '') {
    if (typeof raw.currency !== 'string' || !/^[\p{L}$€£₴]{1,5}$/u.test(raw.currency.trim())) {
      return { ok: false, error: 'Funnel currency must be a short code such as PLN, EUR or USD.' };
    }
    funnel.currency = raw.currency.trim().toUpperCase();
  }

  return { ok: true, value: Object.keys(funnel).length > 0 ? funnel : undefined };
}

/** Validates and narrows the untrusted POST /api/audit JSON body. */
export function validateAuditRequest(body: unknown): ValidationResult<ValidatedAuditRequest> {
  const source: Record<string, unknown> = isRecord(body) ? body : {};

  const rawUrl = typeof source.url === 'string' ? source.url.trim() : '';
  if (rawUrl.length > MAX_URL_LENGTH) {
    return { ok: false, error: `URL is too long (max ${MAX_URL_LENGTH} characters).` };
  }

  const context = typeof source.context === 'string' ? source.context.trim() : '';
  if (context.length > MAX_CONTEXT_LENGTH) {
    return { ok: false, error: `Context is too long (max ${MAX_CONTEXT_LENGTH} characters).` };
  }

  const rawImages: unknown[] = Array.isArray(source.images) ? source.images : [];

  if (!rawUrl && rawImages.length === 0) {
    return {
      ok: false,
      error: 'Please enter a valid URL or attach at least 1 screenshot to run a CRO audit.',
    };
  }

  if (rawImages.length > MAX_IMAGES) {
    return { ok: false, error: 'A maximum of 2 screenshots per audit is supported.' };
  }

  const images: ValidatedImage[] = [];
  for (const raw of rawImages) {
    const result = validateImage(raw);
    if (!result.ok) return result;
    images.push(result.value);
  }

  const selectedLang = source.reportLanguage ?? source.language;
  const language: AuditLanguage = isAuditLanguage(selectedLang) ? selectedLang : 'pl';

  const funnel = validateFunnel(source.funnel);
  if (!funnel.ok) return funnel;

  return {
    ok: true,
    value: { rawUrl, images, context, language, ...(funnel.value ? { funnel: funnel.value } : {}) },
  };
}

export interface SanitizedUrl {
  sanitizedUrl: string;
  hostname: string;
  slugContext: string;
}

/** Normalizes the user URL, strips tracking params and rejects obviously non-public hostnames (sync checks only). */
export function sanitizeAuditUrl(rawUrl: string): SanitizedUrl {
  const trimmed = rawUrl.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProtocol);

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }

  if (!parsed.hostname || !parsed.hostname.includes('.') || isBlockedHostnameSyntax(parsed.hostname)) {
    throw new Error('Please enter a valid public store or marketplace URL.');
  }

  const keysToDelete: string[] = [];
  parsed.searchParams.forEach((_value, key) => {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lowerKey)) {
      keysToDelete.push(key);
    }
  });
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }
  parsed.hash = '';

  const slugTokens = decodeURIComponent(parsed.pathname)
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    sanitizedUrl: parsed.toString(),
    hostname: parsed.hostname.toLowerCase(),
    slugContext: slugTokens,
  };
}

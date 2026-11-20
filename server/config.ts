import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AuditLanguage } from '../src/types/audit.ts';

function intFromEnv(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= min ? parsed : fallback;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.resolve(currentDir, '..');
export const DIST_PATH = path.resolve(PROJECT_ROOT, 'dist');

export const PORT = Number(process.env.PORT) || 3000;
export const IS_PRODUCTION = process.env.NODE_ENV === 'production';

/** Number of reverse-proxy hops to trust for client IP (needed for correct per-IP rate limiting). 0 = none. */
export const TRUST_PROXY_HOPS = intFromEnv('TRUST_PROXY', 0, 0);

function listFromEnv(name: string, fallback: readonly string[]): string[] {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return [...fallback];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';

/** Ordered backup models tried when the primary returns 503 / 429 / 404 (comma-separated in env). */
export const GEMINI_FALLBACK_MODELS: readonly string[] = listFromEnv('GEMINI_FALLBACK_MODELS', [
  'gemini-3.5-flash-lite',
]);

/** Extra attempts per model on 503 (high demand), and the pause between them. */
export const GEMINI_503_RETRIES = 2;
export const GEMINI_RETRY_DELAY_MS = Number(process.env.GEMINI_RETRY_DELAY_MS) || 1750;

/** Hard limit for ONE Gemini call; on expiry the call is aborted and the cascade moves to the next model. */
export const GEMINI_TIMEOUT_MS = intFromEnv('GEMINI_TIMEOUT_MS', 30_000);
/** Hard limit for the whole model cascade (all models, retries, parse-retry); expiry → HTTP 504. */
export const GEMINI_TOTAL_TIMEOUT_MS = intFromEnv('GEMINI_TOTAL_TIMEOUT_MS', 60_000);
/** Max time an audit may wait in the semaphore queue before being rejected with 503. */
export const QUEUE_WAIT_TIMEOUT_MS = intFromEnv('QUEUE_WAIT_TIMEOUT_MS', 15_000);

// --- Scraping ---
export const FETCH_TIMEOUT_MS = 4000;
export const MAX_METADATA_CHARS = 5000;
export const MAX_RESPONSE_BYTES = 350_000;
export const MAX_REDIRECTS = 3;
export const ALLOWED_PORTS: ReadonlySet<string> = new Set(['80', '443']);

// --- Request limits ---
export const JSON_BODY_LIMIT = '11mb'; // 2 images × 4 MB → ~10.7 MB as base64
export const MAX_URL_LENGTH = 2048;
export const MAX_CONTEXT_LENGTH = 2000;
export const MAX_IMAGES = 2;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// --- Abuse protection ---
export const RATE_LIMIT_WINDOW_MS = intFromEnv('RATE_LIMIT_WINDOW_MS', 10 * 60 * 1000);
export const RATE_LIMIT_MAX = intFromEnv('RATE_LIMIT_MAX', 10);
export const MAX_CONCURRENT_AUDITS = intFromEnv('MAX_CONCURRENT_AUDITS', 3);
/** Optional bearer token. When empty/unset, /api/audit is open. */
export const AUDIT_ACCESS_TOKEN = process.env.AUDIT_ACCESS_TOKEN?.trim() || undefined;

export const LANGUAGE_LABELS: Record<AuditLanguage, string> = {
  pl: 'Polish (Polski)',
  uk: 'Ukrainian (Українська)',
  en: 'English',
};

export const TRACKING_QUERY_PARAMS: ReadonlySet<string> = new Set([
  'offerid',
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'yclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  '_hsenc',
  '_hsmi',
  'ref',
  'referer',
  'referrer',
  'sid',
  'sessionid',
  'session_id',
  'phpsessid',
  'jsessionid',
  'aff_id',
  'affiliate',
  'partner',
  'epik',
  'igshid',
  'srsltid',
  'sclid',
  'ttclid',
  'li_fat_id',
  'reco_id',
  'bi_s',
  'bi_c',
  'bi_m',
  'smclient',
  'smtag',
]);

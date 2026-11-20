import {
  FETCH_TIMEOUT_MS,
  MAX_METADATA_CHARS,
  MAX_REDIRECTS,
  MAX_RESPONSE_BYTES,
} from '../config.ts';
import type { DetectedSignal } from '../../src/types/audit.ts';
import { assertPublicUrl } from '../security/ssrf.ts';
import { detectLocalMarkers, detectPlatformFromHtml } from './platform.ts';
import type { AuditWarning } from './warnings.ts';

export interface ExtractedUrlData {
  fetchStatus: 'ok' | 'blocked' | 'timeout' | 'non_html' | 'error';
  httpStatus?: number;
  metadataText: string;
  htmlPlatformHint: string | null;
  /** PL/EU markers confirmed in the fetched HTML/scripts (empty unless fetchStatus is 'ok'). */
  signals: DetectedSignal[];
  warnings: AuditWarning[];
}

function emptyResult(
  fetchStatus: ExtractedUrlData['fetchStatus'],
  httpStatus?: number,
  warnings: AuditWarning[] = [],
): ExtractedUrlData {
  return {
    fetchStatus,
    ...(httpStatus !== undefined ? { httpStatus } : {}),
    metadataText: '',
    htmlPlatformHint: null,
    signals: [],
    warnings,
  };
}

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

const REQUEST_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7',
};

class TooManyRedirectsError extends Error {
  constructor() {
    super('Too many redirects.');
    this.name = 'TooManyRedirectsError';
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ');
}

function stripAllHtml(input: string): string {
  return decodeHtmlEntities(
    input
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function extractAttr(tag: string, attrName: string): string {
  const regex = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(regex);
  return decodeHtmlEntities((match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim());
}

/**
 * GET with manual redirect handling: every hop (including the first URL) passes assertPublicUrl,
 * and at most MAX_REDIRECTS redirects are followed.
 * See the DNS-rebinding note on assertPublicUrl for the residual risk of this approach.
 */
async function fetchWithSafeRedirects(startUrl: string, signal: AbortSignal): Promise<Response> {
  let currentUrl = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(currentUrl);

    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: REQUEST_HEADERS,
    });

    if (!REDIRECT_STATUSES.has(response.status)) {
      return response;
    }

    await response.body?.cancel().catch(() => undefined);

    const location = response.headers.get('location');
    if (!location) return response;

    // Relative Location headers resolve against the current URL; the result is re-validated at loop start.
    currentUrl = new URL(location, currentUrl).toString();
  }

  throw new TooManyRedirectsError();
}

/** Reads at most `maxBytes` of the body, aborting the stream once the cap is hit. */
async function readBodyCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - total;
      const chunk = value.length > remaining ? value.subarray(0, remaining) : value;
      chunks.push(chunk);
      total += chunk.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  return Buffer.concat(chunks).toString('utf-8');
}

export async function extractLightweightMetadata(url: string): Promise<ExtractedUrlData> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetchWithSafeRedirects(url, controller.signal);

    if (response.status === 403 || response.status === 429 || response.status === 503) {
      await response.body?.cancel().catch(() => undefined);
      return emptyResult('blocked', response.status, [{ code: 'metadata_blocked', detail: `HTTP ${response.status}` }]);
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return emptyResult('error', response.status, [{ code: 'metadata_blocked', detail: `HTTP ${response.status}` }]);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      await response.body?.cancel().catch(() => undefined);
      return emptyResult('non_html', response.status);
    }

    // Stream up to ~350KB of HTML to keep extraction fast and memory-safe
    const rawHtml = await readBodyCapped(response, MAX_RESPONSE_BYTES);

    // Detect anti-bot challenge pages (Cloudflare, DataDome, Allegro captcha)
    const lowerHtml = rawHtml.toLowerCase();
    if (
      lowerHtml.includes('cf-browser-verification') ||
      lowerHtml.includes('just a moment...') ||
      lowerHtml.includes('captcha-delivery.com') ||
      lowerHtml.includes('datadome')
    ) {
      return emptyResult('blocked', response.status, [{ code: 'metadata_blocked' }]);
    }

    // Lightweight platform fingerprinting before stripping scripts
    const htmlPlatformHint = detectPlatformFromHtml(lowerHtml);

    const sections: string[] = [];
    const warnings: AuditWarning[] = [];

    // 1. Extract <title>
    const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch?.[1]) {
      const cleanTitle = stripAllHtml(titleMatch[1]);
      if (cleanTitle) sections.push(`Title: ${cleanTitle}`);
    }

    // 2. Extract meta description and OpenGraph / product meta tags
    const metaTags = rawHtml.match(/<meta\b[^>]*>/gi) || [];
    const metaLines: string[] = [];
    for (const tag of metaTags) {
      const name = extractAttr(tag, 'name').toLowerCase();
      const prop = extractAttr(tag, 'property').toLowerCase();
      const content = stripAllHtml(extractAttr(tag, 'content'));
      if (!content) continue;

      if (name === 'description' || prop.startsWith('og:') || prop.startsWith('product:')) {
        const key = prop || name;
        metaLines.push(`${key}: ${content}`);
      }
    }
    if (metaLines.length > 0) {
      sections.push(`Meta/OG:\n${metaLines.slice(0, 15).join('\n')}`);
    }

    // 3. Extract JSON-LD structured product data BEFORE stripping scripts
    const jsonLdMatches = [
      ...rawHtml.matchAll(
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
      ),
    ];
    const jsonLdSummaries: string[] = [];
    let malformedJsonLd = 0;
    for (const m of jsonLdMatches.slice(0, 3)) {
      const rawJson = (m[1] || '').trim();
      if (!rawJson) continue;
      try {
        const parsed: unknown = JSON.parse(rawJson);
        jsonLdSummaries.push(JSON.stringify(parsed).slice(0, 1800));
      } catch (jsonErr: unknown) {
        malformedJsonLd++;
        console.warn(
          `Malformed JSON-LD skipped for ${url}: ${jsonErr instanceof Error ? jsonErr.message : String(jsonErr)}`,
        );
      }
    }
    if (malformedJsonLd > 0) {
      warnings.push({ code: 'jsonld_parse_failed', detail: `${malformedJsonLd}` });
    }
    if (jsonLdSummaries.length > 0) {
      sections.push(`JSON-LD:\n${jsonLdSummaries.join('\n')}`);
    }

    // 4. Strip <script>, <style>, <svg> and extract primary headings (h1, h2)
    const strippedScripts = rawHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

    const headingMatches = [
      ...strippedScripts.matchAll(/<(h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/gi),
    ];
    const headings: string[] = [];
    for (const hm of headingMatches.slice(0, 15)) {
      const tagLevel = hm[1].toUpperCase();
      const cleanHeading = stripAllHtml(hm[2]);
      if (cleanHeading && cleanHeading.length > 1) {
        headings.push(`${tagLevel}: ${cleanHeading}`);
      }
    }
    if (headings.length > 0) {
      sections.push(`Headings:\n${headings.join('\n')}`);
    }

    const combined = sections.join('\n\n').slice(0, MAX_METADATA_CHARS);

    // PL/EU markers are matched against raw HTML (scripts, widgets, attributes) plus visible text.
    const signals = detectLocalMarkers(`${lowerHtml} ${stripAllHtml(rawHtml).toLowerCase()}`);

    return {
      fetchStatus: 'ok',
      httpStatus: response.status,
      metadataText: combined,
      htmlPlatformHint,
      signals,
      warnings,
    };
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.warn(
      `Metadata fetch failed for ${url}: ${isAbort ? 'timeout' : err instanceof Error ? err.message : String(err)}`,
    );
    return emptyResult(isAbort ? 'timeout' : 'error', undefined, [{ code: 'metadata_unavailable' }]);
  } finally {
    clearTimeout(timeout);
  }
}


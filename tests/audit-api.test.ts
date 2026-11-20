import dns from 'node:dns';
import type { GenerateContentResponse } from '@google/genai';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditReport } from '../src/types/audit.ts';
import type { AuditModelRun } from '../server/services/gemini.ts';
import type { ExtractedUrlData } from '../server/services/scrape.ts';

// Keep the 503 retry pause tiny in tests (must be set before config.ts is evaluated).
vi.hoisted(() => {
  process.env.GEMINI_RETRY_DELAY_MS = '5';
});

// No real Gemini / network calls: mock the model service and the HTML scraper.
vi.mock('../server/services/gemini.ts', () => ({
  runAuditModel: vi.fn(),
  getErrorStatus: (): undefined => undefined,
}));
const generateContentMock = vi.hoisted(() => vi.fn());
vi.mock('@google/genai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: vi.fn(function () {
    return { models: { generateContent: generateContentMock } };
  }),
}));
vi.mock('../server/services/scrape.ts', () => ({
  extractLightweightMetadata: vi.fn(),
}));

import { createApp } from '../server/app.ts';
import { runAuditModel } from '../server/services/gemini.ts';
import { extractLightweightMetadata } from '../server/services/scrape.ts';

const runAuditModelMock = vi.mocked(runAuditModel);
const scrapeMock = vi.mocked(extractLightweightMetadata);

const PILLAR_IDS = ['first_screen', 'local_fit', 'trust_proof', 'checkout_friction', 'upsell_aov'] as const;

function pillar(id: string, score = 70): Record<string, unknown> {
  return { id, name: `Pillar ${id}`, score, status: 'needs_work', observation: `Observation for ${id}` };
}

function modelPayload(pillarIds: readonly string[] = PILLAR_IDS): Record<string, unknown> {
  return {
    detectedContext: 'Mobile PDP · Shopify · PL',
    conversionScore: 64,
    executiveSummary: 'Checkout friction is the main bottleneck.',
    pillarScores: pillarIds.map((id) => pillar(id)),
    criticalFrictionPoints: [1, 2, 3].map((n) => ({
      title: `Friction ${n}`, pillar: 'Checkout', problem: 'p', whyItHurts: 'w', exactFix: 'f', priority: 'P0',
    })),
    quickWins: [1, 2].map((n) => ({
      title: `Win ${n}`, effort: '1h', expectedImpact: 'i', implementation: 'impl', priority: 'P1',
    })),
    abTestHypothesis: {
      changeFrom: 'a', changeTo: 'b', metric: 'CR', reason: 'r', fullStatement: 'If we change a to b, then CR will improve because r.',
    },
  };
}

function modelRun(payload: Record<string, unknown>, withSources = false): AuditModelRun {
  const response = {
    text: JSON.stringify(payload),
    candidates: withSources
      ? [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://example.org/a', title: 'A' } }] } }]
      : [],
  } as unknown as GenerateContentResponse;
  return { response, warnings: [], groundingUsed: withSources };
}

function okScrape(): ExtractedUrlData {
  return { fetchStatus: 'ok', metadataText: 'title: Shop', htmlPlatformHint: null, signals: [], warnings: [] };
}

const PNG_BASE64 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(60)]).toString('base64');
const screenshotBody = { images: [{ data: PNG_BASE64, mimeType: 'image/png' }], reportLanguage: 'en' };

const app = createApp();

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
    { address: '93.184.216.34', family: 4 },
  ] as unknown as Awaited<ReturnType<typeof dns.promises.lookup>>);
  scrapeMock.mockResolvedValue(okScrape());
});

afterEach(() => {
  vi.restoreAllMocks();
  runAuditModelMock.mockReset();
  scrapeMock.mockReset();
});

describe('POST /api/audit', () => {
  it('falls back to a backup model on 503 and reports it in warnings', async () => {
    const actual = await vi.importActual<typeof import('../server/services/gemini.ts')>(
      '../server/services/gemini.ts',
    );
    process.env.GEMINI_API_KEY = 'test-key';
    runAuditModelMock.mockImplementation(actual.runAuditModel);
    generateContentMock
      // primary: 1 attempt + 2 retries all hit 503, then the fallback model succeeds
      .mockRejectedValueOnce(Object.assign(new Error('The model is overloaded'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('The model is overloaded'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('The model is overloaded'), { status: 503 }))
      .mockResolvedValueOnce(modelRun(modelPayload()).response);

    const res = await request(app).post('/api/audit').send(screenshotBody);

    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(4);
    const models = generateContentMock.mock.calls.map((c) => (c[0] as { model: string }).model);
    expect(models[0]).toBe(models[1]);
    expect(models[1]).toBe(models[2]);
    expect(models[3]).not.toBe(models[0]);
    const report = (res.body as { report: AuditReport }).report;
    expect(report.warnings?.some((w) => w.includes(models[3]))).toBe(true);
    generateContentMock.mockReset();
  });

  it('returns 200 with a normalized 5-pillar report', async () => {
    runAuditModelMock.mockResolvedValue(modelRun(modelPayload()));

    const res = await request(app).post('/api/audit').send(screenshotBody);

    expect(res.status).toBe(200);
    const report = (res.body as { report: AuditReport }).report;
    expect(report.pillarScores.map((p) => p.id)).toEqual([...PILLAR_IDS]);
    expect(report.pillarScores[0].score).toBe(7); // 0–100 → 0–10 scale
    expect(report.conversionScore).toBe(6.4);
    expect(report.criticalFrictionPoints).toHaveLength(3);
    expect(report.quickWins).toHaveLength(2);
    expect(report.language).toBe('en');
    expect(report.funnelAnalysis).toBeUndefined(); // backward compatible: no funnel in → none out
    expect(runAuditModelMock).toHaveBeenCalledTimes(1);
  });

  it('works with a public URL (scrape + DNS mocked) and reports high confidence', async () => {
    runAuditModelMock.mockResolvedValue(modelRun(modelPayload(), true));

    const res = await request(app).post('/api/audit').send({ url: 'https://shop.example.com/p/1', reportLanguage: 'en' });

    expect(res.status).toBe(200);
    const report = (res.body as { report: AuditReport }).report;
    expect(report.dataQuality).toBe('complete');
    expect(report.confidence).toBe('high');
    expect(report.warnings).toEqual([]);
    expect(report.groundingSources).toHaveLength(1);
  });

  it('returns 400 for a private IP and never calls the model or scraper', async () => {
    const res = await request(app).post('/api/audit').send({ url: 'http://192.168.1.1/admin' });

    expect(res.status).toBe(400);
    expect((res.body as { error: string }).error).toBeTruthy();
    expect(scrapeMock).not.toHaveBeenCalled();
    expect(runAuditModelMock).not.toHaveBeenCalled();
  });

  it('returns 400 for a loopback IP', async () => {
    const res = await request(app).post('/api/audit').send({ url: 'http://127.0.0.1/' });
    expect(res.status).toBe(400);
  });

  it('returns 413 for an oversized request body', async () => {
    const huge = JSON.stringify({ url: 'https://shop.example.com', context: 'x'.repeat(12 * 1024 * 1024) });

    const res = await request(app).post('/api/audit').set('Content-Type', 'application/json').send(huge);

    expect(res.status).toBe(413);
    expect(runAuditModelMock).not.toHaveBeenCalled();
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/audit').set('Content-Type', 'application/json').send('{ bad json');
    expect(res.status).toBe(400);
  });

  it('normalizes an incomplete model parse: warnings + lowered confidence', async () => {
    // Only 3 of 5 pillars returned (plus a duplicate) with full data sources → degraded.
    const payload = modelPayload(['first_screen', 'first_screen', 'trust_proof']);
    runAuditModelMock.mockResolvedValue(modelRun(payload, true));

    const res = await request(app).post('/api/audit').send({ url: 'https://shop.example.com/p/1', reportLanguage: 'en' });

    expect(res.status).toBe(200);
    const report = (res.body as { report: AuditReport }).report;
    expect(report.pillarScores.map((p) => p.id)).toEqual(['first_screen', 'trust_proof']); // dedup + canonical order
    expect(report.dataQuality).toBe('complete');
    expect(report.confidence).toBe('medium'); // would be 'high' if not degraded
    expect(report.warnings?.length).toBeGreaterThan(0);
  });

  it('retries once on invalid model output and flags it in warnings', async () => {
    const garbage = { response: { text: 'not json at all', candidates: [] } as unknown as GenerateContentResponse, warnings: [], groundingUsed: false };
    runAuditModelMock.mockResolvedValueOnce(garbage).mockResolvedValueOnce(modelRun(modelPayload()));

    const res = await request(app).post('/api/audit').send(screenshotBody);

    expect(res.status).toBe(200);
    expect(runAuditModelMock).toHaveBeenCalledTimes(2);
    expect(((res.body as { report: AuditReport }).report.warnings ?? []).length).toBeGreaterThan(0);
  });

  it('returns 502 when the model fails twice', async () => {
    const garbage = { response: { text: '', candidates: [] } as unknown as GenerateContentResponse, warnings: [], groundingUsed: false };
    runAuditModelMock.mockResolvedValue(garbage);

    const res = await request(app).post('/api/audit').send(screenshotBody);
    expect(res.status).toBe(502);
  });

  it('returns 429 when the model quota is exhausted', async () => {
    runAuditModelMock.mockRejectedValue(new Error('RESOURCE_EXHAUSTED: quota exceeded'));
    const res = await request(app).post('/api/audit').send(screenshotBody);
    expect(res.status).toBe(429);
  });

  it('returns 503 when the model is unavailable', async () => {
    runAuditModelMock.mockRejectedValue(new Error('UNAVAILABLE: high demand'));
    const res = await request(app).post('/api/audit').send(screenshotBody);
    expect(res.status).toBe(503);
  });

  it('includes funnelAnalysis and passes the bottleneck to the system prompt', async () => {
    runAuditModelMock.mockResolvedValue(modelRun(modelPayload()));

    const res = await request(app)
      .post('/api/audit')
      .send({
        ...screenshotBody,
        funnel: { sessions: 10000, productViews: 6000, addToCart: 600, checkoutStart: 150, purchases: 80, avgOrderValue: 200, currency: 'PLN' },
      });

    expect(res.status).toBe(200);
    const report = (res.body as { report: AuditReport }).report;
    expect(report.funnelAnalysis?.bottleneck?.key).toBe('checkoutStart');
    expect(report.funnelAnalysis?.bottleneck?.potentialAdditionalRevenue).toBe(16000);
    const params = runAuditModelMock.mock.calls[0][0];
    expect(params.systemInstruction).toContain('MAIN BOTTLENECK');
  });

  it('returns 400 for an invalid funnel', async () => {
    const res = await request(app).post('/api/audit').send({ ...screenshotBody, funnel: { sessions: -5 } });
    expect(res.status).toBe(400);
    expect(runAuditModelMock).not.toHaveBeenCalled();
  });
});

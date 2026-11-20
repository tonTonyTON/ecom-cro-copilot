import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Must be set before config.ts is evaluated.
vi.hoisted(() => {
  process.env.GEMINI_TIMEOUT_MS = '100';
  process.env.GEMINI_TOTAL_TIMEOUT_MS = '250';
  process.env.GEMINI_RETRY_DELAY_MS = '5';
  process.env.GEMINI_API_KEY = 'test-key';
});

const generateContentMock = vi.hoisted(() => vi.fn());
vi.mock('@google/genai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: vi.fn(function () {
    return { models: { generateContent: generateContentMock } };
  }),
}));

import { createApp } from '../server/app.ts';
import { Semaphore, ServerBusyError, geminiSemaphore } from '../server/security/protection.ts';

const PNG_BASE64 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(60)]).toString('base64');
const body = { images: [{ data: PNG_BASE64, mimeType: 'image/png' }], reportLanguage: 'en' };

const NEVER = (): Promise<never> => new Promise<never>(() => undefined);

function goodResponse(): unknown {
  const pillar = (id: string): object => ({ id, name: id, score: 70, status: 'needs_work', observation: 'o' });
  return {
    text: JSON.stringify({
      detectedContext: 'ctx',
      conversionScore: 64,
      executiveSummary: 's',
      pillarScores: ['first_screen', 'local_fit', 'trust_proof', 'checkout_friction', 'upsell_aov'].map(pillar),
      criticalFrictionPoints: [1, 2, 3].map((n) => ({
        title: `F${n}`, pillar: 'p', problem: 'p', whyItHurts: 'w', exactFix: 'f', priority: 'P0',
      })),
      quickWins: [1, 2].map((n) => ({
        title: `W${n}`, effort: '1h', expectedImpact: 'i', implementation: 'impl', priority: 'P1',
      })),
      abTestHypothesis: { changeFrom: 'a', changeTo: 'b', metric: 'CR', reason: 'r', fullStatement: 'stmt' },
    }),
    candidates: [],
  };
}

const app = createApp();

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  generateContentMock.mockReset();
});

describe('Gemini timeouts', () => {
  it('moves to the next model when one call hangs past GEMINI_TIMEOUT_MS', async () => {
    generateContentMock.mockImplementationOnce(NEVER).mockResolvedValueOnce(goodResponse());

    const res = await request(app).post('/api/audit').send(body);

    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    const calls = generateContentMock.mock.calls.map((c) => c[0] as { model: string; config: { abortSignal: AbortSignal } });
    expect(calls[1].model).not.toBe(calls[0].model);
    expect(calls[0].config.abortSignal.aborted).toBe(true); // the hung call was forcibly aborted
  });

  it('returns 504 when every model hangs (total deadline bounds the cascade)', async () => {
    generateContentMock.mockImplementation(NEVER);

    const started = Date.now();
    const res = await request(app).post('/api/audit').send(body);

    expect(res.status).toBe(504);
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('frees the semaphore slot after a hung call is aborted', async () => {
    generateContentMock.mockImplementation(NEVER);
    await request(app).post('/api/audit').send(body);

    let ran = false;
    await geminiSemaphore.run(async () => {
      ran = true;
    });
    expect(ran).toBe(true);
    // All slots are free again: 3 concurrent tasks start immediately.
    const started: number[] = [];
    const gate = new Promise<void>((r) => setTimeout(r, 20));
    const tasks = [1, 2, 3].map((n) =>
      geminiSemaphore.run(async () => {
        started.push(n);
        await gate;
      }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toHaveLength(3);
    await Promise.all(tasks);
  });
});

describe('client disconnect', () => {
  it('aborts the model call and frees the slot when the client closes the connection', async () => {
    generateContentMock.mockImplementation(NEVER);
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const payload = JSON.stringify(body);
      const req = http.request({
        port,
        method: 'POST',
        path: '/api/audit',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      });
      req.on('error', () => undefined);
      req.end(payload);

      await vi.waitFor(() => expect(generateContentMock).toHaveBeenCalledTimes(1));
      const { config } = generateContentMock.mock.calls[0][0] as { config: { abortSignal: AbortSignal } };
      expect(config.abortSignal.aborted).toBe(false);

      req.destroy(); // client goes away

      await vi.waitFor(() => expect(config.abortSignal.aborted).toBe(true));
      expect(generateContentMock).toHaveBeenCalledTimes(1); // no fallback to another model after cancel

      // Slot is free: the shared semaphore still accepts work immediately.
      await expect(geminiSemaphore.run(async () => 'ok', { queueTimeoutMs: 50 })).resolves.toBe('ok');
    } finally {
      server.close();
    }
  });
});

describe('Semaphore', () => {
  it('releases the slot immediately when the signal aborts a hanging task', async () => {
    const sem = new Semaphore(1, 5);
    const ac = new AbortController();
    const hung = sem.run(NEVER, { signal: ac.signal });
    const hungResult = hung.catch((e: unknown) => e);

    const next = sem.run(async () => 'second');
    ac.abort(new Error('cancelled'));

    expect(((await hungResult) as Error).message).toBe('cancelled');
    await expect(next).resolves.toBe('second');
  });

  it('rejects queued callers with ServerBusyError after queueTimeoutMs and drops them from the queue', async () => {
    const sem = new Semaphore(1, 5);
    let releaseFirst!: () => void;
    const first = sem.run(() => new Promise<void>((r) => (releaseFirst = r)));

    await expect(sem.run(async () => 'x', { queueTimeoutMs: 30 })).rejects.toBeInstanceOf(ServerBusyError);

    // The timed-out waiter must not steal the slot later.
    releaseFirst();
    await first;
    await expect(sem.run(async () => 'after', { queueTimeoutMs: 30 })).resolves.toBe('after');
  });

  it('removes an aborted waiter from the queue without leaking a slot', async () => {
    const sem = new Semaphore(1, 5);
    let releaseFirst!: () => void;
    const first = sem.run(() => new Promise<void>((r) => (releaseFirst = r)));

    const ac = new AbortController();
    const queued = sem.run(async () => 'never', { signal: ac.signal }).catch((e: unknown) => e);
    ac.abort(new Error('gone'));
    expect(((await queued) as Error).message).toBe('gone');

    releaseFirst();
    await first;
    // If the aborted waiter had been handed the slot, this would hang forever.
    await expect(sem.run(async () => 'ok', { queueTimeoutMs: 100 })).resolves.toBe('ok');
  });
});

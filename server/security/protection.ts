import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  AUDIT_ACCESS_TOKEN,
  MAX_CONCURRENT_AUDITS,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
} from '../config.ts';

export const auditRateLimiter: RequestHandler = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many audit requests from this address. Please wait a few minutes and try again.',
  },
});

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** Optional bearer-token auth. If AUDIT_ACCESS_TOKEN is unset the endpoint stays open. */
export function requireAuditToken(req: Request, res: Response, next: NextFunction): void {
  if (!AUDIT_ACCESS_TOKEN) {
    next();
    return;
  }
  const header = req.headers.authorization ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (match && safeEqual(match[1].trim(), AUDIT_ACCESS_TOKEN)) {
    next();
    return;
  }
  res.setHeader('WWW-Authenticate', 'Bearer');
  res.status(401).json({ error: 'Unauthorized: a valid access token is required.' });
}

export class ServerBusyError extends Error {
  constructor() {
    super('The server is busy processing other audits. Please try again in a few seconds.');
    this.name = 'ServerBusyError';
  }
}

/** Limits concurrent async sections; excess callers queue (bounded) instead of hitting the upstream API. */
export class Semaphore {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueue: number,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active++;
      return Promise.resolve();
    }
    if (this.waiters.length >= this.maxQueue) {
      return Promise.reject(new ServerBusyError());
    }
    return new Promise<void>((resolve) => {
      // Slot ownership is handed over directly by release(), so `active` is not touched here.
      this.waiters.push(resolve);
    });
  }

  private release(): void {
    const next = this.waiters.shift();
    if (next) {
      next();
    } else {
      this.active--;
    }
  }
}

export const geminiSemaphore = new Semaphore(MAX_CONCURRENT_AUDITS, MAX_CONCURRENT_AUDITS * 10);

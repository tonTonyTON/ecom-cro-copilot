import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { JSON_BODY_LIMIT, TRUST_PROXY_HOPS } from './config.ts';
import { auditRouter } from './routes/audit.ts';
import { auditRateLimiter, requireAuditToken } from './security/protection.ts';

interface HttpLikeError extends Error {
  type?: string;
  status?: number;
}

/** Builds the API-only Express app (no Vite / static serving, no listening) so it can be tested in-process. */
export function createApp(): Express {
  const app = express();

  if (TRUST_PROXY_HOPS > 0) {
    app.set('trust proxy', TRUST_PROXY_HOPS);
  }

  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/audit', auditRateLimiter, requireAuditToken, auditRouter);

  // Body-parser errors: 413 for oversized payloads, 400 for malformed JSON.
  app.use((err: HttpLikeError, _req: Request, res: Response, next: NextFunction) => {
    if (err.type === 'entity.too.large' || err.status === 413) {
      res.status(413).json({
        error: 'Request payload is too large. Please upload smaller or fewer screenshots.',
      });
      return;
    }
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  return app;
}

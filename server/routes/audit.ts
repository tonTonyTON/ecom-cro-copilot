import { Router } from 'express';
import type { Request, Response } from 'express';
import type { Part } from '@google/genai';
import { GEMINI_TOTAL_TIMEOUT_MS, LANGUAGE_LABELS, QUEUE_WAIT_TIMEOUT_MS } from '../config.ts';
import { GeminiTimeoutError, RequestCancelledError, TotalTimeoutError } from '../services/errors.ts';
import { geminiSemaphore, ServerBusyError } from '../security/protection.ts';
import { assertPublicUrl, UrlBlockedError } from '../security/ssrf.ts';
import { sanitizeAuditUrl, validateAuditRequest } from '../security/validation.ts';
import { getErrorStatus, runAuditModel } from '../services/gemini.ts';
import type { AuditModelRun } from '../services/gemini.ts';
import { analyzeFunnel, hasFunnelData } from '../services/funnel.ts';
import { detectPlatform } from '../services/platform.ts';
import type { PlatformDetection } from '../services/platform.ts';
import { buildPromptText, buildSystemInstruction } from '../services/prompt.ts';
import { ModelOutputError, buildReport, parseModelOutput } from '../services/report.ts';
import type { AuditWarning } from '../services/warnings.ts';
import type { AuditModelLenientOutput } from '../schemas/audit.ts';
import { extractLightweightMetadata } from '../services/scrape.ts';
import type { ExtractedUrlData } from '../services/scrape.ts';

function sendError(res: Response, err: unknown): void {
  console.error('CRO Audit Error:', err);

  if (err instanceof ServerBusyError) {
    res.status(503).json({ error: err.message });
    return;
  }

  if (err instanceof ModelOutputError) {
    res.status(502).json({
      error: 'The AI model returned an invalid response twice. Please click Retry Audit.',
    });
    return;
  }

  if (err instanceof TotalTimeoutError || err instanceof GeminiTimeoutError) {
    res.status(504).json({
      error: 'The AI model took too long to respond. Please click Retry Audit.',
    });
    return;
  }

  const status = getErrorStatus(err);
  const message = err instanceof Error ? err.message : 'Unexpected error during CRO analysis.';

  if (status === 403 || message.includes('PERMISSION_DENIED')) {
    res.status(403).json({
      error:
        'Gemini API permission denied. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error:
        'API rate limit or quota reached. Please wait a moment and try again or check your quota in Settings > Secrets.',
    });
    return;
  }
  if (status === 503 || message.includes('UNAVAILABLE')) {
    res.status(503).json({
      error:
        'The AI model is temporarily experiencing high demand. Please click Retry Audit in a few seconds.',
    });
    return;
  }
  if (message.includes('GEMINI_API_KEY')) {
    res.status(500).json({
      error:
        'GEMINI_API_KEY is missing on the server. Please configure it in Settings > Secrets.',
    });
    return;
  }

  res.status(500).json({ error: message });
}

async function handleAudit(req: Request, res: Response): Promise<void> {
  const controller = new AbortController();
  const { signal } = controller;
  let totalTimer: NodeJS.Timeout | undefined;
  // Fires on normal completion too; only a close before the response finished means the client left.
  res.on('close', () => {
    if (totalTimer) clearTimeout(totalTimer);
    if (!res.writableFinished) controller.abort(new RequestCancelledError());
  });
  try {
    const validated = validateAuditRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const { rawUrl, images, context, language, funnel } = validated.value;
    const funnelAnalysis = hasFunnelData(funnel) ? analyzeFunnel(funnel) : undefined;

    let sanitizedUrl: string | undefined;
    let slugContext = '';
    let extractedData: ExtractedUrlData | null = null;
    const warnings: AuditWarning[] = [];
    let platform: PlatformDetection = {
      category: 'standalone',
      platformName: 'Standalone Store',
    };

    if (rawUrl) {
      try {
        const clean = sanitizeAuditUrl(rawUrl);
        // Reject private/internal targets up-front with a clear 400. DNS failures are not fatal here:
        // the scraper reports them as a fetch error and the audit proceeds via Search Grounding.
        try {
          await assertPublicUrl(clean.sanitizedUrl);
        } catch (ssrfErr: unknown) {
          if (ssrfErr instanceof UrlBlockedError) throw ssrfErr;
          console.warn(
            `DNS pre-check failed for ${clean.hostname}: ${ssrfErr instanceof Error ? ssrfErr.message : String(ssrfErr)}`,
          );
          warnings.push({ code: 'dns_unresolved' });
        }
        sanitizedUrl = clean.sanitizedUrl;
        slugContext = clean.slugContext;

        // Fetch lightweight HTML metadata (4s timeout, capped at 5000 chars)
        extractedData = await extractLightweightMetadata(sanitizedUrl);
        platform = detectPlatform(clean.hostname, extractedData.htmlPlatformHint);
      } catch (urlErr: unknown) {
        res.status(400).json({
          error:
            urlErr instanceof Error
              ? urlErr.message
              : 'Invalid URL provided. Please check the address and try again.',
        });
        return;
      }
    }

    const parts: Part[] = images.map((img) => ({
      inlineData: { mimeType: img.mimeType, data: img.data },
    }));
    parts.push({
      text: buildPromptText({
        targetLanguageLabel: LANGUAGE_LABELS[language],
        platform,
        sanitizedUrl,
        slugContext,
        extractedData,
        imageCount: images.length,
        context,
      }),
    });

    const systemInstruction = buildSystemInstruction(platform, funnelAnalysis);
    const useGrounding = Boolean(sanitizedUrl);
    signal.throwIfAborted();
    // The total deadline covers the whole cascade (queue wait, all models, retries, parse-retry).
    totalTimer = setTimeout(
      () => controller.abort(new TotalTimeoutError(GEMINI_TOTAL_TIMEOUT_MS)),
      GEMINI_TOTAL_TIMEOUT_MS,
    );
    const callModel = (callParts: Part[]): Promise<AuditModelRun> =>
      geminiSemaphore.run(
        () => runAuditModel({ parts: callParts, systemInstruction, useGrounding, signal }),
        { signal, queueTimeoutMs: QUEUE_WAIT_TIMEOUT_MS },
      );

    let run = await callModel(parts);
    let output: AuditModelLenientOutput;
    let retried = false;
    try {
      output = parseModelOutput(run.response);
    } catch (parseErr: unknown) {
      if (!(parseErr instanceof ModelOutputError)) throw parseErr;
      console.warn(`Retrying model call once after invalid output: ${parseErr.details}`);
      retried = true;
      run = await callModel([
        ...parts,
        {
          text: `Your previous response was rejected: ${parseErr.details}. Return the complete audit again as ONE valid JSON object that strictly follows the schema: exactly 5 pillarScores (ids first_screen, local_fit, trust_proof, checkout_friction, upsell_aov), integer scores 0-100, status in strong|needs_work|critical, priority in P0|P1|P2, and no empty strings.`,
        },
      ]);
      output = parseModelOutput(run.response); // a second failure propagates as ModelOutputError → 502
    }

    const report = buildReport({
      output,
      response: run.response,
      language,
      sanitizedUrl,
      platform,
      context,
      extractedData,
      imageCount: images.length,
      warnings: [...warnings, ...(extractedData?.warnings ?? []), ...run.warnings],
      groundingUsed: run.groundingUsed,
      retried,
      funnelAnalysis,
    });
    res.json({ report });
  } catch (err: unknown) {
    if (err instanceof RequestCancelledError) {
      console.warn('Audit cancelled: client disconnected.');
      return;
    }
    sendError(res, err);
  } finally {
    if (totalTimer) clearTimeout(totalTimer);
  }
}

export const auditRouter: Router = Router();
auditRouter.post('/', (req, res) => {
  void handleAudit(req, res);
});

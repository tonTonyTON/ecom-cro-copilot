import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { GenerateContentResponse, Part } from '@google/genai';
import {
  GEMINI_503_RETRIES,
  GEMINI_FALLBACK_MODELS,
  GEMINI_MODEL,
  GEMINI_RETRY_DELAY_MS,
  GEMINI_TIMEOUT_MS,
} from '../config.ts';
import { GeminiTimeoutError, raceAbort } from './errors.ts';
import type { AuditWarning } from './warnings.ts';

export const AUDIT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detectedContext: {
      type: Type.STRING,
      description:
        'Short 1-line label describing the analyzed page type, platform, and market (e.g., "Allegro Offer · Electronics · PL" or "Mobile PDP · Shopify · PL").',
    },
    conversionScore: {
      type: Type.INTEGER,
      description: 'Overall conversion readiness score as an INTEGER from 0 to 100 (e.g., 65).',
    },
    executiveSummary: {
      type: Type.STRING,
      description:
        'Concise 1-sentence executive summary explaining the overall conversion score and primary bottleneck.',
    },
    pillarScores: {
      type: Type.ARRAY,
      description: 'Exactly 5 evaluations, one for each CRO pillar.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: {
            type: Type.STRING,
            description:
              'One of: first_screen, local_fit, trust_proof, checkout_friction, upsell_aov',
          },
          name: {
            type: Type.STRING,
            description: 'Localized name of the CRO pillar.',
          },
          score: {
            type: Type.INTEGER,
            description: 'Pillar score as an INTEGER from 0 to 100.',
          },
          status: {
            type: Type.STRING,
            enum: ['strong', 'needs_work', 'critical'],
            description: 'strong (>=75), needs_work (50-74), critical (<50)',
          },
          observation: {
            type: Type.STRING,
            description:
              'Concise 1-2 sentence diagnostic grounded in the page metadata, search results, or screenshot(s).',
          },
        },
        required: ['id', 'name', 'score', 'status', 'observation'],
      },
    },
    criticalFrictionPoints: {
      type: Type.ARRAY,
      description: 'Top 3 highest-impact friction points blocking conversion.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short, punchy title of the friction point.',
          },
          pillar: {
            type: Type.STRING,
            description: 'Localized name of the primary CRO pillar affected.',
          },
          problem: {
            type: Type.STRING,
            description: 'Specific issue observed on the page or listing.',
          },
          whyItHurts: {
            type: Type.STRING,
            description: 'Analytical explanation of why this kills conversion in PL/EU e-commerce.',
          },
          exactFix: {
            type: Type.STRING,
            description: 'Concrete, actionable UI/UX, listing, or copy change to implement.',
          },
          priority: {
            type: Type.STRING,
            enum: ['P0', 'P1', 'P2'],
            description: 'P0 = blocks conversion now, P1 = high impact, P2 = nice to have.',
          },
        },
        required: ['title', 'pillar', 'problem', 'whyItHurts', 'exactFix', 'priority'],
      },
    },
    quickWins: {
      type: Type.ARRAY,
      description: 'Exactly 2 low-effort, high-velocity improvements to test this week.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Clear name of the quick win.',
          },
          effort: {
            type: Type.STRING,
            description: 'Estimated implementation effort (e.g., "< 2h · Copy/Badge").',
          },
          expectedImpact: {
            type: Type.STRING,
            description: 'Expected conversion or AOV effect.',
          },
          implementation: {
            type: Type.STRING,
            description: 'Exact step-by-step instruction to deploy this change.',
          },
          priority: {
            type: Type.STRING,
            enum: ['P0', 'P1', 'P2'],
            description: 'P0 = do first, P1 = soon, P2 = later.',
          },
        },
        required: ['title', 'effort', 'expectedImpact', 'implementation', 'priority'],
      },
    },
    abTestHypothesis: {
      type: Type.OBJECT,
      description: 'One structured A/B test hypothesis targeting the biggest lever.',
      properties: {
        changeFrom: {
          type: Type.STRING,
          description: 'Current state [X].',
        },
        changeTo: {
          type: Type.STRING,
          description: 'Proposed variant [Y].',
        },
        metric: {
          type: Type.STRING,
          description: 'Primary target metric (e.g., Add-to-Cart rate, Checkout Completion).',
        },
        reason: {
          type: Type.STRING,
          description: 'Behavioral or UX mechanism explaining why the metric will improve.',
        },
        fullStatement: {
          type: Type.STRING,
          description:
            'Complete formatted hypothesis sentence in the requested target language.',
        },
      },
      required: ['changeFrom', 'changeTo', 'metric', 'reason', 'fullStatement'],
    },
  },
  required: [
    'detectedContext',
    'conversionScore',
    'executiveSummary',
    'pillarScores',
    'criticalFrictionPoints',
    'quickWins',
    'abTestHypothesis',
  ],
};

const JSON_ONLY_FALLBACK_PROMPT =
  'Return ONLY a valid JSON object matching keys: detectedContext, conversionScore (integer 0-100), executiveSummary, pillarScores (array of exactly 5 with id one of first_screen/local_fit/trust_proof/checkout_friction/upsell_aov, name, score (integer 0-100), status (strong|needs_work|critical), observation), criticalFrictionPoints (array of 3 with title, pillar, problem, whyItHurts, exactFix, priority P0|P1|P2), quickWins (array of 2 with title, effort, expectedImpact, implementation, priority P0|P1|P2), abTestHypothesis (object with changeFrom, changeTo, metric, reason, fullStatement). No markdown fences.';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (cachedClient) return cachedClient;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedClient;
}

export function getErrorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status: unknown }).status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
}

function isOverloadedError(err: unknown): boolean {
  if (getErrorStatus(err) === 503) return true;
  const msg = err instanceof Error ? err.message : '';
  return /UNAVAILABLE/.test(msg);
}

/** Retries only on 503 (high demand), pausing GEMINI_RETRY_DELAY_MS between attempts. Abortable via `signal`. */
async function generateWithRetry<T>(
  fn: () => Promise<T>,
  signal?: AbortSignal,
  maxRetries = GEMINI_503_RETRIES,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      if (!isOverloadedError(err) || attempt >= maxRetries) throw err;
      await raceAbort(new Promise((resolve) => setTimeout(resolve, GEMINI_RETRY_DELAY_MS)), signal);
    }
  }
}

function isQuotaError(status: number | undefined, message: string): boolean {
  return status === 429 || message.includes('RESOURCE_EXHAUSTED');
}

export interface AuditModelRun {
  response: GenerateContentResponse;
  /** Server-side fallbacks taken while producing `response` (surfaced to the user in the report). */
  warnings: AuditWarning[];
  /** True when the call that produced `response` used Google Search grounding. */
  groundingUsed: boolean;
}

/**
 * Runs the audit model. With a URL, Google Search grounding is used; if grounding fails
 * (400 → prompt-enforced JSON, quota → ungrounded call) we fall back gracefully and record a warning.
 */
export async function runAuditModel(params: {
  parts: Part[];
  systemInstruction: string;
  useGrounding: boolean;
  /** Aborts the whole cascade (client disconnect or total timeout). Its `reason` is rethrown. */
  signal?: AbortSignal;
}): Promise<AuditModelRun> {
  const models = getModelChain();
  let usedModel = models[0];
  const run = await runAuditModelWithChain(params, models, (m) => {
    usedModel = m;
  });
  if (usedModel !== models[0]) {
    run.warnings = [...run.warnings, { code: 'model_fallback_used', detail: usedModel }];
  }
  return run;
}

/** Primary model followed by the configured fallbacks, without duplicates. */
export function getModelChain(): string[] {
  return [...new Set([GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS])];
}

function isFallbackStatus(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (err instanceof GeminiTimeoutError) return true;
  if (status === 503 || status === 429 || status === 404) return true;
  const msg = err instanceof Error ? err.message : '';
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|NOT_FOUND/.test(msg);
}

async function runAuditModelWithChain(
  params: { parts: Part[]; systemInstruction: string; useGrounding: boolean; signal?: AbortSignal },
  models: readonly string[],
  onModelUsed: (model: string) => void,
): Promise<AuditModelRun> {
  const { parts, systemInstruction, useGrounding, signal } = params;
  const ai = getGeminiClient();

  /** One call with its own GEMINI_TIMEOUT_MS deadline, also cancelled by the cascade-wide `signal`. */
  const callOnce = async (
    request: Omit<Parameters<typeof ai.models.generateContent>[0], 'model'>,
    model: string,
  ): Promise<GenerateContentResponse> => {
    signal?.throwIfAborted();
    const attemptTimeout = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
    const attemptSignal = signal ? AbortSignal.any([signal, attemptTimeout]) : attemptTimeout;
    try {
      return await raceAbort(
        ai.models.generateContent({
          ...request,
          model,
          config: { ...request.config, abortSignal: attemptSignal },
        }),
        attemptSignal,
      );
    } catch (err: unknown) {
      if (signal?.aborted) throw signal.reason ?? err;
      if (attemptTimeout.aborted) throw new GeminiTimeoutError(model, GEMINI_TIMEOUT_MS);
      throw err;
    }
  };

  /** Calls models in order; moves to the next one on 503/429/404, rethrowing the last error if all fail. */
  const generate = async (
    request: Omit<Parameters<typeof ai.models.generateContent>[0], 'model'>,
  ): Promise<GenerateContentResponse> => {
    let lastError: unknown;
    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      const isLast = i === models.length - 1;
      try {
        // Every model gets a short series of 503 retries before failing over to the next one.
        const response = await generateWithRetry(() => callOnce(request, model), signal);
        onModelUsed(model);
        return response;
      } catch (err: unknown) {
        lastError = err;
        if (!isFallbackStatus(err) || isLast) throw err;
        console.warn(
          `Gemini model "${model}" failed (HTTP ${getErrorStatus(err) ?? 'unknown'}); falling back to "${models[i + 1]}".`,
        );
      }
    }
    throw lastError;
  };

  const ungroundedConfig = {
    systemInstruction,
    thinkingConfig: {
      thinkingLevel: ThinkingLevel.MEDIUM,
    },
  };

  const groundedConfig = {
    ...ungroundedConfig,
    tools: [{ googleSearch: {} }],
  };

  const callUngroundedStructured = async (): Promise<AuditModelRun> => {
    const response = await generate({
      contents: { parts },
      config: {
        ...ungroundedConfig,
        responseMimeType: 'application/json',
        responseSchema: AUDIT_RESPONSE_SCHEMA,
      },
    });
    return {
      response,
      groundingUsed: false,
      warnings: [{ code: 'grounding_quota_fallback' }],
    };
  };

  try {
    const response = await generate({
      contents: { parts },
      config: {
        ...(useGrounding ? groundedConfig : ungroundedConfig),
        responseMimeType: 'application/json',
        responseSchema: AUDIT_RESPONSE_SCHEMA,
      },
    });
    return { response, groundingUsed: useGrounding, warnings: [] };
  } catch (err: unknown) {
    const status = getErrorStatus(err);
    const msg = err instanceof Error ? err.message : '';

    if (useGrounding && status === 400) {
      console.warn(
        'Grounded call with responseSchema rejected (HTTP 400); retrying grounded with prompt-enforced JSON.',
      );
      // Retry with Search Grounding using prompt-enforced JSON instead of responseSchema
      const jsonPromptParts: Part[] = [...parts, { text: JSON_ONLY_FALLBACK_PROMPT }];
      try {
        const response = await generate({
          contents: { parts: jsonPromptParts },
          config: groundedConfig,
        });
        return { response, groundingUsed: true, warnings: [] };
      } catch (innerErr: unknown) {
        const innerStatus = getErrorStatus(innerErr);
        const innerMsg = innerErr instanceof Error ? innerErr.message : '';
        if (isQuotaError(innerStatus, innerMsg)) {
          console.warn('Google Search grounding quota reached; falling back to ungrounded call.');
          return await callUngroundedStructured();
        }
        throw innerErr;
      }
    }

    if (useGrounding && isQuotaError(status, msg)) {
      console.warn('Google Search grounding quota reached; falling back to ungrounded call.');
      return await callUngroundedStructured();
    }

    throw err;
  }
}

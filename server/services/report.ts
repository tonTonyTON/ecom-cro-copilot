import type { GenerateContentResponse } from '@google/genai';
import type {
  AuditConfidence,
  AuditDataQuality,
  AuditLanguage,
  AuditReport,
  FunnelAnalysis,
  GroundingSource,
  PillarEvaluation,
  PillarStatus,
} from '../../src/types/audit.ts';
import {
  AuditModelLenientSchema,
  PILLAR_IDS,
  formatZodIssues,
} from '../schemas/audit.ts';
import type { AuditModelLenientOutput, ModelPillar } from '../schemas/audit.ts';
import type { PlatformDetection } from './platform.ts';
import type { ExtractedUrlData } from './scrape.ts';
import { renderWarning } from './warnings.ts';
import type { AuditWarning } from './warnings.ts';

/** Thrown when the model response is empty, unparseable, or violates the output schema. */
export class ModelOutputError extends Error {
  constructor(
    message: string,
    /** Compact issue list, safe to feed back to the model in a retry prompt. */
    readonly details: string,
  ) {
    super(message);
    this.name = 'ModelOutputError';
  }
}

function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function parseJsonResponseText(raw: string): unknown {
  const trimmed = raw.trim();
  const direct = tryParseJson(trimmed);
  if (direct.ok) return direct.value;

  console.warn(`Model response is not plain JSON (${direct.error}); trying fenced/embedded recovery.`);

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const result = tryParseJson(fenced[1].trim());
    if (result.ok) return result.value;
    console.warn(`Fenced JSON block could not be parsed: ${result.error}`);
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const result = tryParseJson(trimmed.slice(firstBrace, lastBrace + 1));
    if (result.ok) return result.value;
    console.warn(`Embedded JSON object could not be parsed: ${result.error}`);
  }

  throw new ModelOutputError('Could not parse structured JSON from AI response.', direct.error);
}

/** Parses and validates the model response. Pillar COUNT is not enforced here (see normalizePillars). */
export function parseModelOutput(response: GenerateContentResponse): AuditModelLenientOutput {
  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new ModelOutputError('The AI auditor returned an empty response.', 'empty response');
  }

  const json = parseJsonResponseText(rawText);
  const result = AuditModelLenientSchema.safeParse(json);
  if (!result.success) {
    const details = formatZodIssues(result.error);
    console.warn(`Model output failed schema validation: ${details}`);
    throw new ModelOutputError('The AI response did not match the expected audit schema.', details);
  }
  return result.data;
}

function extractGroundingSources(response: GenerateContentResponse): GroundingSource[] {
  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  const groundingSources: GroundingSource[] = [];
  const seenUris = new Set<string>();
  if (Array.isArray(rawChunks)) {
    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (uri && !seenUris.has(uri)) {
        seenUris.add(uri);
        groundingSources.push({ uri, title: title || uri });
        if (groundingSources.length >= 5) break;
      }
    }
  }
  return groundingSources;
}

/** Model scores are integers 0–100; the report scale is 0.0–10.0 (one decimal). */
const toReportScale = (score100: number): number => score100 / 10;

function statusFromScore(score100: number): PillarStatus {
  if (score100 >= 75) return 'strong';
  if (score100 >= 50) return 'needs_work';
  return 'critical';
}

/**
 * Returns at most one pillar per known id (first occurrence wins), in canonical order.
 * `normalized` is true if pillars were dropped (duplicates/extras) or are missing.
 */
function normalizePillars(pillars: readonly ModelPillar[]): {
  pillars: PillarEvaluation[];
  normalized: boolean;
} {
  const byId = new Map<string, ModelPillar>();
  for (const p of pillars) {
    if (!byId.has(p.id)) byId.set(p.id, p);
  }

  const result: PillarEvaluation[] = [];
  for (const id of PILLAR_IDS) {
    const match = byId.get(id);
    if (!match) continue;
    result.push({
      id,
      name: match.name,
      score: toReportScale(match.score),
      status: statusFromScore(match.score),
      observation: match.observation,
    });
  }

  return { pillars: result, normalized: pillars.length !== PILLAR_IDS.length || result.length !== PILLAR_IDS.length };
}

export interface BuildReportInput {
  output: AuditModelLenientOutput;
  response: GenerateContentResponse;
  language: AuditLanguage;
  sanitizedUrl?: string;
  platform: PlatformDetection;
  context: string;
  extractedData: ExtractedUrlData | null;
  imageCount: number;
  /** Warnings collected upstream (route, scraper, model fallbacks). */
  warnings: AuditWarning[];
  groundingUsed: boolean;
  retried: boolean;
  funnelAnalysis?: FunnelAnalysis;
}

function dedupeWarnings(warnings: readonly AuditWarning[]): AuditWarning[] {
  const seen = new Set<string>();
  const out: AuditWarning[] = [];
  for (const w of warnings) {
    const key = `${w.code}|${w.detail ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

export function buildReport(input: BuildReportInput): AuditReport {
  const { output, response, language, sanitizedUrl, platform, context, extractedData, imageCount } =
    input;

  const groundingSources = extractGroundingSources(response);
  const warnings: AuditWarning[] = [...input.warnings];
  let degraded = input.retried;

  if (input.retried) warnings.push({ code: 'model_retry_used' });

  const { pillars, normalized } = normalizePillars(output.pillarScores);
  if (normalized) {
    warnings.push({
      code: 'pillar_count_normalized',
      detail: `${output.pillarScores.length} → ${pillars.length}`,
    });
    degraded = true;
  }

  const frictionPoints = output.criticalFrictionPoints.slice(0, 3);
  const quickWins = output.quickWins.slice(0, 2);
  if (frictionPoints.length < 3 || quickWins.length < 2) {
    warnings.push({ code: 'items_count_low' });
    degraded = true;
  }

  if (sanitizedUrl && input.groundingUsed && groundingSources.length === 0) {
    warnings.push({ code: 'no_grounding_sources' });
  }

  // Data quality: how many independent evidence sources backed this audit.
  const htmlOk = extractedData?.fetchStatus === 'ok';
  const grounded = groundingSources.length > 0;
  const hasImages = imageCount > 0;
  const evidenceCount = Number(htmlOk) + Number(grounded) + Number(hasImages);

  let dataQuality: AuditDataQuality;
  if (htmlOk && (grounded || hasImages)) dataQuality = 'complete';
  else if (evidenceCount > 0) dataQuality = 'partial';
  else dataQuality = 'limited';

  let confidence: AuditConfidence;
  if (dataQuality === 'complete') confidence = degraded ? 'medium' : 'high';
  else if (dataQuality === 'partial') confidence = 'medium';
  else confidence = 'low';

  const signals = htmlOk ? (extractedData?.signals ?? []) : [];
  const renderedWarnings = dedupeWarnings(warnings).map((w) => renderWarning(w, language));

  return {
    id: `audit_${Date.now()}`,
    createdAt: new Date().toISOString(),
    language,
    urlProvided: sanitizedUrl,
    detectedPlatformType: platform.category,
    contextProvided: context,
    detectedContext: output.detectedContext || `${platform.platformName} · CRO Audit`,
    conversionScore: toReportScale(output.conversionScore),
    executiveSummary: output.executiveSummary,
    pillarScores: pillars,
    criticalFrictionPoints: frictionPoints,
    quickWins,
    abTestHypothesis: output.abTestHypothesis,
    ...(groundingSources.length > 0 ? { groundingSources } : {}),
    confidence,
    dataQuality,
    warnings: renderedWarnings,
    detectedPlatform: platform.platformName,
    ...(signals.length > 0 ? { detectedSignals: signals } : {}),
    ...(input.funnelAnalysis && input.funnelAnalysis.steps.length > 0
      ? { funnelAnalysis: input.funnelAnalysis }
      : {}),
  };
}


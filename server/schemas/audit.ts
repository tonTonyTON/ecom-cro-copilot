import { z } from 'zod';

export const PILLAR_IDS = [
  'first_screen',
  'local_fit',
  'trust_proof',
  'checkout_friction',
  'upsell_aov',
] as const;

const nonEmpty = z.string().trim().min(1, 'must not be empty');
const score100 = z.number().int('must be an integer').min(0).max(100);

const PillarSchema = z.object({
  id: z.enum(PILLAR_IDS),
  name: nonEmpty,
  score: score100,
  status: z.enum(['strong', 'needs_work', 'critical']),
  observation: nonEmpty,
});

const FrictionPointSchema = z.object({
  title: nonEmpty,
  pillar: nonEmpty,
  problem: nonEmpty,
  whyItHurts: nonEmpty,
  exactFix: nonEmpty,
  priority: z.enum(['P0', 'P1', 'P2']),
});

const QuickWinSchema = z.object({
  title: nonEmpty,
  effort: nonEmpty,
  expectedImpact: nonEmpty,
  implementation: nonEmpty,
  priority: z.enum(['P0', 'P1', 'P2']),
});

const HypothesisSchema = z.object({
  changeFrom: nonEmpty,
  changeTo: nonEmpty,
  metric: nonEmpty,
  reason: nonEmpty,
  fullStatement: nonEmpty,
});

const baseShape = {
  detectedContext: nonEmpty,
  conversionScore: score100,
  executiveSummary: nonEmpty,
  criticalFrictionPoints: z.array(FrictionPointSchema).min(1),
  quickWins: z.array(QuickWinSchema).min(1),
  abTestHypothesis: HypothesisSchema,
};

/** Strict contract: exactly 5 pillars. Scores are integers 0–100 (converted to the 0–10 report scale later). */
export const AuditModelOutputSchema = z.object({
  ...baseShape,
  pillarScores: z.array(PillarSchema).length(5),
});

/**
 * Validation actually used on model output: every field is checked strictly except the pillar COUNT,
 * which is normalized in services/report.ts (with a warning) instead of failing the whole audit.
 */
export const AuditModelLenientSchema = z.object({
  ...baseShape,
  pillarScores: z.array(PillarSchema).min(1),
});

export type AuditModelOutput = z.infer<typeof AuditModelOutputSchema>;
export type AuditModelLenientOutput = z.infer<typeof AuditModelLenientSchema>;
export type ModelPillar = z.infer<typeof PillarSchema>;

/** Compact, human-readable summary of zod issues (used for logging and the retry prompt). */
export function formatZodIssues(error: z.ZodError, maxIssues = 8): string {
  return error.issues
    .slice(0, maxIssues)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}

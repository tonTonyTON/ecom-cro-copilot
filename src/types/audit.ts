export type AuditLanguage = 'pl' | 'uk' | 'en';

export type PlatformCategory = 'marketplace' | 'standalone';

export interface AuditImageInput {
  id: string;
  name: string;
  mimeType: string;
  data: string; // raw base64 without data URL prefix
  previewUrl: string;
  sizeBytes: number;
}

export type PillarId =
  | 'first_screen'
  | 'local_fit'
  | 'trust_proof'
  | 'checkout_friction'
  | 'upsell_aov';

export type PillarStatus = 'strong' | 'needs_work' | 'critical';

export interface PillarEvaluation {
  id: PillarId;
  name: string;
  score: number;
  status: PillarStatus;
  observation: string;
}

export interface FrictionPoint {
  title: string;
  pillar: string;
  problem: string;
  whyItHurts: string;
  exactFix: string;
  priority?: AuditPriority;
}

export interface QuickWin {
  title: string;
  effort: string;
  expectedImpact: string;
  implementation: string;
  priority?: AuditPriority;
}

export type AuditPriority = 'P0' | 'P1' | 'P2';
export type AuditConfidence = 'high' | 'medium' | 'low';
export type AuditDataQuality = 'complete' | 'partial' | 'limited';
export type SignalCategory = 'payment' | 'delivery' | 'trust';

/** A PL/EU e-commerce marker confirmed in the page HTML/scripts. */
export interface DetectedSignal {
  id: string;
  label: string;
  category: SignalCategory;
}

export interface ABTestHypothesis {
  changeFrom: string;
  changeTo: string;
  metric: string;
  reason: string;
  fullStatement: string;
}

export interface GroundingSource {
  uri: string;
  title: string;
}

/** Optional quantitative store metrics for one period (all counts are non-negative). */
export interface FunnelInput {
  sessions?: number;
  productViews?: number;
  addToCart?: number;
  checkoutStart?: number;
  purchases?: number;
  avgOrderValue?: number;
  currency?: string;
}

export type FunnelStepKey = 'productViews' | 'addToCart' | 'checkoutStart' | 'purchases';

export interface FunnelStepResult {
  key: FunnelStepKey;
  from: number;
  to: number;
  /** Step conversion as a fraction 0..1. */
  rate: number;
  /** Baseline e-commerce benchmark for this step (fraction 0..1). */
  benchmark: number;
}

export interface FunnelBottleneck {
  key: FunnelStepKey;
  rate: number;
  benchmark: number;
  /** Extra purchases per period if this step reached its benchmark (needs purchases > 0). */
  potentialAdditionalPurchases?: number;
  /** Extra revenue per period (needs avgOrderValue and purchases > 0). */
  potentialAdditionalRevenue?: number;
}

export interface FunnelAnalysis {
  steps: FunnelStepResult[];
  /** purchases / sessions, fraction 0..1. */
  overallConversionRate?: number;
  bottleneck?: FunnelBottleneck;
  avgOrderValue?: number;
  currency?: string;
}

export interface AuditReport {
  id: string;
  createdAt: string;
  language: AuditLanguage;
  urlProvided?: string;
  detectedPlatformType?: PlatformCategory;
  contextProvided: string;
  detectedContext: string;
  conversionScore: number;
  executiveSummary: string;
  pillarScores: PillarEvaluation[];
  criticalFrictionPoints: FrictionPoint[];
  quickWins: QuickWin[];
  abTestHypothesis: ABTestHypothesis;
  groundingSources?: GroundingSource[];
  confidence?: AuditConfidence;
  dataQuality?: AuditDataQuality;
  warnings?: string[];
  detectedPlatform?: string;
  detectedSignals?: DetectedSignal[];
  funnelAnalysis?: FunnelAnalysis;
}

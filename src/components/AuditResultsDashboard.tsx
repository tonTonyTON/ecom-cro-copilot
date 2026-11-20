import React, { useState } from 'react';
import {
  Copy,
  Check,
  Download,
  AlertTriangle,
  Zap,
  FlaskConical,
  ArrowRight,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Layers,
  ExternalLink,
} from 'lucide-react';
import type {
  AuditConfidence,
  AuditDataQuality,
  AuditLanguage,
  AuditPriority,
  AuditReport,
  DetectedSignal,
  PillarStatus,
  SignalCategory,
} from '../types/audit.ts';
import { formatAuditAsMarkdown } from '../utils/formatReport.ts';
import { FunnelCard } from './FunnelCard.tsx';

interface AuditResultsDashboardProps {
  report: AuditReport | null;
  isAnalyzing: boolean;
  error: string | null;
  onRetry: () => void;
  language: AuditLanguage;
}

const SECTION_LABELS: Record<
  AuditLanguage,
  {
    scoreTitle: string;
    pillarsTitle: string;
    frictionTitle: string;
    frictionSub: string;
    problem: string;
    whyItHurts: string;
    exactFix: string;
    quickWinsTitle: string;
    quickWinsSub: string;
    effort: string;
    impact: string;
    hypothesisTitle: string;
    hypothesisSub: string;
    changeFrom: string;
    changeTo: string;
    metric: string;
    reason: string;
    copyBtn: string;
    copiedBtn: string;
    exportBtn: string;
  }
> = {
  pl: {
    scoreTitle: 'Conversion Score',
    pillarsTitle: 'Ocena 5 Filarów (PL / EU)',
    frictionTitle: 'Top 3 Krytyczne Punkty Tarcia',
    frictionSub: 'Największy wpływ na konwersję · uporządkowane według priorytetu',
    problem: 'Problem',
    whyItHurts: 'Dlaczego obniża konwersję',
    exactFix: 'Dokładne rozwiązanie',
    quickWinsTitle: 'Quick Wins',
    quickWinsSub: '2 szybkie zmiany do wdrożenia i testu w tym tygodniu',
    effort: 'Nakład',
    impact: 'Wpływ',
    hypothesisTitle: 'Hipoteza Testu A/B',
    hypothesisSub: 'Ustrukturyzowany eksperyment dla najwyższego zwrotu',
    changeFrom: 'Obecnie [X]',
    changeTo: 'Wariant [Y]',
    metric: 'Metryka docelowa',
    reason: 'Uzasadnienie',
    copyBtn: 'Copy Report',
    copiedBtn: 'Copied',
    exportBtn: 'Export .md',
  },
  uk: {
    scoreTitle: 'Conversion Score',
    pillarsTitle: 'Оцінка за 5 критеріями (PL / EU)',
    frictionTitle: 'Топ-3 критичні точки тертя',
    frictionSub: 'Найбільший вплив на конверсію · за пріоритетом',
    problem: 'Проблема',
    whyItHurts: 'Чому це знижує конверсію',
    exactFix: 'Точне рішення',
    quickWinsTitle: 'Quick Wins',
    quickWinsSub: '2 швидкі зміни для тестування цього тижня',
    effort: 'Зусилля',
    impact: 'Очікуваний ефект',
    hypothesisTitle: 'Гіпотеза A/B тесту',
    hypothesisSub: 'Структурований експеримент з найбільшим потенціалом',
    changeFrom: 'Змінити [X]',
    changeTo: 'На [Y]',
    metric: 'Метрика',
    reason: 'Причина',
    copyBtn: 'Copy Report',
    copiedBtn: 'Copied',
    exportBtn: 'Export .md',
  },
  en: {
    scoreTitle: 'Conversion Score',
    pillarsTitle: '5-Pillar Evaluation (PL / EU)',
    frictionTitle: 'Top 3 Critical Friction Points',
    frictionSub: 'High-impact conversion blockers ordered by severity',
    problem: 'Problem',
    whyItHurts: 'Why it hurts conversion',
    exactFix: 'Exact Fix',
    quickWinsTitle: 'Quick Wins',
    quickWinsSub: '2 low-effort improvements to test this week',
    effort: 'Effort',
    impact: 'Expected Impact',
    hypothesisTitle: 'A/B Test Hypothesis',
    hypothesisSub: 'Primary structured experiment to validate this week',
    changeFrom: 'Change [X]',
    changeTo: 'To [Y]',
    metric: 'Target Metric',
    reason: 'Rationale',
    copyBtn: 'Copy Report',
    copiedBtn: 'Copied',
    exportBtn: 'Export .md',
  },
};

const META_LABELS: Record<
  AuditLanguage,
  {
    confidence: string;
    dataQuality: string;
    warningsTitle: string;
    signalsTitle: string;
    signalsSub: string;
    categories: Record<SignalCategory, string>;
    confidenceLevels: Record<AuditConfidence, string>;
    qualityLevels: Record<AuditDataQuality, string>;
  }
> = {
  pl: {
    confidence: 'Pewność',
    dataQuality: 'Jakość danych',
    warningsTitle: 'Ostrzeżenia dotyczące analizy',
    signalsTitle: 'Wykryte sygnały PL / EU',
    signalsSub: 'Potwierdzone w kodzie strony (HTML / skrypty)',
    categories: { payment: 'Płatności', delivery: 'Dostawa', trust: 'Zaufanie i regulacje (Omnibus / EU)' },
    confidenceLevels: { high: 'wysoka', medium: 'średnia', low: 'niska' },
    qualityLevels: { complete: 'pełne', partial: 'częściowe', limited: 'ograniczone' },
  },
  uk: {
    confidence: 'Достовірність',
    dataQuality: 'Якість даних',
    warningsTitle: 'Попередження щодо аналізу',
    signalsTitle: 'Виявлені сигнали PL / EU',
    signalsSub: 'Підтверджено в коді сторінки (HTML / скрипти)',
    categories: { payment: 'Оплата', delivery: 'Доставка', trust: 'Довіра та регуляція (Omnibus / EU)' },
    confidenceLevels: { high: 'висока', medium: 'середня', low: 'низька' },
    qualityLevels: { complete: 'повні', partial: 'часткові', limited: 'обмежені' },
  },
  en: {
    confidence: 'Confidence',
    dataQuality: 'Data quality',
    warningsTitle: 'Analysis warnings',
    signalsTitle: 'Detected PL / EU signals',
    signalsSub: 'Confirmed in page source (HTML / scripts)',
    categories: { payment: 'Payment', delivery: 'Delivery', trust: 'Trust & regulation (Omnibus / EU)' },
    confidenceLevels: { high: 'high', medium: 'medium', low: 'low' },
    qualityLevels: { complete: 'complete', partial: 'partial', limited: 'limited' },
  },
};

const LEVEL_BADGE_CLASS = {
  good: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
  mid: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
  bad: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
} as const;

const CONFIDENCE_TONE: Record<AuditConfidence, keyof typeof LEVEL_BADGE_CLASS> = {
  high: 'good',
  medium: 'mid',
  low: 'bad',
};
const QUALITY_TONE: Record<AuditDataQuality, keyof typeof LEVEL_BADGE_CLASS> = {
  complete: 'good',
  partial: 'mid',
  limited: 'bad',
};
const PRIORITY_CLASS: Record<AuditPriority, string> = {
  P0: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
  P1: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
  P2: 'border-[#DFDFDA] bg-[#F5F5F2] text-[#5C5F66] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-neutral-300',
};
const SIGNAL_CATEGORIES: readonly SignalCategory[] = ['payment', 'delivery', 'trust'];

const PriorityBadge: React.FC<{ priority?: AuditPriority }> = ({ priority }) =>
  priority ? (
    <span
      className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${PRIORITY_CLASS[priority]}`}
    >
      {priority}
    </span>
  ) : null;

function groupSignals(signals: readonly DetectedSignal[]): Array<[SignalCategory, DetectedSignal[]]> {
  return SIGNAL_CATEGORIES.map((cat): [SignalCategory, DetectedSignal[]] => [
    cat,
    signals.filter((s) => s.category === cat),
  ]).filter(([, list]) => list.length > 0);
}

function getScoreClassification(score: number): {
  label: string;
  textClass: string;
  swatchClass: string;
} {
  if (score >= 7.5) {
    return {
      label: 'Strong Baseline',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      swatchClass: 'bg-emerald-600 dark:bg-emerald-500',
    };
  }
  if (score >= 5.0) {
    return {
      label: 'Needs Optimization',
      textClass: 'text-amber-700 dark:text-amber-400',
      swatchClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Critical Friction',
    textClass: 'text-red-700 dark:text-red-400',
    swatchClass: 'bg-red-600 dark:bg-red-500',
  };
}

function getPillarStatusDisplay(status: PillarStatus): {
  label: string;
  textClass: string;
  Icon: React.FC<{ className?: string }>;
} {
  if (status === 'strong') {
    return {
      label: 'Strong',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      Icon: CheckCircle2,
    };
  }
  if (status === 'needs_work') {
    return {
      label: 'Needs work',
      textClass: 'text-amber-700 dark:text-amber-400',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Critical',
    textClass: 'text-red-700 dark:text-red-400',
    Icon: XCircle,
  };
}

export const AuditResultsDashboard: React.FC<AuditResultsDashboardProps> = ({
  report,
  isAnalyzing,
  error,
  onRetry,
  language,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!report) return;
    const markdown = formatAuditAsMarkdown(report);
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = markdown;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!report) return;
    const markdown = formatAuditAsMarkdown(report);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cro-audit-${report.id}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Loading Skeleton State
  if (isAnalyzing) {
    return (
      <div className="space-y-5" aria-busy="true" aria-live="polite">
        <div className="rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2.5">
              <div className="h-3.5 w-44 animate-pulse rounded bg-[#EBEBE6] dark:bg-white/[0.08]" />
              <div className="h-10 w-36 animate-pulse rounded bg-[#EBEBE6] dark:bg-white/[0.08]" />
            </div>
            <div className="flex gap-2">
              <div className="h-9 w-24 animate-pulse rounded-full bg-[#EBEBE6] dark:bg-white/[0.08]" />
              <div className="h-9 w-28 animate-pulse rounded-full bg-[#EBEBE6] dark:bg-white/[0.08]" />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-10 gap-1.5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className="h-7 animate-pulse rounded-md bg-[#F2F2EF] dark:bg-white/[0.06]"
              />
            ))}
          </div>
          <div className="mt-4 h-4 w-4/5 animate-pulse rounded bg-[#F2F2EF] dark:bg-white/[0.06]" />
          <p className="mt-4 text-xs font-medium text-[#6B6E75] dark:text-neutral-400">
            Auditing Above-the-Fold clarity, BLIK & InPost Paczkomaty visibility, EU 14-day return
            signals, and checkout friction...
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#E5E5E0] bg-white shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
          <div className="grid grid-cols-1 divide-y divide-[#EBEBE6] sm:grid-cols-2 sm:divide-y-0 sm:divide-x xl:grid-cols-5 dark:divide-white/[0.07]">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-5">
                <div className="h-3.5 w-24 animate-pulse rounded bg-[#EBEBE6] dark:bg-white/[0.08]" />
                <div className="mt-3 h-6 w-12 animate-pulse rounded bg-[#EBEBE6] dark:bg-white/[0.08]" />
                <div className="mt-3 space-y-1.5">
                  <div className="h-3 w-full animate-pulse rounded bg-[#F2F2EF] dark:bg-white/[0.06]" />
                  <div className="h-3 w-4/5 animate-pulse rounded bg-[#F2F2EF] dark:bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
          <div className="h-5 w-56 animate-pulse rounded bg-[#EBEBE6] dark:bg-white/[0.08]" />
          <div className="mt-5 divide-y divide-[#EBEBE6] dark:divide-white/[0.07]">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                <div className="h-4 w-64 animate-pulse rounded bg-[#EBEBE6] dark:bg-white/[0.08]" />
                <div className="h-3.5 w-full animate-pulse rounded bg-[#F2F2EF] dark:bg-white/[0.06]" />
                <div className="h-3.5 w-5/6 animate-pulse rounded bg-[#F2F2EF] dark:bg-white/[0.06]" />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="h-52 animate-pulse rounded-2xl border border-[#E5E5E0] bg-white p-6 dark:border-white/[0.09] dark:bg-[#121417]" />
          <div className="h-52 animate-pulse rounded-2xl border border-[#1E2024] bg-[#111214] p-6" />
        </div>
      </div>
    );
  }

  // Error State
  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-red-900/60 dark:bg-[#121417]"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          <div className="flex-1">
            <h3 className="font-display text-base font-semibold text-[#111214] dark:text-white">
              Audit Could Not Be Completed
            </h3>
            <p className="mt-1 text-sm text-[#6B6E75] dark:text-neutral-300">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#DFDFDA] bg-white px-4 py-2 text-xs font-semibold text-[#111214] transition-colors hover:bg-[#F5F5F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-white/[0.12] dark:bg-[#181A1F] dark:text-white dark:hover:bg-[#22252C]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Audit
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Empty State
  if (!report) {
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E5E5E0] bg-white shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
        <div className="p-6 sm:p-8">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-medium text-[#2563EB] dark:text-blue-400">
              <Layers className="h-4 w-4" />
              <span>Polish & EU E-Commerce Diagnostics</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#111214] text-balance dark:text-white">
              Identify conversion leaks across your PDP, marketplace offer, or checkout flow
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#6B6E75] dark:text-neutral-400">
              Paste a store or marketplace product URL on the left (and optionally attach up to 2
              screenshots) to receive a structured CRO audit in Polish, Ukrainian, or English
              tailored to Shopify, WooCommerce, and Allegro conversion benchmarks.
            </p>
          </div>
        </div>

        {/* Hairline-divided 5-pillar editorial preview grid */}
        <div className="grid grid-cols-1 divide-y divide-[#EBEBE6] border-t border-[#EBEBE6] sm:grid-cols-2 lg:grid-cols-3 sm:divide-y-0 sm:divide-x dark:divide-white/[0.07] dark:border-white/[0.07]">
          <div className="p-6">
            <div className="font-mono text-xs font-semibold tabular-nums text-[#7A7D84] dark:text-neutral-400">
              01
            </div>
            <div className="mt-2 font-display text-sm font-semibold text-[#111214] dark:text-white">
              First Screen & Value Prop
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6B6E75] dark:text-neutral-400">
              3-second product clarity, target buyer fit, and high-contrast CTA visibility above the
              fold.
            </p>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold tabular-nums text-[#7A7D84] dark:text-neutral-400">
              02
            </div>
            <div className="mt-2 font-display text-sm font-semibold text-[#111214] dark:text-white">
              Local Market Fit (PL / EU)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6B6E75] dark:text-neutral-400">
              BLIK & Przelewy24 visibility, InPost Paczkomaty, Allegro Smart!, and mobile GDPR
              banner intrusion.
            </p>
          </div>
          <div className="p-6 sm:col-span-2 lg:col-span-1">
            <div className="font-mono text-xs font-semibold tabular-nums text-[#7A7D84] dark:text-neutral-400">
              03 — 05
            </div>
            <div className="mt-2 font-display text-sm font-semibold text-[#111214] dark:text-white">
              Trust, Friction & AOV
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6B6E75] dark:text-neutral-400">
              14-day EU return signals, verified reviews, guest checkout friction, bundles, and free
              shipping thresholds.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Populated Dashboard State
  const labels = SECTION_LABELS[report.language] ?? SECTION_LABELS[language] ?? SECTION_LABELS.en;
  const meta = META_LABELS[report.language] ?? META_LABELS[language] ?? META_LABELS.en;
  const scoreMeta = getScoreClassification(report.conversionScore);
  const filledSwatches = Math.round(Math.min(10, Math.max(0, report.conversionScore)));

  return (
    <div className="space-y-5">
      {/* 1. Executive Score Header Card */}
      <section className="rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6E75] dark:text-neutral-400">
              <span>{labels.scoreTitle}</span>
              {report.detectedContext && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#111214] dark:text-neutral-200">
                    {report.detectedContext}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${scoreMeta.textClass}`}>{scoreMeta.label}</span>
            </div>

            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-[#111214] dark:text-white">
                {report.conversionScore.toFixed(1)}
              </span>
              <span className="font-mono text-lg font-medium tabular-nums text-[#8A8D93] dark:text-neutral-500">
                / 10
              </span>
            </div>
          </div>

          {/* Export / Copy Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDA] bg-white px-4 py-2 text-xs font-semibold text-[#111214] transition-colors hover:bg-[#F5F5F2] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-white/[0.12] dark:bg-[#181A1F] dark:text-neutral-200 dark:hover:bg-[#22252C]"
            >
              <Download className="h-3.5 w-3.5" />
              {labels.exportBtn}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                copied
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-[#111214] hover:bg-[#2A2C30] dark:bg-white dark:text-[#111214] dark:hover:bg-neutral-200'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {labels.copiedBtn}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  {labels.copyBtn}
                </>
              )}
            </button>
          </div>
        </div>

        {/* 10-Block Swatch Score Meter (inspired by reference palette strip) */}
        <div
          className="mt-5 grid grid-cols-10 gap-1.5"
          aria-label={`Score ${report.conversionScore.toFixed(1)} out of 10`}
        >
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className={`h-6 rounded-md transition-colors ${
                idx < filledSwatches
                  ? scoreMeta.swatchClass
                  : 'bg-[#EFEFEB] dark:bg-white/[0.06]'
              }`}
            />
          ))}
        </div>

        {(report.confidence || report.dataQuality) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {report.confidence && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${LEVEL_BADGE_CLASS[CONFIDENCE_TONE[report.confidence]]}`}
              >
                {meta.confidence}: <strong>{meta.confidenceLevels[report.confidence]}</strong>
              </span>
            )}
            {report.dataQuality && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${LEVEL_BADGE_CLASS[QUALITY_TONE[report.dataQuality]]}`}
              >
                {meta.dataQuality}: <strong>{meta.qualityLevels[report.dataQuality]}</strong>
              </span>
            )}
            {report.detectedPlatform && (
              <span className="inline-flex items-center rounded-full border border-[#DFDFDA] bg-[#F5F5F2] px-2.5 py-1 text-[11px] font-medium text-[#37393E] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-neutral-300">
                {report.detectedPlatform}
              </span>
            )}
          </div>
        )}

        <p className="mt-4 text-sm leading-relaxed text-[#37393E] dark:text-neutral-300">
          {report.executiveSummary}
        </p>

        {report.warnings && report.warnings.length > 0 && (
          <div
            role="note"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/60 dark:bg-amber-950/30"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {meta.warningsTitle}
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              {report.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Detected PL/EU markers */}
      {report.detectedSignals && report.detectedSignals.length > 0 && (
        <section
          aria-label={meta.signalsTitle}
          className="rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]"
        >
          <h3 className="font-display text-sm font-semibold text-[#111214] dark:text-white">
            {meta.signalsTitle}
          </h3>
          <p className="mt-0.5 text-xs text-[#6B6E75] dark:text-neutral-400">{meta.signalsSub}</p>
          <div className="mt-4 space-y-3">
            {groupSignals(report.detectedSignals).map(([category, list]) => (
              <div key={category} className="flex flex-wrap items-center gap-2">
                <span className="w-full text-[11px] font-semibold text-[#7A7D84] sm:w-56 dark:text-neutral-400">
                  {meta.categories[category]}
                </span>
                {list.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <Check className="h-3 w-3" />
                    {s.label}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {report.funnelAnalysis && report.funnelAnalysis.steps.length > 0 && (
        <FunnelCard analysis={report.funnelAnalysis} language={report.language} />
      )}

      {/* 2. Unified Hairline-Divided 5-Pillar Diagnostic Grid */}
      <section
        aria-labelledby="pillars-heading"
        className="overflow-hidden rounded-2xl border border-[#E5E5E0] bg-white shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]"
      >
        <div className="flex items-center justify-between border-b border-[#EBEBE6] px-6 py-4 dark:border-white/[0.07]">
          <h3
            id="pillars-heading"
            className="font-display text-sm font-semibold text-[#111214] dark:text-white"
          >
            {labels.pillarsTitle}
          </h3>
          <span className="font-mono text-xs tabular-nums text-[#7A7D84] dark:text-neutral-400">
            {report.pillarScores.length} / 5 Evaluated
          </span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#EBEBE6] sm:grid-cols-2 sm:divide-y-0 sm:divide-x xl:grid-cols-5 dark:divide-white/[0.07]">
          {report.pillarScores.map((pillar, idx) => {
            const statusDisplay = getPillarStatusDisplay(pillar.status);
            const StatusIcon = statusDisplay.Icon;
            return (
              <div key={pillar.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold leading-snug text-[#111214] dark:text-white">
                      {idx + 1}. {pillar.name}
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums text-[#111214] shrink-0 dark:text-white">
                      {pillar.score.toFixed(1)}
                    </span>
                  </div>
                  <div
                    className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium ${statusDisplay.textClass}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>{statusDisplay.label}</span>
                  </div>
                </div>
                <p className="mt-3.5 text-xs leading-relaxed text-[#5C5F66] dark:text-neutral-400">
                  {pillar.observation}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Top 3 Critical Friction Points */}
      <section className="flex overflow-hidden rounded-2xl border border-[#E5E5E0] bg-white shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
        {/* Subtle vertical editorial rail label inspired by reference screenshots */}
        <div
          aria-hidden="true"
          className="hidden sm:flex w-9 shrink-0 items-center justify-center border-r border-[#EBEBE6] bg-[#FAFAF8] dark:border-white/[0.07] dark:bg-[#16181D]"
        >
          <span className="rotate-180 [writing-mode:vertical-rl] text-[11px] font-medium tracking-wide text-[#7A7D84] dark:text-neutral-400">
            Critical Friction
          </span>
        </div>

        <div className="flex-1 p-6">
          <div className="flex items-start justify-between gap-4 border-b border-[#EBEBE6] pb-4 dark:border-white/[0.07]">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111214] dark:text-white">
                {labels.frictionTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[#6B6E75] dark:text-neutral-400">
                {labels.frictionSub}
              </p>
            </div>
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          </div>

          <div className="divide-y divide-[#EBEBE6] dark:divide-white/[0.07]">
            {report.criticalFrictionPoints.map((item, idx) => (
              <div key={idx} className="py-5 first:pt-4 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-red-600 dark:text-red-400">
                    0{idx + 1}.
                  </span>
                  <h4 className="font-display text-sm font-semibold text-[#111214] dark:text-white">
                    {item.title}
                  </h4>
                  <PriorityBadge priority={item.priority} />
                  <span className="text-xs text-[#7A7D84] dark:text-neutral-400">
                    · {item.pillar}
                  </span>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[#7A7D84] dark:text-neutral-400">
                      {labels.problem}
                    </div>
                    <p className="text-sm leading-relaxed text-[#37393E] dark:text-neutral-300">
                      {item.problem}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[#7A7D84] dark:text-neutral-400">
                      {labels.whyItHurts}
                    </div>
                    <p className="text-sm leading-relaxed text-[#37393E] dark:text-neutral-300">
                      {item.whyItHurts}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                      {labels.exactFix}
                    </div>
                    <p className="text-sm font-medium leading-relaxed text-[#111214] dark:text-white">
                      {item.exactFix}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Quick Wins + 5. A/B Test Hypothesis */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Quick Wins */}
        <section className="rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
          <div className="flex items-start justify-between gap-4 border-b border-[#EBEBE6] pb-4 dark:border-white/[0.07]">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111214] dark:text-white">
                {labels.quickWinsTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[#6B6E75] dark:text-neutral-400">
                {labels.quickWinsSub}
              </p>
            </div>
            <Zap className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          </div>

          <div className="divide-y divide-[#EBEBE6] dark:divide-white/[0.07]">
            {report.quickWins.map((qw, idx) => (
              <div key={idx} className="py-4 first:pt-4 last:pb-0">
                <h4 className="font-display text-sm font-semibold text-[#111214] dark:text-white">
                  {idx + 1}. {qw.title}
                  <span className="ml-2 align-middle">
                    <PriorityBadge priority={qw.priority} />
                  </span>
                </h4>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#6B6E75] dark:text-neutral-400">
                  <span>
                    {labels.effort}:{' '}
                    <strong className="font-medium text-[#111214] dark:text-neutral-200">
                      {qw.effort}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {labels.impact}:{' '}
                    <strong className="font-medium text-emerald-700 dark:text-emerald-400">
                      {qw.expectedImpact}
                    </strong>
                  </span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-[#37393E] dark:text-neutral-300">
                  {qw.implementation}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* A/B Test Hypothesis Card (Polar-inspired high-contrast dark obsidian showcase) */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#1E2025] bg-[#111214] p-6 text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] dark:border-white/[0.1] dark:bg-[#17191E]">
          <div>
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.1] pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  {labels.hypothesisTitle}
                </h3>
                <p className="mt-0.5 text-xs text-neutral-400">{labels.hypothesisSub}</p>
              </div>
              <FlaskConical className="h-4 w-4 shrink-0 text-blue-400" />
            </div>

            <blockquote className="mt-5 font-display text-base font-semibold leading-relaxed text-white">
              “{report.abTestHypothesis.fullStatement}”
            </blockquote>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3.5 border-t border-white/[0.1] pt-4 sm:grid-cols-2">
            <div>
              <div className="text-xs font-medium text-neutral-400">{labels.changeFrom}</div>
              <p className="mt-0.5 text-xs font-medium text-neutral-200">
                {report.abTestHypothesis.changeFrom}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1 text-xs font-medium text-blue-400">
                <ArrowRight className="h-3 w-3" />
                <span>{labels.changeTo}</span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-white">
                {report.abTestHypothesis.changeTo}
              </p>
            </div>
            <div>
              <div className="text-xs font-medium text-neutral-400">{labels.metric}</div>
              <p className="mt-0.5 text-xs font-semibold text-emerald-400">
                {report.abTestHypothesis.metric}
              </p>
            </div>
            <div>
              <div className="text-xs font-medium text-neutral-400">{labels.reason}</div>
              <p className="mt-0.5 text-xs text-neutral-300">{report.abTestHypothesis.reason}</p>
            </div>
          </div>
        </section>
      </div>

      {/* Grounded Web Sources */}
      {report.groundingSources && report.groundingSources.length > 0 && (
        <section className="rounded-2xl border border-[#E5E5E0] bg-white px-6 py-4 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B6E75] dark:text-neutral-400">
            <span className="font-semibold text-[#111214] dark:text-neutral-200">
              Grounded Sources:
            </span>
            {report.groundingSources.map((src, idx) => (
              <a
                key={idx}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline dark:text-blue-400"
              >
                <span className="max-w-[240px] truncate">{src.title || src.uri}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};


import React from 'react';
import { TrendingDown } from 'lucide-react';
import type { AuditLanguage, FunnelAnalysis, FunnelStepKey } from '../types/audit.ts';

interface FunnelLabels {
  title: string;
  subtitle: string;
  overall: string;
  benchmark: string;
  bottleneck: string;
  upside: string;
  upsidePurchases: string;
  steps: Record<FunnelStepKey, string>;
}

const LABELS: Record<AuditLanguage, FunnelLabels> = {
  pl: {
    title: 'Lejek sprzedaży',
    subtitle: 'Konwersja na każdym kroku vs. orientacyjne benchmarki B2C e-commerce (nie jest to absolutna norma dla każdej niszy)',
    overall: 'Konwersja całkowita',
    benchmark: 'orientacyjny benchmark B2C',
    bottleneck: 'Główne wąskie gardło',
    upside: 'Szacowany dodatkowy przychód po poprawie do benchmarku',
    upsidePurchases: 'dodatkowych zakupów',
    steps: {
      productViews: 'Sesje → Widok produktu',
      addToCart: 'Widok produktu → Koszyk',
      checkoutStart: 'Koszyk → Checkout',
      purchases: 'Checkout → Zakup',
    },
  },
  uk: {
    title: 'Воронка продажів',
    subtitle: 'Конверсія на кожному кроці порівняно з орієнтирами B2C e-commerce (не є абсолютною нормою для всіх ніш)',
    overall: 'Загальна конверсія',
    benchmark: 'орієнтир B2C e-commerce',
    bottleneck: 'Головне вузьке місце',
    upside: 'Орієнтовний додатковий дохід після покращення до бенчмарку',
    upsidePurchases: 'додаткових покупок',
    steps: {
      productViews: 'Сесії → Перегляд товару',
      addToCart: 'Перегляд товару → Кошик',
      checkoutStart: 'Кошик → Оформлення',
      purchases: 'Оформлення → Покупка',
    },
  },
  en: {
    title: 'Sales funnel',
    subtitle: 'Step conversion vs. B2C e-commerce reference benchmarks (not an absolute norm for every niche)',
    overall: 'Overall conversion',
    benchmark: 'B2C e-com. reference',
    bottleneck: 'Main bottleneck',
    upside: 'Estimated extra revenue if improved to benchmark',
    upsidePurchases: 'extra purchases',
    steps: {
      productViews: 'Sessions → Product View',
      addToCart: 'Product View → Add to Cart',
      checkoutStart: 'Add to Cart → Checkout',
      purchases: 'Checkout → Purchase',
    },
  },
};

const pct = (fraction: number): string => `${(fraction * 100).toFixed(1)}%`;
const num = (value: number, language: AuditLanguage): string =>
  new Intl.NumberFormat(language === 'uk' ? 'uk-UA' : language === 'pl' ? 'pl-PL' : 'en-US').format(value);

export const FunnelCard: React.FC<{ analysis: FunnelAnalysis; language: AuditLanguage }> = ({
  analysis,
  language,
}) => {
  const t = LABELS[language] ?? LABELS.en;
  const bottleneck = analysis.bottleneck;
  const currency = analysis.currency ?? '';

  return (
    <section
      aria-label={t.title}
      className="rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#111214] dark:text-white">{t.title}</h3>
          <p className="mt-0.5 text-xs text-[#6B6E75] dark:text-neutral-400">{t.subtitle}</p>
        </div>
        {analysis.overallConversionRate !== undefined && (
          <div className="text-right">
            <p className="text-[11px] font-semibold text-[#7A7D84] dark:text-neutral-400">{t.overall}</p>
            <p className="font-display text-lg font-bold tabular-nums text-[#111214] dark:text-white">
              {(analysis.overallConversionRate * 100).toFixed(2)}%
            </p>
          </div>
        )}
      </div>

      <ul className="mt-4 space-y-3">
        {analysis.steps.map((step) => {
          const below = step.rate < step.benchmark;
          const isBottleneck = bottleneck?.key === step.key;
          const fill = Math.min(100, (step.rate / step.benchmark) * 100);
          return (
            <li key={step.key}>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span
                  className={`font-medium ${isBottleneck ? 'text-red-700 dark:text-red-300' : 'text-[#37393E] dark:text-neutral-300'}`}
                >
                  {t.steps[step.key]}
                </span>
                <span className="shrink-0 tabular-nums text-[#6B6E75] dark:text-neutral-400">
                  <strong className="text-[#111214] dark:text-white">{pct(step.rate)}</strong> · {t.benchmark}{' '}
                  {pct(step.benchmark)}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(fill)}
                aria-label={t.steps[step.key]}
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F1F1EE] dark:bg-white/[0.08]"
              >
                <div
                  className={`h-full rounded-full ${below ? (isBottleneck ? 'bg-red-500' : 'bg-amber-500') : 'bg-emerald-500'}`}
                  style={{ width: `${fill}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] tabular-nums text-[#7A7D84] dark:text-neutral-500">
                {num(step.to, language)} / {num(step.from, language)}
              </p>
            </li>
          );
        })}
      </ul>

      {bottleneck && (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900/60 dark:bg-red-950/40">
          <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <div className="text-xs text-red-900 dark:text-red-200">
            <p className="font-semibold">
              {t.bottleneck}: {t.steps[bottleneck.key]} ({pct(bottleneck.rate)} vs {pct(bottleneck.benchmark)})
            </p>
            {bottleneck.potentialAdditionalRevenue !== undefined && (
              <p className="mt-1">
                {t.upside}:{' '}
                <strong className="tabular-nums">
                  ~{num(bottleneck.potentialAdditionalRevenue, language)} {currency}
                </strong>
                {bottleneck.potentialAdditionalPurchases !== undefined &&
                  ` (+${num(bottleneck.potentialAdditionalPurchases, language)} ${t.upsidePurchases})`}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

import type { AuditLanguage, AuditReport } from '../types/audit.ts';

const LABELS: Record<
  AuditLanguage,
  {
    reportTitle: string;
    score: string;
    pillars: string;
    friction: string;
    problem: string;
    whyItHurts: string;
    exactFix: string;
    quickWins: string;
    effort: string;
    impact: string;
    hypothesis: string;
  }
> = {
  pl: {
    reportTitle: 'Raport Audytu CRO (E-com CRO Co-Pilot)',
    score: 'Conversion Score',
    pillars: 'Ocena 5 Filarów (PL / EU)',
    friction: 'Top 3 Krytyczne Punkty Tarcia (High Impact)',
    problem: 'Problem',
    whyItHurts: 'Dlaczego obniża konwersję',
    exactFix: 'Dokładne rozwiązanie',
    quickWins: 'Quick Wins (Niski nakład, szybki test)',
    effort: 'Nakład',
    impact: 'Oczekiwany wpływ',
    hypothesis: 'Hipoteza Testu A/B',
  },
  uk: {
    reportTitle: 'Звіт CRO-аудиту (E-com CRO Co-Pilot)',
    score: 'Conversion Score',
    pillars: 'Оцінка за 5 критеріями (PL / EU)',
    friction: 'Топ-3 критичні точки тертя (High Impact)',
    problem: 'Проблема',
    whyItHurts: 'Чому це знижує конверсію',
    exactFix: 'Точне рішення',
    quickWins: 'Швидкі перемоги (Quick Wins)',
    effort: 'Зусилля',
    impact: 'Очікуваний вплив',
    hypothesis: 'Гіпотеза A/B тесту',
  },
  en: {
    reportTitle: 'CRO Audit Report (E-com CRO Co-Pilot)',
    score: 'Conversion Score',
    pillars: '5-Pillar Evaluation (PL / EU)',
    friction: 'Top 3 Critical Friction Points (High Impact)',
    problem: 'Problem',
    whyItHurts: 'Why it hurts conversion',
    exactFix: 'Exact Fix',
    quickWins: 'Quick Wins (Low Effort, Immediate Implementation)',
    effort: 'Effort',
    impact: 'Expected Impact',
    hypothesis: 'A/B Test Hypothesis',
  },
};

export function formatAuditAsMarkdown(report: AuditReport): string {
  const l = LABELS[report.language] ?? LABELS.en;
  const lines: string[] = [];

  lines.push(`# ${l.reportTitle}`);
  if (report.urlProvided) {
    lines.push(`**URL:** ${report.urlProvided}`);
  }
  if (report.detectedContext) {
    lines.push(`**Context:** ${report.detectedContext}`);
  }
  lines.push('');
  lines.push(`## ${l.score}: ${report.conversionScore.toFixed(1)} / 10`);
  lines.push(report.executiveSummary);
  lines.push('');

  lines.push(`## ${l.pillars}`);
  for (const pillar of report.pillarScores) {
    lines.push(`- **${pillar.name} (${pillar.score.toFixed(1)}/10):** ${pillar.observation}`);
  }
  lines.push('');

  lines.push(`## ${l.friction}`);
  report.criticalFrictionPoints.forEach((fp, idx) => {
    lines.push(`### ${idx + 1}. ${fp.title} (${fp.pillar})`);
    lines.push(`- **${l.problem}:** ${fp.problem}`);
    lines.push(`- **${l.whyItHurts}:** ${fp.whyItHurts}`);
    lines.push(`- **${l.exactFix}:** ${fp.exactFix}`);
    lines.push('');
  });

  lines.push(`## ${l.quickWins}`);
  report.quickWins.forEach((qw, idx) => {
    lines.push(`### ${idx + 1}. ${qw.title}`);
    lines.push(`- **${l.effort}:** ${qw.effort}`);
    lines.push(`- **${l.impact}:** ${qw.expectedImpact}`);
    lines.push(`- **Action:** ${qw.implementation}`);
    lines.push('');
  });

  lines.push(`## ${l.hypothesis}`);
  lines.push(`> ${report.abTestHypothesis.fullStatement}`);

  return lines.join('\n');
}

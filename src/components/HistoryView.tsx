import React from 'react';
import { Trash2, ArrowUpRight } from 'lucide-react';
import type { AuditReport } from '../types/audit.ts';

interface HistoryViewProps {
  audits: AuditReport[];
  onSelectAudit: (audit: AuditReport) => void;
  onClearHistory: () => void;
  onStartAudit: () => void;
}

const LANG_LABEL: Record<string, string> = {
  pl: 'Polski',
  uk: 'Українська',
  en: 'English',
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  audits,
  onSelectAudit,
  onClearHistory,
  onStartAudit,
}) => {
  if (audits.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E5E5E0] bg-white p-10 text-center shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
        <h2 className="font-display text-lg font-semibold text-[#111214] dark:text-white">
          No audits saved yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#6B6E75] dark:text-neutral-400">
          Completed CRO audits are stored locally in your browser so you can compare conversion
          scores and revisit hypotheses anytime.
        </p>
        <button
          type="button"
          onClick={onStartAudit}
          className="mt-5 rounded-full bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          Run First CRO Audit
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E5E0] bg-white shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EBEBE6] px-6 py-4 dark:border-white/[0.07]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#111214] dark:text-white">
            Recent Audits
          </h2>
          <p className="text-xs text-[#6B6E75] dark:text-neutral-400">
            Stored locally in this browser · click any row to inspect the full report
          </p>
        </div>
        <button
          type="button"
          onClick={onClearHistory}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDA] bg-white px-3.5 py-1.5 text-xs font-medium text-[#6B6E75] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-white/[0.12] dark:bg-[#181A1F] dark:text-neutral-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear History
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#EBEBE6] text-xs font-medium text-[#7A7D84] dark:border-white/[0.07] dark:text-neutral-400">
              <th className="px-6 py-3 font-medium">Page / Context</th>
              <th className="px-4 py-3 font-medium">Executive Summary</th>
              <th className="px-4 py-3 font-medium">Language</th>
              <th className="px-4 py-3 text-right font-medium">Score</th>
              <th className="px-6 py-3 text-right font-medium">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBEBE6] dark:divide-white/[0.07]">
            {audits.map((audit) => (
              <tr
                key={audit.id}
                onClick={() => onSelectAudit(audit)}
                className="group cursor-pointer transition-colors hover:bg-[#FAFAF8] dark:hover:bg-white/[0.03]"
              >
                <td className="px-6 py-3.5 font-medium text-[#111214] dark:text-white">
                  <div className="flex items-center gap-1.5">
                    <span>{audit.detectedContext || 'Store Audit'}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#8A8D93] opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                </td>
                <td className="max-w-md px-4 py-3.5 text-xs text-[#6B6E75] dark:text-neutral-400">
                  <span className="line-clamp-2">{audit.executiveSummary}</span>
                </td>
                <td className="px-4 py-3.5 text-xs text-[#6B6E75] whitespace-nowrap dark:text-neutral-400">
                  {LANG_LABEL[audit.language] ?? audit.language}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[#111214] whitespace-nowrap dark:text-white">
                  {audit.conversionScore.toFixed(1)} / 10
                </td>
                <td className="px-6 py-3.5 text-right font-mono text-xs tabular-nums text-[#7A7D84] whitespace-nowrap dark:text-neutral-400">
                  {new Date(audit.createdAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

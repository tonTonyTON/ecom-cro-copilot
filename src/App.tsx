import { useState, useEffect } from 'react';
import { Sun, Moon } from 'lucide-react';
import { TopBar, type WorkspaceTab } from './components/TopBar.tsx';
import { AuditInputPanel } from './components/AuditInputPanel.tsx';
import { AuditResultsDashboard } from './components/AuditResultsDashboard.tsx';
import { FrameworkView } from './components/FrameworkView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { normalizeAuditUrl } from './utils/imageOptimizer.ts';
import { describeHttpError, describeNetworkError, readJsonSafe } from './utils/apiErrors.ts';
import { EMPTY_FUNNEL_FORM, funnelFormError, funnelFormToInput } from './utils/funnelForm.ts';
import type { FunnelFormValues } from './utils/funnelForm.ts';
import type { AuditImageInput, AuditLanguage, AuditReport } from './types/audit.ts';

const HISTORY_STORAGE_KEY = 'ecom_cro_copilot_history_v1';
const THEME_STORAGE_KEY = 'ecom_cro_copilot_theme';
const LANGUAGE_STORAGE_KEY = 'ecom_cro_copilot_language';

function isAuditLanguage(value: unknown): value is AuditLanguage {
  return value === 'pl' || value === 'uk' || value === 'en';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workspace');
  const [url, setUrl] = useState<string>('');
  const [images, setImages] = useState<AuditImageInput[]>([]);
  const [context, setContext] = useState<string>('');
  const [reportLanguage, setReportLanguage] = useState<AuditLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      return isAuditLanguage(saved) ? saved : 'pl';
    } catch {
      return 'pl';
    }
  });
  const [funnel, setFunnel] = useState<FunnelFormValues>(EMPTY_FUNNEL_FORM);
  const [currentReport, setCurrentReport] = useState<AuditReport | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<AuditReport[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as AuditReport[]) : [];
    } catch {
      return [];
    }
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, reportLanguage);
    } catch {
      // ignore storage errors
    }
  }, [reportLanguage]);

  const persistHistory = (nextHistory: AuditReport[]) => {
    setHistory(nextHistory);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleRunAudit = async () => {
    const normalizedUrl = normalizeAuditUrl(url);
    if ((!normalizedUrl && images.length === 0) || isAnalyzing) return;
    if (funnelFormError(funnel)) return;

    setIsAnalyzing(true);
    setError(null);
    setActiveTab('workspace');

    try {
      const response = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: normalizedUrl || undefined,
          images: images.map((img) => ({
            data: img.data,
            mimeType: img.mimeType,
            name: img.name,
          })),
          context,
          reportLanguage,
          funnel: funnelFormToInput(funnel),
        }),
      });

      const payload = await readJsonSafe<{ report: AuditReport; error: string }>(response);

      if (!response.ok) {
        throw new Error(describeHttpError(response.status, reportLanguage, payload.error));
      }
      if (!payload.report) {
        throw new Error(payload.error || 'Failed to generate CRO audit.');
      }
      const report = payload.report;

      setCurrentReport(report);
      persistHistory([report, ...history]);
    } catch (err: unknown) {
      // fetch() rejects with TypeError on network failures; other errors carry a prepared message.
      setError(
        err instanceof Error && !(err instanceof TypeError)
          ? err.message
          : describeNetworkError(reportLanguage),
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleNewAudit = () => {
    setUrl('');
    setImages([]);
    setContext('');
    setFunnel(EMPTY_FUNNEL_FORM);
    setCurrentReport(null);
    setError(null);
    setActiveTab('workspace');
  };

  const handleSelectHistoryAudit = (audit: AuditReport) => {
    setCurrentReport(audit);
    if (audit.urlProvided) {
      setUrl(audit.urlProvided);
    }
    setError(null);
    setActiveTab('workspace');
  };

  const handleClearHistory = () => {
    persistHistory([]);
  };

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#111214] transition-colors dark:bg-[#0B0C0E] dark:text-[#F3F4F6]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewAudit={handleNewAudit}
        historyCount={history.length}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Editorial Workspace Sub-header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E0] pb-4 dark:border-white/[0.08]">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-[#111214] sm:text-2xl dark:text-white">
              {activeTab === 'workspace' && 'Conversion Rate Optimization Audit'}
              {activeTab === 'framework' && 'PL & EU Evaluation Framework'}
              {activeTab === 'history' && 'Saved Audit Archive'}
            </h1>
            <p className="mt-0.5 text-xs text-[#6B6E75] dark:text-neutral-400">
              Polish & European E-Commerce Benchmarks · Shopify · WooCommerce · Allegro
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-2 rounded-full border border-[#E2E2DD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#37393E] transition-colors hover:bg-[#F2F2EF] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-white/[0.12] dark:bg-[#121417] dark:text-neutral-300 dark:hover:bg-[#1A1D22]"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>

        {activeTab === 'workspace' && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-7">
            {/* Sticky Left Audit Panel */}
            <div className="lg:col-span-4 lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto sidebar-scroll">
              <AuditInputPanel
                url={url}
                onUrlChange={setUrl}
                images={images}
                onImagesChange={setImages}
                context={context}
                onContextChange={setContext}
                funnel={funnel}
                onFunnelChange={setFunnel}
                language={reportLanguage}
                onLanguageChange={setReportLanguage}
                onRunAudit={handleRunAudit}
                isAnalyzing={isAnalyzing}
              />
            </div>

            <div className="lg:col-span-8">
              <AuditResultsDashboard
                report={currentReport}
                isAnalyzing={isAnalyzing}
                error={error}
                onRetry={handleRunAudit}
                language={reportLanguage}
              />
            </div>
          </div>
        )}

        {activeTab === 'framework' && (
          <FrameworkView onStartAudit={() => setActiveTab('workspace')} />
        )}

        {activeTab === 'history' && (
          <HistoryView
            audits={history}
            onSelectAudit={handleSelectHistoryAudit}
            onClearHistory={handleClearHistory}
            onStartAudit={() => setActiveTab('workspace')}
          />
        )}
      </main>
    </div>
  );
}



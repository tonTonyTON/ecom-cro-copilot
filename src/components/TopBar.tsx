import React from 'react';

export type WorkspaceTab = 'workspace' | 'framework' | 'history';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onNewAudit: () => void;
  historyCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onNewAudit,
  historyCount,
}) => {
  return (
    <header className="border-b border-[#E5E5E0] bg-white/95 backdrop-blur-sm dark:border-white/[0.08] dark:bg-[#111215]/95">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('workspace')}
          className="font-display text-base font-bold tracking-tight text-[#111214] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm dark:text-white"
        >
          E-com CRO Co-Pilot
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-6 sm:gap-8 overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => onSelectTab('workspace')}
            className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm ${
              activeTab === 'workspace'
                ? 'text-[#111214] dark:text-white underline decoration-[#111214] dark:decoration-white decoration-2 underline-offset-8'
                : 'text-[#6B6E75] hover:text-[#111214] dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            Audit Workspace
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('framework')}
            className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm ${
              activeTab === 'framework'
                ? 'text-[#111214] dark:text-white underline decoration-[#111214] dark:decoration-white decoration-2 underline-offset-8'
                : 'text-[#6B6E75] hover:text-[#111214] dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            5-Pillar Framework
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('history')}
            className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm ${
              activeTab === 'history'
                ? 'text-[#111214] dark:text-white underline decoration-[#111214] dark:decoration-white decoration-2 underline-offset-8'
                : 'text-[#6B6E75] hover:text-[#111214] dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            Recent Audits{historyCount > 0 ? ` (${historyCount})` : ''}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewAudit}
            className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2A2C30] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-white dark:text-[#111214] dark:hover:bg-neutral-200"
          >
            New Audit
          </button>
        </div>
      </div>
    </header>
  );
};

import React from 'react';
import { FolderOpen } from 'lucide-react';
import { WorkspaceTab } from '../types/cinema';

interface TopBarProps {
  activeSection: WorkspaceTab;
  onNavigate: (section: WorkspaceTab) => void;
  onMountFolder: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'media-pool', label: 'Media Pool' },
  { id: 'ai-director', label: 'AI Director' },
  { id: 'timeline', label: 'Timeline Cut' },
  { id: 'export', label: 'Export Delivery' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onNavigate,
  onMountFolder,
}) => {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#070709]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('timeline')}
          className="font-display text-lg font-semibold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 min-h-[44px] flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
        >
          Lumina Cinema Studio
        </button>

        {/* Zone 2: 4 Clean Single-Line Navigation Links */}
        <nav
          aria-label="Primary studio workspace"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative min-h-[44px] flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-sm ${
                  isActive
                    ? 'text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-1.5 h-[2px] bg-amber-500 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onMountFolder}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-sm font-semibold whitespace-nowrap shrink-0 hover:bg-amber-400 active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Mount Folder</span>
          </button>
        </div>
      </div>
    </header>
  );
};

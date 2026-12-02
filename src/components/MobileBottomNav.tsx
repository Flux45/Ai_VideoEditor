import React from 'react';
import { FolderOpen, Clapperboard, Film, Download } from 'lucide-react';
import { WorkspaceTab } from '../types/cinema';

interface MobileBottomNavProps {
  activeSection: WorkspaceTab;
  onNavigate: (section: WorkspaceTab) => void;
}

const ITEMS: Array<{ id: WorkspaceTab; label: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'media-pool', label: 'Media', Icon: FolderOpen },
  { id: 'ai-director', label: 'Director', Icon: Clapperboard },
  { id: 'timeline', label: 'Timeline', Icon: Film },
  { id: 'export', label: 'Export', Icon: Download },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  onNavigate,
}) => {
  return (
    <nav
      aria-label="Tablet thumb navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#070709]/95 backdrop-blur-md border-t border-zinc-800/90 grid grid-cols-4 items-center"
    >
      {ITEMS.map(({ id, label, Icon }) => {
        const isActive = activeSection === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              isActive ? 'text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[11px] font-medium tracking-tight">{label}</span>
          </button>
        );
      })}
    </nav>
  );
};

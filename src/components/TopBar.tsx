import { Search } from 'lucide-react';

export type ActiveNavSection = 'explore' | 'chapters' | 'missions' | 'progress';

interface TopBarProps {
  activeSection: ActiveNavSection;
  onSelectSection: (section: ActiveNavSection) => void;
  onOpenSearch: () => void;
}

const NAV_ITEMS: { id: ActiveNavSection; label: string }[] = [
  { id: 'explore', label: 'Explore' },
  { id: 'chapters', label: 'Chapters' },
  { id: 'missions', label: 'Missions' },
  { id: 'progress', label: 'Progress' },
];

export function TopBar({
  activeSection,
  onSelectSection,
  onOpenSearch,
}: TopBarProps) {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8 bg-[#060911]/95 border-b border-slate-800/80">
      {/* Zone 1: Brand Wordmark + Loksewa Automatic Subtitle */}
      <button
        type="button"
        onClick={() => onSelectSection('explore')}
        className="flex flex-col items-start leading-none text-left group shrink-0 cursor-pointer"
      >
        <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-100 group-hover:text-amber-300 transition-colors whitespace-nowrap">
          Helios Observatory
        </span>
        <span className="font-mono-data text-[10px] tracking-[0.16em] uppercase text-amber-400/85 mt-0.5 whitespace-nowrap">
          Loksewa Automatic
        </span>
      </button>

      {/* Zone 2: Clean Single-Line Navigation Links */}
      <nav
        aria-label="Primary navigation"
        className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'text-amber-300'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-amber-400"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search star systems and celestial bodies"
          className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Search Systems</span>
          <span className="sm:hidden">Search</span>
        </button>
      </div>
    </header>
  );
}

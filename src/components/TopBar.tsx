import { useState } from 'react';
import { Menu, Search, X } from 'lucide-react';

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (section: ActiveNavSection) => {
    setMobileMenuOpen(false);
    onSelectSection(section);
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 h-14 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-8 bg-[#060911]/95 border-b border-slate-800/80">
        {/* Zone 1: Brand Wordmark + Loksewa Automatic Subtitle */}
        <button
          type="button"
          onClick={() => handleNavClick('explore')}
          className="flex flex-col items-start leading-none text-left group shrink-0 cursor-pointer min-h-[40px] justify-center"
        >
          <span className="font-display text-[15px] sm:text-lg font-semibold tracking-tight text-slate-100 group-hover:text-amber-300 transition-colors whitespace-nowrap">
            Helios Observatory
          </span>
          <span className="font-mono-data text-[9px] sm:text-[10px] tracking-[0.15em] uppercase text-amber-400/85 mt-0.5 whitespace-nowrap">
            Loksewa Automatic
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Navigation Links (Tablet & Desktop) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 lg:gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

        {/* Zone 3: Single Primary Action + Mobile Menu Trigger (< md) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenSearch();
            }}
            aria-label="Search star systems and celestial bodies"
            className="inline-flex items-center justify-center gap-2 px-3 sm:px-4 min-h-[36px] sm:min-h-[36px] py-2 text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Search Systems</span>
            <span className="sm:hidden">Search</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 text-slate-200 hover:text-amber-300 bg-[#0f172a] border border-slate-700/80 rounded-md transition-colors cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? (
              <X className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Menu className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Clean Mobile Navigation Drawer (< md) */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-x-0 top-14 z-50 bg-[#080d18]/98 border-b border-slate-800 shadow-2xl">
          <nav
            aria-label="Mobile navigation"
            className="px-3 py-2 grid grid-cols-2 gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`min-h-[44px] px-3.5 py-2.5 text-left text-sm font-medium rounded-md border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                      : 'bg-[#0e1526] border-slate-800 text-slate-200 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
}

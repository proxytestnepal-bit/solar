import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Globe,
  Orbit,
  Rocket,
  Satellite,
  Search,
  X,
} from 'lucide-react';
import { SearchFilterType, SearchResultItem } from '../types/astronomy';
import { searchUniverse } from '../utils/astronomy';

interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectResult: (item: SearchResultItem) => void;
}

const FILTER_TABS: { id: SearchFilterType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'system', label: 'Star Systems' },
  { id: 'planet', label: 'Stars & Planets' },
  { id: 'moon', label: 'Moons' },
  { id: 'satellite', label: 'Satellites' },
  { id: 'chapter', label: 'Chapters' },
  { id: 'mission', label: 'Missions' },
];

export function SearchPalette({
  open,
  onClose,
  onSelectResult,
}: SearchPaletteProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilterType>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setFilter('all');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const results = useMemo(() => searchUniverse(query, filter), [query, filter]);

  if (!open) return null;

  const renderIcon = (type: SearchResultItem['type']) => {
    switch (type) {
      case 'system':
        return <Compass className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />;
      case 'planet':
        return <Globe className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />;
      case 'moon':
        return <Orbit className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />;
      case 'satellite':
        return <Satellite className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />;
      case 'chapter':
        return <BookOpen className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />;
      case 'mission':
        return <Rocket className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 flex items-start justify-center pt-16 sm:pt-20 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search Star Systems and Celestial Bodies"
        className="w-full max-w-2xl bg-[#0c1220] border border-slate-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center gap-3">
          <Search className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <label htmlFor="universe-search-input" className="sr-only">
            Search star systems, planets, moons, satellites, chapters, or missions
          </label>
          <input
            ref={inputRef}
            id="universe-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && results.length > 0) {
                onSelectResult(results[0]);
              }
            }}
            placeholder="Jump to Saturn, TRAPPIST-1e, Proxima b, JWST, Kepler-186, Apollo 11..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-slate-400 hover:text-slate-100 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 py-2 border-b border-slate-800/80 bg-[#080d18] flex items-center gap-1 overflow-x-auto">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-[#060911]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto obs-scroll divide-y divide-slate-800/60">
          {results.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-slate-300">
                No celestial bodies or systems matched “{query}”.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try searching for Saturn, Europa, ISS, TRAPPIST-1, Proxima b, or Kepler-186f.
              </p>
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectResult(item)}
                className="w-full px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#131d33] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {renderIcon(item.type)}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono-data text-slate-300">
                    {item.systemName}
                  </div>
                  <div className="text-[11px] text-slate-500 capitalize">
                    {item.type}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Keyboard Hint Footer */}
        <div className="px-4 py-2 border-t border-slate-800 bg-[#080d18] flex items-center justify-between text-[11px] text-slate-500">
          <span>
            Showing <strong className="font-mono-data text-slate-300">{results.length}</strong>{' '}
            catalog entries across 4 star systems
          </span>
          <span>Enter to navigate · Esc to close</span>
        </div>
      </div>
    </div>
  );
}

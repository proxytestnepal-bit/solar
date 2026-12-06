import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  RotateCcw,
  X,
} from 'lucide-react';
import { CHAPTERS } from '../data/chapters';
import { STAR_SYSTEMS } from '../data/starSystems';
import { Chapter, UserProgress } from '../types/astronomy';
import { calculateProgressStats } from '../utils/astronomy';

interface ProgressModalProps {
  open: boolean;
  progress: UserProgress;
  onClose: () => void;
  onNavigateBody: (systemId: string, bodyId: string) => void;
  onPlayChapter: (chapter: Chapter) => void;
  onOpenMissions: () => void;
  onResetProgress: () => void;
}

export function ProgressModal({
  open,
  progress,
  onClose,
  onNavigateBody,
  onPlayChapter,
  onOpenMissions,
  onResetProgress,
}: ProgressModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const stats = calculateProgressStats(progress);

  return (
    <div
      className="fixed top-14 inset-x-0 bottom-0 z-40 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Observatory Learning Progress"
        className="w-full max-w-4xl max-h-full bg-[#0b111e] border border-slate-700/80 rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-50">
              Observatory Learning Progress
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Track completed chapters, explored celestial bodies across four star systems, and studied historical missions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close progress dashboard"
            className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto obs-scroll p-6 space-y-6">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 bg-[#10182a] border border-slate-800 rounded-md">
              <div className="text-xs text-slate-400">Overall Mastery</div>
              <div className="font-mono-data text-2xl font-semibold text-amber-300 mt-1">
                {stats.overallPercent}%
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full mt-2 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all"
                  style={{ width: `${stats.overallPercent}%` }}
                />
              </div>
            </div>

            <div className="p-4 bg-[#10182a] border border-slate-800 rounded-md">
              <div className="text-xs text-slate-400">Chapters Completed</div>
              <div className="font-mono-data text-2xl font-semibold text-slate-100 mt-1">
                {stats.completedChapters}
                <span className="text-sm text-slate-500">/{stats.totalChapters}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5">Guided 3D tours</div>
            </div>

            <div className="p-4 bg-[#10182a] border border-slate-800 rounded-md">
              <div className="text-xs text-slate-400">Bodies Explored</div>
              <div className="font-mono-data text-2xl font-semibold text-slate-100 mt-1">
                {stats.exploredBodies}
                <span className="text-sm text-slate-500">/{stats.totalBodies}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5">Across 4 star systems</div>
            </div>

            <button
              type="button"
              onClick={onOpenMissions}
              className="p-4 text-left bg-[#10182a] hover:bg-[#152038] border border-slate-800 hover:border-slate-700 rounded-md transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-400">Missions Studied</div>
              <div className="font-mono-data text-2xl font-semibold text-slate-100 mt-1">
                {stats.studiedMissions}
                <span className="text-sm text-slate-500">/{stats.totalMissions}</span>
              </div>
              <div className="text-[11px] text-amber-300 mt-1.5">Open mission log →</div>
            </button>
          </div>

          {/* Chapters Checklist */}
          <section>
            <h3 className="text-xs font-medium text-slate-400 mb-3">
              Guided Learning Chapters
            </h3>
            <div className="divide-y divide-slate-800/80 border-t border-b border-slate-800/80">
              {CHAPTERS.map((ch) => {
                const done = progress.completedChapterIds.includes(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="py-2.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {done ? (
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="w-4 h-4 text-slate-600 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          0{ch.number}. {ch.title}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {ch.subtitle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayChapter(ch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-amber-300 bg-[#141f35] border border-slate-700/70 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{done ? 'Replay' : 'Start'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Celestial Exploration Log by Star System */}
          <section className="space-y-4">
            <h3 className="text-xs font-medium text-slate-400">
              Celestial Atlas Exploration Log
            </h3>
            <div className="space-y-4">
              {STAR_SYSTEMS.map((sys) => {
                const visitedCount = sys.bodies.filter((b) =>
                  progress.exploredBodyIds.includes(b.id),
                ).length;

                return (
                  <div
                    key={sys.id}
                    className="p-4 bg-[#0f1729] border border-slate-800 rounded-md space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-100">
                          {sys.name}
                        </h4>
                        <p className="text-xs text-slate-400">
                          {sys.spectralClass} · {sys.distanceFromEarth}
                        </p>
                      </div>
                      <span className="text-xs font-mono-data text-amber-300">
                        {visitedCount}/{sys.bodies.length} explored
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {sys.bodies.map((body) => {
                        const visited = progress.exploredBodyIds.includes(body.id);
                        return (
                          <button
                            key={body.id}
                            type="button"
                            onClick={() => onNavigateBody(sys.id, body.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
                              visited
                                ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200 hover:border-emerald-500'
                                : 'bg-[#080d18] border-slate-800 text-slate-400 hover:text-slate-100 hover:border-slate-600'
                            }`}
                          >
                            <Compass className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{body.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-[#080d18] flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500">
            Progress saves automatically to this browser.
          </span>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">Clear all progress?</span>
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 rounded cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Progress</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

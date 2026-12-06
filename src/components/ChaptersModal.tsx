import {
  CheckCircle2,
  Film,
  Play,
  Video,
  X,
} from 'lucide-react';
import { CHAPTERS } from '../data/chapters';
import { getStarSystemById } from '../data/starSystems';
import { Chapter, NarrationLanguage } from '../types/astronomy';
import { formatDuration } from '../utils/astronomy';

interface ChaptersModalProps {
  open: boolean;
  completedChapterIds: string[];
  activeChapterId: string | null;
  onClose: () => void;
  onPlayChapter: (chapter: Chapter, language?: NarrationLanguage) => void;
  onRecordChapter: (chapter: Chapter) => void;
}

export function ChaptersModal({
  open,
  completedChapterIds,
  activeChapterId,
  onClose,
  onPlayChapter,
  onRecordChapter,
}: ChaptersModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed top-14 inset-x-0 bottom-0 z-40 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Interactive Astronomy Chapters"
        className="w-full max-w-5xl max-h-full bg-[#0b111e] border border-slate-700/80 rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-50">
              Guided 3D Astronomy Chapters
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Interactive visual tours with quick and slow cinematic camera transitions ·{' '}
              <span className="font-mono-data text-amber-300">
                {completedChapterIds.length}/{CHAPTERS.length}
              </span>{' '}
              completed
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close chapters catalog"
            className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Chapters Grid */}
        <div className="flex-1 overflow-y-auto obs-scroll p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {CHAPTERS.map((chapter) => {
            const isCompleted = completedChapterIds.includes(chapter.id);
            const isActive = activeChapterId === chapter.id;
            const system = getStarSystemById(chapter.systemId);

            return (
              <article
                key={chapter.id}
                className={`p-5 rounded-lg border flex flex-col justify-between gap-4 transition-colors ${
                  isActive
                    ? 'bg-[#121c31] border-amber-400/70'
                    : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-data text-amber-400 font-medium">
                        Chapter {String(chapter.number).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{system.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-data">
                        {formatDuration(chapter.estimatedSeconds)}
                      </span>
                      {chapter.supportedLanguages?.includes('ne-NP') && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-300 font-medium">EN · नेपाली</span>
                        </>
                      )}
                    </div>
                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Done</span>
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-lg font-semibold text-slate-50 leading-snug">
                    {chapter.title}
                  </h3>
                  <p className="text-xs text-amber-300/90 mt-0.5">{chapter.subtitle}</p>
                  <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                    {chapter.summary}
                  </p>

                  {/* Choreographed Shot Sequence Preview */}
                  <div className="mt-3 pt-3 border-t border-slate-800/80">
                    <div className="text-[11px] text-slate-400 mb-1.5">
                      Camera Choreography ({chapter.shots.length} transitions)
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                      {chapter.shots.map((shot, idx) => (
                        <span key={shot.id} className="inline-flex items-center gap-1.5">
                          <span>{shot.title}</span>
                          <span className="font-mono-data text-[10px] text-slate-500 capitalize">
                            ({shot.pace})
                          </span>
                          {idx < chapter.shots.length - 1 && (
                            <span aria-hidden="true" className="text-slate-600">
                              →
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onPlayChapter(chapter, 'en-US')}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {chapter.supportedLanguages?.includes('ne-NP')
                        ? 'Play (EN)'
                        : isActive
                          ? 'Restart Chapter'
                          : 'Play Chapter'}
                    </span>
                  </button>

                  {chapter.supportedLanguages?.includes('ne-NP') && (
                    <button
                      type="button"
                      onClick={() => onPlayChapter(chapter, 'ne-NP')}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:text-amber-100 bg-amber-950/60 hover:bg-amber-900/60 border border-amber-500/60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play (नेपाली)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRecordChapter(chapter)}
                    aria-label={`Record Chapter ${chapter.number}: ${chapter.title} to video`}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-amber-300 bg-[#152038] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Record Video</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Footer tip */}
        <div className="px-6 py-3 border-t border-slate-800 bg-[#080d18] flex items-center justify-between text-xs text-slate-400">
          <span className="inline-flex items-center gap-2">
            <Film className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>
              Every chapter can be exported in 16:9, 9:16 Reels/Shorts, or 1:1 Square with optional cosmic music.
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

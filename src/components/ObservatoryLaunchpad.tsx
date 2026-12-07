import { ArrowRight, Check, Clapperboard, Compass, Play, Rocket } from 'lucide-react';
import { CHAPTERS } from '../data/chapters';
import { STAR_SYSTEMS } from '../data/starSystems';
import { Chapter, NarrationLanguage } from '../types/astronomy';

interface ObservatoryLaunchpadProps {
  completedChapterIds: string[];
  exploredBodyCount: number;
  onLaunchSolarSystem: (systemId?: string) => void;
  onLaunchChapter: (chapter: Chapter, language?: NarrationLanguage) => void;
  onRecordChapter: (chapter: Chapter) => void;
  onOpenVideoStudio: () => void;
  onOpenMissions: () => void;
}

export function ObservatoryLaunchpad({
  completedChapterIds,
  exploredBodyCount,
  onLaunchSolarSystem,
  onLaunchChapter,
  onRecordChapter,
  onOpenVideoStudio,
  onOpenMissions,
}: ObservatoryLaunchpadProps) {
  const featuredChapters = CHAPTERS.slice(0, 4);
  const catalogChapters = CHAPTERS.slice(4);

  return (
    <main
      data-testid="observatory-launchpad"
      className="relative z-10 w-full h-full overflow-y-auto bg-[#060911] text-slate-100 pt-14"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
        {/* Hero Standby Panel */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border-b border-slate-800/80 pb-10">
          <div className="lg:col-span-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-mono-data text-slate-400">
                3D Engine on Standby · Zero GPU Usage Until Launched
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-slate-50 mt-3 text-balance leading-[1.12]">
                Explore the Solar System &amp; Narrated Chapters on Demand
              </h1>
              <p className="text-sm sm:text-base text-slate-400 mt-4 max-w-2xl leading-relaxed">
                The real-time WebGL solar system stays unloaded on the homepage to save your
                computer&apos;s CPU and GPU resources. Start the interactive 3D simulation whenever
                you are ready, or jump straight into a word-synced planetary chapter.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-7">
              <button
                type="button"
                data-testid="launch-3d-solar-system-btn"
                onClick={() => onLaunchSolarSystem('sol')}
                className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-4 h-4" aria-hidden="true" />
                <span>View 3D Solar System</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenVideoStudio}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-200 hover:text-amber-300 bg-[#0c1322] hover:bg-[#111b30] border border-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Clapperboard className="w-4 h-4" aria-hidden="true" />
                <span>Video Studio</span>
              </button>

              <button
                type="button"
                onClick={onOpenMissions}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-300 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Rocket className="w-4 h-4" aria-hidden="true" />
                <span>Mission Archives</span>
              </button>
            </div>
          </div>

          {/* Right Quick System Telemetry Summary */}
          <aside className="lg:col-span-4 bg-[#0b111e] border border-slate-800/80 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-mono-data text-slate-400">Observatory Index</div>
              <div className="mt-4 grid grid-cols-2 gap-y-4 gap-x-4 border-t border-slate-800/80 pt-4">
                <div>
                  <div className="text-xs text-slate-400">Star Systems</div>
                  <div className="font-mono-data tabular-nums text-2xl font-semibold text-slate-100 mt-0.5">
                    {STAR_SYSTEMS.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Guided Chapters</div>
                  <div className="font-mono-data tabular-nums text-2xl font-semibold text-slate-100 mt-0.5">
                    {CHAPTERS.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Chapters Completed</div>
                  <div className="font-mono-data tabular-nums text-2xl font-semibold text-amber-300 mt-0.5">
                    {completedChapterIds.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Worlds Inspected</div>
                  <div className="font-mono-data tabular-nums text-2xl font-semibold text-slate-100 mt-0.5">
                    {exploredBodyCount}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-800/80">
              <div className="text-xs text-slate-400 mb-2">Jump directly to a star system</div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium">
                {STAR_SYSTEMS.map((sys) => (
                  <button
                    key={sys.id}
                    type="button"
                    onClick={() => onLaunchSolarSystem(sys.id)}
                    className="text-slate-300 hover:text-amber-300 underline underline-offset-4 decoration-slate-700 hover:decoration-amber-400 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {sys.name}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </section>

        {/* Featured Narrated Documentary Chapters (Chapters 1, 2 Venus, 3 Mars) */}
        <section aria-labelledby="featured-chapters-heading">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
            <div>
              <h2
                id="featured-chapters-heading"
                className="font-display text-xl sm:text-2xl font-semibold text-slate-100"
              >
                Featured Planetary Chapters
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Word-synced Gemini TTS narration, custom 3D motion-graphics VFX, and key planetary
                fact sheets.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {featuredChapters.map((chapter) => {
              const isCompleted = completedChapterIds.includes(chapter.id);
              const supportsNepali = chapter.supportedLanguages?.includes('ne-NP');
              const isVisualOnly = chapter.defaultMusicTrack === 'none';
              const isNewChapter = chapter.id === 'ch-solar-helical-motion';

              return (
                <article
                  key={chapter.id}
                  data-testid={`launchpad-chapter-${chapter.id}`}
                  className="bg-[#0b111e] border border-slate-800/80 hover:border-slate-700 rounded-lg p-5 flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs font-mono-data text-slate-400">
                      <span className="truncate">
                        Chapter {String(chapter.number).padStart(2, '0')} · {chapter.shots.length}{' '}
                        shots · {chapter.estimatedSeconds}s
                      </span>
                      {isCompleted && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Done
                        </span>
                      )}
                      {!isCompleted && isNewChapter && (
                        <span className="text-amber-400 shrink-0">New</span>
                      )}
                    </div>

                    <h3 className="font-display text-lg font-semibold text-slate-100 mt-2.5 leading-snug">
                      {chapter.title}
                    </h3>

                    <p className="text-xs text-slate-400 mt-2 leading-relaxed line-clamp-3">
                      {chapter.summary}
                    </p>

                    <div className="mt-3 text-[11px] font-mono-data text-slate-500">
                      {supportsNepali
                        ? 'English & नेपाली · 4:5 / 9:16 Ready'
                        : isVisualOnly
                          ? 'Pure 3D Visuals · No Narration · Full-Detail All Bodies'
                          : 'Word-Synced Narration · 3D Motion Graphics'}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLaunchChapter(chapter, 'en-US')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {supportsNepali
                          ? 'Play English'
                          : isVisualOnly
                            ? 'Play Visuals'
                            : 'Play Chapter'}
                      </span>
                    </button>

                    {supportsNepali && (
                      <button
                        type="button"
                        onClick={() => onLaunchChapter(chapter, 'ne-NP')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium text-slate-100 bg-[#131d33] hover:bg-[#1a2744] border border-slate-700/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                        <span>नेपाली</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRecordChapter(chapter)}
                      aria-label={`Record ${chapter.title}`}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-[36px] text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap cursor-pointer ml-auto"
                    >
                      <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Record</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Complete Guided Tour Chapters List (Chapters 4..N) */}
        <section aria-labelledby="all-chapters-heading">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2
              id="all-chapters-heading"
              className="font-display text-lg sm:text-xl font-semibold text-slate-100"
            >
              Interactive Astronomy Tours
            </h2>
            <span className="text-xs font-mono-data text-slate-500 tabular-nums">
              {catalogChapters.length} chapters
            </span>
          </div>

          <div className="border-t border-b border-slate-800/80 divide-y divide-slate-800/70">
            {catalogChapters.map((chapter) => {
              const isCompleted = completedChapterIds.includes(chapter.id);
              return (
                <div
                  key={chapter.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-mono-data text-slate-500">
                      <span className="tabular-nums">
                        Chapter {String(chapter.number).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{chapter.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{chapter.estimatedSeconds}s</span>
                      {isCompleted && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400">Completed</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm sm:text-[15px] font-medium text-slate-100 mt-0.5 truncate">
                      {chapter.title}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLaunchChapter(chapter)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-medium text-slate-200 hover:text-amber-300 bg-[#0b111e] hover:bg-[#111b30] border border-slate-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Launch</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}

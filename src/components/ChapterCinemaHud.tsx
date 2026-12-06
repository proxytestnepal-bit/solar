import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Sparkles,
  Square,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MUSIC_TRACKS } from '../engine/musicEngine';
import { ProjectedCallout } from '../engine/SolarSystemScene';
import {
  CameraPace,
  CaptionStyle,
  Chapter,
  MusicTrackId,
  NarrationLanguage,
} from '../types/astronomy';
import {
  formatDuration,
  getViralCaptionChunk,
  getWordChunkAtTime,
} from '../utils/astronomy';

interface ChapterCinemaHudProps {
  chapter: Chapter;
  shotIndex: number;
  shotElapsedSec: number;
  chapterTimeSec: number;
  isPlaying: boolean;
  hudVisible: boolean;
  cameraPace: CameraPace;
  captionStyle: CaptionStyle;
  projectedCallouts: ProjectedCallout[];
  creatorHandle: string;
  voiceNarration: boolean;
  musicTrack: MusicTrackId;
  customAudioLabel?: string | null;
  musicMuted: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  ttsStatus?: 'idle' | 'generating' | 'synced' | 'error';
  ttsError?: string | null;
  ttsMetaLabel?: string | null;
  narrationLanguage?: NarrationLanguage;
  onChangeNarrationLanguage?: (language: NarrationLanguage) => void;
  audioAutoplayBlocked?: boolean;
  onUnlockAudio?: () => void;
  onGenerateGeminiTts?: () => void;
  onToggleHudVisible: () => void;
  onTogglePlay: () => void;
  onPrevShot: () => void;
  onNextShot: () => void;
  onJumpShot: (index: number) => void;
  onChangePace: (pace: CameraPace) => void;
  onChangeCaptionStyle: (style: CaptionStyle) => void;
  onToggleVoiceNarration: () => void;
  onChangeMusic: (track: MusicTrackId) => void;
  onToggleMute: () => void;
  onRecordChapter: () => void;
  onStopRecording: () => void;
  onReplayChapter?: () => void;
  onExitChapter: () => void;
}

export function ChapterCinemaHud({
  chapter,
  shotIndex,
  shotElapsedSec,
  chapterTimeSec,
  isPlaying,
  hudVisible,
  cameraPace,
  captionStyle,
  projectedCallouts,
  creatorHandle,
  voiceNarration,
  musicTrack,
  customAudioLabel,
  musicMuted,
  isRecording,
  recordingSeconds,
  ttsStatus = 'idle',
  ttsError = null,
  ttsMetaLabel = null,
  narrationLanguage = 'en-US',
  onChangeNarrationLanguage,
  audioAutoplayBlocked = false,
  onUnlockAudio,
  onGenerateGeminiTts,
  onToggleHudVisible,
  onTogglePlay,
  onPrevShot,
  onNextShot,
  onJumpShot,
  onChangePace,
  onChangeCaptionStyle,
  onToggleVoiceNarration,
  onChangeMusic,
  onToggleMute,
  onRecordChapter,
  onStopRecording,
  onReplayChapter,
  onExitChapter,
}: ChapterCinemaHudProps) {
  const shot = chapter.shots[shotIndex];
  if (!shot) return null;

  const supportsNepali = Boolean(chapter.supportedLanguages?.includes('ne-NP'));
  const activeNarrationLang: NarrationLanguage = supportsNepali ? narrationLanguage : 'en-US';

  const shotProgress01 = Math.max(0, Math.min(1, shotElapsedSec / shot.durationSec));
  const shotProgress = shotProgress01 * 100;
  const totalChapterSec = chapter.shots.reduce((acc, s) => acc + s.durationSec, 0) || 1;
  const overallChapterPct = Math.max(0, Math.min(100, (chapterTimeSec / totalChapterSec) * 100));
  const shotStartSec = chapter.shots
    .slice(0, shotIndex)
    .reduce((acc, s) => acc + s.durationSec, 0);
  const isLastShot = shotIndex === chapter.shots.length - 1;
  const isChapterEnded = !isPlaying && chapterTimeSec >= totalChapterSec - 0.08;
  const isImplicitOutroTail =
    isLastShot &&
    !shot.isOutro &&
    !shot.gkSummaryCard &&
    totalChapterSec - chapterTimeSec <= 1.25 &&
    chapterTimeSec > 0.5;
  const showThankYouOutro = Boolean(shot.isOutro || isChapterEnded || isImplicitOutroTail);

  const hasExactWordTimestamps = Boolean(chapter.wordTimestamps && chapter.wordTimestamps.length > 0);
  const viralChunk = hasExactWordTimestamps
    ? getWordChunkAtTime(chapter.wordTimestamps!, chapterTimeSec, 4)
    : getViralCaptionChunk(shot.spokenScript || shot.narrative, shotProgress01, 4);

  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1440,
    vh: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const { vw, vh } = viewport;
  const isCompactMobile = vw < 640;
  const calloutScale = isCompactMobile ? 0.68 : vw < 1024 ? 0.85 : 1;
  const hasScheduledCallouts = Boolean(shot.calloutBodies && shot.calloutBodies.length > 0);

  // Strict bottom safe zone so callouts NEVER collide with the subtitle strip or expanded HUD
  const bottomSafeY = hudVisible
    ? Math.max(180, vh - (isCompactMobile ? 310 : 270))
    : vh - (isCompactMobile ? 115 : 135);
  const topSafeY = isCompactMobile ? 86 : 96;

  // True 2D AABB non-overlapping callout layout + per-callout reveal easing
  const placedBoxes: { left: number; right: number; top: number; bottom: number }[] = [];
  const boxesOverlap = (
    a: { left: number; right: number; top: number; bottom: number },
    b: { left: number; right: number; top: number; bottom: number },
  ) => !(a.right + 14 < b.left || a.left - 14 > b.right || a.bottom + 12 < b.top || a.top - 12 > b.bottom);

  const edgePad = isCompactMobile ? 14 : 32;
  const calloutLayouts = projectedCallouts.map((c) => {
    const px = c.nx * vw;
    const py = c.ny * vh;
    const revealStart = c.revealAtSec ?? shotStartSec;
    const revealElapsed = !isPlaying ? 1 : Math.max(0, chapterTimeSec - revealStart);
    const localEase =
      !isPlaying || revealElapsed >= 0.34
        ? 1
        : 1 - Math.pow(1 - Math.min(1, Math.max(0.18, revealElapsed / 0.34)), 3);
    const fadeOutAlpha =
      isPlaying && c.hideAtSec !== undefined
        ? Math.max(0, Math.min(1, (c.hideAtSec - chapterTimeSec) / 0.24))
        : 1;

    const diagLen = Math.round((c.isPrimary ? 70 : 48) * calloutScale);
    const subLen = c.subLabel ? c.subLabel.length * 7.6 * calloutScale + 18 : 0;
    const rawEstTextW = Math.max(
      c.label.length * (c.isPrimary ? 13.4 : 10.2) * calloutScale + 18,
      subLen,
      (c.isPrimary ? 215 : 112) * calloutScale,
    );
    const estTextW = Math.min(rawEstTextW, Math.max(120, vw - edgePad * 2 - diagLen - 10));

    let dir = c.side === 'left' ? -1 : 1;
    const fitsRight = px + diagLen + estTextW <= vw - edgePad;
    const fitsLeft = px - diagLen - estTextW >= edgePad;
    if (dir === 1 && !fitsRight) {
      dir = fitsLeft || px > vw * 0.5 ? -1 : 1;
    } else if (dir === -1 && !fitsLeft) {
      dir = fitsRight || px < vw * 0.5 ? 1 : -1;
    }

    const buildBox = (testDir: number, testY: number) => {
      const kX = px + testDir * diagLen;
      const eX = kX + testDir * estTextW;
      return {
        left: Math.min(kX, eX),
        right: Math.max(kX, eX),
        top: testY - (c.isPrimary ? 36 : 28),
        bottom: testY + (c.subLabel ? 26 : 8),
      };
    };

    let kneeY = Math.max(topSafeY, Math.min(bottomSafeY, py - diagLen * 0.82));
    let candidateBox = buildBox(dir, kneeY);

    // If colliding with an already placed box, first try flipping horizontal side if within viewport
    if (placedBoxes.some((b) => boxesOverlap(candidateBox, b))) {
      const flippedDir = -dir;
      const flipFits =
        flippedDir === 1 ? px + diagLen + estTextW <= vw - edgePad : px - diagLen - estTextW >= edgePad;
      if (flipFits) {
        const flipBox = buildBox(flippedDir, kneeY);
        if (!placedBoxes.some((b) => boxesOverlap(flipBox, b))) {
          dir = flippedDir;
          candidateBox = flipBox;
        }
      }
    }

    // If still colliding, step cleanly upward/downward until completely clear
    for (let step = 1; step <= 8 && placedBoxes.some((b) => boxesOverlap(candidateBox, b)); step++) {
      const tryUp = Math.max(topSafeY, kneeY - step * 68);
      const upBox = buildBox(dir, tryUp);
      if (!placedBoxes.some((b) => boxesOverlap(upBox, b))) {
        kneeY = tryUp;
        candidateBox = upBox;
        break;
      }
      const tryDown = Math.min(bottomSafeY, kneeY + step * 68);
      const downBox = buildBox(dir, tryDown);
      if (!placedBoxes.some((b) => boxesOverlap(downBox, b))) {
        kneeY = tryDown;
        candidateBox = downBox;
        break;
      }
    }

    placedBoxes.push(candidateBox);
    const rawKneeX = px + dir * diagLen * localEase;
    const kneeX = Math.max(edgePad, Math.min(vw - edgePad, rawKneeX));
    const animKneeY = py + (kneeY - py) * localEase;
    const rawEndX = kneeX + dir * estTextW * localEase;
    const endX = Math.max(edgePad, Math.min(vw - edgePad, rawEndX));
    // Anchor text strictly inside the horizontal leader span so labels NEVER clip off mobile edges
    const textX =
      dir === 1
        ? Math.min(kneeX + Math.round(10 * calloutScale), Math.max(edgePad, vw - edgePad - estTextW))
        : Math.max(kneeX - Math.round(10 * calloutScale), Math.min(vw - edgePad, edgePad + estTextW));

    return {
      c,
      px,
      py,
      dir,
      kneeX,
      kneeY: animKneeY,
      endX,
      endY: animKneeY,
      textX,
      ease: localEase,
      fadeOutAlpha,
    };
  });

  return (
    <>
      {/* Live Motion-Graphics Vector Callout Leader Lines Overlay (Matches Export 1:1) */}
      {captionStyle === 'motion-graphics' && (
        <div
          aria-label="Motion graphics astronomical callouts"
          className="fixed inset-0 z-20 pointer-events-none overflow-hidden"
        >
          {calloutLayouts.length > 0 ? (
            <svg
              width={vw}
              height={vh}
              viewBox={`0 0 ${vw} ${vh}`}
              className="w-full h-full"
            >
              <defs>
                <filter id="mg-callout-shadow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#000000" floodOpacity="0.95" />
                </filter>
                <radialGradient id="mg-dot-glow">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                  <stop offset="45%" stopColor="#7dd3fc" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0" />
                </radialGradient>
              </defs>
              {calloutLayouts.map(({ c, px, py, dir, kneeX, kneeY, endX, endY, textX, ease, fadeOutAlpha }) => (
                <g key={`${c.bodyId}-${c.label}`} filter="url(#mg-callout-shadow)" opacity={fadeOutAlpha}>
                  <circle
                    cx={px}
                    cy={py}
                    r={c.isPrimary ? 15 : 10}
                    fill="url(#mg-dot-glow)"
                  />
                  <circle cx={px} cy={py} r={c.isPrimary ? 4.8 : 3.4} fill="#ffffff" />
                  <polyline
                    points={`${px},${py} ${kneeX},${kneeY} ${endX},${endY}`}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={c.isPrimary ? 2.4 : 1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <text
                    x={textX}
                    y={endY - Math.round(10 * calloutScale)}
                    fill="#ffffff"
                    stroke="rgba(4, 7, 14, 0.88)"
                    strokeWidth={isCompactMobile ? 3 : 4}
                    paintOrder="stroke"
                    fontSize={Math.round((c.isPrimary ? 23 : 16) * calloutScale)}
                    fontWeight={c.isPrimary ? 700 : 600}
                    fontFamily='"DM Sans", sans-serif'
                    textAnchor={dir === 1 ? 'start' : 'end'}
                    opacity={Math.min(1, ease * 1.15)}
                  >
                    {c.label}
                  </text>
                  {c.subLabel && (
                    <text
                      x={textX}
                      y={endY + Math.round(18 * calloutScale)}
                      fill="#bae6fd"
                      stroke="rgba(4, 7, 14, 0.88)"
                      strokeWidth={isCompactMobile ? 2.5 : 3}
                      paintOrder="stroke"
                      fontSize={Math.max(10, Math.round(12 * calloutScale))}
                      fontWeight={600}
                      fontFamily='"IBM Plex Mono", monospace'
                      textAnchor={dir === 1 ? 'start' : 'end'}
                      opacity={Math.min(1, ease * 1.1)}
                    >
                      {c.subLabel}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          ) : !hasScheduledCallouts && !shot.gkSummaryCard && !showThankYouOutro ? (
            <div className="absolute top-[92px] inset-x-0 flex flex-col items-center text-center px-6">
              <div className="font-display text-2xl sm:text-3xl font-bold text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.9)]">
                {shot.title}
              </div>
              <div className="text-xs font-mono-data uppercase tracking-widest text-sky-200/85 mt-1 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                {shot.subtitle}
              </div>
            </div>
          ) : null}

          {/* Synchronized Word-Level Subtitle Strip (strictly separated in bottom safe zone, zero callout overlap) */}
          {viralChunk.words.length > 0 && !showThankYouOutro && (
            <div
              aria-live="polite"
              className={`fixed inset-x-0 justify-center px-3 sm:px-6 text-center transition-all ${
                hudVisible ? 'hidden sm:flex bottom-[218px]' : 'flex bottom-[58px] sm:bottom-[34px]'
              }`}
            >
              <div className="inline-flex flex-wrap items-center justify-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 px-3 sm:px-4 py-1.5 rounded-md bg-[#04070e]/75 border border-slate-700/50 max-w-2xl">
                {viralChunk.words.map((word, idx) => (
                  <span
                    key={`${word}-${idx}`}
                    className={`font-display text-base sm:text-xl font-bold tracking-tight ${
                      idx <= viralChunk.activeWordIndex ? 'text-amber-300' : 'text-slate-100/90'
                    }`}
                  >
                    {word}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Viral Highlighted Captions Preview (Matches Exported 9:16 Reels/Shorts Video 1:1) */}
      {captionStyle === 'viral' && viralChunk.words.length > 0 && (
        <div
          aria-live="polite"
          className={`fixed inset-x-0 z-20 pointer-events-none flex flex-col items-center justify-center px-6 text-center transition-all ${
            hudVisible ? 'bottom-[218px]' : 'bottom-[78px]'
          }`}
        >
          {creatorHandle.trim() && (
            <span className="text-xs font-medium tracking-wide text-white/35 mb-2">
              {creatorHandle.trim()}
            </span>
          )}
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 max-w-2xl">
            {viralChunk.words.map((word, idx) => (
              <span
                key={`${word}-${idx}`}
                className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] ${
                  idx <= viralChunk.activeWordIndex ? 'text-yellow-400' : 'text-white'
                }`}
              >
                {word}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* GK & Competitive Exams: Kinetic Typography synced to narration + optional compact side table on wide screens */}
      {shot.gkSummaryCard && captionStyle !== 'none' && (() => {
        const items = shot.gkSummaryCard.items;
        const shotEndSec = shotStartSec + shot.durationSec;
        const itemTimes = items.map(
          (it, idx) =>
            it.revealAtSec ??
            shotStartSec + (idx / Math.max(1, items.length)) * Math.max(0.5, shot.durationSec - 0.6),
        );
        let activeIdx = 0;
        for (let i = 0; i < itemTimes.length; i++) {
          if (chapterTimeSec >= itemTimes[i] - 0.08) {
            activeIdx = i;
          }
        }
        const activeItem = items[activeIdx];
        const nextTime = itemTimes[activeIdx + 1] ?? shotEndSec;
        const segLen = Math.max(0.4, nextTime - itemTimes[activeIdx]);
        const segProgress = Math.max(0, Math.min(1, (chapterTimeSec - itemTimes[activeIdx]) / segLen));

        return (
          <div
            aria-label={shot.gkSummaryCard.title}
            className="fixed inset-0 z-20 pointer-events-none"
          >
            {/* Kinetic Typography Cue (Left/Lower-Left, leaving 3D Venus unobstructed!) */}
            {activeItem && (
              <div
                key={`${activeItem.label}-${activeIdx}`}
                className={`fixed left-4 right-4 sm:left-10 sm:right-auto max-w-xl transition-all duration-300 ${
                  hudVisible ? 'hidden sm:block bottom-[242px]' : 'bottom-[104px] sm:bottom-[102px]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-data text-[11px] sm:text-xs font-semibold tracking-[0.16em] uppercase text-amber-400 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                    {String(activeIdx + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')} · {activeItem.label}
                  </span>
                </div>
                <div className="font-display text-2xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.06] mt-1.5 drop-shadow-[0_4px_18px_rgba(0,0,0,0.96)]">
                  <span className="text-amber-300">{activeItem.value}</span>
                </div>
                <p className="text-xs sm:text-base font-medium text-slate-200/95 mt-1.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.96)]">
                  {activeItem.detail}
                </p>
                <div className="mt-2.5 h-[2px] w-36 sm:w-48 bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-100"
                    style={{ width: `${Math.round(segProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Compact Right-Docked Quick-Scan Table (only when wide screen allows: lg+) */}
            <aside
              aria-label="Exam quick reference table"
              className="hidden lg:block fixed top-[92px] right-6 w-[336px] bg-[#060a14]/76 backdrop-blur-sm border border-slate-700/55 rounded-lg overflow-hidden shadow-2xl"
            >
              <div className="px-3.5 py-2 border-b border-slate-800/90 flex items-center justify-between">
                <span className="font-mono-data text-[10px] font-semibold tracking-[0.16em] uppercase text-amber-400">
                  {shot.gkSummaryCard.badge}
                </span>
                <span className="font-mono-data text-[10px] text-slate-400">
                  {shot.gkSummaryCard.title}
                </span>
              </div>
              <table className="w-full text-left border-collapse">
                <tbody>
                  {items.map((item, idx) => {
                    const isActive = idx === activeIdx;
                    const isRevealed = idx <= activeIdx;
                    return (
                      <tr
                        key={item.label}
                        className={`border-b border-slate-800/60 last:border-b-0 transition-colors duration-200 ${
                          isActive
                            ? 'bg-amber-400/14'
                            : isRevealed
                              ? 'bg-transparent'
                              : 'opacity-40'
                        }`}
                      >
                        <td
                          className={`py-1.5 pl-3 pr-2 font-mono-data text-[11px] whitespace-nowrap ${
                            isActive
                              ? 'text-amber-300 font-semibold border-l-2 border-amber-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {item.label}
                        </td>
                        <td
                          className={`py-1.5 pl-2 pr-3 text-right text-xs font-medium ${
                            isActive ? 'text-white font-semibold' : 'text-slate-200'
                          }`}
                        >
                          {item.value}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </aside>
          </div>
        );
      })()}

      {/* Universal Chapter Outro: Clean "Thank You for Watching" closing overlay */}
      {showThankYouOutro && captionStyle !== 'none' && (
        <div
          aria-live="polite"
          className={`fixed inset-x-0 z-25 pointer-events-none flex flex-col items-center justify-center px-4 sm:px-6 text-center transition-all ${
            hudVisible ? 'top-[70px] bottom-[260px] sm:bottom-[250px]' : 'top-[70px] bottom-[72px]'
          }`}
        >
          <div className="w-full max-w-xl px-5 py-4 sm:px-7 sm:py-5 rounded-xl bg-[#04070e]/68 backdrop-blur-sm border border-amber-400/30 shadow-[0_18px_50px_rgba(0,0,0,0.75)]">
            <p className="font-mono-data text-[10px] sm:text-[11px] font-semibold tracking-[0.18em] sm:tracking-[0.22em] uppercase text-amber-400">
              Helios Observatory · Loksewa Automatic
            </p>
            <h2 className="font-display text-2xl sm:text-5xl font-extrabold tracking-tight text-white mt-2 drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)]">
              Thank You for Watching
            </h2>
            <div className="mx-auto mt-3 h-[2px] w-20 sm:w-24 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
            {isChapterEnded && !isRecording && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 pointer-events-auto">
                {onReplayChapter && (
                  <button
                    type="button"
                    onClick={onReplayChapter}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Replay Chapter</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExitChapter}
                  className="px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-900/85 border border-slate-700/80 rounded-md transition-colors cursor-pointer"
                >
                  Explore 3D Space
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtle top-right audio autoplay unlock or Gemini TTS status */}
      {!isRecording && (audioAutoplayBlocked || ttsStatus === 'generating' || (ttsStatus === 'error' && ttsError)) && (
        <div className="fixed top-[72px] right-4 z-25 flex flex-col items-end gap-2 max-w-sm">
          {audioAutoplayBlocked && onUnlockAudio && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md shadow-xl cursor-pointer transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enable Narration Sound</span>
            </button>
          )}
          {(ttsStatus === 'generating' || (ttsStatus === 'error' && ttsError)) && (
            <div className="bg-[#080d18]/92 border border-slate-700/80 rounded-md px-3 py-2 text-xs shadow-xl">
              {ttsStatus === 'generating' ? (
                <div className="flex items-center gap-2 text-amber-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>
                    {activeNarrationLang === 'ne-NP'
                      ? 'Synthesizing Nepali Gemini TTS & syncing Devanagari timestamps…'
                      : 'Synthesizing Gemini TTS & syncing word timestamps…'}
                  </span>
                </div>
              ) : (
                <div className="text-rose-300 leading-snug">
                  <span className="font-semibold">Gemini TTS:</span> {ttsError}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Hidden HUD Mode: Whisper-thin progress line + unobtrusive click-to-reveal trigger */}
      {!hudVisible ? (
        !isRecording && (
          <>
            <div className="fixed bottom-0 inset-x-0 h-[3px] z-25 bg-slate-900/70 pointer-events-none">
              <div
                className="h-full bg-amber-400/90 transition-all duration-100"
                style={{ width: `${overallChapterPct}%` }}
              />
            </div>
            <div className="fixed bottom-3.5 right-4 z-25 flex items-center gap-1.5">
              {supportsNepali && onChangeNarrationLanguage && (
                <div
                  role="group"
                  aria-label="Narration language"
                  className="flex items-center bg-[#080d18]/90 p-0.5 rounded-md border border-slate-700/70 shadow-lg"
                >
                  <button
                    type="button"
                    onClick={() => onChangeNarrationLanguage('en-US')}
                    aria-pressed={activeNarrationLang === 'en-US'}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      activeNarrationLang === 'en-US'
                        ? 'bg-amber-400 text-[#060911]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeNarrationLanguage('ne-NP')}
                    aria-pressed={activeNarrationLang === 'ne-NP'}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      activeNarrationLang === 'ne-NP'
                        ? 'bg-amber-400 text-[#060911]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    नेपाली
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause chapter playback' : 'Play chapter playback'}
                className="p-2 text-slate-200 hover:text-amber-300 bg-[#080d18]/85 border border-slate-700/70 rounded-md shadow-lg transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onToggleHudVisible}
                aria-label="Show chapter controls"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-amber-300 bg-[#080d18]/85 border border-slate-700/70 hover:border-amber-500/60 rounded-md shadow-lg transition-colors cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Controls</span>
                <span className="font-mono-data text-[11px] text-slate-400">
                  {shotIndex + 1}/{chapter.shots.length}
                </span>
              </button>
            </div>
          </>
        )
      ) : (
        <section
          aria-label={`Active Chapter: ${chapter.title}`}
          className="fixed bottom-2.5 sm:bottom-4 left-1/2 -translate-x-1/2 z-25 w-[min(1060px,96vw)] max-h-[46dvh] sm:max-h-none bg-[#080d18]/95 border border-slate-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col"
        >
        {/* Top Shot Progress Bar */}
        <div className="h-1.5 sm:h-1 w-full bg-slate-900 flex gap-0.5 shrink-0">
          {chapter.shots.map((s, i) => {
            const widthPct =
              i < shotIndex ? 100 : i === shotIndex ? shotProgress : 0;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onJumpShot(i)}
                aria-label={`Jump to shot ${i + 1}: ${s.title}`}
                className="flex-1 h-full bg-slate-800 relative overflow-hidden cursor-pointer"
              >
                <span
                  className="block h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${widthPct}%` }}
                />
              </button>
            );
          })}
        </div>

        <div className="p-3 sm:p-5 space-y-2.5 sm:space-y-3 overflow-y-auto obs-scroll">
          {/* Narrative Header */}
          <div className="flex items-start justify-between gap-2.5 sm:gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-slate-400">
                <span className="font-mono-data text-amber-400 font-medium">
                  Chapter {String(chapter.number).padStart(2, '0')}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline truncate">{chapter.title}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-data">
                  Shot {shotIndex + 1}/{chapter.shots.length}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline capitalize text-sky-300">{cameraPace} Camera</span>
                {shot.visualEffect && shot.visualEffect !== 'normal' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize text-amber-300">
                      3D: {shot.visualEffect.replace(/-/g, ' ')}
                    </span>
                  </>
                )}
              </div>
              <h2 className="font-display text-base sm:text-xl font-semibold text-slate-50 mt-0.5 sm:mt-1">
                {shot.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed max-w-3xl line-clamp-2 sm:line-clamp-none">
                {shot.narrative}
              </p>
              <p className="hidden sm:block text-xs font-mono-data text-amber-300/90 mt-1.5">
                Key Fact: {shot.keyFact}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleHudVisible}
                aria-label="Hide chapter controls"
                title="Hide controls (click empty space or Controls button to bring back)"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hide</span>
              </button>
              <button
                type="button"
                onClick={onExitChapter}
                aria-label="Exit guided chapter mode"
                className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Playback, Camera Pace, Voice, Music & Export Controls (Single Crisp Row) */}
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            {/* Transport */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevShot}
                disabled={shotIndex === 0}
                aria-label="Previous chapter shot"
                className="p-1.5 text-slate-300 hover:text-slate-100 disabled:opacity-35 bg-[#121b2f] border border-slate-700/70 rounded-md cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause chapter playback' : 'Play chapter playback'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onNextShot}
                aria-label="Next chapter shot"
                className="p-1.5 text-slate-300 hover:text-slate-100 bg-[#121b2f] border border-slate-700/70 rounded-md cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Camera Speed & Overlay Switcher */}
            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Chapter camera pace"
                className="flex items-center bg-[#060911] p-0.5 rounded border border-slate-800"
              >
                {(['slow', 'cinematic', 'quick'] as CameraPace[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChangePace(p)}
                    className={`px-2 py-1 text-[11px] capitalize rounded transition-colors cursor-pointer ${
                      cameraPace === p
                        ? 'bg-slate-700 text-amber-300 font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <label htmlFor="chapter-overlay-style" className="sr-only">
                Overlay style
              </label>
              <select
                id="chapter-overlay-style"
                value={captionStyle}
                onChange={(e) => onChangeCaptionStyle(e.target.value as CaptionStyle)}
                className="bg-[#121b2f] border border-slate-700/70 rounded-md px-2 py-1 text-xs text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="motion-graphics" className="bg-[#0d1321]">
                  Motion Callouts
                </option>
                <option value="viral" className="bg-[#0d1321]">
                  Viral Captions
                </option>
                <option value="documentary" className="bg-[#0d1321]">
                  Documentary
                </option>
                <option value="none" className="bg-[#0d1321]">
                  Clean 3D
                </option>
              </select>
            </div>

            {/* Voice Narration & Soundtrack Selector */}
            <div className="flex items-center gap-1.5">
              {supportsNepali && onChangeNarrationLanguage && (
                <div
                  role="group"
                  aria-label="Chapter narration language"
                  className="flex items-center bg-[#060911] p-0.5 rounded border border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => onChangeNarrationLanguage('en-US')}
                    aria-pressed={activeNarrationLang === 'en-US'}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      activeNarrationLang === 'en-US'
                        ? 'bg-amber-400 text-[#060911]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeNarrationLanguage('ne-NP')}
                    aria-pressed={activeNarrationLang === 'ne-NP'}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      activeNarrationLang === 'ne-NP'
                        ? 'bg-amber-400 text-[#060911]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    नेपाली
                  </button>
                </div>
              )}

              {onGenerateGeminiTts && (
                <button
                  type="button"
                  onClick={onGenerateGeminiTts}
                  disabled={ttsStatus === 'generating'}
                  title={
                    ttsMetaLabel ||
                    'Synthesize Gemini TTS narration and sync word-level timestamps'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border transition-colors cursor-pointer disabled:opacity-60 ${
                    ttsStatus === 'synced'
                      ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                      : 'bg-amber-950/50 border-amber-500/50 text-amber-200 hover:text-amber-100'
                  }`}
                >
                  {ttsStatus === 'generating' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{ttsStatus === 'synced' ? 'TTS Synced' : 'Gemini TTS'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleVoiceNarration}
                aria-label={voiceNarration ? 'Disable voice narration' : 'Enable voice narration'}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                  voiceNarration
                    ? 'bg-sky-950/70 border-sky-500/60 text-sky-300'
                    : 'bg-[#121b2f] border-slate-700/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {voiceNarration ? (
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Voice</span>
              </button>

              <Music className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <label htmlFor="chapter-music-select" className="sr-only">
                Chapter background music
              </label>
              <select
                id="chapter-music-select"
                value={musicTrack}
                onChange={(e) => onChangeMusic(e.target.value as MusicTrackId)}
                className="max-w-[140px] sm:max-w-[205px] bg-[#121b2f] border border-slate-700/70 rounded-md px-2 py-1 text-xs text-slate-200 focus:outline-none cursor-pointer"
              >
                {customAudioLabel && (
                  <option value="custom-audio" className="bg-[#0d1321] text-amber-300">
                    {customAudioLabel}
                  </option>
                )}
                {MUSIC_TRACKS.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0d1321] text-slate-100">
                    {t.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onToggleMute}
                aria-label={musicMuted ? 'Unmute audio' : 'Mute audio'}
                className="p-1.5 text-slate-300 hover:text-amber-300 bg-[#121b2f] border border-slate-700/70 rounded-md cursor-pointer"
              >
                {musicMuted ? (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Record / Stop Recording */}
            <div>
              {isRecording ? (
                <button
                  type="button"
                  onClick={onStopRecording}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>Stop · {formatDuration(recordingSeconds)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRecordChapter}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-300 bg-[#141f35] hover:bg-slate-800 border border-amber-500/50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
      )}
    </>
  );
}

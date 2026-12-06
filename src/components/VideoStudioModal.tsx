import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  Film,
  Loader2,
  Music,
  Play,
  Share2,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { CHAPTERS } from '../data/chapters';
import {
  buildAutoSyncedChapterFromWords,
  parseWordTimestampsJson,
  transcribeAudioFile,
} from '../engine/audioSync';
import {
  MUSIC_TRACKS,
  SAVED_SOLAR_MOONS_AUDIO_URL,
} from '../engine/musicEngine';
import { RecordedVideoResult } from '../engine/videoRecorder';
import {
  CaptionStyle,
  Chapter,
  ExportAspectRatio,
  MusicTrackId,
  NarrationLanguage,
  TranscriptionLanguage,
} from '../types/astronomy';
import { formatDuration } from '../utils/astronomy';

interface VideoStudioModalProps {
  open: boolean;
  selectedChapterId: string;
  onSelectChapterId: (id: string) => void;
  customChapter: Chapter | null;
  customAudioLabel: string | null;
  onApplyCustomAudioSync: (payload: {
    audioUrl: string;
    audioLabel: string;
    chapter: Chapter;
  }) => void;
  onPlaySyncedChapter: (chapter: Chapter) => void;
  recordMode: 'chapter' | 'live';
  onChangeRecordMode: (mode: 'chapter' | 'live') => void;
  aspectRatio: ExportAspectRatio;
  onChangeAspectRatio: (ratio: ExportAspectRatio) => void;
  captionStyle: CaptionStyle;
  onChangeCaptionStyle: (style: CaptionStyle) => void;
  creatorHandle: string;
  onChangeCreatorHandle: (handle: string) => void;
  voiceNarration: boolean;
  onToggleVoiceNarration: () => void;
  narrationLanguage: NarrationLanguage;
  onChangeNarrationLanguage: (language: NarrationLanguage) => void;
  musicTrack: MusicTrackId;
  onChangeMusicTrack: (track: MusicTrackId) => void;
  musicVolume: number;
  onChangeMusicVolume: (volume: number) => void;
  isPreviewingMusic: boolean;
  onTogglePreviewMusic: () => void;
  isRecording: boolean;
  recordingSeconds: number;
  recordedVideo: RecordedVideoResult | null;
  errorMessage: string | null;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onClearRecording: () => void;
  onClose: () => void;
}

const ASPECT_OPTIONS: { id: ExportAspectRatio; label: string; platforms: string }[] = [
  { id: '9:16', label: '9:16 Vertical', platforms: 'Reels · TikTok · Shorts (720×1280)' },
  { id: '4:5', label: '4:5 Portrait', platforms: 'Instagram · FB Feed (864×1080)' },
  { id: '16:9', label: '16:9 Landscape', platforms: 'YouTube · X · LinkedIn (1280×720)' },
  { id: '1:1', label: '1:1 Square', platforms: 'Instagram · Threads (960×960)' },
];

const CAPTION_OPTIONS: { id: CaptionStyle; label: string; desc: string }[] = [
  {
    id: 'motion-graphics',
    label: 'Motion Graphics',
    desc: 'Animated white leader-line callouts & moon counts anchored to 3D planets',
  },
  {
    id: 'viral',
    label: 'Viral Highlight',
    desc: 'Bold centered word-by-word yellow captions + handle watermark',
  },
  {
    id: 'documentary',
    label: 'Documentary',
    desc: 'Editorial lower-third title, narrative & telemetry key fact',
  },
  {
    id: 'none',
    label: 'Clean 3D',
    desc: 'Pure unobstructed 3D space footage with no text overlay',
  },
];

const LANGUAGE_OPTIONS: { code: TranscriptionLanguage; label: string }[] = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'hi-IN', label: 'Hindi (India)' },
  { code: 'ne-NP', label: 'Nepali (Nepal)' },
];

export function VideoStudioModal({
  open,
  selectedChapterId,
  onSelectChapterId,
  customChapter,
  customAudioLabel,
  onApplyCustomAudioSync,
  onPlaySyncedChapter,
  recordMode,
  onChangeRecordMode,
  aspectRatio,
  onChangeAspectRatio,
  captionStyle,
  onChangeCaptionStyle,
  creatorHandle,
  onChangeCreatorHandle,
  voiceNarration,
  onToggleVoiceNarration,
  narrationLanguage,
  onChangeNarrationLanguage,
  musicTrack,
  onChangeMusicTrack,
  musicVolume,
  onChangeMusicVolume,
  isPreviewingMusic,
  onTogglePreviewMusic,
  isRecording,
  recordingSeconds,
  recordedVideo,
  errorMessage,
  onStartRecording,
  onStopRecording,
  onClearRecording,
  onClose,
}: VideoStudioModalProps) {
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [selectedAudioFile, setSelectedAudioFile] = useState<File | null>(null);
  const [syncLanguage, setSyncLanguage] = useState<TranscriptionLanguage>('en-US');
  const [expectedScript, setExpectedScript] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const availableChapters = customChapter ? [customChapter, ...CHAPTERS] : CHAPTERS;
  const activeChapter =
    availableChapters.find((c) => c.id === selectedChapterId) ?? availableChapters[0];

  const handleTranscribeAndSync = async () => {
    if (!selectedAudioFile) {
      setSyncError('Select an audio file first to run word-level transcription.');
      return;
    }
    setIsTranscribing(true);
    setSyncError(null);
    setSyncStatus('Decoding and preparing 16 kHz mono WAV...');
    try {
      const result = await transcribeAudioFile(selectedAudioFile, {
        language: syncLanguage,
        expectedScript: expectedScript.trim() || null,
        onProgress: (msg) => setSyncStatus(msg),
      });
      const audioUrl = URL.createObjectURL(selectedAudioFile);
      const cleanTitle = selectedAudioFile.name.replace(/\.[^.]+$/, '');
      const chapter = buildAutoSyncedChapterFromWords(
        cleanTitle,
        result.durationSec,
        result.words,
      );
      onApplyCustomAudioSync({
        audioUrl,
        audioLabel: `Custom Audio · ${cleanTitle}`,
        chapter,
      });
      setSyncStatus(
        `Synced ${result.words.length} words across ${chapter.shots.length} 3D shots (${formatDuration(result.durationSec)}).`,
      );
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Transcription failed. Please try again.',
      );
      setSyncStatus(null);
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleImportTimestampsJson = async (file: File) => {
    setSyncError(null);
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Timestamp JSON file exceeds the 5 MB limit.');
      }
      const rawText = await file.text();
      const parsed = parseWordTimestampsJson(rawText);
      const audioUrl = selectedAudioFile
        ? URL.createObjectURL(selectedAudioFile)
        : SAVED_SOLAR_MOONS_AUDIO_URL;
      const baseName = selectedAudioFile
        ? selectedAudioFile.name.replace(/\.[^.]+$/, '')
        : file.name.replace(/\.[^.]+$/, '');
      const chapter = buildAutoSyncedChapterFromWords(
        baseName,
        parsed.durationSec,
        parsed.words,
      );
      onApplyCustomAudioSync({
        audioUrl,
        audioLabel: selectedAudioFile
          ? `Custom Audio · ${baseName}`
          : `Synced Narration · ${baseName}`,
        chapter,
      });
      setSyncStatus(
        `Loaded ${parsed.words.length} word timestamps into ${chapter.shots.length} timed 3D shots (${formatDuration(parsed.durationSec)}).`,
      );
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Could not read word timestamps JSON.',
      );
    }
  };

  const socialCaption =
    recordMode === 'chapter'
      ? `${activeChapter.title} — ${activeChapter.subtitle}. Rendered in real-time 3D with ${creatorHandle || 'Helios Observatory'}. #Astronomy #SpaceFacts #SolarSystem #ScienceReels`
      : `Real-time 3D journey through the cosmos. #Astronomy #Space #SolarSystem #Exoplanets`;

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(socialCaption);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const handleNativeShare = async () => {
    if (!recordedVideo || typeof navigator === 'undefined' || !navigator.share) return;
    try {
      const file = new File([recordedVideo.blob], recordedVideo.fileName, {
        type: recordedVideo.mimeType,
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Helios Observatory — 3D Space Video',
          text: socialCaption,
          files: [file],
        });
      } else {
        await navigator.share({
          title: 'Helios Observatory — 3D Space Video',
          text: socialCaption,
        });
      }
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4 pt-16"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chapter Video Recording and Social Export Studio"
        className="w-full max-w-3xl max-h-[86vh] bg-[#0b111e] border border-slate-700/80 rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Film className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-50">
                Chapter Video &amp; Social Export Studio
              </h2>
              <p className="text-xs text-slate-400">
                Export 9:16 Reels, TikTok, Shorts, or 16:9 YouTube chapters with word-by-word captions and music
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close video studio"
            className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto obs-scroll p-6 space-y-6">
          {errorMessage && (
            <div
              role="alert"
              className="px-4 py-3 text-xs text-rose-200 bg-rose-950/60 border border-rose-700/70 rounded-md"
            >
              {errorMessage}
            </div>
          )}

          {/* Recorded Video Result Preview */}
          {recordedVideo ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-100">
                    Video Ready to Export
                  </h3>
                  <p className="text-xs text-slate-400 font-mono-data">
                    {recordedVideo.fileName} · {recordedVideo.aspectRatio} ·{' '}
                    {formatDuration(recordedVideo.durationSec)} ·{' '}
                    {(recordedVideo.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearRecording}
                  className="text-xs text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Record New Clip
                </button>
              </div>

              <div className="bg-[#050810] border border-slate-800 rounded-lg overflow-hidden flex items-center justify-center max-h-[340px]">
                <video
                  src={recordedVideo.url}
                  poster={recordedVideo.posterUrl || undefined}
                  controls
                  playsInline
                  preload="auto"
                  className="max-h-[340px] max-w-full object-contain"
                />
              </div>

              <div className="p-3.5 bg-[#10182a] border border-slate-800 rounded-md">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Ready-to-Post Social Caption
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    {copiedCaption ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Caption</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{socialCaption}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={recordedVideo.url}
                  download={recordedVideo.fileName}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Video (.webm)</span>
                </a>

                {typeof navigator !== 'undefined' && 'share' in navigator && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-100 bg-[#162138] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                    <span>Share</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Recording Source */}
              <section className="space-y-3">
                <h3 className="text-xs font-medium text-slate-400">
                  01. Recording Mode &amp; Chapter
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onChangeRecordMode('chapter')}
                    className={`p-3.5 text-left rounded-md border transition-colors cursor-pointer ${
                      recordMode === 'chapter'
                        ? 'bg-[#141f35] border-amber-400/70'
                        : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-100">
                      Auto-Record Full Chapter
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      Runs every 3D visual beat (cutaway, magnetosphere, axial tilt) and stops automatically.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeRecordMode('live')}
                    className={`p-3.5 text-left rounded-md border transition-colors cursor-pointer ${
                      recordMode === 'live'
                        ? 'bg-[#141f35] border-amber-400/70'
                        : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-100">
                      Record Live Free Exploration
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      Capture your own custom camera orbits, star-system jumps, and manual zooms.
                    </div>
                  </button>
                </div>

                {recordMode === 'chapter' && (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="studio-chapter-select"
                        className="block text-xs text-slate-400 mb-1.5"
                      >
                        Select Chapter to Record
                      </label>
                      <select
                        id="studio-chapter-select"
                        value={selectedChapterId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          onSelectChapterId(nextId);
                          const ch = availableChapters.find((c) => c.id === nextId);
                          if (ch?.defaultMusicTrack) {
                            onChangeMusicTrack(ch.defaultMusicTrack);
                          }
                          if (ch?.defaultCaptionStyle) {
                            onChangeCaptionStyle(ch.defaultCaptionStyle);
                          }
                        }}
                        className="w-full bg-[#121a2d] border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none cursor-pointer"
                      >
                        {availableChapters.map((ch) => (
                          <option key={ch.id} value={ch.id} className="bg-[#0d1321]">
                            {ch.id === customChapter?.id
                              ? `Custom Synced: ${ch.title} (${formatDuration(ch.estimatedSeconds)})`
                              : `Chapter ${ch.number}: ${ch.title} (${formatDuration(ch.estimatedSeconds)})`}
                          </option>
                        ))}
                      </select>
                    </div>

                    {activeChapter.supportedLanguages?.includes('ne-NP') && (
                      <div className="p-3 bg-[#0f1729] border border-slate-800 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div>
                          <div className="text-xs font-medium text-slate-200">
                            Narration Language (Exact Same 3D Visuals &amp; Details)
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Switches Gemini TTS voice &amp; word-synced subtitles between English and Nepali.
                          </div>
                        </div>
                        <div
                          role="group"
                          aria-label="Chapter export narration language"
                          className="inline-flex items-center bg-[#060911] p-0.5 rounded-md border border-slate-700/80 shrink-0 self-start sm:self-auto"
                        >
                          <button
                            type="button"
                            onClick={() => onChangeNarrationLanguage('en-US')}
                            aria-pressed={narrationLanguage === 'en-US'}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                              narrationLanguage === 'en-US'
                                ? 'bg-amber-400 text-[#060911]'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            English (EN)
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeNarrationLanguage('ne-NP')}
                            aria-pressed={narrationLanguage === 'ne-NP'}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                              narrationLanguage === 'ne-NP'
                                ? 'bg-amber-400 text-[#060911]'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            नेपाली (Nepali)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Step 2: Social Media Framing */}
              <section className="space-y-3">
                <h3 className="text-xs font-medium text-slate-400">
                  02. Social Platform Aspect Ratio
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ASPECT_OPTIONS.map((opt) => {
                    const active = aspectRatio === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeAspectRatio(opt.id)}
                        className={`p-3 text-left rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#141f35] border-amber-400/70'
                            : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-sm font-semibold text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {opt.platforms}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 3: Caption Style & Creator Handle */}
              <section className="space-y-3">
                <h3 className="text-xs font-medium text-slate-400">
                  03. Caption Style &amp; Channel Watermark
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {CAPTION_OPTIONS.map((opt) => {
                    const active = captionStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeCaptionStyle(opt.id)}
                        className={`p-3 text-left rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#141f35] border-amber-400/70'
                            : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {captionStyle !== 'none' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="studio-creator-handle"
                        className="block text-xs text-slate-400 mb-1"
                      >
                        Channel Handle Watermark
                      </label>
                      <input
                        id="studio-creator-handle"
                        type="text"
                        value={creatorHandle}
                        onChange={(e) => onChangeCreatorHandle(e.target.value)}
                        placeholder="@YourChannelHandle"
                        className="w-full bg-[#121a2d] border border-slate-700 rounded-md px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/70"
                      />
                    </div>

                    <div className="flex items-end justify-between bg-[#0f1729] border border-slate-800 rounded-md px-3 py-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          Live Voice Narration
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Speak script aloud during playback
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={voiceNarration}
                        onClick={onToggleVoiceNarration}
                        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer ${
                          voiceNarration
                            ? 'bg-amber-400 border-amber-300'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-[#060911] transform transition-transform mt-0.5 ${
                            voiceNarration ? 'translate-x-4.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Step 4: Optional Procedural Soundtrack */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-slate-400">
                    04. Optional Cosmic Music Soundtrack
                  </h3>
                  <button
                    type="button"
                    onClick={onTogglePreviewMusic}
                    disabled={musicTrack === 'none'}
                    className="inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Music className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isPreviewingMusic ? 'Stop Music Preview' : 'Preview Track'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {customAudioLabel && (
                    <button
                      type="button"
                      onClick={() => onChangeMusicTrack('custom-audio')}
                      className={`px-3.5 py-2.5 text-left rounded-md border flex items-center justify-between gap-2 transition-colors cursor-pointer sm:col-span-2 ${
                        musicTrack === 'custom-audio'
                          ? 'bg-[#141f35] border-amber-400/70'
                          : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-amber-300 truncate">
                          {customAudioLabel}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          Word-level timestamp synchronized narration
                        </div>
                      </div>
                      <span className="text-[11px] font-mono-data text-amber-300/80 shrink-0">
                        Synced
                      </span>
                    </button>
                  )}
                  {MUSIC_TRACKS.map((track) => {
                    const active = musicTrack === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => onChangeMusicTrack(track.id)}
                        className={`px-3.5 py-2.5 text-left rounded-md border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#141f35] border-amber-400/70'
                            : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {track.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {track.mood}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono-data text-slate-400 shrink-0">
                          {track.bpmLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {musicTrack !== 'none' && (
                  <div className="flex items-center gap-3 pt-1">
                    <Volume2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <label
                      htmlFor="studio-music-volume"
                      className="text-xs text-slate-400 whitespace-nowrap"
                    >
                      Music Level
                    </label>
                    <input
                      id="studio-music-volume"
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={musicVolume}
                      onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <span className="text-xs font-mono-data text-slate-300 w-10 text-right">
                      {Math.round(musicVolume * 100)}%
                    </span>
                  </div>
                )}
              </section>

              {/* Step 5: Custom Audio Transcription & Word-Timestamp Sync */}
              <section className="space-y-3 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-medium text-slate-300">
                      05. Custom Audio &amp; Word-Timestamp Auto-Sync
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Upload narration audio to transcribe word timings automatically (16 kHz mono WAV, 180s chunking) or import a timestamps JSON.
                    </p>
                  </div>
                  {customChapter && (
                    <button
                      type="button"
                      onClick={() => onPlaySyncedChapter(customChapter)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-300 bg-[#141f35] hover:bg-slate-800 border border-amber-500/50 rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play Synced Chapter</span>
                    </button>
                  )}
                </div>

                <div className="p-3.5 bg-[#0f1729] border border-slate-800 rounded-md space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Narration Audio File (MP3, WAV, M4A, MP4)
                      </label>
                      <input
                        ref={audioInputRef}
                        type="file"
                        accept="audio/*,video/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          setSelectedAudioFile(file);
                          setSyncError(null);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => audioInputRef.current?.click()}
                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs text-slate-200 bg-[#141f35] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer truncate"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                        <span className="truncate">
                          {selectedAudioFile ? selectedAudioFile.name : 'Choose Audio File'}
                        </span>
                      </button>
                    </div>

                    <div>
                      <label
                        htmlFor="studio-sync-language"
                        className="block text-xs text-slate-400 mb-1"
                      >
                        Transcription Language
                      </label>
                      <select
                        id="studio-sync-language"
                        value={syncLanguage}
                        onChange={(e) =>
                          setSyncLanguage(e.target.value as TranscriptionLanguage)
                        }
                        className="w-full bg-[#121a2d] border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none cursor-pointer"
                      >
                        {LANGUAGE_OPTIONS.map((lang) => (
                          <option key={lang.code} value={lang.code} className="bg-[#0d1321]">
                            {lang.label} ({lang.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="studio-expected-script"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Expected Script (Optional — for exact word alignment)
                    </label>
                    <textarea
                      id="studio-expected-script"
                      rows={2}
                      value={expectedScript}
                      onChange={(e) => setExpectedScript(e.target.value)}
                      placeholder="Leave blank for automatic transcription, or paste your narration script..."
                      className="w-full bg-[#121a2d] border border-slate-700 rounded-md px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70 resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isTranscribing || !selectedAudioFile}
                      onClick={handleTranscribeAndSync}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#060911] bg-amber-400 hover:bg-amber-300 disabled:opacity-45 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isTranscribing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>Transcribing...</span>
                        </>
                      ) : (
                        <>
                          <Music className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Transcribe &amp; Auto-Sync</span>
                        </>
                      )}
                    </button>

                    <input
                      ref={jsonInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleImportTimestampsJson(file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={isTranscribing}
                      onClick={() => jsonInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#141f35] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <FileJson className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      <span>Import Timestamps JSON</span>
                    </button>
                  </div>

                  {syncStatus && (
                    <div className="text-xs font-mono-data text-emerald-300">
                      {syncStatus}
                    </div>
                  )}
                  {syncError && (
                    <div role="alert" className="text-xs text-rose-300">
                      {syncError}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer Action Bar */}
        {!recordedVideo && (
          <div className="px-6 py-4 border-t border-slate-800 bg-[#080d18] flex items-center justify-between gap-4">
            <div className="text-xs text-slate-400 font-mono-data">
              {isRecording
                ? `Recording active · ${formatDuration(recordingSeconds)} elapsed`
                : `Output: ${aspectRatio} WebM · ${captionStyle} captions${
                    recordMode === 'chapter' && activeChapter.supportedLanguages?.includes('ne-NP')
                      ? ` · ${narrationLanguage === 'ne-NP' ? 'नेपाली' : 'EN'}`
                      : ''
                  } · ${musicTrack === 'none' ? 'Silent' : 'With Audio'}`}
            </div>

            {isRecording ? (
              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Stop &amp; Preview Video</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartRecording}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {recordMode === 'chapter'
                    ? 'Start Chapter Recording'
                    : 'Start Live Recording'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

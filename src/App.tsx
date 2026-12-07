import { Power } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomControlDock } from './components/BottomControlDock';
import { ChapterCinemaHud } from './components/ChapterCinemaHud';
import { ChaptersModal } from './components/ChaptersModal';
import { FactSheetDrawer } from './components/FactSheetDrawer';
import { MissionsModal } from './components/MissionsModal';
import { ObservatoryLaunchpad } from './components/ObservatoryLaunchpad';
import { ProgressModal } from './components/ProgressModal';
import { SearchPalette } from './components/SearchPalette';
import { ActiveNavSection, TopBar } from './components/TopBar';
import { VideoStudioModal } from './components/VideoStudioModal';
import { CHAPTERS } from './data/chapters';
import { getCelestialBodyById, getStarSystemById } from './data/starSystems';
import {
  retimeChapterToWordTimestamps,
  synthesizeChapterGeminiTts,
} from './engine/audioSync';
import { ProceduralMusicEngine } from './engine/musicEngine';
import {
  ProjectedCallout,
  SceneDisplayOptions,
  SolarSystemScene,
} from './engine/SolarSystemScene';
import {
  ChapterVideoRecorder,
  RecordedVideoResult,
  VideoCaptionOverlay,
} from './engine/videoRecorder';
import {
  CameraPace,
  CaptionStyle,
  Chapter,
  DetailOverrideMap,
  ExportAspectRatio,
  HistoricalMission,
  MusicTrackId,
  NarrationLanguage,
  SceneDetailMode,
  SearchResultItem,
  UserProgress,
  VisualEffectMode,
} from './types/astronomy';
import {
  applyChapterNarrationLanguage,
  createDefaultProgress,
  formatSimulationEpoch,
  loadProgress,
  markIdUnique,
  resolveChapterFromUrl,
  resolveFullRealModeFromUrl,
  resolveNarrationLanguageFromUrl,
  saveProgress,
} from './utils/astronomy';

interface DeterministicPrepareOptions {
  chapterId?: string;
  language?: NarrationLanguage;
  aspectRatio?: ExportAspectRatio;
  captionStyle?: CaptionStyle;
  creatorHandle?: string;
  detailMode?: SceneDetailMode;
}

interface DeterministicPrepareResult {
  chapterId: string;
  language: NarrationLanguage;
  totalDurationSec: number;
  audioUrl: string;
  audioFilePath: string | null;
  width: number;
  height: number;
  shotCount: number;
  rendererInfo: { renderer: string; isSoftwareGl: boolean };
}

interface HeliosRenderApi {
  prepareDeterministicChapter: (
    opts?: DeterministicPrepareOptions,
  ) => Promise<DeterministicPrepareResult>;
  renderFrameAt: (
    timeSec: number,
    dtSec?: number,
    mimeType?: 'image/jpeg' | 'image/png',
    quality?: number,
  ) => string;
  finishDeterministicChapter: () => void;
  getRendererInfo: () => { renderer: string; isSoftwareGl: boolean } | null;
}

declare global {
  interface Window {
    __heliosRenderApi?: HeliosRenderApi;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const labelLayerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SolarSystemScene | null>(null);
  const musicRef = useRef<ProceduralMusicEngine | null>(null);
  const recorderRef = useRef<ChapterVideoRecorder | null>(null);

  const pendingSceneActionRef = useRef<(() => void) | null>(null);

  const initialFullRealMode = useMemo(
    () =>
      typeof window !== 'undefined' &&
      resolveFullRealModeFromUrl(
        window.location.pathname,
        window.location.search,
        window.location.hash,
      ),
    [],
  );

  // On-demand 3D Engine State: stay on zero-GPU Launchpad homepage in preview until launched,
  // deep-linked to a chapter, or opened in real/full URL mode (?mode=real, ?real=1, ?preview=0, /real)
  const [sceneActive, setSceneActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (initialFullRealMode) return true;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('view') === '3d') {
        return true;
      }
    } catch {
      // Ignore malformed query
    }
    return Boolean(
      resolveChapterFromUrl(
        window.location.pathname,
        window.location.search,
        window.location.hash,
        CHAPTERS,
      ),
    );
  });
  const [sceneMountSeq, setSceneMountSeq] = useState<number>(0);

  // Core Explorer State
  const [progress, setProgress] = useState<UserProgress>(() => loadProgress());
  const [activeNav, setActiveNav] = useState<ActiveNavSection>('explore');
  const [activeSystemId, setActiveSystemId] = useState<string>('sol');
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>(null);
  const [factSheetOpen, setFactSheetOpen] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [visualEffect, setVisualEffect] = useState<VisualEffectMode>('normal');

  // Simulation controls
  const [paused, setPaused] = useState<boolean>(false);
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [epochLabel, setEpochLabel] = useState<string>(() => formatSimulationEpoch(0));
  const [cameraPace, setCameraPace] = useState<CameraPace>('cinematic');
  const [displayOptions, setDisplayOptions] = useState<SceneDisplayOptions>({
    showOrbits: true,
    showLabels: true,
    showMoonsAndSatellites: true,
  });
  const [detailMode, setDetailMode] = useState<SceneDetailMode>(() =>
    initialFullRealMode ? 'all' : 'relevant',
  );
  const [detailOverrides, setDetailOverrides] = useState<DetailOverrideMap>({});

  // Modals
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [highlightedMissionId, setHighlightedMissionId] = useState<string | null>(null);

  // Active Guided Chapter Playback
  const [activeChapter, setActiveChapter] = useState<Chapter | null>(null);
  const [shotIndex, setShotIndex] = useState<number>(0);
  const [shotElapsedSec, setShotElapsedSec] = useState<number>(0);
  const [chapterTimeSec, setChapterTimeSec] = useState<number>(0);
  const [chapterPlaying, setChapterPlaying] = useState<boolean>(false);
  const [chapterHudVisible, setChapterHudVisible] = useState<boolean>(false);
  const [projectedCallouts, setProjectedCallouts] = useState<ProjectedCallout[]>([]);

  // Custom Synced Audio & Chapter (via transcription API or JSON timestamps)
  const [customChapter, setCustomChapter] = useState<Chapter | null>(null);
  const [customAudioMeta, setCustomAudioMeta] = useState<{
    url: string;
    label: string;
  } | null>(null);

  // Live Gemini TTS + Word-Level Timestamp Alignment Cache & Status
  const [narrationLanguage, setNarrationLanguage] = useState<NarrationLanguage>(() =>
    typeof window !== 'undefined'
      ? resolveNarrationLanguageFromUrl(
          window.location.pathname,
          window.location.search,
          window.location.hash,
        )
      : 'en-US',
  );
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'generating' | 'synced' | 'error'>('idle');
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsMetaLabel, setTtsMetaLabel] = useState<string | null>(null);
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState<boolean>(false);
  const geminiTtsCacheRef = useRef<
    Map<string, { chapter: Chapter; audioUrl: string; metaLabel: string }>
  >(new Map());
  const ttsRequestSeqRef = useRef<number>(0);
  const initialUrlHandledRef = useRef<boolean>(false);

  // Video Studio, Motion Graphics Callouts & Saved/Procedural Audio State
  const [videoStudioOpen, setVideoStudioOpen] = useState<boolean>(false);
  const [studioChapterId, setStudioChapterId] = useState<string>(CHAPTERS[0].id);
  const [recordMode, setRecordMode] = useState<'chapter' | 'live'>('chapter');
  const [exportAspectRatio, setExportAspectRatio] = useState<ExportAspectRatio>('9:16');
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>('motion-graphics');
  const [creatorHandle, setCreatorHandle] = useState<string>('@HeliosObservatory');
  const [voiceNarration, setVoiceNarration] = useState<boolean>(false);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>('saved-solar-moons');
  const [musicVolume, setMusicVolume] = useState<number>(0.75);
  const [musicMuted, setMusicMuted] = useState<boolean>(false);
  const [isPreviewingMusic, setIsPreviewingMusic] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [recordedVideo, setRecordedVideo] = useState<RecordedVideoResult | null>(null);
  const [recorderError, setRecorderError] = useState<string | null>(null);
  const autoStopOnChapterEndRef = useRef<boolean>(false);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // Stable refs for WebGL & 30fps Video Compositor callbacks
  const activeChapterRef = useRef<Chapter | null>(null);
  const shotIndexRef = useRef<number>(0);
  const shotProgress01Ref = useRef<number>(0);
  const chapterTimeSecRef = useRef<number>(0);
  const chapterPlayingRef = useRef<boolean>(false);
  const selectedBodyIdRef = useRef<string | null>(null);
  const activeSystemIdRef = useRef<string>('sol');
  const cameraPaceRef = useRef<CameraPace>('cinematic');
  const captionStyleRef = useRef<CaptionStyle>('motion-graphics');
  const creatorHandleRef = useRef<string>('@HeliosObservatory');
  const voiceNarrationRef = useRef<boolean>(false);
  const narrationLanguageRef = useRef<NarrationLanguage>(narrationLanguage);
  const customAudioUrlRef = useRef<string | null>(null);
  const deterministicExportRef = useRef<boolean>(false);
  const lastClockSyncMsRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0,
  );

  if (!deterministicExportRef.current) {
    activeChapterRef.current = activeChapter;
    shotIndexRef.current = shotIndex;
    chapterTimeSecRef.current = chapterTimeSec;
    chapterPlayingRef.current = chapterPlaying;
    selectedBodyIdRef.current = selectedBodyId;
    activeSystemIdRef.current = activeSystemId;
    cameraPaceRef.current = cameraPace;
    captionStyleRef.current = captionStyle;
    creatorHandleRef.current = creatorHandle;
    voiceNarrationRef.current = voiceNarration;
    narrationLanguageRef.current = narrationLanguage;
    customAudioUrlRef.current = customAudioMeta?.url ?? null;

    if (activeChapter) {
      const activeShot = activeChapter.shots[shotIndex];
      shotProgress01Ref.current = activeShot
        ? Math.max(0, Math.min(1, shotElapsedSec / activeShot.durationSec))
        : 0;
    } else {
      shotProgress01Ref.current = 0;
    }
  }

  const speakShotScript = useCallback((text: string) => {
    if (deterministicExportRef.current) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    // Never overlap browser speechSynthesis with master-clock timed narration tracks
    const currentTrack = musicRef.current?.getCurrentTrack();
    if (
      currentTrack === 'gemini-tts' ||
      currentTrack === 'saved-solar-moons' ||
      currentTrack === 'custom-audio'
    ) {
      return;
    }
    if (!voiceNarrationRef.current || !text.trim()) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = narrationLanguageRef.current;
    utterance.rate = 1.02;
    utterance.pitch = 0.96;
    window.speechSynthesis.speak(utterance);
  }, []);

  const recordBodyExplored = useCallback((bodyId: string, systemId: string) => {
    setProgress((prev) => ({
      ...prev,
      exploredBodyIds: markIdUnique(prev.exploredBodyIds, bodyId),
      lastVisitedSystemId: systemId,
      lastVisitedBodyId: bodyId,
    }));
  }, []);

  const selectBodyInScene = useCallback(
    (bodyId: string, opts?: { openDrawer?: boolean; pace?: CameraPace }) => {
      const lookup = getCelestialBodyById(bodyId);
      if (!lookup) return;
      if (!sceneRef.current) {
        pendingSceneActionRef.current = () => {
          selectBodyInScene(bodyId, opts);
        };
        setActiveSystemId(lookup.system.id);
        setSceneActive(true);
        return;
      }
      const { body, system } = lookup;

      if (system.id !== activeSystemIdRef.current) {
        setActiveSystemId(system.id);
        setDetailOverrides({});
        sceneRef.current?.switchSystem(system.id);
      }

      // If user clicks any planet directly while browsing a chapter (not recording), exit chapter HUD so facts open cleanly
      if (activeChapterRef.current && !recorderRef.current?.isRecording()) {
        setActiveChapter(null);
        setChapterPlaying(false);
        setSimSpeed(1);
      }

      setVisualEffect('normal');
      sceneRef.current?.setVisualEffect('normal', null);
      setSelectedBodyId(body.id);
      if (opts?.openDrawer !== false) {
        setFactSheetOpen(true);
      }

      sceneRef.current?.focusBody(body.id, {
        pace: opts?.pace ?? cameraPaceRef.current,
      });
      recordBodyExplored(body.id, system.id);
    },
    [recordBodyExplored],
  );

  // Mount/Dispose WebGL Scene, Music Engine, and Video Recorder strictly on demand (when sceneActive === true)
  useEffect(() => {
    if (!sceneActive) return;
    if (!canvasMountRef.current || !labelLayerRef.current) return;

    const engine = new SolarSystemScene({
      container: canvasMountRef.current,
      labelLayer: labelLayerRef.current,
      initialSystemId: activeSystemIdRef.current,
      onSelectBody: (bodyId) => {
        selectBodyInScene(bodyId, { openDrawer: true });
      },
      onEmptySpaceClick: () => {
        if (activeChapterRef.current && !recorderRef.current?.isRecording()) {
          setChapterHudVisible((visible) => !visible);
        }
      },
      onEpochUpdate: (simDays) => {
        setEpochLabel(formatSimulationEpoch(simDays));
      },
    });
    sceneRef.current = engine;

    const music = new ProceduralMusicEngine();
    music.setAutoplayBlockedHandler((blocked) => {
      setAudioAutoplayBlocked(blocked);
    });
    musicRef.current = music;

    const recorder = new ChapterVideoRecorder();
    recorderRef.current = recorder;

    setSceneMountSeq((seq) => seq + 1);

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (customAudioUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(customAudioUrlRef.current);
      }
      engine.setAfterRenderCallback(null);
      recorder.stop();
      music.dispose();
      engine.dispose();
      sceneRef.current = null;
      musicRef.current = null;
      recorderRef.current = null;
    };
  }, [sceneActive, selectBodyInScene]);

  // Execute any queued chapter/body/studio launch once the 3D scene finishes mounting
  useEffect(() => {
    if (!sceneActive || sceneMountSeq === 0 || !sceneRef.current) return;
    const pending = pendingSceneActionRef.current;
    if (pending) {
      pendingSceneActionRef.current = null;
      pending();
    }
  }, [sceneActive, sceneMountSeq]);

  // Sync simulation parameters & full/relevant detail mode into the Three.js scene (including right after mount)
  useEffect(() => {
    sceneRef.current?.setPaused(paused);
  }, [paused, sceneMountSeq]);

  useEffect(() => {
    sceneRef.current?.setSimulationSpeed(simSpeed);
  }, [simSpeed, sceneMountSeq]);

  useEffect(() => {
    sceneRef.current?.setCameraPace(cameraPace);
  }, [cameraPace, sceneMountSeq]);

  useEffect(() => {
    sceneRef.current?.setDisplayOptions(displayOptions);
  }, [displayOptions, sceneMountSeq]);

  useEffect(() => {
    const chapterForced = activeChapter?.alwaysDetailedBodyIds;
    if (!chapterForced || chapterForced.length === 0) {
      sceneRef.current?.setDetailConfig(detailMode, detailOverrides);
      return;
    }
    const merged: DetailOverrideMap = { ...detailOverrides };
    for (const id of chapterForced) {
      merged[id] = 'full';
    }
    sceneRef.current?.setDetailConfig(detailMode, merged);
  }, [detailMode, detailOverrides, activeChapter, sceneMountSeq]);

  useEffect(() => {
    musicRef.current?.setVolume(musicVolume);
  }, [musicVolume]);

  useEffect(() => {
    musicRef.current?.setMuted(musicMuted);
  }, [musicMuted]);

  useEffect(() => {
    const drawerVisible = Boolean(factSheetOpen && selectedBodyId && !isRecording);
    sceneRef.current?.setViewportRightInset(drawerVisible ? 404 : 0);
  }, [factSheetOpen, selectedBodyId, isRecording]);

  const handleManualVisualEffect = useCallback(
    (mode: VisualEffectMode) => {
      setVisualEffect(mode);
      sceneRef.current?.setVisualEffect(mode, selectedBodyIdRef.current);
      const bodyId = selectedBodyIdRef.current;
      if (!bodyId) return;

      if (mode === 'magnetosphere') {
        sceneRef.current?.focusBody(bodyId, {
          pace: 'cinematic',
          distanceMultiplier: 5.2,
          elevationOffsetRatio: 0.28,
        });
      } else if (mode === 'cutaway' || mode === 'venus-volcanic') {
        sceneRef.current?.focusBody(bodyId, {
          pace: 'cinematic',
          distanceMultiplier: 3.15,
          elevationOffsetRatio: 0.22,
        });
      } else if (
        mode === 'greenhouse-trap' ||
        mode === 'cloud-mirror' ||
        mode === 'retrograde-spin' ||
        mode === 'pressure-crusher' ||
        mode === 'heat-escape'
      ) {
        const isSolarRayMode = mode === 'heat-escape' || mode === 'greenhouse-trap';
        sceneRef.current?.focusBody(bodyId, {
          pace: 'cinematic',
          distanceMultiplier: mode === 'heat-escape' ? 5.2 : isSolarRayMode ? 4.8 : 4.35,
          elevationOffsetRatio: mode === 'retrograde-spin' ? 0.34 : 0.22,
          ...(isSolarRayMode ? { sunRelativeAzimuthRad: 1.56 } : {}),
        });
      }
    },
    [],
  );

  // Apply a chapter shot (camera + 3D visual effect + optional voiceover)
  const applyChapterShot = useCallback(
    (chapter: Chapter, index: number) => {
      const shot = chapter.shots[index];
      if (!shot) return;

      if (shot.systemId !== activeSystemIdRef.current) {
        setActiveSystemId(shot.systemId);
        sceneRef.current?.switchSystem(shot.systemId);
      }

      const effectMode = shot.visualEffect ?? 'normal';
      setVisualEffect(effectMode);
      setCameraPace(shot.pace);
      setSimSpeed(shot.timeScale);
      setPaused(false);
      setSelectedBodyId(shot.targetBodyId);

      if (shot.targetBodyId) {
        recordBodyExplored(shot.targetBodyId, shot.systemId);
      }

      sceneRef.current?.setVisualEffect(effectMode, shot.targetBodyId);
      sceneRef.current?.focusBody(shot.targetBodyId, {
        pace: shot.pace,
        distanceMultiplier: shot.distanceMultiplier,
        elevationOffsetRatio: shot.elevationOffsetRatio,
        orbitDriftRadPerSec: shot.orbitDriftRadPerSec,
        sunRelativeAzimuthRad: shot.sunRelativeAzimuthRad,
        helicalCameraPreset: shot.helicalCameraPreset,
      });

      speakShotScript(shot.spokenScript || shot.narrative);
    },
    [recordBodyExplored, speakShotScript],
  );

  const getChapterShotStartOffset = useCallback((chapter: Chapter, targetIndex: number): number => {
    let sum = 0;
    for (let i = 0; i < targetIndex && i < chapter.shots.length; i++) {
      sum += chapter.shots[i].durationSec;
    }
    return sum;
  }, []);

  const findShotAtChapterTime = useCallback(
    (chapter: Chapter, timeSec: number): { index: number; shotElapsed: number } => {
      let cursor = 0;
      for (let i = 0; i < chapter.shots.length; i++) {
        const dur = chapter.shots[i].durationSec;
        if (timeSec < cursor + dur || i === chapter.shots.length - 1) {
          return {
            index: i,
            shotElapsed: Math.max(0, Math.min(dur, timeSec - cursor)),
          };
        }
        cursor += dur;
      }
      return { index: 0, shotElapsed: 0 };
    },
    [],
  );

  const resolveEffectiveChapterLanguage = useCallback(
    (chapter: Chapter, preferred?: NarrationLanguage): NarrationLanguage => {
      const wanted = preferred ?? narrationLanguageRef.current;
      return chapter.supportedLanguages?.includes(wanted) ? wanted : 'en-US';
    },
    [],
  );

  const synthesizeAndSyncGeminiTts = useCallback(
    async (
      baseChapter: Chapter,
      opts?: { forceRegenerate?: boolean; language?: NarrationLanguage },
    ) => {
      const canonicalChapter =
        CHAPTERS.find((c) => c.id === baseChapter.id) ?? baseChapter;
      const effectiveLang = resolveEffectiveChapterLanguage(
        canonicalChapter,
        opts?.language,
      );
      const cacheKey = `${canonicalChapter.id}:${effectiveLang}`;
      const localizedBase = applyChapterNarrationLanguage(
        canonicalChapter,
        effectiveLang,
      );

      const cached = !opts?.forceRegenerate
        ? geminiTtsCacheRef.current.get(cacheKey)
        : undefined;

      if (cached) {
        musicRef.current?.setGeminiTtsAudioUrl(cached.audioUrl);
        setActiveChapter(cached.chapter);
        activeChapterRef.current = cached.chapter;
        setShotIndex(0);
        shotIndexRef.current = 0;
        setShotElapsedSec(0);
        setChapterTimeSec(0);
        chapterTimeSecRef.current = 0;
        setMusicTrack('gemini-tts');
        setTtsStatus('synced');
        setTtsError(null);
        setTtsMetaLabel(cached.metaLabel);
        applyChapterShot(cached.chapter, 0);
        setChapterPlaying(true);
        musicRef.current?.play('gemini-tts', 0);
        return;
      }

      const reqId = ++ttsRequestSeqRef.current;
      setTtsStatus('generating');
      setTtsError(null);
      setTtsMetaLabel(
        effectiveLang === 'ne-NP'
          ? 'Synthesizing Nepali Gemini 3.8 TTS + aligning Devanagari timestamps...'
          : 'Synthesizing Gemini 3.8 TTS + aligning word timestamps...',
      );

      try {
        const res = await synthesizeChapterGeminiTts(localizedBase, {
          voiceName: 'Charon',
          language: effectiveLang,
          forceRegenerate: opts?.forceRegenerate,
        });

        // Ignore stale response if user exited or switched chapters/languages
        if (reqId !== ttsRequestSeqRef.current) return;
        if (activeChapterRef.current && activeChapterRef.current.id !== canonicalChapter.id) {
          return;
        }

        const syncedChapter =
          res.words.length > 0
            ? retimeChapterToWordTimestamps(localizedBase, res.durationSec, res.words)
            : {
                ...localizedBase,
                estimatedSeconds: Math.round(res.durationSec || localizedBase.estimatedSeconds),
                defaultMusicTrack: 'gemini-tts' as MusicTrackId,
              };

        const langTag = effectiveLang === 'ne-NP' ? 'नेपाली' : 'EN';
        const metaLabel =
          res.words.length > 0
            ? `${langTag} · ${res.voiceName} (${res.model}) · ${res.words.length} word timestamps · ${res.durationSec.toFixed(1)}s`
            : `${langTag} · ${res.voiceName} (${res.model}) · ${res.alignmentWarning ?? 'Audio ready'}`;

        geminiTtsCacheRef.current.set(cacheKey, {
          chapter: syncedChapter,
          audioUrl: res.audioUrl,
          metaLabel,
        });

        musicRef.current?.setGeminiTtsAudioUrl(res.audioUrl);
        setActiveChapter(syncedChapter);
        activeChapterRef.current = syncedChapter;
        setShotIndex(0);
        shotIndexRef.current = 0;
        setShotElapsedSec(0);
        setChapterTimeSec(0);
        chapterTimeSecRef.current = 0;
        setMusicTrack('gemini-tts');
        setTtsStatus('synced');
        setTtsError(res.alignmentWarning ?? null);
        setTtsMetaLabel(metaLabel);
        applyChapterShot(syncedChapter, 0);
        setChapterPlaying(true);
        musicRef.current?.play('gemini-tts', 0);
      } catch (err) {
        if (reqId !== ttsRequestSeqRef.current) return;
        setTtsStatus('error');
        setTtsError(err instanceof Error ? err.message : 'Failed to synthesize Gemini TTS.');
        setTtsMetaLabel(null);
        // Keep chapter visuals running smoothly even if TTS API key is unavailable
        setChapterPlaying(true);
      }
    },
    [applyChapterShot, resolveEffectiveChapterLanguage],
  );

  const handleStartChapter = useCallback(
    (
      chapter: Chapter,
      opts?: { autoMusic?: boolean; language?: NarrationLanguage },
    ) => {
      if (!sceneRef.current) {
        pendingSceneActionRef.current = () => {
          handleStartChapter(chapter, opts);
        };
        setActiveNav('explore');
        setActiveSystemId(chapter.systemId);
        setSceneActive(true);
        return;
      }
      const canonicalBase = CHAPTERS.find((c) => c.id === chapter.id) ?? chapter;
      if (opts?.language) {
        setNarrationLanguage(opts.language);
        narrationLanguageRef.current = opts.language;
      }
      const effectiveLang = resolveEffectiveChapterLanguage(
        canonicalBase,
        opts?.language,
      );
      const cacheKey = `${canonicalBase.id}:${effectiveLang}`;
      const cachedTts = geminiTtsCacheRef.current.get(cacheKey);
      const effectiveChapter = cachedTts
        ? cachedTts.chapter
        : applyChapterNarrationLanguage(canonicalBase, effectiveLang);

      setActiveNav('explore');
      setFactSheetOpen(false);
      setActiveChapter(effectiveChapter);
      activeChapterRef.current = effectiveChapter;
      setShotIndex(0);
      shotIndexRef.current = 0;
      setShotElapsedSec(0);
      setChapterTimeSec(0);
      chapterTimeSecRef.current = 0;
      setChapterPlaying(true);
      setChapterHudVisible(false);
      setStudioChapterId(effectiveChapter.id);
      setTtsError(null);

      if (effectiveChapter.defaultCaptionStyle) {
        setCaptionStyle(effectiveChapter.defaultCaptionStyle);
      }

      const desiredTrack = effectiveChapter.defaultMusicTrack ?? musicTrack;
      if (effectiveChapter.defaultMusicTrack) {
        setMusicTrack(effectiveChapter.defaultMusicTrack);
      }

      if (desiredTrack === 'gemini-tts' && opts?.autoMusic !== false) {
        if (cachedTts) {
          musicRef.current?.setGeminiTtsAudioUrl(cachedTts.audioUrl);
          setTtsStatus('synced');
          setTtsMetaLabel(cachedTts.metaLabel);
          applyChapterShot(effectiveChapter, 0);
          musicRef.current?.play('gemini-tts', 0);
          setIsPreviewingMusic(false);
        } else {
          // Kick off real Gemini TTS + /transcribe word-level alignment immediately
          applyChapterShot(effectiveChapter, 0);
          setIsPreviewingMusic(false);
          void synthesizeAndSyncGeminiTts(canonicalBase, {
            language: effectiveLang,
          });
        }
        return;
      }

      setTtsStatus('idle');
      setTtsMetaLabel(null);
      applyChapterShot(effectiveChapter, 0);

      const isTimedNarrationTrack =
        effectiveChapter.defaultMusicTrack === 'saved-solar-moons' ||
        effectiveChapter.defaultMusicTrack === 'custom-audio';

      const shouldStartAudio =
        opts?.autoMusic !== false &&
        desiredTrack !== 'none' &&
        (opts?.autoMusic === true || isTimedNarrationTrack);

      if (shouldStartAudio) {
        musicRef.current?.play(desiredTrack, 0);
        setIsPreviewingMusic(false);
      } else if (desiredTrack === 'none') {
        musicRef.current?.stop();
        setIsPreviewingMusic(false);
      }
    },
    [
      applyChapterShot,
      musicTrack,
      resolveEffectiveChapterLanguage,
      synthesizeAndSyncGeminiTts,
    ],
  );

  const handleChangeNarrationLanguage = useCallback(
    (nextLang: NarrationLanguage) => {
      setNarrationLanguage(nextLang);
      narrationLanguageRef.current = nextLang;

      const current = activeChapterRef.current;
      if (
        current &&
        current.supportedLanguages?.includes('ne-NP') &&
        !recorderRef.current?.isRecording()
      ) {
        const canonical = CHAPTERS.find((c) => c.id === current.id) ?? current;
        handleStartChapter(canonical, { autoMusic: true, language: nextLang });
      }
    },
    [handleStartChapter],
  );

  // Deep-link URL auto-start: visiting /chapter2, /chapter3, /mars/ne, /venus/ne, ?chapter=3, #chapter3 etc. starts that chapter immediately once 3D mounts
  useEffect(() => {
    if (initialUrlHandledRef.current || typeof window === 'undefined') return;
    if (!sceneActive || sceneMountSeq === 0 || !sceneRef.current) return;
    initialUrlHandledRef.current = true;
    const matched = resolveChapterFromUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
      CHAPTERS,
    );
    const urlLang = resolveNarrationLanguageFromUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    if (matched) {
      handleStartChapter(matched, { autoMusic: true, language: urlLang });
    }
  }, [handleStartChapter, sceneActive, sceneMountSeq]);

  // If browser autoplay policy blocked sound on direct URL load, unlock narration on first user click
  useEffect(() => {
    if (!audioAutoplayBlocked || typeof window === 'undefined') return;
    const unlock = () => {
      musicRef.current?.unlockAndSyncAudio(chapterTimeSecRef.current);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, [audioAutoplayBlocked]);

  const handleStopRecording = useCallback(() => {
    autoStopOnChapterEndRef.current = false;
    sceneRef.current?.setAfterRenderCallback(null);
    recorderRef.current?.stop();
    musicRef.current?.stop();
    setIsPreviewingMusic(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Master-Clock Synced Chapter Auto-Advance Timer
  // Locks directly to real audio currentTime when playing narration tracks, with smooth dt fallback.
  useEffect(() => {
    if (!activeChapter || !chapterPlaying) return;

    const totalSec = activeChapter.shots.reduce((sum, s) => sum + s.durationSec, 0);
    if (totalSec <= 0) return;

    let lastWallMs = performance.now();
    let lastAudioT = -1;

    const interval = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(0.2, Math.max(0.01, (now - lastWallMs) / 1000));
      lastWallMs = now;

      // While Gemini TTS is actively synthesizing, keep Shot 1 focused on its target planet
      // so the camera never drifts off to later shots before the synced narration starts
      if (musicTrack === 'gemini-tts' && ttsStatus === 'generating') {
        return;
      }

      const audioT = musicRef.current?.getCurrentAudioTime() ?? null;
      const audioActivelyAdvancing =
        audioT !== null &&
        audioT > 0.01 &&
        (lastAudioT < 0 || Math.abs(audioT - lastAudioT) > 0.001);

      let nextTime: number;
      if (audioActivelyAdvancing && audioT !== null) {
        nextTime = audioT;
        lastAudioT = audioT;
      } else {
        if (audioT !== null) lastAudioT = audioT;
        nextTime = chapterTimeSecRef.current + dtSec;
      }

      if (nextTime >= totalSec) {
        chapterTimeSecRef.current = totalSec;
        setChapterTimeSec(totalSec);
        const lastIdx = activeChapter.shots.length - 1;
        setShotElapsedSec(activeChapter.shots[lastIdx]?.durationSec ?? 0);
        setChapterPlaying(false);
        setProgress((p) => ({
          ...p,
          completedChapterIds: markIdUnique(p.completedChapterIds, activeChapter.id),
        }));
        if (autoStopOnChapterEndRef.current && recorderRef.current?.isRecording()) {
          handleStopRecording();
        }
        return;
      }

      chapterTimeSecRef.current = nextTime;
      lastClockSyncMsRef.current = now;
      setChapterTimeSec(nextTime);

      const { index, shotElapsed } = findShotAtChapterTime(activeChapter, nextTime);
      setShotElapsedSec(shotElapsed);
      if (index !== shotIndexRef.current) {
        shotIndexRef.current = index;
        setShotIndex(index);
        applyChapterShot(activeChapter, index);
        recorderRef.current?.resetSmoothing();
      }
    }, 33);

    return () => clearInterval(interval);
  }, [
    activeChapter,
    chapterPlaying,
    applyChapterShot,
    findShotAtChapterTime,
    handleStopRecording,
    musicTrack,
    ttsStatus,
  ]);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  // Keep live SVG vector callout positions smoothly synced to 3D planets at 60 FPS (rAF)
  useEffect(() => {
    if (!activeChapter || captionStyle !== 'motion-graphics') {
      setProjectedCallouts([]);
      return;
    }
    const shot = activeChapter.shots[shotIndex];
    const items = shot?.calloutBodies ?? [];
    if (items.length === 0) {
      setProjectedCallouts([]);
      return;
    }
    let rafId = 0;
    const updateProjection = () => {
      if (!deterministicExportRef.current && sceneRef.current) {
        const audioT =
          chapterPlayingRef.current ? musicRef.current?.getCurrentAudioTime() ?? null : null;
        const t =
          audioT !== null && audioT > 0.01 ? audioT : chapterTimeSecRef.current;
        const visibleItems = chapterPlayingRef.current
          ? items.filter(
              (c) =>
                (c.revealAtSec === undefined || t >= c.revealAtSec) &&
                (c.hideAtSec === undefined || t <= c.hideAtSec),
            )
          : items;
        setProjectedCallouts(
          visibleItems.length > 0 ? sceneRef.current.getProjectedCallouts(visibleItems) : [],
        );
      }
      rafId = window.requestAnimationFrame(updateProjection);
    };
    rafId = window.requestAnimationFrame(updateProjection);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeChapter, shotIndex, captionStyle]);

  // Live overlay metadata fed to 60fps render-locked video compositor & deterministic offline exporter
  const getCurrentVideoOverlay = useCallback((): VideoCaptionOverlay | null => {
    const ch = activeChapterRef.current;
    if (ch) {
      let t = chapterTimeSecRef.current;
      if (!deterministicExportRef.current && chapterPlayingRef.current) {
        const audioT = musicRef.current?.getCurrentAudioTime() ?? null;
        if (audioT !== null && audioT > 0.01) {
          t = audioT;
        } else {
          const interpDt = Math.max(
            0,
            Math.min(0.08, (performance.now() - lastClockSyncMsRef.current) / 1000),
          );
          t = chapterTimeSecRef.current + interpDt;
        }
      }
      const { index: liveIdx, shotElapsed } = deterministicExportRef.current
        ? {
            index: shotIndexRef.current,
            shotElapsed:
              shotProgress01Ref.current *
              (ch.shots[shotIndexRef.current]?.durationSec ?? 1),
          }
        : findShotAtChapterTime(ch, t);
      const shot = ch.shots[liveIdx] ?? ch.shots[0];
      const liveProgress01 = deterministicExportRef.current
        ? shotProgress01Ref.current
        : Math.max(0, Math.min(1, shotElapsed / Math.max(0.01, shot.durationSec)));
      const visibleCalloutConfigs =
        shot.calloutBodies && (chapterPlayingRef.current || deterministicExportRef.current)
          ? shot.calloutBodies.filter(
              (c) =>
                (c.revealAtSec === undefined || t >= c.revealAtSec) &&
                (c.hideAtSec === undefined || t <= c.hideAtSec),
            )
          : shot.calloutBodies;
      const callouts =
        captionStyleRef.current === 'motion-graphics' &&
        visibleCalloutConfigs &&
        visibleCalloutConfigs.length > 0 &&
        sceneRef.current
          ? sceneRef.current.getProjectedCallouts(visibleCalloutConfigs)
          : undefined;
      const totalChSec = ch.shots.reduce((acc, s) => acc + s.durationSec, 0) || 1;
      const isLast = liveIdx === ch.shots.length - 1;
      const showThankYouOutro = Boolean(
        shot.isOutro ||
          (!chapterPlayingRef.current && !deterministicExportRef.current && t >= totalChSec - 0.08) ||
          (isLast && !shot.gkSummaryCard && totalChSec - t <= 1.25 && t > 0.5),
      );
      return {
        captionStyle: captionStyleRef.current,
        chapterTitle: `Chapter ${String(ch.number).padStart(2, '0')}: ${ch.title}`,
        shotTitle: shot.title,
        shotSubtitle: shot.subtitle,
        narrative: shot.narrative,
        spokenScript: shot.spokenScript ?? shot.narrative,
        shotProgress01: liveProgress01,
        chapterTimeSec: t,
        wordTimestamps: ch.wordTimestamps,
        keyFact: shot.keyFact,
        creatorHandle: creatorHandleRef.current,
        callouts,
        hasScheduledCallouts: Boolean(shot.calloutBodies && shot.calloutBodies.length > 0),
        gkSummaryCard: shot.gkSummaryCard,
        showThankYouOutro,
      };
    }

    const bodyId = selectedBodyIdRef.current;
    const sys = getStarSystemById(activeSystemIdRef.current);
    if (bodyId) {
      const found = getCelestialBodyById(bodyId);
      if (found) {
        return {
          captionStyle: captionStyleRef.current,
          chapterTitle: sys.name,
          shotTitle: found.body.name,
          shotSubtitle: `${found.body.subtitle} · ${found.body.designation}`,
          narrative: found.body.overview,
          spokenScript: `${found.body.name} — ${found.body.subtitle}`,
          shotProgress01: 0.5,
          keyFact: `Distance: ${found.body.telemetry.distanceFromPrimary} · Orbit: ${found.body.telemetry.orbitalPeriod}`,
          creatorHandle: creatorHandleRef.current,
          callouts:
            captionStyleRef.current === 'motion-graphics' && sceneRef.current
              ? sceneRef.current.getProjectedCallouts([
                  {
                    bodyId: found.body.id,
                    label: found.body.name,
                    subLabel: found.body.telemetry.knownMoons,
                  },
                ])
              : undefined,
        };
      }
    }

    return {
      captionStyle: captionStyleRef.current,
      chapterTitle: sys.name,
      shotTitle: sys.name,
      shotSubtitle: `${sys.spectralClass} · ${sys.distanceFromEarth}`,
      narrative: sys.description,
      spokenScript: `Exploring ${sys.name} in real-time 3D`,
      shotProgress01: 0.5,
      keyFact: `Age: ${sys.age} · Constellation: ${sys.constellation}`,
      creatorHandle: creatorHandleRef.current,
    };
  }, [findShotAtChapterTime]);

  const handleStartRecording = useCallback(async () => {
    const canvas = sceneRef.current?.getCanvas();
    const recorder = recorderRef.current;
    if (!canvas || !recorder) {
      setRecorderError('3D renderer is not ready yet.');
      return;
    }

    setRecorderError(null);
    if (recordedVideo) {
      URL.revokeObjectURL(recordedVideo.url);
      setRecordedVideo(null);
    }

    let filePrefix = 'helios-exploration';
    let targetChapter: Chapter | null = null;
    if (recordMode === 'chapter') {
      const allChapters = customChapter ? [customChapter, ...CHAPTERS] : CHAPTERS;
      const baseTarget =
        allChapters.find((c) => c.id === studioChapterId) ?? allChapters[0];
      const effectiveLang = resolveEffectiveChapterLanguage(baseTarget);
      const cacheKey = `${baseTarget.id}:${effectiveLang}`;
      targetChapter = applyChapterNarrationLanguage(baseTarget, effectiveLang);
      const langFileSuffix = effectiveLang === 'ne-NP' ? '-nepali' : '';
      filePrefix = `helios-chapter-${targetChapter.number}-${targetChapter.id}${langFileSuffix}`;
      setVideoStudioOpen(false);

      if (musicTrack === 'gemini-tts') {
        const cached = geminiTtsCacheRef.current.get(cacheKey);
        if (cached) {
          musicRef.current?.setGeminiTtsAudioUrl(cached.audioUrl);
          targetChapter = cached.chapter;
        } else {
          setTtsStatus('generating');
          setTtsError(null);
          setTtsMetaLabel(
            effectiveLang === 'ne-NP'
              ? 'Synthesizing Nepali Gemini 3.8 TTS before recording...'
              : 'Synthesizing Gemini 3.8 TTS before recording...',
          );
          try {
            const res = await synthesizeChapterGeminiTts(targetChapter, {
              voiceName: 'Charon',
              language: effectiveLang,
            });
            const syncedChapter =
              res.words.length > 0
                ? retimeChapterToWordTimestamps(targetChapter, res.durationSec, res.words)
                : {
                    ...targetChapter,
                    estimatedSeconds: Math.round(res.durationSec || targetChapter.estimatedSeconds),
                    defaultMusicTrack: 'gemini-tts' as MusicTrackId,
                  };
            const langTag = effectiveLang === 'ne-NP' ? 'नेपाली' : 'EN';
            const metaLabel =
              res.words.length > 0
                ? `${langTag} · ${res.voiceName} (${res.model}) · ${res.words.length} word timestamps · ${res.durationSec.toFixed(1)}s`
                : `${langTag} · ${res.voiceName} (${res.model}) · ${res.alignmentWarning ?? 'Audio ready'}`;
            geminiTtsCacheRef.current.set(cacheKey, {
              chapter: syncedChapter,
              audioUrl: res.audioUrl,
              metaLabel,
            });
            musicRef.current?.setGeminiTtsAudioUrl(res.audioUrl);
            setTtsStatus('synced');
            setTtsMetaLabel(metaLabel);
            setTtsError(res.alignmentWarning ?? null);
            targetChapter = syncedChapter;
          } catch (err) {
            setTtsStatus('error');
            setTtsError(err instanceof Error ? err.message : 'Failed to synthesize Gemini TTS.');
            setTtsMetaLabel(null);
          }
        }
      }

      autoStopOnChapterEndRef.current = true;
      handleStartChapter(targetChapter, { autoMusic: false, language: effectiveLang });
    } else {
      autoStopOnChapterEndRef.current = false;
      setVideoStudioOpen(false);
    }

    let audioStream: MediaStream | null = null;
    if (musicTrack !== 'none' && musicRef.current) {
      musicRef.current.play(musicTrack, 0);
      audioStream = musicRef.current.getAudioStream();
      setIsPreviewingMusic(false);
    } else {
      musicRef.current?.stop();
    }

    setRecordingSeconds(0);
    const started = recorder.start({
      sourceCanvas: canvas,
      aspectRatio: exportAspectRatio,
      includeCaptions: captionStyle !== 'none',
      getOverlay: getCurrentVideoOverlay,
      audioStream,
      fileNamePrefix: filePrefix,
      externalFrameDriven: true,
      onStop: (result) => {
        sceneRef.current?.setAfterRenderCallback(null);
        setIsRecording(false);
        setRecordedVideo(result);
        setVideoStudioOpen(true);
      },
      onError: (msg) => {
        sceneRef.current?.setAfterRenderCallback(null);
        setIsRecording(false);
        setRecorderError(msg);
        setVideoStudioOpen(true);
      },
    });

    if (started) {
      sceneRef.current?.setAfterRenderCallback(() => {
        recorderRef.current?.pushLiveFrame();
      });
      setIsRecording(true);
    }
  }, [
    captionStyle,
    customChapter,
    exportAspectRatio,
    getCurrentVideoOverlay,
    handleStartChapter,
    musicTrack,
    recordMode,
    recordedVideo,
    resolveEffectiveChapterLanguage,
    studioChapterId,
  ]);

  // Deterministic 60 FPS Frame-Stepping Export API (for Colab Pro T4 / headless Playwright + FFmpeg)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyShotDirectlyToScene = (chapter: Chapter, index: number) => {
      const scene = sceneRef.current;
      const shot = chapter.shots[index];
      if (!scene || !shot) return;
      if (shot.systemId !== activeSystemIdRef.current) {
        activeSystemIdRef.current = shot.systemId;
        scene.switchSystem(shot.systemId);
      }
      scene.setPaused(false);
      scene.setSimulationSpeed(shot.timeScale);
      scene.setCameraPace(shot.pace);
      scene.setVisualEffect(shot.visualEffect ?? 'normal', shot.targetBodyId);
      scene.focusBody(shot.targetBodyId, {
        pace: shot.pace,
        distanceMultiplier: shot.distanceMultiplier,
        elevationOffsetRatio: shot.elevationOffsetRatio,
        orbitDriftRadPerSec: shot.orbitDriftRadPerSec,
        sunRelativeAzimuthRad: shot.sunRelativeAzimuthRad,
        helicalCameraPreset: shot.helicalCameraPreset,
      });
    };

    window.__heliosRenderApi = {
      getRendererInfo: () => sceneRef.current?.getRendererInfo() ?? null,
      prepareDeterministicChapter: async (opts = {}) => {
        if (!sceneRef.current || !recorderRef.current) {
          setSceneActive(true);
          const deadline = Date.now() + 15000;
          while ((!sceneRef.current || !recorderRef.current) && Date.now() < deadline) {
            await new Promise((resolve) => window.setTimeout(resolve, 25));
          }
        }
        const scene = sceneRef.current;
        const recorder = recorderRef.current;
        if (!scene || !recorder) {
          throw new Error('3D scene or video recorder is not initialized yet.');
        }

        const chapterId = opts.chapterId ?? 'ch-venus-hottest-world';
        const baseChapter =
          CHAPTERS.find((c) => c.id === chapterId) ?? CHAPTERS[1] ?? CHAPTERS[0];
        const effectiveLang: NarrationLanguage =
          opts.language && baseChapter.supportedLanguages?.includes(opts.language)
            ? opts.language
            : 'en-US';
        const localized = applyChapterNarrationLanguage(baseChapter, effectiveLang);
        const aspectRatio: ExportAspectRatio = opts.aspectRatio ?? '4:5';
        const chosenStyle: CaptionStyle =
          opts.captionStyle ?? localized.defaultCaptionStyle ?? 'motion-graphics';

        // Stop any live audio/playback before locking deterministic mode
        musicRef.current?.stop();
        scene.setAfterRenderCallback(null);
        setChapterPlaying(false);
        setFactSheetOpen(false);
        setVideoStudioOpen(false);
        setChapterHudVisible(false);
        scene.setViewportRightInset(0);

        let syncedChapter: Chapter = localized;
        let audioUrl = '';

        if (localized.defaultMusicTrack === 'gemini-tts') {
          const res = await synthesizeChapterGeminiTts(localized, {
            voiceName: 'Charon',
            language: effectiveLang,
          });
          audioUrl = res.audioUrl;
          syncedChapter =
            res.words.length > 0
              ? retimeChapterToWordTimestamps(localized, res.durationSec, res.words)
              : {
                  ...localized,
                  estimatedSeconds: Math.round(res.durationSec || localized.estimatedSeconds),
                  defaultMusicTrack: 'gemini-tts',
                };
        }

        // Wait for Google Fonts (DM Sans, Noto Sans Devanagari, IBM Plex Mono) to finish loading
        if ('fonts' in document) {
          try {
            await document.fonts.ready;
          } catch {
            // Proceed with available fonts if document.fonts rejects
          }
        }

        // Render ALL celestial bodies, moons, rings, atmospheres & features at full detail by default in GPU export
        const forcedDetails: DetailOverrideMap = {};
        if (syncedChapter.alwaysDetailedBodyIds) {
          for (const id of syncedChapter.alwaysDetailedBodyIds) {
            forcedDetails[id] = 'full';
          }
        }
        const effectiveDetailMode: SceneDetailMode = opts.detailMode ?? 'all';
        setDetailMode(effectiveDetailMode);
        scene.setDisplayOptions({
          showOrbits: true,
          showLabels: true,
          showMoonsAndSatellites: true,
        });
        scene.setDetailConfig(effectiveDetailMode, forcedDetails);

        // Lock refs and scene into deterministic frame-stepping mode
        deterministicExportRef.current = true;
        activeChapterRef.current = syncedChapter;
        shotIndexRef.current = 0;
        chapterTimeSecRef.current = 0;
        shotProgress01Ref.current = 0;
        chapterPlayingRef.current = false;
        captionStyleRef.current = chosenStyle;
        narrationLanguageRef.current = effectiveLang;
        if (opts.creatorHandle !== undefined) {
          creatorHandleRef.current = opts.creatorHandle;
        }

        // Re-initialize system camera cleanly for Shot 0
        const firstShot = syncedChapter.shots[0];
        if (firstShot) {
          activeSystemIdRef.current = firstShot.systemId;
          scene.switchSystem(firstShot.systemId);
        }
        scene.setDeterministicMode(true);
        recorder.resetSmoothing();
        const { width, height } = recorder.prepareOfflineCanvas(aspectRatio);

        applyShotDirectlyToScene(syncedChapter, 0);
        // Compile shaders/textures on frame 0 with negligible delta so t=0 starts crisp
        scene.stepDeterministicFrame(0.0005);

        const totalDurationSec = syncedChapter.shots.reduce(
          (sum, s) => sum + s.durationSec,
          0,
        );
        const cleanAudioUrl = audioUrl.split(/[?#]/)[0];
        const audioFilePath = cleanAudioUrl.startsWith('/assets/')
          ? `public${cleanAudioUrl}`
          : null;

        return {
          chapterId: syncedChapter.id,
          language: effectiveLang,
          totalDurationSec,
          audioUrl,
          audioFilePath,
          width,
          height,
          shotCount: syncedChapter.shots.length,
          rendererInfo: scene.getRendererInfo(),
        };
      },
      renderFrameAt: (
        timeSec: number,
        dtSec = 1 / 60,
        mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg',
        quality = 0.94,
      ) => {
        const scene = sceneRef.current;
        const recorder = recorderRef.current;
        const ch = activeChapterRef.current;
        if (!scene || !recorder || !ch) {
          throw new Error('Call prepareDeterministicChapter() before renderFrameAt().');
        }
        const safeDt = Math.max(0.0001, Math.min(0.1, dtSec));
        chapterTimeSecRef.current = Math.max(0, timeSec);

        const { index, shotElapsed } = findShotAtChapterTime(ch, chapterTimeSecRef.current);
        const shot = ch.shots[index] ?? ch.shots[0];
        shotProgress01Ref.current = Math.max(
          0,
          Math.min(1, shotElapsed / Math.max(0.01, shot.durationSec)),
        );

        if (index !== shotIndexRef.current) {
          shotIndexRef.current = index;
          applyShotDirectlyToScene(ch, index);
          recorder.resetSmoothing();
        }

        scene.stepDeterministicFrame(safeDt);
        const compCanvas = recorder.renderOfflineFrame(
          scene.getCanvas(),
          getCurrentVideoOverlay(),
          safeDt,
        );
        const dataUrl = compCanvas.toDataURL(mimeType, quality);
        const commaIdx = dataUrl.indexOf(',');
        return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      },
      finishDeterministicChapter: () => {
        deterministicExportRef.current = false;
        sceneRef.current?.setDeterministicMode(false);
        recorderRef.current?.resetSmoothing();
      },
    };

    return () => {
      delete window.__heliosRenderApi;
    };
  }, [findShotAtChapterTime, getCurrentVideoOverlay]);

  const handleApplyCustomAudioSync = useCallback(
    (payload: { audioUrl: string; audioLabel: string; chapter: Chapter }) => {
      setCustomAudioMeta((prev) => {
        if (prev && prev.url !== payload.audioUrl && prev.url.startsWith('blob:')) {
          URL.revokeObjectURL(prev.url);
        }
        return { url: payload.audioUrl, label: payload.audioLabel };
      });
      musicRef.current?.setCustomAudioUrl(payload.audioUrl);
      setCustomChapter(payload.chapter);
      setStudioChapterId(payload.chapter.id);
      setRecordMode('chapter');
      setMusicTrack('custom-audio');
      setCaptionStyle('motion-graphics');
    },
    [],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
        return;
      }

      if (isInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setVideoStudioOpen(false);
        setActiveNav('explore');
      } else if (e.key.toLowerCase() === 'h') {
        if (activeChapterRef.current) {
          setChapterHudVisible((visible) => !visible);
        } else {
          setDockCollapsed((c) => !c);
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectSearchResult = (item: SearchResultItem) => {
    setSearchOpen(false);
    setActiveNav('explore');
    setActiveChapter(null);
    setChapterPlaying(false);
    setVisualEffect('normal');
    sceneRef.current?.setVisualEffect('normal', null);

    if (item.type === 'chapter' && item.chapterId) {
      const ch = CHAPTERS.find((c) => c.id === item.chapterId);
      if (ch) handleStartChapter(ch);
      return;
    }

    if (item.type === 'mission' && item.missionId) {
      setHighlightedMissionId(item.missionId);
      setActiveNav('missions');
      return;
    }

    if (item.type === 'system') {
      setActiveSystemId(item.systemId);
      setDetailOverrides({});
      setSelectedBodyId(null);
      setFactSheetOpen(false);
      if (sceneRef.current) {
        sceneRef.current.switchSystem(item.systemId);
      } else {
        setSceneActive(true);
      }
      return;
    }

    if (item.bodyId) {
      selectBodyInScene(item.bodyId, { openDrawer: true });
    }
  };

  const handleLaunchSolarSystem = (systemId = 'sol') => {
    setActiveNav('explore');
    setActiveSystemId(systemId);
    if (sceneRef.current) {
      sceneRef.current.switchSystem(systemId);
    } else {
      setSceneActive(true);
    }
  };

  const handleStop3dScene = () => {
    ttsRequestSeqRef.current++;
    setTtsStatus('idle');
    setTtsError(null);
    if (isRecording) handleStopRecording();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    musicRef.current?.stop();
    setIsPreviewingMusic(false);
    setActiveChapter(null);
    setChapterPlaying(false);
    setChapterHudVisible(false);
    setFactSheetOpen(false);
    setSelectedBodyId(null);
    setVisualEffect('normal');
    setVideoStudioOpen(false);
    setSimSpeed(1);
    setSceneActive(false);
  };

  const handleSelectSystem = (systemId: string) => {
    setActiveChapter(null);
    setChapterPlaying(false);
    setVisualEffect('normal');
    sceneRef.current?.setVisualEffect('normal', null);
    setActiveSystemId(systemId);
    setDetailOverrides({});
    setSelectedBodyId(null);
    setFactSheetOpen(false);
    if (sceneRef.current) {
      sceneRef.current.switchSystem(systemId);
    } else {
      setSceneActive(true);
    }
  };

  const handleResetOverview = () => {
    setVisualEffect('normal');
    setSelectedBodyId(null);
    setFactSheetOpen(false);
    sceneRef.current?.resetOverview(cameraPace);
  };

  const handleChangeDetailMode = (mode: SceneDetailMode) => {
    setDetailMode(mode);
    setDetailOverrides({});
  };

  const handleToggleBodyDetail = (bodyId: string, nextLevel: 'full' | 'basic') => {
    setDetailOverrides((prev) => ({
      ...prev,
      [bodyId]: nextLevel,
    }));
  };

  const handleToggleStudiedMission = (missionId: string) => {
    setProgress((prev) => {
      const exists = prev.studiedMissionIds.includes(missionId);
      return {
        ...prev,
        studiedMissionIds: exists
          ? prev.studiedMissionIds.filter((id) => id !== missionId)
          : [...prev.studiedMissionIds, missionId],
      };
    });
  };

  const handleFlyToMission = (mission: HistoricalMission) => {
    setActiveNav('explore');
    setActiveChapter(null);
    setChapterPlaying(false);
    setProgress((prev) => ({
      ...prev,
      studiedMissionIds: markIdUnique(prev.studiedMissionIds, mission.id),
    }));
    selectBodyInScene(mission.targetBodyId, { openDrawer: true, pace: 'cinematic' });
  };

  const selectedLookup = useMemo(
    () => (selectedBodyId ? getCelestialBodyById(selectedBodyId) : null),
    [selectedBodyId],
  );
  const currentSystem = useMemo(
    () => getStarSystemById(activeSystemId),
    [activeSystemId],
  );

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#060911] text-slate-100"
      data-scene-active={sceneActive ? 'true' : 'false'}
      data-real-mode={detailMode === 'all' ? 'true' : 'false'}
      data-system={activeSystemId}
      data-selected-body={selectedBodyId ?? ''}
      data-detail-mode={detailMode}
      data-visual-effect={visualEffect}
      data-chapter-active={activeChapter ? activeChapter.id : ''}
      data-recording={isRecording ? 'true' : 'false'}
    >
      {/* Zero-GPU Standby Launchpad Homepage (Default until user launches 3D or a chapter) */}
      {!sceneActive && (
        <ObservatoryLaunchpad
          completedChapterIds={progress.completedChapterIds}
          exploredBodyCount={progress.exploredBodyIds.length}
          onLaunchSolarSystem={handleLaunchSolarSystem}
          onLaunchChapter={(chapter, language) =>
            handleStartChapter(chapter, {
              autoMusic:
                chapter.defaultMusicTrack === 'saved-solar-moons' ||
                chapter.defaultMusicTrack === 'gemini-tts',
              ...(language ? { language } : {}),
            })
          }
          onRecordChapter={(chapter) => {
            setStudioChapterId(chapter.id);
            if (chapter.defaultMusicTrack) setMusicTrack(chapter.defaultMusicTrack);
            if (chapter.defaultCaptionStyle) setCaptionStyle(chapter.defaultCaptionStyle);
            setRecordMode('chapter');
            setSceneActive(true);
            setVideoStudioOpen(true);
          }}
          onOpenVideoStudio={() => {
            setSceneActive(true);
            setVideoStudioOpen(true);
          }}
          onOpenMissions={() => setActiveNav('missions')}
        />
      )}

      {/* Dedicated Isolated WebGL Canvas Mount (Mounted strictly on demand to save GPU/CPU) */}
      {sceneActive && (
        <>
          <div
            ref={canvasMountRef}
            data-testid="solar-system-canvas-mount"
            className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
          />

          {/* Projected Celestial Labels Layer (Updated via Direct DOM Transforms) */}
          <div
            ref={labelLayerRef}
            aria-label="Interactive 3D celestial body labels"
            className="absolute inset-0 z-10 pointer-events-none overflow-hidden"
          />
        </>
      )}

      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <TopBar
        activeSection={activeNav}
        onSelectSection={(section) => {
          setSearchOpen(false);
          setVideoStudioOpen(false);
          setActiveNav(section);
          if (section === 'missions') setHighlightedMissionId(null);
        }}
        onOpenSearch={() => setSearchOpen(true)}
      />

      {/* Subtle System Context Indicator + Stop 3D Control (Only when 3D Engine is active) */}
      {sceneActive && (
        <div className="fixed top-[62px] left-3 sm:top-[70px] sm:left-5 z-15 pointer-events-none max-w-[230px] sm:max-w-xs">
          <div className="text-[10px] sm:text-[11px] font-mono-data text-slate-400 truncate">
            {currentSystem.constellation} · {currentSystem.distanceFromEarth}
          </div>
          <h1 className="font-display text-base sm:text-xl font-semibold text-slate-100 leading-tight mt-0.5 truncate">
            {currentSystem.name}
          </h1>
          {!isRecording && (
            <button
              type="button"
              data-testid="stop-3d-engine-btn"
              onClick={handleStop3dScene}
              className="mt-2 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-amber-300 bg-[#0b111e]/90 border border-slate-700/80 hover:border-amber-400/60 rounded transition-colors whitespace-nowrap cursor-pointer"
            >
              <Power className="w-3 h-3" aria-hidden="true" />
              <span>Stop 3D · Home</span>
            </button>
          )}
          {isRecording && (
            <div className="mt-2 inline-flex items-center gap-2 pointer-events-auto">
              <span className="text-xs font-mono-data font-semibold text-rose-400">
                REC {exportAspectRatio} · {Math.floor(recordingSeconds / 60)}:
                {(recordingSeconds % 60).toString().padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={handleStopRecording}
                className="px-2 py-0.5 text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-500 rounded cursor-pointer"
              >
                Stop
              </button>
            </div>
          )}
        </div>
      )}

      {/* Educational Fact Sheet Slide-Over Drawer (Always accessible when inspecting a body) */}
      {selectedLookup && factSheetOpen && (
        <FactSheetDrawer
          body={selectedLookup.body}
          system={selectedLookup.system}
          isExplored={progress.exploredBodyIds.includes(selectedLookup.body.id)}
          visualEffect={visualEffect}
          onChangeVisualEffect={handleManualVisualEffect}
          onLoadCustomTexture={(bodyId, url) =>
            sceneRef.current?.applyCustomBodyTexture(bodyId, url)
          }
          onClose={() => {
            setFactSheetOpen(false);
            setVisualEffect('normal');
            sceneRef.current?.setVisualEffect('normal', null);
          }}
          onSelectBody={(bodyId) => selectBodyInScene(bodyId, { openDrawer: true })}
          onResetOverview={handleResetOverview}
          onOpenMission={(missionId) => {
            setHighlightedMissionId(missionId);
            setActiveNav('missions');
          }}
        />
      )}

      {/* Active Chapter Cinema Playback HUD OR Standard Collapsible Bottom Dock (Only when 3D Engine is active) */}
      {sceneActive && (activeChapter ? (
        <ChapterCinemaHud
          chapter={activeChapter}
          shotIndex={shotIndex}
          shotElapsedSec={shotElapsedSec}
          chapterTimeSec={chapterTimeSec}
          isPlaying={chapterPlaying}
          hudVisible={chapterHudVisible}
          cameraPace={cameraPace}
          captionStyle={captionStyle}
          projectedCallouts={projectedCallouts}
          creatorHandle={creatorHandle}
          voiceNarration={voiceNarration}
          musicTrack={musicTrack}
          customAudioLabel={customAudioMeta?.label ?? null}
          musicMuted={musicMuted}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          ttsStatus={ttsStatus}
          ttsError={ttsError}
          ttsMetaLabel={ttsMetaLabel}
          narrationLanguage={narrationLanguage}
          onChangeNarrationLanguage={handleChangeNarrationLanguage}
          audioAutoplayBlocked={audioAutoplayBlocked}
          onUnlockAudio={() => {
            musicRef.current?.unlockAndSyncAudio(chapterTimeSecRef.current);
          }}
          onGenerateGeminiTts={() => {
            if (!activeChapter) return;
            const base = CHAPTERS.find((c) => c.id === activeChapter.id) ?? activeChapter;
            void synthesizeAndSyncGeminiTts(base, {
              forceRegenerate: ttsStatus === 'synced',
              language: resolveEffectiveChapterLanguage(base),
            });
          }}
          onToggleHudVisible={() => setChapterHudVisible((v) => !v)}
          onTogglePlay={() => {
            const isTimedTrack =
              musicTrack === 'gemini-tts' ||
              musicTrack === 'saved-solar-moons' ||
              musicTrack === 'custom-audio';
            setChapterPlaying((p) => {
              const next = !p;
              if (isTimedTrack) {
                if (next) {
                  musicRef.current?.resumeSavedAudio();
                } else {
                  musicRef.current?.pauseSavedAudio();
                }
              }
              return next;
            });
          }}
          onPrevShot={() => {
            if (shotIndex > 0) {
              const prev = shotIndex - 1;
              const startSec = getChapterShotStartOffset(activeChapter, prev);
              setShotIndex(prev);
              shotIndexRef.current = prev;
              setShotElapsedSec(0);
              setChapterTimeSec(startSec);
              chapterTimeSecRef.current = startSec;
              applyChapterShot(activeChapter, prev);
              if (
                musicTrack === 'gemini-tts' ||
                musicTrack === 'saved-solar-moons' ||
                musicTrack === 'custom-audio'
              ) {
                musicRef.current?.seekSavedAudio(startSec);
              }
            }
          }}
          onNextShot={() => {
            const isTimedTrack =
              musicTrack === 'gemini-tts' ||
              musicTrack === 'saved-solar-moons' ||
              musicTrack === 'custom-audio';
            if (shotIndex + 1 < activeChapter.shots.length) {
              const next = shotIndex + 1;
              const startSec = getChapterShotStartOffset(activeChapter, next);
              setShotIndex(next);
              shotIndexRef.current = next;
              setShotElapsedSec(0);
              setChapterTimeSec(startSec);
              chapterTimeSecRef.current = startSec;
              applyChapterShot(activeChapter, next);
              if (isTimedTrack) {
                musicRef.current?.seekSavedAudio(startSec);
              }
            } else {
              setProgress((p) => ({
                ...p,
                completedChapterIds: markIdUnique(
                  p.completedChapterIds,
                  activeChapter.id,
                ),
              }));
              setShotIndex(0);
              shotIndexRef.current = 0;
              setShotElapsedSec(0);
              setChapterTimeSec(0);
              chapterTimeSecRef.current = 0;
              applyChapterShot(activeChapter, 0);
              if (isTimedTrack) {
                musicRef.current?.seekSavedAudio(0);
              }
            }
          }}
          onJumpShot={(idx) => {
            const startSec = getChapterShotStartOffset(activeChapter, idx);
            setShotIndex(idx);
            shotIndexRef.current = idx;
            setShotElapsedSec(0);
            setChapterTimeSec(startSec);
            chapterTimeSecRef.current = startSec;
            applyChapterShot(activeChapter, idx);
            if (
              musicTrack === 'gemini-tts' ||
              musicTrack === 'saved-solar-moons' ||
              musicTrack === 'custom-audio'
            ) {
              musicRef.current?.seekSavedAudio(startSec);
            }
          }}
          onChangePace={(p) => {
            setCameraPace(p);
            sceneRef.current?.setCameraPace(p);
          }}
          onChangeCaptionStyle={setCaptionStyle}
          onToggleVoiceNarration={() => {
            setVoiceNarration((v) => {
              const next = !v;
              if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
              return next;
            });
          }}
          onChangeMusic={(track) => {
            setMusicTrack(track);
            if (track === 'none') {
              musicRef.current?.stop();
            } else if (track === 'gemini-tts') {
              const base = CHAPTERS.find((c) => c.id === activeChapter.id) ?? activeChapter;
              const lang = resolveEffectiveChapterLanguage(base);
              const cached = geminiTtsCacheRef.current.get(`${base.id}:${lang}`);
              if (cached) {
                musicRef.current?.setGeminiTtsAudioUrl(cached.audioUrl);
                musicRef.current?.play('gemini-tts', chapterTimeSecRef.current);
              } else {
                void synthesizeAndSyncGeminiTts(base, { language: lang });
              }
            } else {
              const offset =
                track === 'saved-solar-moons' || track === 'custom-audio'
                  ? chapterTimeSecRef.current
                  : 0;
              musicRef.current?.play(track, offset);
            }
          }}
          onToggleMute={() => setMusicMuted((m) => !m)}
          onRecordChapter={() => {
            setStudioChapterId(activeChapter.id);
            setRecordMode('chapter');
            setVideoStudioOpen(true);
          }}
          onStopRecording={handleStopRecording}
          onReplayChapter={() => {
            if (!activeChapter) return;
            handleStartChapter(activeChapter, { autoMusic: true });
          }}
          onExitChapter={() => {
            ttsRequestSeqRef.current++;
            setTtsStatus('idle');
            setTtsError(null);
            if (isRecording) handleStopRecording();
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
            setActiveChapter(null);
            setChapterPlaying(false);
            setChapterHudVisible(false);
            setVisualEffect('normal');
            sceneRef.current?.setVisualEffect('normal', null);
            musicRef.current?.stop();
            setSimSpeed(1);
          }}
        />
      ) : (
        <BottomControlDock
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          activeSystemId={activeSystemId}
          onSelectSystem={handleSelectSystem}
          paused={paused}
          onTogglePause={() => setPaused((p) => !p)}
          simSpeed={simSpeed}
          onChangeSimSpeed={setSimSpeed}
          epochLabel={epochLabel}
          cameraPace={cameraPace}
          onChangeCameraPace={setCameraPace}
          displayOptions={displayOptions}
          onChangeDisplayOptions={setDisplayOptions}
          detailMode={detailMode}
          detailOverrides={detailOverrides}
          onChangeDetailMode={handleChangeDetailMode}
          onToggleBodyDetail={handleToggleBodyDetail}
          onClearDetailOverrides={() => setDetailOverrides({})}
          systemBodies={currentSystem.bodies}
          primaryStarId={currentSystem.primaryStarId}
          focusedBodyId={selectedBodyId}
          onSelectBody={(bodyId) => selectBodyInScene(bodyId, { openDrawer: true })}
          onResetOverview={handleResetOverview}
          selectedBodyName={selectedLookup?.body.name ?? null}
          factSheetOpen={factSheetOpen}
          onToggleFactSheet={() => setFactSheetOpen((o) => !o)}
          onOpenVideoStudio={() => setVideoStudioOpen(true)}
          isRecording={isRecording}
        />
      ))}

      {/* Search Command Palette */}
      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectResult={handleSelectSearchResult}
      />

      {/* Chapters Catalog Modal */}
      <ChaptersModal
        open={activeNav === 'chapters'}
        completedChapterIds={progress.completedChapterIds}
        activeChapterId={activeChapter?.id ?? null}
        onClose={() => setActiveNav('explore')}
        onPlayChapter={(chapter, language) =>
          handleStartChapter(chapter, {
            autoMusic:
              chapter.defaultMusicTrack === 'saved-solar-moons' ||
              chapter.defaultMusicTrack === 'gemini-tts',
            ...(language ? { language } : {}),
          })
        }
        onRecordChapter={(chapter) => {
          setActiveNav('explore');
          setStudioChapterId(chapter.id);
          if (chapter.defaultMusicTrack) setMusicTrack(chapter.defaultMusicTrack);
          if (chapter.defaultCaptionStyle) setCaptionStyle(chapter.defaultCaptionStyle);
          setRecordMode('chapter');
          setSceneActive(true);
          setVideoStudioOpen(true);
        }}
      />

      {/* Historical Missions Archive Modal */}
      <MissionsModal
        open={activeNav === 'missions'}
        studiedMissionIds={progress.studiedMissionIds}
        highlightedMissionId={highlightedMissionId}
        onClose={() => setActiveNav('explore')}
        onToggleStudied={handleToggleStudiedMission}
        onFlyToTarget={handleFlyToMission}
      />

      {/* Learning Progress Dashboard Modal */}
      <ProgressModal
        open={activeNav === 'progress'}
        progress={progress}
        onClose={() => setActiveNav('explore')}
        onNavigateBody={(sysId, bodyId) => {
          setActiveNav('explore');
          if (sysId !== activeSystemId) {
            setActiveSystemId(sysId);
            sceneRef.current?.switchSystem(sysId);
          }
          selectBodyInScene(bodyId, { openDrawer: true });
        }}
        onPlayChapter={(chapter) => handleStartChapter(chapter)}
        onOpenMissions={() => setActiveNav('missions')}
        onResetProgress={() => setProgress(createDefaultProgress())}
      />

      {/* Video Recording & Social Export Studio Modal */}
      <VideoStudioModal
        open={videoStudioOpen}
        selectedChapterId={studioChapterId}
        onSelectChapterId={setStudioChapterId}
        customChapter={customChapter}
        customAudioLabel={customAudioMeta?.label ?? null}
        onApplyCustomAudioSync={handleApplyCustomAudioSync}
        onPlaySyncedChapter={(ch) => {
          setVideoStudioOpen(false);
          handleStartChapter(ch, { autoMusic: true });
        }}
        recordMode={recordMode}
        onChangeRecordMode={setRecordMode}
        aspectRatio={exportAspectRatio}
        onChangeAspectRatio={setExportAspectRatio}
        captionStyle={captionStyle}
        onChangeCaptionStyle={setCaptionStyle}
        creatorHandle={creatorHandle}
        onChangeCreatorHandle={setCreatorHandle}
        voiceNarration={voiceNarration}
        onToggleVoiceNarration={() => setVoiceNarration((v) => !v)}
        narrationLanguage={narrationLanguage}
        onChangeNarrationLanguage={handleChangeNarrationLanguage}
        musicTrack={musicTrack}
        onChangeMusicTrack={(track) => {
          setMusicTrack(track);
          if (isPreviewingMusic) {
            if (track === 'none') {
              musicRef.current?.stop();
              setIsPreviewingMusic(false);
            } else {
              musicRef.current?.play(track);
            }
          }
        }}
        musicVolume={musicVolume}
        onChangeMusicVolume={setMusicVolume}
        isPreviewingMusic={isPreviewingMusic}
        onTogglePreviewMusic={() => {
          if (isPreviewingMusic) {
            musicRef.current?.stop();
            setIsPreviewingMusic(false);
          } else if (musicTrack !== 'none') {
            musicRef.current?.play(musicTrack);
            setIsPreviewingMusic(true);
          }
        }}
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        recordedVideo={recordedVideo}
        errorMessage={recorderError}
        onStartRecording={handleStartRecording}
        onStopRecording={handleStopRecording}
        onClearRecording={() => {
          if (recordedVideo) {
            URL.revokeObjectURL(recordedVideo.url);
          }
          setRecordedVideo(null);
          setRecorderError(null);
        }}
        onClose={() => {
          if (isPreviewingMusic && !isRecording) {
            musicRef.current?.stop();
            setIsPreviewingMusic(false);
          }
          setVideoStudioOpen(false);
        }}
      />
    </div>
  );
}

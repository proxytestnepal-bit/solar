export type BodyCategory = 'star' | 'planet' | 'dwarf' | 'moon' | 'satellite';

export type TextureStyle =
  | 'sun'
  | 'red-dwarf'
  | 'orange-dwarf'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'moon'
  | 'io'
  | 'europa'
  | 'titan'
  | 'ice-moon'
  | 'rocky-exo'
  | 'ocean-exo'
  | 'lava-exo';

export type SpacecraftModelType =
  | 'iss'
  | 'jwst'
  | 'voyager'
  | 'cassini'
  | 'lightsail'
  | 'observatory';

export interface CompositionLayer {
  element: string;
  percentage: number;
  color: string;
}

export interface RingConfig {
  innerRadiusRatio: number;
  outerRadiusRatio: number;
  primaryColor: string;
  secondaryColor: string;
  opacity: number;
  tiltDeg?: number;
}

export interface CelestialBody {
  id: string;
  systemId: string;
  parentId?: string; // For moons & satellites orbiting a planet or star
  name: string;
  designation: string;
  category: BodyCategory;
  subtitle: string;
  // Visual 3D geometry & orbital simulation parameters (scene units)
  radius: number;
  orbitRadius: number;
  orbitSpeed: number; // radians per simulation second
  orbitEccentricity: number;
  orbitInclinationDeg: number;
  orbitLongitudeAscendingNodeDeg?: number; // Ω: 3D orientation of ascending node
  orbitArgumentOfPeriapsisDeg?: number; // ω: 3D orientation of perihelion/perigee
  initialPhaseRad: number;
  rotationSpeed: number; // negative = retrograde
  axialTiltDeg: number;
  textureStyle?: TextureStyle;
  spacecraftType?: SpacecraftModelType;
  accentColor: string;
  atmosphereColor?: string;
  hasClouds?: boolean;
  rings?: RingConfig;
  // Educational Fact Sheet data
  overview: string;
  highlights: string[];
  telemetry: {
    diameterKm: string;
    mass: string;
    distanceFromPrimary: string;
    periapsis?: string;
    apoapsis?: string;
    eccentricity?: string;
    orbitalInclination?: string;
    orbitalPeriod: string;
    rotationPeriod: string;
    surfaceGravity: string;
    meanTemperature: string;
    axialTilt: string;
    knownMoons: string;
  };
  composition: CompositionLayer[];
  missionIds: string[];
}

export interface StarSystem {
  id: string;
  name: string;
  constellation: string;
  distanceFromEarth: string;
  spectralClass: string;
  age: string;
  description: string;
  primaryStarId: string;
  starLightColor: string;
  nebulaTint: string;
  hasAsteroidBelt?: boolean;
  hasKuiperBelt?: boolean;
  overviewCamera: {
    position: [number, number, number];
    target: [number, number, number];
  };
  bodies: CelestialBody[];
}

export type CameraPace = 'slow' | 'cinematic' | 'quick';

export type VisualEffectMode =
  | 'normal'
  | 'goldilocks'
  | 'boiling'
  | 'frozen'
  | 'cutaway'
  | 'magnetosphere'
  | 'stripping'
  | 'axial'
  | 'deflection'
  | 'galaxy'
  | 'motion-graphics'
  | 'heat-escape'
  | 'greenhouse-trap'
  | 'cloud-mirror'
  | 'retrograde-spin'
  | 'venus-volcanic'
  | 'pressure-crusher'
  | 'mars-rust-dust'
  | 'mars-olympus-valles'
  | 'mars-solar-strip'
  | 'mars-ice-water'
  | 'solar-helical';

export type HelicalCameraPreset =
  | 'watch-launch'
  | 'bowshock-lead'
  | 'earth-moon-track'
  | 'saturn-jupiter-flyby'
  | 'vortex-tunnel'
  | 'galactic-pullback';

export type CaptionStyle = 'motion-graphics' | 'viral' | 'documentary' | 'none';

export type SceneDetailMode = 'relevant' | 'focus' | 'all';

export type BodyRenderDetail = 'full' | 'basic' | 'hidden';

export type DetailOverrideMap = Record<string, 'full' | 'basic'>;

export type TranscriptionLanguage = 'en-US' | 'en-GB' | 'hi-IN' | 'ne-NP';

export type NarrationLanguage = 'en-US' | 'ne-NP';

export interface ChapterShotNarrationTranslation {
  spokenScript: string;
  syncCuePhrase?: string;
  calloutCuePhrases?: string[];
  gkItemCuePhrases?: string[];
}

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface GkFactItem {
  label: string;
  value: string;
  detail: string;
  cuePhrase?: string;
  revealAtSec?: number;
}

export interface GkSummaryCardConfig {
  badge: string;
  title: string;
  subtitle: string;
  items: GkFactItem[];
}

export interface ChapterShot {
  id: string;
  systemId: string;
  targetBodyId: string | null; // null = wide system overview
  title: string;
  subtitle: string;
  narrative: string;
  spokenScript?: string; // Short punchy script for word-by-word viral captions
  keyFact: string;
  durationSec: number;
  pace: CameraPace;
  orbitDriftRadPerSec: number; // horizontal camera sweep speed while focused
  elevationOffsetRatio: number; // camera vertical ratio relative to body radius
  distanceMultiplier: number; // distance relative to body radius (or absolute if overview)
  /** Optional azimuth offset (radians) relative to the Sun-to-planet line for side-on lighting/rays */
  sunRelativeAzimuthRad?: number;
  timeScale: number; // simulation orbital speed multiplier during shot
  visualEffect?: VisualEffectMode;
  /** Optional bespoke moving-Sun tracking camera choreography preset for solar-helical shots */
  helicalCameraPreset?: HelicalCameraPreset;
  /** Optional spoken cue phrase used to lock this shot's exact start time to word-level TTS timestamps */
  syncCuePhrase?: string;
  /** Optional high-yield GK & competitive exam summary card shown cleanly over the 3D scene & baked into video exports */
  gkSummaryCard?: GkSummaryCardConfig;
  /** Marks a closing outro shot displaying "Thank You for Watching" */
  isOutro?: boolean;
  /** Optional localized narration scripts & word-alignment cues while preserving identical 3D visuals */
  translations?: Partial<Record<NarrationLanguage, ChapterShotNarrationTranslation>>;
  calloutBodies?: {
    bodyId: string;
    label: string;
    subLabel?: string;
    side?: 'right' | 'left';
    /** Optional global chapter timestamp (seconds) when this callout pops in */
    revealAtSec?: number;
    /** Optional global chapter timestamp (seconds) when this callout hides cleanly */
    hideAtSec?: number;
    /** Optional spoken cue phrase used to set exact revealAtSec from word-level TTS timestamps */
    cuePhrase?: string;
  }[];
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  systemId: string;
  category: string;
  estimatedSeconds: number;
  summary: string;
  learningObjectives: string[];
  defaultMusicTrack?: MusicTrackId;
  defaultCaptionStyle?: CaptionStyle;
  /** Languages with authored narration tracks for this chapter (defaults to English only) */
  supportedLanguages?: NarrationLanguage[];
  /** Currently active narration language when localized for playback/recording */
  activeLanguage?: NarrationLanguage;
  /** Bodies that must stay rendered in full high-detail 3D throughout this chapter regardless of smart detail mode */
  alwaysDetailedBodyIds?: string[];
  wordTimestamps?: WordTimestamp[];
  shots: ChapterShot[];
}

export interface HistoricalMission {
  id: string;
  name: string;
  agency: string;
  launchYear: number;
  status: 'Active' | 'Completed' | 'Interstellar';
  targetBodyId: string;
  targetSystemId: string;
  targetLabel: string;
  summary: string;
  keyDiscoveries: string[];
  milestones: { year: string; event: string }[];
}

export interface UserProgress {
  completedChapterIds: string[];
  exploredBodyIds: string[];
  studiedMissionIds: string[];
  lastVisitedSystemId: string;
  lastVisitedBodyId: string | null;
}

export type MusicTrackId =
  | 'none'
  | 'gemini-tts'
  | 'saved-solar-moons'
  | 'custom-audio'
  | 'deep-space'
  | 'orbital-pulse'
  | 'celestial-piano'
  | 'interstellar-horizon';

export type ExportAspectRatio = '16:9' | '9:16' | '4:5' | '1:1';

export type SearchFilterType =
  | 'all'
  | 'system'
  | 'planet'
  | 'moon'
  | 'satellite'
  | 'chapter'
  | 'mission';

export interface SearchResultItem {
  id: string;
  type: Exclude<SearchFilterType, 'all'>;
  title: string;
  subtitle: string;
  systemId: string;
  systemName: string;
  bodyId?: string;
  chapterId?: string;
  missionId?: string;
  accentColor: string;
}

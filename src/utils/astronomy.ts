import { CHAPTERS } from '../data/chapters';
import { HISTORICAL_MISSIONS } from '../data/missions';
import { STAR_SYSTEMS } from '../data/starSystems';
import {
  BodyRenderDetail,
  CameraPace,
  CelestialBody,
  Chapter,
  DetailOverrideMap,
  NarrationLanguage,
  SceneDetailMode,
  SearchFilterType,
  SearchResultItem,
  UserProgress,
  WordTimestamp,
} from '../types/astronomy';

export const PROGRESS_STORAGE_KEY = 'helios_observatory_progress_v1';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

/**
 * Computes a body's true 3D Keplerian elliptical orbital position using standard J2000 elements:
 * - semiMajorAxis (a)
 * - eccentricity (e)
 * - inclinationDeg (i): tilt relative to the ecliptic plane
 * - meanAnomalyRad (M): linearly advancing angle obeying Kepler's 2nd Law (faster at perihelion)
 * - longitudeAscendingNodeDeg (Ω): rotation of orbital node line in the ecliptic plane
 * - argumentOfPeriapsisDeg (ω): rotation of perihelion within the inclined orbital plane
 */
export function computeOrbitalPosition(
  semiMajorAxis: number,
  eccentricity: number,
  inclinationDeg: number,
  meanAnomalyRad: number,
  longitudeAscendingNodeDeg = 0,
  argumentOfPeriapsisDeg = 0,
): Vec3Tuple {
  if (semiMajorAxis <= 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const e = Math.min(Math.max(eccentricity, 0), 0.85);

  // 4-iteration Newton-Raphson solver for Kepler's Equation: E - e*sin(E) = M
  // Ensures accurate variable velocity (Kepler's Second Law) even for Mercury (0.206) & Pluto (0.249)
  let E = meanAnomalyRad + e * Math.sin(meanAnomalyRad);
  for (let iter = 0; iter < 4; iter++) {
    const f = E - e * Math.sin(E) - meanAnomalyRad;
    const fPrime = 1 - e * Math.cos(E);
    E -= f / fPrime;
  }

  // Position in perifocal orbital plane (focus at origin, periapsis at +xOrb when ω=0)
  const xOrb = semiMajorAxis * (Math.cos(E) - e);
  const zOrb = semiMajorAxis * Math.sqrt(1 - e * e) * Math.sin(E);

  // 1. Rotate within orbital plane by argument of periapsis (ω)
  const omega = (argumentOfPeriapsisDeg * Math.PI) / 180;
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const x1 = xOrb * cosW - zOrb * sinW;
  const z1 = xOrb * sinW + zOrb * cosW;

  // 2. Tilt out of ecliptic plane by orbital inclination (i)
  const incRad = (inclinationDeg * Math.PI) / 180;
  const y2 = z1 * Math.sin(incRad);
  const z2 = z1 * Math.cos(incRad);

  // 3. Rotate line of nodes in ecliptic plane by longitude of ascending node (Ω)
  const bigOmega = (longitudeAscendingNodeDeg * Math.PI) / 180;
  const cosO = Math.cos(bigOmega);
  const sinO = Math.sin(bigOmega);
  const x = x1 * cosO - z2 * sinO;
  const z = x1 * sinO + z2 * cosO;

  return { x, y: y2, z };
}

/**
 * Returns the exact 3D Periapsis (closest point, M=0) and Apoapsis (farthest point, M=π)
 * positions in local primary-centered coordinates for any elliptical orbit.
 */
export function computeApsidesPositions(
  semiMajorAxis: number,
  eccentricity: number,
  inclinationDeg: number,
  longitudeAscendingNodeDeg = 0,
  argumentOfPeriapsisDeg = 0,
): { periapsis: Vec3Tuple; apoapsis: Vec3Tuple } {
  return {
    periapsis: computeOrbitalPosition(
      semiMajorAxis,
      eccentricity,
      inclinationDeg,
      0,
      longitudeAscendingNodeDeg,
      argumentOfPeriapsisDeg,
    ),
    apoapsis: computeOrbitalPosition(
      semiMajorAxis,
      eccentricity,
      inclinationDeg,
      Math.PI,
      longitudeAscendingNodeDeg,
      argumentOfPeriapsisDeg,
    ),
  };
}

/**
 * Computes the local Y-axis spin increment for a mesh inside a parent `tiltGroup`
 * tilted by `axialTiltDeg` around Z.
 *
 * `rotationSpeed` uses the ecliptic-north sign convention:
 *   - positive = prograde (counter-clockwise when viewed from ecliptic north +Y)
 *   - negative = retrograde (clockwise when viewed from ecliptic north +Y, e.g. Venus)
 *
 * When a body's IAU axial tilt exceeds 90° (Venus 177.36°, Uranus 97.77°, Pluto 122.53°),
 * its local +Y axis already points into the southern hemisphere (`cos(tilt) < 0`).
 * Multiplying by `hemisphereSign` avoids double-negation so retrograde planets genuinely
 * spin backwards in world space rather than cancelling out into prograde spin.
 */
export function computeLocalSpinDelta(
  rotationSpeed: number,
  axialTiltDeg: number,
  dt: number,
): number {
  const cosTilt = Math.cos((axialTiltDeg * Math.PI) / 180);
  const hemisphereSign = cosTilt < 0 ? -1 : 1;
  return dt * rotationSpeed * hemisphereSign;
}

/**
 * Computes a moon or satellite position relative to its parent body's world position.
 */
export function computeSubOrbitPosition(
  parentPos: Vec3Tuple,
  orbitRadius: number,
  eccentricity: number,
  inclinationDeg: number,
  angleRad: number,
  longitudeAscendingNodeDeg = 0,
  argumentOfPeriapsisDeg = 0,
): Vec3Tuple {
  const local = computeOrbitalPosition(
    orbitRadius,
    eccentricity,
    inclinationDeg,
    angleRad,
    longitudeAscendingNodeDeg,
    argumentOfPeriapsisDeg,
  );
  return {
    x: parentPos.x + local.x,
    y: parentPos.y + local.y,
    z: parentPos.z + local.z,
  };
}

/**
 * Maps cinematic camera pace settings to frame-rate-independent exponential damping lambda.
 * Higher lambda = snappier, faster camera arrival; lower = slow majestic glide.
 */
export function getCameraDampingLambda(pace: CameraPace): number {
  switch (pace) {
    case 'quick':
      return 6.8;
    case 'cinematic':
      return 2.6;
    case 'slow':
      return 1.05;
  }
}

/**
 * Computes transient FOV widening during quick camera transitions for dynamic speed feel.
 */
export function getCameraFovTarget(pace: CameraPace, isTransitioning: boolean): number {
  if (!isTransitioning) return 45;
  if (pace === 'quick') return 54;
  if (pace === 'cinematic') return 47;
  return 44;
}

/**
 * Builds and filters the unified search index across star systems, planets, moons,
 * satellites, guided chapters, and historical missions.
 */
export function searchUniverse(
  query: string,
  filter: SearchFilterType = 'all',
): SearchResultItem[] {
  const q = query.trim().toLowerCase();
  const items: SearchResultItem[] = [];

  for (const sys of STAR_SYSTEMS) {
    if (filter === 'all' || filter === 'system') {
      items.push({
        id: `sys:${sys.id}`,
        type: 'system',
        title: sys.name,
        subtitle: `${sys.spectralClass} · ${sys.distanceFromEarth}`,
        systemId: sys.id,
        systemName: sys.name,
        accentColor: sys.starLightColor,
      });
    }

    for (const body of sys.bodies) {
      const mappedType: Exclude<SearchFilterType, 'all'> =
        body.category === 'moon'
          ? 'moon'
          : body.category === 'satellite'
            ? 'satellite'
            : 'planet';

      if (filter === 'all' || filter === mappedType) {
        items.push({
          id: `body:${body.id}`,
          type: mappedType,
          title: body.name,
          subtitle: `${body.subtitle} · ${body.designation}`,
          systemId: sys.id,
          systemName: sys.name,
          bodyId: body.id,
          accentColor: body.accentColor,
        });
      }
    }
  }

  if (filter === 'all' || filter === 'chapter') {
    for (const ch of CHAPTERS) {
      const sys = STAR_SYSTEMS.find((s) => s.id === ch.systemId);
      items.push({
        id: `chapter:${ch.id}`,
        type: 'chapter',
        title: `Chapter ${ch.number}: ${ch.title}`,
        subtitle: `${ch.category} · ${ch.shots.length} cinematic shots`,
        systemId: ch.systemId,
        systemName: sys?.name ?? 'Sol System',
        chapterId: ch.id,
        accentColor: '#e5a93b',
      });
    }
  }

  if (filter === 'all' || filter === 'mission') {
    for (const m of HISTORICAL_MISSIONS) {
      const sys = STAR_SYSTEMS.find((s) => s.id === m.targetSystemId);
      items.push({
        id: `mission:${m.id}`,
        type: 'mission',
        title: `${m.name} (${m.launchYear})`,
        subtitle: `${m.agency} · ${m.targetLabel}`,
        systemId: m.targetSystemId,
        systemName: sys?.name ?? 'Sol System',
        bodyId: m.targetBodyId,
        missionId: m.id,
        accentColor: '#38bdf8',
      });
    }
  }

  if (!q) {
    return items;
  }

  return items
    .map((item) => {
      const titleLower = item.title.toLowerCase();
      const subtitleLower = item.subtitle.toLowerCase();
      const sysLower = item.systemName.toLowerCase();
      let score = 0;
      if (titleLower === q) score = 100;
      else if (titleLower.startsWith(q)) score = 80;
      else if (titleLower.includes(q)) score = 60;
      else if (subtitleLower.includes(q)) score = 40;
      else if (sysLower.includes(q)) score = 25;
      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

export function createDefaultProgress(): UserProgress {
  return {
    completedChapterIds: [],
    exploredBodyIds: ['sun'],
    studiedMissionIds: [],
    lastVisitedSystemId: 'sol',
    lastVisitedBodyId: null,
  };
}

export function loadProgress(): UserProgress {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultProgress();
  }
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<UserProgress>;
    return {
      completedChapterIds: Array.isArray(parsed.completedChapterIds)
        ? parsed.completedChapterIds
        : [],
      exploredBodyIds: Array.isArray(parsed.exploredBodyIds)
        ? parsed.exploredBodyIds
        : ['sun'],
      studiedMissionIds: Array.isArray(parsed.studiedMissionIds)
        ? parsed.studiedMissionIds
        : [],
      lastVisitedSystemId:
        typeof parsed.lastVisitedSystemId === 'string'
          ? parsed.lastVisitedSystemId
          : 'sol',
      lastVisitedBodyId:
        typeof parsed.lastVisitedBodyId === 'string'
          ? parsed.lastVisitedBodyId
          : null,
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(progress: UserProgress): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function markIdUnique(list: string[], id: string): string[] {
  return list.includes(id) ? list : [...list, id];
}

export interface ProgressStats {
  totalBodies: number;
  exploredBodies: number;
  totalChapters: number;
  completedChapters: number;
  totalMissions: number;
  studiedMissions: number;
  overallPercent: number;
}

export function calculateProgressStats(progress: UserProgress): ProgressStats {
  const allBodyIds = new Set(STAR_SYSTEMS.flatMap((s) => s.bodies.map((b) => b.id)));
  const allChapterIds = new Set(CHAPTERS.map((c) => c.id));
  const allMissionIds = new Set(HISTORICAL_MISSIONS.map((m) => m.id));

  const exploredBodies = progress.exploredBodyIds.filter((id) => allBodyIds.has(id)).length;
  const completedChapters = progress.completedChapterIds.filter((id) =>
    allChapterIds.has(id),
  ).length;
  const studiedMissions = progress.studiedMissionIds.filter((id) =>
    allMissionIds.has(id),
  ).length;

  const totalItems = allBodyIds.size + allChapterIds.size + allMissionIds.size;
  const completedItems = exploredBodies + completedChapters + studiedMissions;
  const overallPercent =
    totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  return {
    totalBodies: allBodyIds.size,
    exploredBodies,
    totalChapters: allChapterIds.size,
    completedChapters,
    totalMissions: allMissionIds.size,
    studiedMissions,
    overallPercent,
  };
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatSimulationEpoch(simDays: number): string {
  const baseMs = Date.UTC(2026, 0, 1);
  const current = new Date(baseMs + simDays * 86_400_000);
  const y = current.getUTCFullYear();
  const m = current.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const d = current.getUTCDate().toString().padStart(2, '0');
  return `${m} ${d}, ${y}`;
}

export interface ViralCaptionChunk {
  words: string[];
  activeWordIndex: number;
}

/**
 * Splits a spoken narration script into punchy 3-word viral Reels/Shorts caption
 * phrases and computes which word is highlighted based on normalized shot progress (0..1).
 */
export function getViralCaptionChunk(
  script: string,
  progress01: number,
  wordsPerChunk = 3,
): ViralCaptionChunk {
  const cleanWords = script
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (cleanWords.length === 0) {
    return { words: [], activeWordIndex: 0 };
  }

  const clamped = Math.max(0, Math.min(0.9999, progress01));
  const globalWordIdx = Math.floor(clamped * cleanWords.length);
  const chunkStart = Math.floor(globalWordIdx / wordsPerChunk) * wordsPerChunk;
  const words = cleanWords.slice(chunkStart, chunkStart + wordsPerChunk);
  const activeWordIndex = Math.max(0, Math.min(words.length - 1, globalWordIdx - chunkStart));

  return { words, activeWordIndex };
}

/**
 * Resolves the rendering detail level ('full' | 'basic' | 'hidden') for every body
 * in a star system based on the active Smart Detail Mode, currently focused body,
 * user's one-by-one overrides, and secondary-body visibility toggle.
 *
 * - 'relevant' (Smart Default): When focused on a planet (e.g. Earth), renders that planet,
 *   the primary star, and its direct moons/satellites in full detail, while collapsing all
 *   other planets into lightweight basic markers on their orbital paths and hiding unrelated moons.
 *   In system overview (no focused body), primary planets render in full detail while moons/satellites
 *   remain lightweight basic markers until their parent is focused or manually enabled.
 * - 'focus': Maximum performance—only the focused body + primary star render in full detail.
 * - 'all': Renders every body in the system in full high-detail simultaneously.
 * - Per-body overrides ('full' | 'basic') always take priority so users can toggle worlds one-by-one.
 */
export function resolveBodyDetailLevels(
  bodies: CelestialBody[],
  primaryStarId: string,
  focusedBodyId: string | null,
  mode: SceneDetailMode,
  overrides: DetailOverrideMap = {},
  showMoonsAndSatellites = true,
): Record<string, BodyRenderDetail> {
  const result: Record<string, BodyRenderDetail> = {};
  const focusedBody = focusedBodyId ? bodies.find((b) => b.id === focusedBodyId) : undefined;

  const relevantIds = new Set<string>([primaryStarId]);
  if (focusedBody) {
    relevantIds.add(focusedBody.id);
    const isSecondary =
      focusedBody.category === 'moon' || focusedBody.category === 'satellite';
    let anchorPrimaryPlanet: CelestialBody | undefined;

    if (isSecondary && focusedBody.parentId && focusedBody.parentId !== primaryStarId) {
      relevantIds.add(focusedBody.parentId);
      anchorPrimaryPlanet = bodies.find((b) => b.id === focusedBody.parentId);
      for (const b of bodies) {
        if (b.parentId === focusedBody.parentId) {
          relevantIds.add(b.id);
        }
      }
    } else {
      if (
        focusedBody.parentId === primaryStarId &&
        (focusedBody.category === 'planet' || focusedBody.category === 'dwarf')
      ) {
        anchorPrimaryPlanet = focusedBody;
      }
      for (const b of bodies) {
        if (b.parentId === focusedBody.id) {
          relevantIds.add(b.id);
        }
      }
    }

    // Always render immediate orbital neighbors (inner & outer planets) in full 3D detail
    // whenever any planet (or one of its moons/satellites) is being discussed or focused.
    const orderedPrimaryWorlds = bodies
      .filter(
        (b) =>
          b.parentId === primaryStarId &&
          (b.category === 'planet' || b.category === 'dwarf'),
      )
      .sort((a, b) => a.orbitRadius - b.orbitRadius);

    if (anchorPrimaryPlanet) {
      const idx = orderedPrimaryWorlds.findIndex((b) => b.id === anchorPrimaryPlanet!.id);
      if (idx > 0) {
        relevantIds.add(orderedPrimaryWorlds[idx - 1].id);
      }
      if (idx >= 0 && idx < orderedPrimaryWorlds.length - 1) {
        relevantIds.add(orderedPrimaryWorlds[idx + 1].id);
      }
    } else if (focusedBody.id === primaryStarId && orderedPrimaryWorlds.length > 0) {
      relevantIds.add(orderedPrimaryWorlds[0].id);
    }
  }

  for (const body of bodies) {
    const isSecondary = body.category === 'moon' || body.category === 'satellite';
    const manual = overrides[body.id];

    if (manual === 'full') {
      result[body.id] = 'full';
      continue;
    }
    if (manual === 'basic') {
      if (isSecondary && !showMoonsAndSatellites && body.id !== focusedBodyId) {
        result[body.id] = 'hidden';
      } else {
        result[body.id] = 'basic';
      }
      continue;
    }

    if (mode === 'all') {
      if (isSecondary && !showMoonsAndSatellites && body.id !== focusedBodyId) {
        result[body.id] = 'hidden';
      } else {
        result[body.id] = 'full';
      }
      continue;
    }

    if (mode === 'focus') {
      if (body.id === focusedBodyId || body.id === primaryStarId) {
        result[body.id] = 'full';
      } else if (isSecondary) {
        result[body.id] = 'hidden';
      } else {
        result[body.id] = 'basic';
      }
      continue;
    }

    // Default: 'relevant' (Smart Adaptive Detail)
    if (focusedBody) {
      if (relevantIds.has(body.id)) {
        if (isSecondary && !showMoonsAndSatellites && body.id !== focusedBodyId) {
          result[body.id] = 'hidden';
        } else {
          result[body.id] = 'full';
        }
      } else if (isSecondary) {
        result[body.id] = 'hidden';
      } else {
        result[body.id] = 'basic';
      }
    } else {
      // System overview: show primary worlds in full detail, keep moons/satellites lightweight
      if (!isSecondary) {
        result[body.id] = 'full';
      } else {
        result[body.id] = showMoonsAndSatellites ? 'basic' : 'hidden';
      }
    }
  }

  return result;
}

/**
 * Resolves the exact 3-word caption chunk & active word index at a given chapter timestamp
 * using real word-level timestamps. Returns an empty chunk during silent instrumental gaps.
 */
export function getWordChunkAtTime(
  wordTimestamps: WordTimestamp[],
  timeSec: number,
  chunkSize = 3,
): { words: string[]; activeWordIndex: number } {
  if (!wordTimestamps.length) {
    return { words: [], activeWordIndex: -1 };
  }

  // First prefer an exact in-range word match (if adjacent words share a boundary, the newer word wins)
  let activeGlobalIdx = -1;
  for (let i = 0; i < wordTimestamps.length; i++) {
    const w = wordTimestamps[i];
    if (timeSec >= w.start && timeSec <= w.end) {
      activeGlobalIdx = i;
    }
  }

  // Fallback to slight pre-roll or short trailing hold between contiguous words
  if (activeGlobalIdx === -1) {
    for (let i = 0; i < wordTimestamps.length; i++) {
      const w = wordTimestamps[i];
      if (timeSec >= w.start - 0.05 && timeSec < w.start) {
        activeGlobalIdx = i;
        break;
      }
      if (timeSec > w.end) {
        const next = wordTimestamps[i + 1];
        const gapToNext = next ? next.start - w.end : 99;
        if (timeSec - w.end <= 0.4 && gapToNext <= 0.75) {
          activeGlobalIdx = i;
        }
      }
    }
  }

  if (activeGlobalIdx === -1) {
    return { words: [], activeWordIndex: -1 };
  }

  // Group phrases naturally without crossing long pauses (> 0.75s)
  const chunkStart = Math.floor(activeGlobalIdx / chunkSize) * chunkSize;
  const words: string[] = [];
  let localActive = 0;

  for (let i = chunkStart; i < Math.min(wordTimestamps.length, chunkStart + chunkSize); i++) {
    if (i > chunkStart && wordTimestamps[i].start - wordTimestamps[i - 1].end > 0.75) {
      if (i <= activeGlobalIdx) {
        // Start a fresh phrase at the pause boundary
        words.length = 0;
      } else {
        break;
      }
    }
    if (i === activeGlobalIdx) {
      localActive = words.length;
    }
    words.push(wordTimestamps[i].word);
  }

  return { words, activeWordIndex: localActive };
}

/**
 * Returns a localized view of a chapter for the requested narration language
 * while keeping all 3D visuals, camera motion, callout labels, and GK exam card
 * details 100% identical to the base chapter.
 */
export function applyChapterNarrationLanguage(
  chapter: Chapter,
  language: NarrationLanguage,
): Chapter {
  if (language === 'en-US') {
    return {
      ...chapter,
      activeLanguage: 'en-US',
    };
  }

  const hasTranslation = chapter.shots.some((s) => Boolean(s.translations?.[language]));
  if (!hasTranslation) {
    return {
      ...chapter,
      activeLanguage: 'en-US',
    };
  }

  return {
    ...chapter,
    activeLanguage: language,
    shots: chapter.shots.map((shot) => {
      const tr = shot.translations?.[language];
      if (!tr) return shot;

      const localizedCallouts = shot.calloutBodies?.map((callout, idx) => ({
        ...callout,
        cuePhrase: tr.calloutCuePhrases?.[idx] ?? callout.cuePhrase,
      }));

      const localizedGkCard = shot.gkSummaryCard
        ? {
            ...shot.gkSummaryCard,
            items: shot.gkSummaryCard.items.map((item, idx) => ({
              ...item,
              cuePhrase: tr.gkItemCuePhrases?.[idx] ?? item.cuePhrase,
            })),
          }
        : undefined;

      return {
        ...shot,
        spokenScript: tr.spokenScript,
        syncCuePhrase: tr.syncCuePhrase ?? shot.syncCuePhrase,
        ...(localizedCallouts ? { calloutBodies: localizedCallouts } : {}),
        ...(localizedGkCard ? { gkSummaryCard: localizedGkCard } : {}),
      };
    }),
  };
}

/**
 * Returns true when the URL explicitly requests full/real non-preview mode
 * (e.g. `?mode=real`, `?mode=full`, `?real=1`, `?full=1`, `?preview=0`,
 * `/real`, `/full`, `/real/mars`, `#real`).
 * In real/full mode, the 3D solar system auto-starts immediately with ALL
 * planets, moons, rings, atmospheres, and celestial bodies rendered at full detail.
 */
export function resolveFullRealModeFromUrl(
  pathname: string,
  search: string,
  hash: string,
): boolean {
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const mode = (params.get('mode') || '').trim().toLowerCase();
      if (mode === 'real' || mode === 'full' || mode === 'all' || mode === 'production') {
        return true;
      }
      const realFlag = (params.get('real') || '').trim().toLowerCase();
      if (realFlag === '1' || realFlag === 'true' || realFlag === 'yes') {
        return true;
      }
      const fullFlag = (params.get('full') || '').trim().toLowerCase();
      if (fullFlag === '1' || fullFlag === 'true' || fullFlag === 'yes') {
        return true;
      }
      const previewFlag = (params.get('preview') || '').trim().toLowerCase();
      if (previewFlag === '0' || previewFlag === 'false' || previewFlag === 'off') {
        return true;
      }
      const detailFlag = (params.get('detail') || '').trim().toLowerCase();
      if (detailFlag === 'all' || detailFlag === 'full') {
        return true;
      }
    } catch {
      // Ignore malformed search query
    }
  }

  const candidates = [
    hash.replace(/^#\/?/, '').trim().toLowerCase(),
    pathname.replace(/^\/+|\/+$/g, '').trim().toLowerCase(),
  ];

  for (const seg of candidates) {
    if (!seg) continue;
    const parts = seg.split('/').filter(Boolean);
    if (parts.some((p) => p === 'real' || p === 'full')) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves narration language from URL query/path/hash (e.g. `?lang=ne`,
 * `?lang=ne-NP`, `/chapter2/ne`, `/venus/ne`, `/real/mars/ne`, `#chapter2/ne`). Defaults to `'en-US'`.
 */
export function resolveNarrationLanguageFromUrl(
  pathname: string,
  search: string,
  hash: string,
): NarrationLanguage {
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const qLang = (params.get('lang') || params.get('language') || '').trim().toLowerCase();
      if (qLang === 'ne' || qLang === 'ne-np' || qLang === 'nepali' || qLang === 'np') {
        return 'ne-NP';
      }
      if (qLang === 'en' || qLang === 'en-us' || qLang === 'english') {
        return 'en-US';
      }
    } catch {
      // Ignore malformed query string
    }
  }

  const pathAndHash = [
    hash.replace(/^#\/?/, '').trim().toLowerCase(),
    pathname.replace(/^\/+|\/+$/g, '').trim().toLowerCase(),
  ];

  for (const seg of pathAndHash) {
    if (!seg) continue;
    const cleaned = seg
      .split('/')
      .filter((p) => p && p !== 'real' && p !== 'full')
      .join('/');
    if (!cleaned) continue;
    if (/(?:^|\/)(?:ne|ne-np|nepali)$/.test(cleaned) || /-(?:ne|nepali)$/.test(cleaned)) {
      return 'ne-NP';
    }
  }

  return 'en-US';
}

/**
 * Resolves a chapter from URL path, query string, or hash so links like
 * `/chapter2`, `/chapter/2`, `/chapter2/ne`, `/real/mars/ne`, `/chapter-2`, `/chapters/2`,
 * `?chapter=2`, `#chapter2`, or `/venus/ne` auto-start that chapter immediately on page load.
 */
export function resolveChapterFromUrl(
  pathname: string,
  search: string,
  hash: string,
  chapters: Chapter[] = CHAPTERS,
): Chapter | null {
  const candidates: string[] = [];

  if (search) {
    try {
      const params = new URLSearchParams(search);
      const q = params.get('chapter') || params.get('ch');
      if (q) candidates.push(q.trim());
    } catch {
      // Ignore malformed search query
    }
  }

  if (hash) {
    const cleanHash = hash.replace(/^#\/?/, '').trim();
    if (cleanHash) candidates.push(cleanHash);
  }

  if (pathname && pathname !== '/') {
    const cleanPath = pathname.replace(/^\/+|\/+$/g, '').trim();
    if (cleanPath) candidates.push(cleanPath);
  }

  for (const raw of candidates) {
    // Strip optional mode ("real" / "full") and language ("ne" / "en") path segments
    const withoutMode = raw
      .toLowerCase()
      .split('/')
      .filter((p) => p && p !== 'real' && p !== 'full')
      .join('/');
    if (!withoutMode) continue;

    const token = withoutMode
      .replace(/\/(?:ne|ne-np|nepali|en|en-us|english)$/, '')
      .replace(/-(?:ne|nepali)$/, '');

    // 1. Numeric chapter route: "chapter2", "chapter-2", "chapter/2", "chapters/2", "ch2", or plain "2"
    const numMatch = token.match(/^(?:chapters?|ch)?[-_ /]?(\d+)$/);
    if (numMatch) {
      const num = parseInt(numMatch[1], 10);
      const byNum = chapters.find((c) => c.number === num);
      if (byNum) return byNum;
    }

    // 2. Exact chapter id match (e.g. "/ch-venus-hottest-world")
    const byId = chapters.find((c) => c.id.toLowerCase() === token);
    if (byId) return byId;

    // 3. Friendly slug match (e.g. "/venus", "/mars", "/solar-moons", "/earth")
    const slug = token.replace(/^chapters?\/|^ch\//, '');
    if (slug.length >= 3) {
      const bySlug = chapters.find(
        (c) =>
          c.id.toLowerCase().includes(slug) ||
          c.title.toLowerCase().includes(slug),
      );
      if (bySlug) return bySlug;
    }
  }

  return null;
}




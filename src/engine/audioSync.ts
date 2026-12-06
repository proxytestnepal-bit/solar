import {
  Chapter,
  ChapterShot,
  TranscriptionLanguage,
  WordTimestamp,
} from '../types/astronomy';

export const TRANSCRIBE_ENDPOINT = 'https://mukeshpokharel-testing.hf.space/transcribe';
const TARGET_SAMPLE_RATE = 16000;
const CHUNK_DURATION_SEC = 180;
const MAX_UPLOAD_BYTES = 80 * 1024 * 1024; // 80 MB safety cap

interface TranscribeApiResponse {
  ok?: boolean;
  timestamps?: { word?: unknown; start?: unknown; end?: unknown }[];
  heard?: { word?: unknown; start?: unknown; end?: unknown }[];
  error?: string;
}

/**
 * Encodes floating-point mono PCM samples [-1..1] into a standard 16-bit PCM WAV byte buffer.
 */
export function encodePcm16MonoWav(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE,
): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Converts a Uint8Array cleanly to a base64 string without call-stack overflow on large buffers.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Resamples any decoded Web Audio AudioBuffer down to 16 kHz mono Float32Array.
 */
async function resampleBufferTo16kMono(audioBuffer: AudioBuffer): Promise<Float32Array> {
  const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * TARGET_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

function sanitizeWordEntries(
  entries: unknown,
  offsetSec = 0,
): WordTimestamp[] {
  if (!Array.isArray(entries)) return [];
  const out: WordTimestamp[] = [];
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as { word?: unknown; start?: unknown; end?: unknown };
    const word = typeof raw.word === 'string' ? raw.word.trim() : '';
    const start = Number(raw.start);
    const end = Number(raw.end);
    if (!word || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    out.push({
      word,
      start: Math.max(0, Number((start + offsetSec).toFixed(3))),
      end: Math.max(start + offsetSec, Number((end + offsetSec).toFixed(3))),
    });
  }
  return out;
}

/**
 * Validates and parses a user-uploaded word-timestamps JSON file (supports both
 * `{ words: [...] }`, `{ timestamps: [...] }`, and raw `[...]` arrays).
 */
export function parseWordTimestampsJson(rawText: string): {
  durationSec: number;
  words: WordTimestamp[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON format. Please upload a valid word-timestamps JSON file.');
  }

  let candidateList: unknown = [];
  let explicitDuration = 0;

  if (Array.isArray(parsed)) {
    candidateList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as {
      words?: unknown;
      timestamps?: unknown;
      heard?: unknown;
      duration?: unknown;
      durationSec?: unknown;
    };
    explicitDuration = Number(obj.duration ?? obj.durationSec) || 0;
    if (Array.isArray(obj.words) && obj.words.length > 0) {
      candidateList = obj.words;
    } else if (Array.isArray(obj.timestamps) && obj.timestamps.length > 0) {
      candidateList = obj.timestamps;
    } else if (Array.isArray(obj.heard)) {
      candidateList = obj.heard;
    }
  }

  const words = sanitizeWordEntries(candidateList, 0);
  if (words.length === 0) {
    throw new Error('No valid { word, start, end } entries found in JSON.');
  }

  const lastEnd = words[words.length - 1].end;
  const durationSec = Math.max(explicitDuration, lastEnd + 0.8);
  return { durationSec, words };
}

/**
 * Decodes an uploaded audio file in-browser, converts it to 16 kHz mono 16-bit PCM WAV
 * (automatically splitting into 180-second chunks for audio > 3 minutes), sends each chunk
 * to POST https://mukeshpokharel-testing.hf.space/transcribe, and returns merged word timestamps.
 */
export async function transcribeAudioFile(
  file: File,
  options: {
    language: TranscriptionLanguage;
    expectedScript?: string | null;
    onProgress?: (status: string) => void;
  },
): Promise<{ durationSec: number; words: WordTimestamp[] }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Audio file exceeds the 80 MB browser processing limit.');
  }

  options.onProgress?.('Decoding audio track...');
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable in this browser.');
  }

  const decodeCtx = new AudioCtx();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    await decodeCtx.close().catch(() => {});
    throw new Error('Could not decode audio file. Please upload MP3, WAV, M4A, OGG, or WebM.');
  }
  await decodeCtx.close().catch(() => {});

  const totalDuration = audioBuffer.duration;
  options.onProgress?.('Resampling to 16 kHz mono PCM WAV...');
  const mono16k = await resampleBufferTo16kMono(audioBuffer);

  const samplesPerChunk = CHUNK_DURATION_SEC * TARGET_SAMPLE_RATE;
  const totalChunks = Math.max(1, Math.ceil(mono16k.length / samplesPerChunk));
  const mergedWords: WordTimestamp[] = [];
  const trimmedScript = options.expectedScript?.trim() || null;

  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
    const startSample = chunkIdx * samplesPerChunk;
    const endSample = Math.min(mono16k.length, startSample + samplesPerChunk);
    const chunkOffsetSec = startSample / TARGET_SAMPLE_RATE;
    const chunkDurationSec = (endSample - startSample) / TARGET_SAMPLE_RATE;

    options.onProgress?.(
      totalChunks > 1
        ? `Transcribing chunk ${chunkIdx + 1} of ${totalChunks}...`
        : 'Aligning word timestamps...',
    );

    const wavBytes = encodePcm16MonoWav(
      mono16k.subarray(startSample, endSample),
      TARGET_SAMPLE_RATE,
    );
    const audioBase64 = bytesToBase64(wavBytes);

    const response = await fetch(TRANSCRIBE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        audioBase64,
        mimeType: 'audio/wav',
        language: options.language,
        // Only send expected text when single chunk (multi-chunk splits can't align full script per chunk)
        text: totalChunks === 1 ? trimmedScript : null,
        duration: Number(chunkDurationSec.toFixed(2)),
      }),
    });

    if (!response.ok) {
      throw new Error(`Transcription service returned HTTP ${response.status}.`);
    }

    const data = (await response.json()) as TranscribeApiResponse;
    if (data.ok === false) {
      throw new Error(data.error || 'Transcription service failed to process this audio.');
    }

    const rawList =
      Array.isArray(data.timestamps) && data.timestamps.length > 0
        ? data.timestamps
        : data.heard ?? [];

    mergedWords.push(...sanitizeWordEntries(rawList, chunkOffsetSec));
  }

  return {
    durationSec: Number(totalDuration.toFixed(3)),
    words: mergedWords,
  };
}

/**
 * Matches spoken words from a transcribed audio track to Sol System celestial bodies
 * so any uploaded astronomy narration automatically generates a synced 3D motion-graphics chapter.
 */
interface BodyCueSpec {
  keywords: string[];
  bodyId: string | null;
  title: string;
  subtitle: string;
  keyFact: string;
  distanceMultiplier: number;
  elevationOffsetRatio: number;
  orbitDriftRadPerSec: number;
  callouts: NonNullable<ChapterShot['calloutBodies']>;
}

const BODY_CUE_SPECS: BodyCueSpec[] = [
  {
    keywords: ['mercury'],
    bodyId: 'mercury',
    title: 'Mercury · 0 Moons',
    subtitle: 'Sol I · Innermost Elliptical World',
    keyFact: '0 confirmed moons · Eccentricity e = 0.2056.',
    distanceMultiplier: 5.2,
    elevationOffsetRatio: 0.26,
    orbitDriftRadPerSec: 0.42,
    callouts: [{ bodyId: 'mercury', label: 'Mercury · 0 Moons', subLabel: '0.39 AU · Cratered Core', side: 'right' }],
  },
  {
    keywords: ['venus'],
    bodyId: 'venus',
    title: 'Venus · 0 Moons',
    subtitle: 'Sol II · Sulfuric Acid Cloud Deck',
    keyFact: '0 confirmed moons · Retrograde spin · 464 °C.',
    distanceMultiplier: 5.0,
    elevationOffsetRatio: 0.24,
    orbitDriftRadPerSec: -0.35,
    callouts: [{ bodyId: 'venus', label: 'Venus · 0 Moons', subLabel: '0.72 AU · Sulfuric Clouds', side: 'left' }],
  },
  {
    keywords: ['earth'],
    bodyId: 'earth',
    title: 'Earth · 1 Moon',
    subtitle: 'Sol III · Ocean World & Lunar Companion',
    keyFact: '1 Moon · 1.00 AU Goldilocks orbit.',
    distanceMultiplier: 6.8,
    elevationOffsetRatio: 0.28,
    orbitDriftRadPerSec: 0.28,
    callouts: [
      { bodyId: 'earth', label: 'Earth · 1 Moon', subLabel: '1.00 AU · Habitable Zone', side: 'right' },
      { bodyId: 'moon', label: 'The Moon', side: 'left' },
    ],
  },
  {
    keywords: ['mars'],
    bodyId: 'mars',
    title: 'Mars · 2 Moons',
    subtitle: 'Sol IV · Phobos & Deimos',
    keyFact: '2 confirmed moons · Phobos & Deimos.',
    distanceMultiplier: 7.4,
    elevationOffsetRatio: 0.3,
    orbitDriftRadPerSec: 0.26,
    callouts: [
      { bodyId: 'mars', label: 'Mars · 2 Moons', subLabel: '1.52 AU · Red Planet', side: 'left' },
      { bodyId: 'phobos', label: 'Phobos', side: 'right' },
      { bodyId: 'deimos', label: 'Deimos', side: 'right' },
    ],
  },
  {
    keywords: ['jupiter'],
    bodyId: 'jupiter',
    title: 'Jupiter · 115 Moons',
    subtitle: 'Sol V · Galilean Moon System',
    keyFact: '115 NASA/IAU-recognized moons · Volcanic Io & Ocean Europa.',
    distanceMultiplier: 6.4,
    elevationOffsetRatio: 0.28,
    orbitDriftRadPerSec: 0.28,
    callouts: [
      { bodyId: 'jupiter', label: 'Jupiter · 115 Moons', subLabel: 'NASA/IAU Confirmed · Gas Giant', side: 'left' },
      { bodyId: 'io', label: 'Io', side: 'right' },
      { bodyId: 'europa', label: 'Europa', side: 'right' },
    ],
  },
  {
    keywords: ['saturn'],
    bodyId: 'saturn',
    title: 'Saturn · 293 Moons',
    subtitle: 'Sol VI · Crystalline Ring System & Titan',
    keyFact: '293 confirmed moons · Solar System record.',
    distanceMultiplier: 6.8,
    elevationOffsetRatio: 0.32,
    orbitDriftRadPerSec: -0.26,
    callouts: [
      { bodyId: 'saturn', label: 'Saturn · 293 Moons', subLabel: 'Solar System Record · Ring System', side: 'right' },
      { bodyId: 'titan', label: 'Titan', side: 'left' },
    ],
  },
  {
    keywords: ['uranus'],
    bodyId: 'uranus',
    title: 'Uranus · 29 Moons',
    subtitle: 'Sol VII · 97.77° Sideways Axial Tilt',
    keyFact: '29 confirmed moons · Vertical ring plane.',
    distanceMultiplier: 5.8,
    elevationOffsetRatio: 0.26,
    orbitDriftRadPerSec: 0.32,
    callouts: [{ bodyId: 'uranus', label: 'Uranus · 29 Moons', subLabel: '97.77° Axial Tilt', side: 'right' }],
  },
  {
    keywords: ['neptune'],
    bodyId: 'neptune',
    title: 'Neptune · 16 Moons',
    subtitle: 'Sol VIII · Faint Adams Ring & Triton',
    keyFact: '16 confirmed moons · Retrograde cryovolcanic Triton.',
    distanceMultiplier: 6.2,
    elevationOffsetRatio: 0.28,
    orbitDriftRadPerSec: -0.24,
    callouts: [
      { bodyId: 'neptune', label: 'Neptune · 16 Moons', subLabel: '30.07 AU · Faint Rings', side: 'left' },
      { bodyId: 'triton', label: 'Triton', side: 'right' },
    ],
  },
  {
    keywords: ['pluto'],
    bodyId: 'pluto',
    title: 'Pluto · Kuiper Belt',
    subtitle: 'Dwarf Planet · High Eccentricity e = 0.2488',
    keyFact: '17.16° inclined elliptical orbit in the Kuiper Belt.',
    distanceMultiplier: 5.6,
    elevationOffsetRatio: 0.28,
    orbitDriftRadPerSec: 0.24,
    callouts: [{ bodyId: 'pluto', label: 'Pluto · 5 Moons', subLabel: '39.5 AU · e = 0.2488', side: 'right' }],
  },
];

export function buildAutoSyncedChapterFromWords(
  title: string,
  durationSec: number,
  words: WordTimestamp[],
): Chapter {
  const safeDuration = Math.max(4, durationSec);
  const cues: { startSec: number; spec: BodyCueSpec }[] = [];

  for (const w of words) {
    const clean = w.word.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!clean) continue;
    const match = BODY_CUE_SPECS.find((s) => s.keywords.includes(clean));
    if (match) {
      const prev = cues[cues.length - 1];
      if (!prev || prev.spec.bodyId !== match.bodyId || w.start - prev.startSec > 2.2) {
        cues.push({ startSec: Math.max(0, w.start - 0.2), spec: match });
      }
    }
  }

  const shots: ChapterShot[] = [];
  if (cues.length === 0) {
    shots.push({
      id: 'custom-s1-overview',
      systemId: 'sol',
      targetBodyId: null,
      title: title || 'Custom Audio Showcase',
      subtitle: 'Word-Synced Motion Graphics',
      narrative: words.map((w) => w.word).join(' ') || 'Custom audio showcase.',
      spokenScript: words.map((w) => w.word).join(' '),
      keyFact: `${words.length} synced words · ${safeDuration.toFixed(1)}s`,
      durationSec: safeDuration,
      pace: 'cinematic',
      orbitDriftRadPerSec: 0.2,
      elevationOffsetRatio: 0.44,
      distanceMultiplier: 74,
      timeScale: 1.8,
      visualEffect: 'motion-graphics',
      calloutBodies: [],
    });
  } else {
    // Opening establishing shot if first planet cue starts after 1.2s
    if (cues[0].startSec > 1.2) {
      const openingText = words
        .filter((w) => w.start < cues[0].startSec)
        .map((w) => w.word)
        .join(' ');
      shots.push({
        id: 'custom-s0-opening',
        systemId: 'sol',
        targetBodyId: null,
        title: title || 'The Solar System in Motion',
        subtitle: 'Audio-Synced 3D Motion Graphics',
        narrative: openingText || 'Exploring the Solar System in real-time 3D.',
        spokenScript: openingText,
        keyFact: 'Synced directly to your audio word timestamps.',
        durationSec: Number(cues[0].startSec.toFixed(2)),
        pace: 'cinematic',
        orbitDriftRadPerSec: 0.22,
        elevationOffsetRatio: 0.44,
        distanceMultiplier: 68,
        timeScale: 1.8,
        visualEffect: 'motion-graphics',
        calloutBodies: [],
      });
    }

    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i];
      const segStart = i === 0 && cues[0].startSec <= 1.2 ? 0 : cue.startSec;
      const segEnd = i + 1 < cues.length ? cues[i + 1].startSec : safeDuration;
      const segDur = Math.max(0.8, Number((segEnd - segStart).toFixed(2)));
      const segWords = words
        .filter((w) => w.start >= segStart - 0.1 && w.start < segEnd)
        .map((w) => w.word)
        .join(' ');

      shots.push({
        id: `custom-s${i + 1}-${cue.spec.bodyId ?? 'wide'}`,
        systemId: 'sol',
        targetBodyId: cue.spec.bodyId,
        title: cue.spec.title,
        subtitle: cue.spec.subtitle,
        narrative: segWords || cue.spec.subtitle,
        spokenScript: segWords || cue.spec.title,
        keyFact: cue.spec.keyFact,
        durationSec: segDur,
        pace: segDur < 2.2 ? 'quick' : 'cinematic',
        orbitDriftRadPerSec: cue.spec.orbitDriftRadPerSec,
        elevationOffsetRatio: cue.spec.elevationOffsetRatio,
        distanceMultiplier: cue.spec.distanceMultiplier,
        timeScale: 1.1,
        visualEffect: 'motion-graphics',
        calloutBodies: cue.spec.callouts.map((c, idx) => ({
          ...c,
          revealAtSec: Number((segStart + (idx === 0 ? 0.05 : Math.min(0.7, segDur * 0.35))).toFixed(2)),
        })),
      });
    }
  }

  return {
    id: 'ch-custom-synced-audio',
    number: 0,
    title: title || 'Custom Audio Motion Reel',
    subtitle: `Word-Synced · ${words.length} Timestamps · ${safeDuration.toFixed(1)}s`,
    systemId: 'sol',
    category: 'Custom Audio Sync',
    estimatedSeconds: Math.round(safeDuration),
    summary: `Automatically choreographed from ${words.length} word-level timestamps synced to your uploaded audio track.`,
    learningObjectives: [
      'Camera transitions trigger automatically at the exact spoken timestamps.',
      'Vector callout leader lines and captions stay locked to the master audio clock.',
    ],
    defaultMusicTrack: 'custom-audio',
    defaultCaptionStyle: 'motion-graphics',
    wordTimestamps: words,
    shots,
  };
}

export interface GeminiTtsSynthesisResult {
  audioUrl: string;
  durationSec: number;
  words: WordTimestamp[];
  voiceName: string;
  model: string;
  alignmentSource: 'hf-transcribe' | 'none';
  alignmentWarning?: string;
  cached?: boolean;
}

function normalizeToken(raw: string): string {
  return raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

function tokensFuzzyMatch(wordToken: string, cueToken: string): boolean {
  if (!wordToken || !cueToken) return false;
  if (wordToken === cueToken) return true;
  // Support inflected Nepali/Devanagari postpositions (e.g. "शुक्र" <-> "शुक्रको", "ज्वालामुखी" <-> "ज्वालामुखीका")
  if (cueToken.length >= 3 && wordToken.length >= 3) {
    return wordToken.startsWith(cueToken) || cueToken.startsWith(wordToken);
  }
  return false;
}

/**
 * Finds the earliest matching phrase index in `words` starting at `fromIndex`
 * (supports exact multi-word sequence match with Unicode/Devanagari inflection-aware fallback).
 */
function findPhraseStartIndex(
  words: WordTimestamp[],
  phrase: string,
  fromIndex: number,
  maxIndex = words.length - 1,
): number {
  const tokens = phrase
    .split(/\s+/)
    .map(normalizeToken)
    .filter((t) => t.length > 0);
  if (tokens.length === 0 || fromIndex >= words.length) return -1;

  const limit = Math.min(maxIndex, words.length - 1);
  const normalizedWords = words.map((w) => normalizeToken(w.word));

  // Pass 1: exact consecutive match (allowing up to 2 skipped filler words)
  for (let i = fromIndex; i <= limit; i++) {
    if (normalizedWords[i] !== tokens[0]) continue;
    let wi = i + 1;
    let ti = 1;
    let skips = 0;
    while (ti < tokens.length && wi <= limit && skips <= 2) {
      if (normalizedWords[wi] === tokens[ti]) {
        ti++;
        wi++;
      } else {
        skips++;
        wi++;
      }
    }
    if (ti === tokens.length) return i;
  }

  // Pass 2: prefix/inflection-aware consecutive sequence (handles Nepali postpositions)
  for (let i = fromIndex; i <= limit; i++) {
    if (!tokensFuzzyMatch(normalizedWords[i], tokens[0])) continue;
    let wi = i + 1;
    let ti = 1;
    let skips = 0;
    while (ti < tokens.length && wi <= limit && skips <= 2) {
      if (tokensFuzzyMatch(normalizedWords[wi], tokens[ti])) {
        ti++;
        wi++;
      } else {
        skips++;
        wi++;
      }
    }
    if (ti === tokens.length) return i;
  }

  // Pass 3: fallback to first distinctive keyword (>= 3 chars) in the phrase
  const strongTokens = tokens.filter((t) => t.length >= 3);
  const fallbackToken = strongTokens[0] ?? tokens[0];
  for (let i = fromIndex; i <= limit; i++) {
    if (normalizedWords[i] === fallbackToken) return i;
  }
  for (let i = fromIndex; i <= limit; i++) {
    if (tokensFuzzyMatch(normalizedWords[i], fallbackToken)) return i;
  }

  return -1;
}

/**
 * Re-times an authored chapter's shot durations and every callout's revealAtSec / hideAtSec
 * directly onto exact word-level timestamps so 3D camera cuts, animations, and text callouts
 * fire on the exact millisecond their spoken cues occur.
 */
export function retimeChapterToWordTimestamps(
  chapter: Chapter,
  durationSec: number,
  words: WordTimestamp[],
): Chapter {
  if (!words.length || !chapter.shots.length) {
    return chapter;
  }

  const lastWordEnd = words[words.length - 1].end;
  const totalDuration = Math.max(durationSec, lastWordEnd + 0.6);

  // 1. Locate exact start word index & timestamp for every shot monotonically
  const shotStartIndices: number[] = [0];
  const shotStartTimes: number[] = [0];
  let cursor = 0;

  for (let i = 1; i < chapter.shots.length; i++) {
    const shot = chapter.shots[i];
    const cue =
      shot.syncCuePhrase?.trim() ||
      (shot.spokenScript || shot.narrative)
        .split(/\s+/)
        .slice(0, 4)
        .join(' ');
    const foundIdx = findPhraseStartIndex(words, cue, Math.min(cursor + 1, words.length - 1));
    if (foundIdx >= 0) {
      cursor = foundIdx;
      shotStartIndices.push(foundIdx);
      // Lead camera transition by 0.12s so visual settles as the keyword lands
      const startTime = Math.max(
        shotStartTimes[i - 1] + 0.45,
        Number((words[foundIdx].start - 0.12).toFixed(3)),
      );
      shotStartTimes.push(Math.min(totalDuration - 0.5, startTime));
    } else {
      // Proportional fallback if alignment skipped a phrase
      const prevTime = shotStartTimes[i - 1];
      const remainingShots = chapter.shots.length - i;
      const step = Math.max(0.8, (totalDuration - prevTime) / (remainingShots + 1));
      shotStartIndices.push(cursor);
      shotStartTimes.push(Number((prevTime + step).toFixed(3)));
    }
  }

  // 2. Build re-timed shots and exact per-callout revealAtSec / hideAtSec cues
  const retimedShots: ChapterShot[] = chapter.shots.map((shot, i) => {
    const segStart = shotStartTimes[i];
    const segEnd = i + 1 < chapter.shots.length ? shotStartTimes[i + 1] : totalDuration;
    const segDur = Math.max(0.6, Number((segEnd - segStart).toFixed(3)));

    const startWordIdx = shotStartIndices[i];
    const endWordIdx =
      i + 1 < shotStartIndices.length
        ? Math.max(startWordIdx, shotStartIndices[i + 1] - 1)
        : words.length - 1;

    let calloutCursor = startWordIdx;
    const retimedCallouts = shot.calloutBodies?.map((c, cIdx) => {
      let revealAtSec = Number((segStart + (cIdx === 0 ? 0.18 : 0.65 * cIdx)).toFixed(3));
      if (c.cuePhrase) {
        const matchIdx = findPhraseStartIndex(words, c.cuePhrase, calloutCursor, endWordIdx);
        if (matchIdx >= 0) {
          calloutCursor = matchIdx;
          revealAtSec = Math.max(
            segStart,
            Number((words[matchIdx].start - 0.05).toFixed(3)),
          );
        }
      }
      return {
        ...c,
        revealAtSec,
        hideAtSec: Number(segEnd.toFixed(3)),
      };
    });

    let gkCursor = startWordIdx;
    const retimedGkCard = shot.gkSummaryCard
      ? {
          ...shot.gkSummaryCard,
          items: shot.gkSummaryCard.items.map((item, idx, arr) => {
            const fallbackSec = Number(
              (segStart + (idx / Math.max(1, arr.length)) * Math.max(0.5, segDur - 0.8)).toFixed(3),
            );
            let revealAtSec = fallbackSec;
            if (item.cuePhrase) {
              const matchIdx = findPhraseStartIndex(words, item.cuePhrase, gkCursor, endWordIdx);
              if (matchIdx >= 0) {
                gkCursor = matchIdx;
                revealAtSec = Math.max(
                  segStart,
                  Number((words[matchIdx].start - 0.08).toFixed(3)),
                );
              }
            }
            return {
              ...item,
              revealAtSec,
            };
          }),
        }
      : undefined;

    return {
      ...shot,
      durationSec: segDur,
      ...(retimedCallouts ? { calloutBodies: retimedCallouts } : {}),
      ...(retimedGkCard ? { gkSummaryCard: retimedGkCard } : {}),
    };
  });

  return {
    ...chapter,
    estimatedSeconds: Math.round(totalDuration),
    defaultMusicTrack: 'gemini-tts',
    wordTimestamps: words,
    shots: retimedShots,
  };
}

export function getChapterTtsAssetSlug(
  chapterId: string,
  language: TranscriptionLanguage = 'en-US',
): string {
  const baseSlug = chapterId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  if (!baseSlug) return '';
  if (language === 'en-US') return baseSlug;
  const langSuffix = language.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  return `${baseSlug}-${langSuffix}`;
}

/**
 * Loads the latest saved static TTS audio + word timestamps for a chapter & language if the
 * script, voice, and language still match; otherwise calls `/api/tts/chapter` to generate fresh
 * Gemini 3.8 Flash Lite TTS + word-level timestamps and overwrite that language's saved files.
 */
export async function synthesizeChapterGeminiTts(
  chapter: Chapter,
  options?: {
    voiceName?: 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr';
    language?: TranscriptionLanguage;
    forceRegenerate?: boolean;
  },
): Promise<GeminiTtsSynthesisResult> {
  const fullScript = chapter.shots
    .map((s) => (s.spokenScript || s.narrative).trim())
    .filter(Boolean)
    .join(' ');
  const voiceName = options?.voiceName ?? 'Charon';
  const language = options?.language ?? chapter.activeLanguage ?? 'en-US';
  const forceRegenerate = options?.forceRegenerate === true;
  const chapterSlug = getChapterTtsAssetSlug(chapter.id, language);

  // 1. Static-first check: every browser/deployment immediately shares the exact same saved
  // latest take as long as the chapter script, voice, and language have not changed.
  if (!forceRegenerate && chapterSlug) {
    try {
      const metaRes = await fetch(`/assets/tts/${chapterSlug}.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (metaRes.ok) {
        const saved = (await metaRes.json()) as {
          script?: string;
          voiceName?: string;
          language?: string;
          durationSec?: number;
          words?: WordTimestamp[];
          model?: string;
          alignmentSource?: 'hf-transcribe' | 'none';
          alignmentWarning?: string;
          updatedAt?: number;
          audioUrl?: string;
        };
        if (
          saved.script === fullScript &&
          saved.voiceName === voiceName &&
          saved.language === language &&
          Array.isArray(saved.words) &&
          saved.words.length > 0
        ) {
          const ver = saved.updatedAt ? `?v=${saved.updatedAt}` : '';
          return {
            audioUrl: saved.audioUrl || `/assets/tts/${chapterSlug}.wav${ver}`,
            durationSec: Number(saved.durationSec) || 0,
            words: saved.words,
            voiceName: saved.voiceName || voiceName,
            model: saved.model || 'gemini-3.8-flash-lite-tts',
            alignmentSource: saved.alignmentSource ?? 'hf-transcribe',
            alignmentWarning: saved.alignmentWarning,
            cached: true,
          };
        }
      }
    } catch {
      // Static asset not saved yet — continue to server synthesis endpoint
    }
  }

  // 2. Script changed, first generation, or user clicked Regenerate -> synthesize & overwrite saved files
  const response = await fetch('/api/tts/chapter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chapterId: chapter.id,
      script: fullScript,
      voiceName,
      language,
      forceRegenerate,
    }),
  });

  const data = (await response.json()) as {
    ok?: boolean;
    error?: string;
    audioUrl?: string;
    audioBase64?: string;
    mimeType?: string;
    durationSec?: number;
    words?: WordTimestamp[];
    voiceName?: string;
    model?: string;
    alignmentSource?: 'hf-transcribe' | 'none';
    alignmentWarning?: string;
    cached?: boolean;
  };

  if (!response.ok || !data.ok || (!data.audioUrl && !data.audioBase64)) {
    throw new Error(data.error || `Gemini TTS failed with HTTP ${response.status}.`);
  }

  let audioUrl = data.audioUrl || '';
  if (!audioUrl && data.audioBase64) {
    // Fallback for read-only environments: decode base64 WAV to an Object URL
    const binaryStr = atob(data.audioBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
    audioUrl = URL.createObjectURL(blob);
  }

  return {
    audioUrl,
    durationSec: Number(data.durationSec) || 0,
    words: Array.isArray(data.words) ? data.words : [],
    voiceName: data.voiceName || voiceName,
    model: data.model || 'gemini-3.8-flash-lite-tts',
    alignmentSource: data.alignmentSource ?? 'none',
    alignmentWarning: data.alignmentWarning,
    cached: data.cached,
  };
}


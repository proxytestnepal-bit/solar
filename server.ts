import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : undefined;
}

const PORT = Number(readCliFlag('--port') ?? process.env.PORT) || 3000;
const HOST = readCliFlag('--host') ?? process.env.HOST ?? '0.0.0.0';
const TRANSCRIBE_ENDPOINT = 'https://mukeshpokharel-testing.hf.space/transcribe';
const ALLOWED_VOICES = new Set(['Charon', 'Kore', 'Puck', 'Fenrir', 'Zephyr']);
const ALLOWED_LANGUAGES = new Set(['en-US', 'en-GB', 'hi-IN', 'ne-NP']);

// Lazily initialized v1beta client for Gemini 3.8 TTS so server startup never fails or stalls if key is absent
let cachedTtsAi: GoogleGenAI | null = null;
function getTtsAi(): GoogleGenAI {
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

interface SavedTtsMetadata {
  chapterId: string;
  cacheKey: string;
  script: string;
  language: string;
  mimeType: string;
  durationSec: number;
  words: WordTimestamp[];
  voiceName: string;
  model: string;
  alignmentSource: 'hf-transcribe' | 'none';
  alignmentWarning?: string;
  updatedAt: number;
  audioUrl: string;
}

interface CachedTtsResult extends SavedTtsMetadata {
  audioBase64?: string;
}

const memoryCache = new Map<string, CachedTtsResult>();
const CACHE_DIR = path.resolve(__dirname, 'public/assets/tts');

function sanitizeChapterSlug(
  rawChapterId: unknown,
  language: string,
  fallbackKey: string,
): string {
  if (typeof rawChapterId === 'string') {
    const cleaned = rawChapterId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72);
    if (cleaned.length > 0) {
      if (language === 'en-US') return cleaned;
      const langSuffix = language.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      return `${cleaned}-${langSuffix}`;
    }
  }
  return fallbackKey;
}

/**
 * Parses a standard RIFF/WAVE PCM buffer and returns sample rate, channels, bit depth,
 * raw PCM Int16 samples (mixed to mono), and exact duration in seconds.
 */
function parsePcmWav(wavBuf: Buffer): {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  monoFloat: Float32Array;
  durationSec: number;
} {
  if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Invalid WAV header returned from TTS model.');
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataSize = wavBuf.length - 44;

  // Walk RIFF chunks cleanly so extra metadata chunks never break parsing
  let offset = 12;
  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ') {
      numChannels = wavBuf.readUInt16LE(offset + 10);
      sampleRate = wavBuf.readUInt32LE(offset + 12);
      bitsPerSample = wavBuf.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, wavBuf.length - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frameSize = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataSize / frameSize);
  const monoFloat = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const bytePos = dataOffset + i * frameSize + ch * bytesPerSample;
      if (bitsPerSample === 16 && bytePos + 2 <= wavBuf.length) {
        sum += wavBuf.readInt16LE(bytePos) / 32768;
      }
    }
    monoFloat[i] = sum / numChannels;
  }

  const durationSec = sampleRate > 0 ? totalFrames / sampleRate : 0;
  return { sampleRate, numChannels, bitsPerSample, monoFloat, durationSec };
}

/**
 * Resamples mono Float32 PCM to 16 kHz mono 16-bit PCM WAV for the /transcribe endpoint.
 */
function resampleTo16kMonoWav(samples: Float32Array, sourceRate: number): Buffer {
  const targetRate = 16000;
  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const dataSize = outLength * 2;
  const outBuf = Buffer.alloc(44 + dataSize);

  outBuf.write('RIFF', 0, 'ascii');
  outBuf.writeUInt32LE(36 + dataSize, 4);
  outBuf.write('WAVE', 8, 'ascii');
  outBuf.write('fmt ', 12, 'ascii');
  outBuf.writeUInt32LE(16, 16);
  outBuf.writeUInt16LE(1, 20); // PCM
  outBuf.writeUInt16LE(1, 22); // mono
  outBuf.writeUInt32LE(targetRate, 24);
  outBuf.writeUInt32LE(targetRate * 2, 28);
  outBuf.writeUInt16LE(2, 32);
  outBuf.writeUInt16LE(16, 34);
  outBuf.write('data', 36, 'ascii');
  outBuf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const frac = srcIdx - idx0;
    const sample = samples[idx0] * (1 - frac) + samples[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    outBuf.writeInt16LE(int16, 44 + i * 2);
  }

  return outBuf;
}

async function alignWordsWithTranscribeEndpoint(
  monoFloat: Float32Array,
  sourceRate: number,
  expectedScript: string,
  language: string,
): Promise<WordTimestamp[]> {
  const CHUNK_SEC = 180;
  const samplesPerChunk = Math.floor(CHUNK_SEC * sourceRate);
  const totalChunks = Math.max(1, Math.ceil(monoFloat.length / samplesPerChunk));
  const merged: WordTimestamp[] = [];

  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
    const startSample = chunkIdx * samplesPerChunk;
    const endSample = Math.min(monoFloat.length, startSample + samplesPerChunk);
    const offsetSec = startSample / sourceRate;
    const chunkDurationSec = (endSample - startSample) / sourceRate;

    const wav16k = resampleTo16kMonoWav(monoFloat.subarray(startSample, endSample), sourceRate);
    const audioBase64 = wav16k.toString('base64');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45_000);
    let resp: Response;
    try {
      resp = await fetch(TRANSCRIBE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: 'audio/wav',
          language,
          text: totalChunks === 1 ? expectedScript : null,
          duration: Number(chunkDurationSec.toFixed(2)),
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!resp.ok) {
      throw new Error(`Transcribe endpoint returned HTTP ${resp.status}`);
    }

    const payload = (await resp.json()) as {
      ok?: boolean;
      timestamps?: { word?: unknown; start?: unknown; end?: unknown }[];
      heard?: { word?: unknown; start?: unknown; end?: unknown }[];
      error?: string;
    };

    if (payload.ok === false) {
      throw new Error(payload.error || 'Transcribe endpoint failed.');
    }

    const rawList =
      Array.isArray(payload.timestamps) && payload.timestamps.length > 0
        ? payload.timestamps
        : payload.heard ?? [];

    for (const item of rawList) {
      const word = typeof item?.word === 'string' ? item.word.trim() : '';
      const start = Number(item?.start);
      const end = Number(item?.end);
      if (!word || !Number.isFinite(start) || !Number.isFinite(end)) continue;
      merged.push({
        word,
        start: Math.max(0, Number((start + offsetSec).toFixed(3))),
        end: Math.max(start + offsetSec, Number((end + offsetSec).toFixed(3))),
      });
    }
  }

  return merged;
}

function getChapterAssetPaths(chapterSlug: string): {
  wavPath: string;
  metaPath: string;
  publicAudioPath: string;
} {
  return {
    wavPath: path.join(CACHE_DIR, `${chapterSlug}.wav`),
    metaPath: path.join(CACHE_DIR, `${chapterSlug}.json`),
    publicAudioPath: `/assets/tts/${chapterSlug}.wav`,
  };
}

function readChapterDiskCache(
  chapterSlug: string,
  expectedCacheKey: string,
): CachedTtsResult | null {
  try {
    const { wavPath, metaPath, publicAudioPath } = getChapterAssetPaths(chapterSlug);
    if (!fs.existsSync(wavPath) || !fs.existsSync(metaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as SavedTtsMetadata;
    if (meta.cacheKey !== expectedCacheKey) return null;
    if (!Array.isArray(meta.words) || meta.words.length === 0) return null;
    const updatedAt = Number(meta.updatedAt) || Date.now();
    return {
      ...meta,
      updatedAt,
      audioUrl: `${publicAudioPath}?v=${updatedAt}`,
    };
  } catch {
    return null;
  }
}

/**
 * Always persists the latest generated WAV + word-level timestamps under
 * `public/assets/tts/<chapterSlug>.{wav,json}`, replacing any older take
 * for that chapter so every browser and deployment hears the exact same voice.
 */
function writeChapterDiskCache(
  chapterSlug: string,
  wavBuf: Buffer,
  meta: SavedTtsMetadata,
): boolean {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const { wavPath, metaPath } = getChapterAssetPaths(chapterSlug);
    const tmpWav = `${wavPath}.tmp`;
    const tmpMeta = `${metaPath}.tmp`;
    fs.writeFileSync(tmpWav, wavBuf);
    fs.renameSync(tmpWav, wavPath);
    fs.writeFileSync(tmpMeta, JSON.stringify(meta, null, 2), 'utf-8');
    fs.renameSync(tmpMeta, metaPath);
    return true;
  } catch {
    // Non-fatal if filesystem is read-only in some environments
    return false;
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Serve latest saved per-chapter TTS audio & word timestamps directly (no stale browser cache)
  app.use(
    '/assets/tts',
    express.static(CACHE_DIR, {
      maxAge: 0,
      etag: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.json')) {
          res.setHeader('Cache-Control', 'no-store');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        }
      },
    }),
  );

  app.get('/api/tts/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      model: 'gemini-3.8-flash-lite-tts',
    });
  });

  app.post('/api/tts/chapter', async (req, res) => {
    try {
      const body = req.body as {
        chapterId?: unknown;
        script?: unknown;
        voiceName?: unknown;
        style?: unknown;
        language?: unknown;
        forceRegenerate?: unknown;
      };

      const script = typeof body.script === 'string' ? body.script.trim() : '';
      if (!script) {
        res.status(400).json({ ok: false, error: 'Narration script is required.' });
        return;
      }
      if (script.length > 6000) {
        res.status(400).json({ ok: false, error: 'Narration script exceeds 6000 character limit.' });
        return;
      }

      const rawVoice = typeof body.voiceName === 'string' ? body.voiceName : 'Charon';
      const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Charon';
      const rawLang = typeof body.language === 'string' ? body.language : 'en-US';
      const language = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : 'en-US';
      const defaultStyle =
        language === 'ne-NP'
          ? 'Authoritative, clear Nepali space documentary narrator speaking natural standard Nepali with crisp Devanagari pronunciation and dramatic pauses between key planetary facts'
          : 'Authoritative, awe-inspiring space documentary narrator with crisp diction and dramatic pauses between key planetary facts';
      const style =
        typeof body.style === 'string' && body.style.trim().length > 0
          ? body.style.trim().slice(0, 220)
          : defaultStyle;
      const forceRegenerate = body.forceRegenerate === true;

      const cacheKey = crypto
        .createHash('sha256')
        .update(`${voiceName}|${language}|${style}|${script}`)
        .digest('hex')
        .slice(0, 20);
      const chapterSlug = sanitizeChapterSlug(body.chapterId, language, cacheKey);

      if (!forceRegenerate) {
        const memHit = memoryCache.get(chapterSlug);
        if (memHit && memHit.cacheKey === cacheKey && memHit.words.length > 0) {
          res.json({ ok: true, cached: true, ...memHit });
          return;
        }
        const diskHit = readChapterDiskCache(chapterSlug, cacheKey);
        if (diskHit) {
          memoryCache.set(chapterSlug, diskHit);
          res.json({ ok: true, cached: true, ...diskHit });
          return;
        }
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          ok: false,
          error:
            'Gemini API key is not configured. Please check GEMINI_API_KEY in Settings > Secrets to synthesize Gemini TTS narration.',
        });
        return;
      }

      const ttsResponse = await getTtsAi().models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: script,
                speechMetadata: { style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio =
        ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({
          ok: false,
          error: 'Gemini TTS returned no audio data for this script.',
        });
        return;
      }

      const wavBuf = Buffer.from(base64Audio, 'base64');
      const parsed = parsePcmWav(wavBuf);

      let words: WordTimestamp[] = [];
      let alignmentSource: 'hf-transcribe' | 'none' = 'none';
      let alignmentWarning: string | undefined;

      try {
        words = await alignWordsWithTranscribeEndpoint(
          parsed.monoFloat,
          parsed.sampleRate,
          script,
          language,
        );
        if (words.length > 0) {
          alignmentSource = 'hf-transcribe';
        }
      } catch (err) {
        alignmentWarning =
          err instanceof Error
            ? `Word-level alignment unavailable (${err.message})`
            : 'Word-level alignment unavailable.';
      }

      const updatedAt = Date.now();
      const { publicAudioPath } = getChapterAssetPaths(chapterSlug);
      const savedMeta: SavedTtsMetadata = {
        chapterId: chapterSlug,
        cacheKey,
        script,
        language,
        mimeType: 'audio/wav',
        durationSec: Number(parsed.durationSec.toFixed(3)),
        words,
        voiceName,
        model: 'gemini-3.8-flash-lite-tts',
        alignmentSource,
        ...(alignmentWarning ? { alignmentWarning } : {}),
        updatedAt,
        audioUrl: `${publicAudioPath}?v=${updatedAt}`,
      };

      // Always overwrite the chapter's latest saved WAV + JSON on disk
      const savedToDisk = writeChapterDiskCache(chapterSlug, wavBuf, savedMeta);
      const responsePayload: CachedTtsResult = savedToDisk
        ? savedMeta
        : { ...savedMeta, audioBase64: base64Audio };

      memoryCache.set(chapterSlug, responsePayload);
      res.json({ ok: true, cached: false, savedToDisk, ...responsePayload });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected server error generating Gemini TTS.';
      const status =
        message.includes('API_KEY_INVALID') || message.includes('403')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({ ok: false, error: message });
    }
  });

  let viteServer: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, watch: null } : {}),
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`Helios Observatory server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = async () => {
    httpServer.close();
    if (viteServer) {
      await viteServer.close().catch(() => {});
    }
    process.exit(0);
  };
  process.once('SIGTERM', () => {
    void shutdown();
  });
  process.once('SIGINT', () => {
    void shutdown();
  });
}

createApp().catch((err) => {
  console.error('Failed to start Helios Observatory server:', err);
  process.exit(1);
});

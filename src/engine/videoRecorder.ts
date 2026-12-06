import {
  CaptionStyle,
  ExportAspectRatio,
  GkSummaryCardConfig,
  WordTimestamp,
} from '../types/astronomy';
import { getViralCaptionChunk, getWordChunkAtTime } from '../utils/astronomy';
import { ProjectedCallout } from './SolarSystemScene';

export interface VideoCaptionOverlay {
  captionStyle: CaptionStyle;
  chapterTitle: string;
  shotTitle: string;
  shotSubtitle: string;
  narrative: string;
  spokenScript: string;
  shotProgress01: number;
  chapterTimeSec?: number;
  wordTimestamps?: WordTimestamp[];
  keyFact: string;
  creatorHandle: string;
  callouts?: ProjectedCallout[];
  hasScheduledCallouts?: boolean;
  gkSummaryCard?: GkSummaryCardConfig;
  showThankYouOutro?: boolean;
}

export interface RecordedVideoResult {
  blob: Blob;
  url: string;
  posterUrl: string;
  mimeType: string;
  durationSec: number;
  aspectRatio: ExportAspectRatio;
  fileName: string;
}

export function getExportResolution(aspect: ExportAspectRatio): { width: number; height: number } {
  switch (aspect) {
    case '16:9':
      return { width: 1280, height: 720 };
    case '9:16':
      return { width: 720, height: 1280 };
    case '4:5':
      return { width: 864, height: 1080 };
    case '1:1':
      return { width: 960, height: 960 };
  }
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return 'video/webm';
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const words = text.split(' ');
  let line = '';
  let lineCount = 0;
  let currentY = y;

  for (let n = 0; n < words.length; n++) {
    const testLine = line ? `${line} ${words[n]}` : words[n];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[n];
      currentY += lineHeight;
      lineCount++;
      if (lineCount >= maxLines - 1) {
        const remaining = words.slice(n).join(' ');
        ctx.fillText(remaining.length > 72 ? `${remaining.slice(0, 69)}...` : remaining, x, currentY);
        return currentY + lineHeight;
      }
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

/**
 * Composites the live Three.js WebGL canvas into a target social-media aspect ratio
 * (9:16 Reels/Shorts, 16:9 Landscape, 1:1 Square), burns either viral word-by-word
 * golden-highlighted captions + creator handle watermark or documentary lower-thirds,
 * mixes in procedural Web Audio soundtrack, and exports a downloadable WebM video.
 */
export class ChapterVideoRecorder {
  private compCanvas: HTMLCanvasElement;
  private compCtx: CanvasRenderingContext2D;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private drawIntervalId: number | null = null;
  private startedAt = 0;
  private activeAspect: ExportAspectRatio = '9:16';
  private activeFileName = 'helios-chapter.webm';
  private isRecordingFlag = false;

  constructor() {
    this.compCanvas = document.createElement('canvas');
    this.compCanvas.width = 720;
    this.compCanvas.height = 1280;
    this.compCtx = this.compCanvas.getContext('2d')!;
  }

  public isRecording(): boolean {
    return this.isRecordingFlag;
  }

  public start(options: {
    sourceCanvas: HTMLCanvasElement;
    aspectRatio: ExportAspectRatio;
    includeCaptions: boolean;
    getOverlay: () => VideoCaptionOverlay | null;
    audioStream: MediaStream | null;
    fileNamePrefix: string;
    onStop: (result: RecordedVideoResult) => void;
    onError: (msg: string) => void;
  }): boolean {
    if (this.isRecordingFlag) return false;
    if (typeof MediaRecorder === 'undefined') {
      options.onError('Video recording is not supported in this browser.');
      return false;
    }

    const { width, height } = getExportResolution(options.aspectRatio);
    this.compCanvas.width = width;
    this.compCanvas.height = height;
    this.activeAspect = options.aspectRatio;
    const safePrefix = options.fileNamePrefix.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const ratioSlug = options.aspectRatio.replace(':', 'x');
    this.activeFileName = `${safePrefix}-${ratioSlug}.webm`;

    // Render one initial frame immediately before capturing stream
    this.drawCompositeFrame(
      options.sourceCanvas,
      options.includeCaptions ? options.getOverlay() : null,
    );

    let videoStream: MediaStream;
    try {
      videoStream = this.compCanvas.captureStream(30);
    } catch {
      options.onError('Unable to capture 3D canvas stream.');
      return false;
    }

    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (options.audioStream) {
      for (const track of options.audioStream.getAudioTracks()) {
        combinedTracks.push(track);
      }
    }
    const combinedStream = new MediaStream(combinedTracks);

    const mimeType = pickSupportedMimeType();
    this.chunks = [];

    try {
      this.recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 4_800_000,
      });
    } catch {
      try {
        this.recorder = new MediaRecorder(combinedStream);
      } catch {
        options.onError('Failed to initialize MediaRecorder for export.');
        return false;
      }
    }

    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.recorder.onstop = () => {
      this.cleanupDrawLoop();
      this.isRecordingFlag = false;
      const durationSec = Math.max(0.5, (performance.now() - this.startedAt) / 1000);
      const blob = new Blob(this.chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      let posterUrl = '';
      try {
        posterUrl = this.compCanvas.toDataURL('image/jpeg', 0.88);
      } catch {
        posterUrl = '';
      }
      options.onStop({
        blob,
        url,
        posterUrl,
        mimeType,
        durationSec,
        aspectRatio: this.activeAspect,
        fileName: this.activeFileName,
      });
    };

    this.recorder.onerror = () => {
      this.cleanupDrawLoop();
      this.isRecordingFlag = false;
      options.onError('An error occurred while encoding the chapter video.');
    };

    this.startedAt = performance.now();
    this.isRecordingFlag = true;
    this.recorder.start(250);

    // 30fps compositing loop
    this.drawIntervalId = window.setInterval(() => {
      this.drawCompositeFrame(
        options.sourceCanvas,
        options.includeCaptions ? options.getOverlay() : null,
      );
    }, 33);

    return true;
  }

  public stop(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    } else {
      this.cleanupDrawLoop();
      this.isRecordingFlag = false;
    }
  }

  private cleanupDrawLoop(): void {
    if (this.drawIntervalId !== null) {
      clearInterval(this.drawIntervalId);
      this.drawIntervalId = null;
    }
  }

  private drawViralCaptions(
    ctx: CanvasRenderingContext2D,
    dw: number,
    dh: number,
    overlay: VideoCaptionOverlay,
  ): void {
    const isPortrait = dh > dw;

    // Subtle centered creator handle watermark (e.g., @HeliosObservatory)
    if (overlay.creatorHandle.trim()) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${isPortrait ? 24 : 20}px "DM Sans", sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 8;
      ctx.fillText(overlay.creatorHandle.trim(), dw / 2, isPortrait ? dh * 0.35 : dh * 0.24);
      ctx.restore();
    }

    // Dynamic word-by-word golden yellow highlighted captions (exact timestamps when available)
    const scriptText = overlay.spokenScript || overlay.narrative;
    const { words, activeWordIndex } =
      overlay.wordTimestamps && overlay.wordTimestamps.length > 0 && overlay.chapterTimeSec !== undefined
        ? getWordChunkAtTime(overlay.wordTimestamps, overlay.chapterTimeSec, 3)
        : getViralCaptionChunk(scriptText, overlay.shotProgress01, 3);

    if (words.length > 0) {
      ctx.save();
      const fontSize = isPortrait ? 52 : 46;
      ctx.font = `800 ${fontSize}px "Bricolage Grotesque", "DM Sans", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;

      const spaceWidth = ctx.measureText(' ').width * 1.15;
      const wordWidths = words.map((w) => ctx.measureText(w).width);
      const totalWidth =
        wordWidths.reduce((acc, w) => acc + w, 0) + spaceWidth * Math.max(0, words.length - 1);

      const maxLineW = dw * 0.86;
      const scale = totalWidth > maxLineW ? maxLineW / totalWidth : 1;
      const drawY = isPortrait ? dh * 0.67 : dh * 0.78;

      ctx.translate(dw / 2, drawY);
      ctx.scale(scale, scale);

      let cursorX = -totalWidth / 2;
      for (let i = 0; i < words.length; i++) {
        const word = words[i];
        const w = wordWidths[i];
        const isHighlighted = i <= activeWordIndex;

        ctx.lineWidth = 11;
        ctx.strokeStyle = 'rgba(4, 7, 14, 0.96)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 14;
        ctx.textAlign = 'left';
        ctx.strokeText(word, cursorX, 0);

        ctx.shadowBlur = 0;
        ctx.fillStyle = isHighlighted ? '#facc15' : '#ffffff';
        ctx.fillText(word, cursorX, 0);

        cursorX += w + spaceWidth;
      }
      ctx.restore();
    }

    // Subtle bottom chapter reference footer
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `500 ${isPortrait ? 16 : 15}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
    ctx.fillText(overlay.shotTitle.toUpperCase(), dw / 2, dh - (isPortrait ? 52 : 34));
    ctx.restore();
  }

  private drawDocumentaryCaptions(
    ctx: CanvasRenderingContext2D,
    dw: number,
    dh: number,
    overlay: VideoCaptionOverlay,
  ): void {
    const pad = Math.round(dw * 0.055);
    const topGrad = ctx.createLinearGradient(0, 0, 0, 110);
    topGrad.addColorStop(0, 'rgba(6, 9, 17, 0.72)');
    topGrad.addColorStop(1, 'rgba(6, 9, 17, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, dw, 110);

    ctx.fillStyle = '#e5a93b';
    ctx.font = '600 18px "DM Sans", sans-serif';
    ctx.fillText(
      overlay.creatorHandle ? overlay.creatorHandle.toUpperCase() : 'HELIOS OBSERVATORY',
      pad,
      pad + 6,
    );

    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.font = '500 16px "DM Sans", sans-serif';
    ctx.fillText(overlay.chapterTitle, pad, pad + 30);

    const scrimH = Math.round(dh * 0.34);
    const botGrad = ctx.createLinearGradient(0, dh - scrimH, 0, dh);
    botGrad.addColorStop(0, 'rgba(6, 9, 17, 0)');
    botGrad.addColorStop(0.45, 'rgba(6, 9, 17, 0.78)');
    botGrad.addColorStop(1, 'rgba(6, 9, 17, 0.94)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, dh - scrimH, dw, scrimH);

    const baseY = dh - Math.round(scrimH * 0.68);
    ctx.fillStyle = '#e5a93b';
    ctx.font = '500 16px "IBM Plex Mono", monospace';
    ctx.fillText(overlay.shotSubtitle, pad, baseY);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 32px "Bricolage Grotesque", sans-serif';
    ctx.fillText(overlay.shotTitle, pad, baseY + 38);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.font = '400 18px "DM Sans", sans-serif';
    const afterNarrY = drawWrappedText(
      ctx,
      overlay.narrative,
      pad,
      baseY + 70,
      dw - pad * 2,
      26,
      3,
    );

    if (overlay.keyFact) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 15px "IBM Plex Mono", monospace';
      ctx.fillText(overlay.keyFact, pad, Math.min(dh - pad * 0.6, afterNarrY + 12));
    }
  }

  /**
   * Renders razor-sharp animated vector callout leader lines (glowing anchor dot ->
   * 45-degree diagonal leader -> horizontal underline -> crisp astronomical typography)
   * mapped accurately across the cover-cropped video frame.
   */
  private drawMotionGraphicsCallouts(
    ctx: CanvasRenderingContext2D,
    dw: number,
    dh: number,
    sw: number,
    sh: number,
    sx: number,
    sy: number,
    cropW: number,
    cropH: number,
    overlay: VideoCaptionOverlay,
  ): void {
    const isPortrait = dh > dw;
    const callouts = overlay.callouts ?? [];
    const nowSec = overlay.chapterTimeSec ?? 0;

    // Strict bottom safe zone so callouts never collide with the synchronized subtitle strip
    const bottomSafeY = dh - (isPortrait ? 175 : 125);
    const topSafeY = 76;

    const placedBoxes: { left: number; right: number; top: number; bottom: number }[] = [];
    const overlaps = (
      a: { left: number; right: number; top: number; bottom: number },
      b: { left: number; right: number; top: number; bottom: number },
    ) => !(a.right + 14 < b.left || a.left - 14 > b.right || a.bottom + 12 < b.top || a.top - 12 > b.bottom);

    for (const c of callouts) {
      const px = (c.nx * sw - sx) * (dw / cropW);
      const py = (c.ny * sh - sy) * (dh / cropH);
      if (px < 18 || px > dw - 18 || py < 24 || py > dh - 24) continue;

      const revealElapsed =
        c.revealAtSec !== undefined ? Math.max(0, nowSec - c.revealAtSec) : overlay.shotProgress01 * 2;
      const animT = Math.min(1, Math.max(0.2, revealElapsed / 0.32));
      const easeOut = 1 - Math.pow(1 - animT, 3);

      const fontSize = c.isPrimary ? (isPortrait ? 32 : 28) : (isPortrait ? 22 : 19);
      const subFontSize = isPortrait ? 16 : 14;
      ctx.save();
      ctx.font = `${c.isPrimary ? 700 : 600} ${fontSize}px "DM Sans", sans-serif`;
      const textWidth = ctx.measureText(c.label).width;
      const subWidth = c.subLabel ? c.subLabel.length * (subFontSize * 0.62) + 18 : 0;
      const diagLen = c.isPrimary ? (isPortrait ? 58 : 54) : 40;
      const horizLen = Math.max(textWidth + 20, subWidth, c.isPrimary ? 185 : 108);

      // Flip automatically if near right/left edge of the cropped frame
      let dir = c.side === 'left' ? -1 : 1;
      if (dir === 1 && px + diagLen + horizLen > dw - 24) dir = -1;
      if (dir === -1 && px - diagLen - horizLen < 24) dir = 1;

      const buildBox = (testDir: number, testY: number) => {
        const kX = px + testDir * diagLen;
        const eX = kX + testDir * horizLen;
        return {
          left: Math.min(kX, eX),
          right: Math.max(kX, eX),
          top: testY - (c.isPrimary ? 40 : 30),
          bottom: testY + (c.subLabel ? 28 : 8),
        };
      };

      let kneeY = Math.max(topSafeY, Math.min(bottomSafeY, py - diagLen * 0.82));
      let box = buildBox(dir, kneeY);

      if (placedBoxes.some((b) => overlaps(box, b))) {
        const flipDir = -dir;
        const flipFits =
          flipDir === 1 ? px + diagLen + horizLen <= dw - 24 : px - diagLen - horizLen >= 24;
        if (flipFits) {
          const flipBox = buildBox(flipDir, kneeY);
          if (!placedBoxes.some((b) => overlaps(flipBox, b))) {
            dir = flipDir;
            box = flipBox;
          }
        }
      }

      for (let step = 1; step <= 8 && placedBoxes.some((b) => overlaps(box, b)); step++) {
        const tryUp = Math.max(topSafeY, kneeY - step * 72);
        const upBox = buildBox(dir, tryUp);
        if (!placedBoxes.some((b) => overlaps(upBox, b))) {
          kneeY = tryUp;
          box = upBox;
          break;
        }
        const tryDown = Math.min(bottomSafeY, kneeY + step * 72);
        const downBox = buildBox(dir, tryDown);
        if (!placedBoxes.some((b) => overlaps(downBox, b))) {
          kneeY = tryDown;
          box = downBox;
          break;
        }
      }
      placedBoxes.push(box);

      const kneeX = px + dir * diagLen * easeOut;
      const endY = py + (kneeY - py) * easeOut;
      const endX = kneeX + dir * horizLen * easeOut;

      // Soft glowing halo around anchor point
      const dotGrad = ctx.createRadialGradient(px, py, 1, px, py, c.isPrimary ? 16 : 11);
      dotGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      dotGrad.addColorStop(0.4, 'rgba(125, 211, 252, 0.58)');
      dotGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
      ctx.fillStyle = dotGrad;
      ctx.beginPath();
      ctx.arc(px, py, c.isPrimary ? 16 : 11, 0, Math.PI * 2);
      ctx.fill();

      // Solid crisp anchor dot
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, c.isPrimary ? 5.2 : 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Leader line: 45-deg diagonal + horizontal underline
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = c.isPrimary ? 2.6 : 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(kneeX, endY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Label text resting cleanly above the horizontal rule with crisp dark outline
      ctx.globalAlpha = Math.min(1, easeOut * 1.15);
      ctx.textBaseline = 'bottom';
      ctx.textAlign = dir === 1 ? 'left' : 'right';
      const textAnchorX = kneeX + dir * 8;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(4, 7, 14, 0.88)';
      ctx.strokeText(c.label, textAnchorX, endY - 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.label, textAnchorX, endY - 9);

      if (c.subLabel) {
        ctx.font = `600 ${subFontSize}px "IBM Plex Mono", monospace`;
        ctx.textBaseline = 'top';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(4, 7, 14, 0.88)';
        ctx.strokeText(c.subLabel, textAnchorX, endY + 8);
        ctx.fillStyle = '#bae6fd';
        ctx.fillText(c.subLabel, textAnchorX, endY + 8);
      }

      ctx.restore();
    }

    // Only render centered title if this shot truly has no scheduled callout anchors, GK sheet, or outro
    if (
      callouts.length === 0 &&
      !overlay.hasScheduledCallouts &&
      !overlay.gkSummaryCard &&
      !overlay.showThankYouOutro &&
      overlay.shotTitle
    ) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 16;
      ctx.font = `700 ${isPortrait ? 34 : 30}px "Bricolage Grotesque", "DM Sans", sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.fillText(overlay.shotTitle, dw / 2, isPortrait ? dh * 0.13 : dh * 0.11);

      if (overlay.shotSubtitle) {
        ctx.font = `500 ${isPortrait ? 18 : 16}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = 'rgba(186, 230, 253, 0.84)';
        ctx.fillText(
          overlay.shotSubtitle.toUpperCase(),
          dw / 2,
          (isPortrait ? dh * 0.13 : dh * 0.11) + 34,
        );
      }
      ctx.restore();
    }

    // Synchronized word-level subtitle strip at the bottom safe zone (matches live HUD)
    const subtitleChunk =
      overlay.wordTimestamps &&
      overlay.wordTimestamps.length > 0 &&
      overlay.chapterTimeSec !== undefined
        ? getWordChunkAtTime(overlay.wordTimestamps, overlay.chapterTimeSec, 4)
        : getViralCaptionChunk(overlay.spokenScript || overlay.narrative, overlay.shotProgress01, 4);

    if (subtitleChunk.words.length > 0 && !overlay.showThankYouOutro) {
      ctx.save();
      const subFontPx = isPortrait ? 28 : 24;
      ctx.font = `700 ${subFontPx}px "Bricolage Grotesque", "DM Sans", sans-serif`;
      const spaceW = ctx.measureText(' ').width * 1.15;
      const widths = subtitleChunk.words.map((w) => ctx.measureText(w).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * (subtitleChunk.words.length - 1);
      const subY = dh - (isPortrait ? 92 : 58);

      // Subtle translucent dark backing pill for crisp readability over planets
      const padX = 18;
      const padY = 10;
      ctx.fillStyle = 'rgba(4, 7, 14, 0.72)';
      ctx.fillRect(dw / 2 - totalW / 2 - padX, subY - subFontPx * 0.65 - padY * 0.5, totalW + padX * 2, subFontPx + padY);

      let cursorX = dw / 2 - totalW / 2;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < subtitleChunk.words.length; i++) {
        ctx.fillStyle = i <= subtitleChunk.activeWordIndex ? '#fcd34d' : '#f8fafc';
        ctx.fillText(subtitleChunk.words[i], cursorX, subY);
        cursorX += widths[i] + spaceW;
      }
      ctx.restore();
    }

    // Subtle creator handle watermark at bottom edge
    if (overlay.creatorHandle.trim()) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `500 ${isPortrait ? 18 : 15}px "DM Sans", sans-serif`;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.fillText(overlay.creatorHandle.trim(), dw / 2, dh - (isPortrait ? 38 : 20));
      ctx.restore();
    }
  }

  private drawCompositeFrame(
    source: HTMLCanvasElement,
    overlay: VideoCaptionOverlay | null,
  ): void {
    const ctx = this.compCtx;
    const dw = this.compCanvas.width;
    const dh = this.compCanvas.height;

    ctx.fillStyle = '#04070e';
    ctx.fillRect(0, 0, dw, dh);

    const sw = source.width || dw;
    const sh = source.height || dh;

    // Cover-crop source WebGL canvas cleanly to destination social aspect ratio
    const srcAspect = sw / sh;
    const dstAspect = dw / dh;
    let sx = 0;
    let sy = 0;
    let cropW = sw;
    let cropH = sh;

    if (srcAspect > dstAspect) {
      cropW = sh * dstAspect;
      sx = (sw - cropW) / 2;
    } else {
      cropH = sw / dstAspect;
      sy = (sh - cropH) / 2;
    }

    try {
      ctx.drawImage(source, sx, sy, cropW, cropH, 0, 0, dw, dh);
    } catch {
      // Ignore transient draw frame issues
    }

    if (overlay && overlay.captionStyle !== 'none') {
      if (overlay.showThankYouOutro) {
        this.drawThankYouOutro(ctx, dw, dh);
      } else if (overlay.gkSummaryCard) {
        this.drawGkSummaryCard(ctx, dw, dh, overlay.gkSummaryCard, overlay);
      }
      if (overlay.captionStyle === 'motion-graphics') {
        this.drawMotionGraphicsCallouts(ctx, dw, dh, sw, sh, sx, sy, cropW, cropH, overlay);
      } else if (overlay.captionStyle === 'viral' && !overlay.showThankYouOutro) {
        this.drawViralCaptions(ctx, dw, dh, overlay);
      } else if (overlay.captionStyle === 'documentary' && !overlay.showThankYouOutro) {
        this.drawDocumentaryCaptions(ctx, dw, dh, overlay);
      }
    }
  }

  private drawThankYouOutro(
    ctx: CanvasRenderingContext2D,
    dw: number,
    dh: number,
  ): void {
    const isPortrait = dh > dw;
    const boxW = Math.round(dw * (isPortrait ? 0.86 : 0.62));
    const boxH = isPortrait ? 190 : 164;
    const x = Math.round((dw - boxW) / 2);
    const y = Math.round((dh - boxH) / 2);

    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 14, 0.72)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fbbf24';
    ctx.font = `600 ${isPortrait ? 15 : 14}px "IBM Plex Mono", monospace`;
    ctx.fillText('HELIOS OBSERVATORY · LOKSEWA AUTOMATIC', dw / 2, y + boxH * 0.28);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${isPortrait ? 42 : 46}px "Bricolage Grotesque", "DM Sans", sans-serif`;
    ctx.fillText('Thank You for Watching', dw / 2, y + boxH * 0.62);

    ctx.shadowBlur = 0;
    const lineGrad = ctx.createLinearGradient(dw / 2 - 70, 0, dw / 2 + 70, 0);
    lineGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
    lineGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.95)');
    lineGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = lineGrad;
    ctx.fillRect(dw / 2 - 70, y + boxH * 0.84, 140, 2);
    ctx.restore();
  }

  private drawGkSummaryCard(
    ctx: CanvasRenderingContext2D,
    dw: number,
    dh: number,
    card: GkSummaryCardConfig,
    overlay: VideoCaptionOverlay,
  ): void {
    const isWidescreen = dw >= dh * 1.3;
    const items = card.items;
    if (items.length === 0) return;

    const nowSec = overlay.chapterTimeSec ?? 0;
    const hasTimes = items.some((it) => it.revealAtSec !== undefined);
    let activeIdx = 0;
    if (hasTimes) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].revealAtSec !== undefined && nowSec >= items[i].revealAtSec! - 0.08) {
          activeIdx = i;
        }
      }
    } else {
      activeIdx = Math.min(items.length - 1, Math.floor(overlay.shotProgress01 * items.length));
    }

    const active = items[activeIdx];
    ctx.save();

    // 1. Kinetic Typography Cue (clean text over unobstructed 3D Venus!)
    const padX = Math.round(dw * 0.055);
    const baseY = isWidescreen ? dh - 178 : dh - 285;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = 14;

    ctx.fillStyle = '#fbbf24';
    ctx.font = `600 ${isWidescreen ? 15 : 17}px "IBM Plex Mono", monospace`;
    ctx.fillText(
      `${String(activeIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')} · ${active.label.toUpperCase()}`,
      padX,
      baseY,
    );

    ctx.fillStyle = '#fde047';
    ctx.font = `800 ${isWidescreen ? 40 : 44}px "Bricolage Grotesque", "DM Sans", sans-serif`;
    ctx.fillText(active.value, padX, baseY + 24);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = `500 ${isWidescreen ? 18 : 20}px "DM Sans", sans-serif`;
    ctx.fillText(active.detail, padX, baseY + (isWidescreen ? 74 : 80));

    // 2. Compact right-docked table ONLY when widescreen canvas allows (16:9)
    if (isWidescreen) {
      const tableW = 356;
      const rowH = 34;
      const headerH = 34;
      const tableH = headerH + items.length * rowH;
      const tx = dw - tableW - 28;
      const ty = 48;

      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(6, 10, 20, 0.78)';
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tableW, tableH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(card.badge, tx + 12, ty + headerH / 2);

      items.forEach((item, idx) => {
        const ry = ty + headerH + idx * rowH;
        const isActive = idx === activeIdx;
        const isRevealed = idx <= activeIdx;

        if (isActive) {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
          ctx.fillRect(tx + 1, ry, tableW - 2, rowH);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(tx + 1, ry, 3, rowH);
        }

        ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tx, ry);
        ctx.lineTo(tx + tableW, ry);
        ctx.stroke();

        ctx.globalAlpha = isRevealed ? 1 : 0.42;
        ctx.textAlign = 'left';
        ctx.fillStyle = isActive ? '#fcd34d' : '#94a3b8';
        ctx.font = `${isActive ? 600 : 500} 11.5px "IBM Plex Mono", monospace`;
        ctx.fillText(item.label, tx + 12, ry + rowH / 2);

        ctx.textAlign = 'right';
        ctx.fillStyle = isActive ? '#ffffff' : '#e2e8f0';
        ctx.font = `${isActive ? 700 : 500} 12px "DM Sans", sans-serif`;
        ctx.fillText(item.value, tx + tableW - 12, ry + rowH / 2);
        ctx.globalAlpha = 1;
      });
    }

    ctx.restore();
  }
}

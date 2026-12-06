import { MusicTrackId } from '../types/astronomy';

export interface MusicTrackOption {
  id: MusicTrackId;
  name: string;
  mood: string;
  bpmLabel: string;
  audioUrl?: string;
}

export const SAVED_SOLAR_MOONS_AUDIO_URL =
  '/assets/aistudio/solar-system-traveling-through-s-8b36400e_8a3baf9c.mp3';

export const MUSIC_TRACKS: MusicTrackOption[] = [
  {
    id: 'gemini-tts',
    name: 'Gemini TTS Narration (Synced)',
    mood: 'Gemini 3.8 voiceover + word-level timestamp sync',
    bpmLabel: 'AI Voice',
  },
  {
    id: 'saved-solar-moons',
    name: 'Solar Moons Narration (Saved)',
    mood: 'Saved Flow narration + word-synced score',
    bpmLabel: '0:26 Audio',
    audioUrl: SAVED_SOLAR_MOONS_AUDIO_URL,
  },
  { id: 'none', name: 'No Music (Silent)', mood: 'Pure visual observation', bpmLabel: 'Silent' },
  { id: 'deep-space', name: 'Deep Space Ambient', mood: 'Warm cosmic pads & stellar chimes', bpmLabel: '60 BPM' },
  { id: 'orbital-pulse', name: 'Orbital Pulse', mood: 'Energetic arpeggiator for fast cuts', bpmLabel: '112 BPM' },
  { id: 'celestial-piano', name: 'Celestial Piano', mood: 'Generative pentatonic glass keys', bpmLabel: '76 BPM' },
  { id: 'interstellar-horizon', name: 'Interstellar Horizon', mood: 'Cinematic filtered brass swells', bpmLabel: '68 BPM' },
];

/**
 * Web Audio API engine supporting BOTH saved studio narration/music MP3 tracks
 * and zero-dependency procedural cosmic synthesizers.
 * Outputs simultaneously to speakers (mutable) AND a MediaStreamAudioDestinationNode
 * so recorded chapter videos include synchronized narration & music.
 */
export class ProceduralMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private speakerGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private timerId: number | null = null;
  private activeNodes: AudioNode[] = [];
  private activeTrack: MusicTrackId = 'none';
  private volume = 0.72;
  private muted = false;
  private step = 0;

  // Dedicated HTMLAudioElement routed into Web Audio graph for saved, Gemini TTS & custom audio tracks
  private audioEl: HTMLAudioElement | null = null;
  private audioElSource: MediaElementAudioSourceNode | null = null;
  private customAudioUrl: string | null = null;
  private geminiTtsAudioUrl: string | null = null;
  private currentAudioSrcUrl: string | null = null;
  private onAutoplayBlocked: ((blocked: boolean) => void) | null = null;

  public setAutoplayBlockedHandler(cb: ((blocked: boolean) => void) | null): void {
    this.onAutoplayBlocked = cb;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.speakerGain = this.ctx.createGain();
      this.speakerGain.gain.value = this.muted ? 0 : 1;

      this.mediaDest = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.speakerGain);
      this.speakerGain.connect(this.ctx.destination);
      this.masterGain.connect(this.mediaDest);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureAudioElement(ctx: AudioContext): HTMLAudioElement | null {
    if (typeof window === 'undefined' || !this.masterGain) return null;
    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.loop = false;
      this.audioEl = el;
      try {
        this.audioElSource = ctx.createMediaElementSource(el);
        this.audioElSource.connect(this.masterGain);
      } catch {
        // Fallback if MediaElementSource fails in restricted headless env
      }
    }
    return this.audioEl;
  }

  public getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaDest ? this.mediaDest.stream : null;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.speakerGain && this.ctx) {
      this.speakerGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.05);
    }
  }

  public getCurrentTrack(): MusicTrackId {
    return this.activeTrack;
  }

  public setCustomAudioUrl(url: string | null): void {
    if (url && !url.startsWith('blob:') && !url.startsWith('/assets/')) {
      return;
    }
    this.customAudioUrl = url;
  }

  public setGeminiTtsAudioUrl(url: string | null): void {
    if (url && !url.startsWith('blob:') && !url.startsWith('/assets/')) {
      return;
    }
    this.geminiTtsAudioUrl = url;
  }

  public isTimedAudioActive(): boolean {
    return (
      (this.activeTrack === 'saved-solar-moons' ||
        this.activeTrack === 'custom-audio' ||
        this.activeTrack === 'gemini-tts') &&
      Boolean(this.audioEl)
    );
  }

  public getCurrentAudioTime(): number | null {
    if (!this.audioEl || !this.isTimedAudioActive()) return null;
    if (this.audioEl.paused || Number.isNaN(this.audioEl.currentTime)) return null;
    return this.audioEl.currentTime;
  }

  public seekSavedAudio(seconds: number): void {
    if (this.audioEl && this.isTimedAudioActive()) {
      try {
        this.audioEl.currentTime = Math.max(0, seconds);
      } catch {
        // Ignore seek errors before metadata loads
      }
    }
  }

  public pauseSavedAudio(): void {
    if (this.audioEl && this.isTimedAudioActive() && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  public resumeSavedAudio(): void {
    if (this.audioEl && this.isTimedAudioActive() && this.audioEl.paused) {
      this.ensureContext();
      this.audioEl
        .play()
        .then(() => {
          this.onAutoplayBlocked?.(false);
        })
        .catch(() => {
          this.onAutoplayBlocked?.(true);
        });
    }
  }

  public unlockAndSyncAudio(currentTimeSec: number): void {
    this.ensureContext();
    if (this.audioEl && this.isTimedAudioActive()) {
      try {
        if (Math.abs(this.audioEl.currentTime - currentTimeSec) > 0.35) {
          this.audioEl.currentTime = Math.max(0, currentTimeSec);
        }
      } catch {
        // Ignore
      }
      this.audioEl
        .play()
        .then(() => {
          this.onAutoplayBlocked?.(false);
        })
        .catch(() => {
          this.onAutoplayBlocked?.(true);
        });
    } else {
      this.onAutoplayBlocked?.(false);
    }
  }

  public play(track: MusicTrackId, startOffsetSec = 0): void {
    this.stop();
    this.activeTrack = track;
    if (track === 'none') return;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const audioUrl =
      track === 'custom-audio'
        ? this.customAudioUrl
        : track === 'gemini-tts'
          ? this.geminiTtsAudioUrl
          : MUSIC_TRACKS.find((t) => t.id === track)?.audioUrl;

    if (audioUrl) {
      const el = this.ensureAudioElement(ctx);
      if (el) {
        if (this.currentAudioSrcUrl !== audioUrl) {
          el.src = audioUrl;
          this.currentAudioSrcUrl = audioUrl;
        }
        try {
          el.currentTime = Math.max(0, startOffsetSec);
        } catch {
          // Will start from 0 once loaded
        }
        el.play()
          .then(() => {
            this.onAutoplayBlocked?.(false);
          })
          .catch(() => {
            this.onAutoplayBlocked?.(true);
          });
      }
      return;
    }

    this.step = 0;

    if (track === 'deep-space') {
      this.startDrone(ctx, [65.41, 98.0, 130.81], 'sine', 0.16, 420);
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25];
      this.timerId = window.setInterval(() => {
        if (!this.ctx || !this.masterGain) return;
        const note = scale[(this.step * 3 + 1) % scale.length];
        this.triggerNote(this.ctx, note, 2.8, 'sine', 0.11, 1400);
        if (this.step % 3 === 0) {
          this.triggerNote(this.ctx, note * 0.5, 3.6, 'triangle', 0.09, 600);
        }
        this.step++;
      }, 1500);
    } else if (track === 'orbital-pulse') {
      this.startDrone(ctx, [55.0, 110.0], 'triangle', 0.14, 340);
      const arp = [220.0, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
      this.timerId = window.setInterval(() => {
        if (!this.ctx || !this.masterGain) return;
        const freq = arp[this.step % arp.length];
        this.triggerNote(this.ctx, freq, 0.34, 'sawtooth', 0.08, 1250);
        if (this.step % 4 === 0) {
          this.triggerNote(
            this.ctx,
            55.0 * (this.step % 16 < 8 ? 1 : 1.189),
            0.55,
            'sine',
            0.2,
            220,
          );
        }
        this.step++;
      }, 268);
    } else if (track === 'celestial-piano') {
      this.startDrone(ctx, [73.42, 146.83], 'sine', 0.1, 520);
      const melody = [293.66, 349.23, 440.0, 523.25, 587.33, 659.25, 523.25, 440.0];
      this.timerId = window.setInterval(() => {
        if (!this.ctx || !this.masterGain) return;
        const n = melody[this.step % melody.length];
        this.triggerNote(this.ctx, n, 1.9, 'triangle', 0.14, 2100);
        if (this.step % 2 === 0) {
          this.triggerNote(this.ctx, n * 0.5, 2.2, 'sine', 0.09, 900);
        }
        this.step++;
      }, 790);
    } else if (track === 'interstellar-horizon') {
      this.startDrone(ctx, [61.74, 92.5, 123.47], 'sawtooth', 0.075, 360);
      const chords = [
        [185.0, 246.94, 293.66, 369.99],
        [164.81, 246.94, 329.63, 392.0],
        [146.83, 220.0, 293.66, 369.99],
        [164.81, 220.0, 329.63, 440.0],
      ];
      const playChord = () => {
        if (!this.ctx || !this.masterGain) return;
        const chord = chords[this.step % chords.length];
        for (const freq of chord) {
          this.triggerNote(this.ctx, freq, 3.2, 'sawtooth', 0.045, 780);
        }
        this.step++;
      };
      playChord();
      this.timerId = window.setInterval(playChord, 3200);
    }
  }

  private startDrone(
    ctx: AudioContext,
    freqs: number[],
    type: OscillatorType,
    gainLevel: number,
    cutoffHz: number,
  ): void {
    if (!this.masterGain) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    droneGain.gain.linearRampToValueAtTime(gainLevel, ctx.currentTime + 1.2);

    filter.connect(droneGain);
    droneGain.connect(this.masterGain);
    this.activeNodes.push(filter, droneGain);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      osc.connect(filter);
      osc.start();
      this.activeNodes.push(osc);
    }
  }

  private triggerNote(
    ctx: AudioContext,
    freq: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number,
    cutoffHz: number,
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(180, cutoffHz * 0.35),
      now + durationSec,
    );

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.18, durationSec * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  public stop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeNodes = [];
    this.activeTrack = 'none';
  }

  public dispose(): void {
    this.stop();
    if (this.audioElSource) {
      try {
        this.audioElSource.disconnect();
      } catch {
        // Ignore
      }
      this.audioElSource = null;
    }
    this.audioEl = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}


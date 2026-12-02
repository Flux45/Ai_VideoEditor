import { AmbientVenueMood, SoundtrackMood } from '../types/cinema';

export interface SoundtrackOption {
  id: SoundtrackMood;
  label: string;
  bpm: number;
  description: string;
}

export interface AmbientVenueOption {
  id: AmbientVenueMood;
  label: string;
  shortLabel: string;
  description: string;
}

export const SOUNDTRACK_OPTIONS: SoundtrackOption[] = [
  {
    id: 'acoustic-piano-strings',
    label: 'Felt Piano & Strings',
    bpm: 72,
    description: 'Delicate felt-piano arpeggios layered over lush warm string swells.',
  },
  {
    id: 'warm-cello-ambient',
    label: 'Warm Cello & Vows Pad',
    bpm: 64,
    description: 'Deep velvety bowed cello fifths ideal for intimate vows and quiet tears.',
  },
  {
    id: 'ethereal-harp-pads',
    label: 'Golden Hour Harp',
    bpm: 78,
    description: 'Dreamy shimmering plucks and airy atmospheric analog warmth.',
  },
  {
    id: 'euphoric-celebration-pulse',
    label: 'Celebration Uplift',
    bpm: 96,
    description: 'Bright major-7th chords with warm celebratory pulse for reception & sparklers.',
  },
  {
    id: 'none',
    label: 'No Background Score',
    bpm: 0,
    description: 'Mute Track A1 musical score.',
  },
];

export const AMBIENT_VENUE_OPTIONS: AmbientVenueOption[] = [
  {
    id: 'garden-breeze-birds',
    label: 'Courtyard Breeze & Birds',
    shortLabel: 'Breeze & Birds',
    description: 'Warm outdoor silk breeze and distant golden-hour birdsong for establishing shots.',
  },
  {
    id: 'cathedral-vows-room',
    label: 'Sacred Hall & Vows Room',
    shortLabel: 'Vows Room Tone',
    description: 'Intimate candlelit sanctuary room tone that lets emotional vows breathe.',
  },
  {
    id: 'warm-crowd-applause',
    label: 'Guests Applause & Murmur',
    shortLabel: 'Crowd & Applause',
    description: 'Celebratory guest murmur and warm aisle/first-kiss applause texture.',
  },
  {
    id: 'champagne-sparkler-cheer',
    label: 'Sparkler Crackle & Toast',
    shortLabel: 'Sparklers & Toast',
    description: 'Festive evening sparkler fizz and courtyard reception atmosphere.',
  },
  {
    id: 'camera-nat-only',
    label: 'Original Camera Mic Only',
    shortLabel: 'Camera Nat Mic',
    description: 'Uses only the natural microphone audio embedded in your video clips.',
  },
  {
    id: 'none',
    label: 'No Ambient Venue Layer',
    shortLabel: 'Muted',
    description: 'Mute Track A2 ambient venue layer.',
  },
];

export function getSoundtrackLabel(mood: SoundtrackMood, customName?: string | null): string {
  if (mood === 'custom-upload') {
    return customName || 'Custom Music Track';
  }
  return SOUNDTRACK_OPTIONS.find((s) => s.id === mood)?.label || 'Felt Piano & Strings';
}

export const getSoundtrackMoodLabel = getSoundtrackLabel;

export function getAmbientVenueLabel(mood?: AmbientVenueMood, customName?: string | null): string {
  if (!mood) return 'Courtyard Breeze & Birds';
  if (mood === 'custom-ambient') {
    return customName || 'Custom Venue Ambience';
  }
  return AMBIENT_VENUE_OPTIONS.find((a) => a.id === mood)?.label || 'Courtyard Breeze & Birds';
}

export function getAmbientVenueShortLabel(mood?: AmbientVenueMood, customName?: string | null): string {
  if (!mood) return 'Breeze & Birds';
  if (mood === 'custom-ambient') {
    return customName || 'Custom Ambience';
  }
  return AMBIENT_VENUE_OPTIONS.find((a) => a.id === mood)?.shortLabel || 'Breeze & Birds';
}

// Warm cinematic chord progressions in Hz (D Major / B Minor / G Major / A Major)
const CHORD_PROGRESSIONS: Record<
  Exclude<SoundtrackMood, 'none' | 'custom-upload'>,
  {
    stepMs: number;
    chords: number[][];
    padGain: number;
    pluckGain: number;
    waveform: OscillatorType;
  }
> = {
  'acoustic-piano-strings': {
    stepMs: 900,
    chords: [
      [146.83, 220.0, 293.66, 369.99, 440.0], // Dmaj9
      [123.47, 185.0, 246.94, 293.66, 369.99], // Bm7
      [98.0, 196.0, 246.94, 293.66, 369.99], // Gmaj7
      [110.0, 220.0, 277.18, 329.63, 440.0], // Asus4->A
    ],
    padGain: 0.14,
    pluckGain: 0.12,
    waveform: 'triangle',
  },
  'warm-cello-ambient': {
    stepMs: 1150,
    chords: [
      [73.42, 146.83, 220.0, 293.66, 369.99], // Deep D5 cello
      [82.41, 164.81, 246.94, 329.63, 392.0], // Em9
      [98.0, 146.83, 246.94, 293.66, 369.99], // Gmaj7
      [110.0, 164.81, 220.0, 277.18, 329.63], // A6
    ],
    padGain: 0.18,
    pluckGain: 0.08,
    waveform: 'sawtooth',
  },
  'ethereal-harp-pads': {
    stepMs: 760,
    chords: [
      [130.81, 261.63, 329.63, 392.0, 493.88], // Cmaj7
      [110.0, 220.0, 261.63, 329.63, 392.0], // Am7
      [87.31, 174.61, 261.63, 329.63, 440.0], // Fmaj7
      [98.0, 196.0, 246.94, 349.23, 392.0], // Gsus4
    ],
    padGain: 0.13,
    pluckGain: 0.13,
    waveform: 'sine',
  },
  'euphoric-celebration-pulse': {
    stepMs: 560,
    chords: [
      [130.81, 196.0, 261.63, 329.63, 493.88],
      [98.0, 196.0, 246.94, 293.66, 440.0],
      [110.0, 220.0, 261.63, 329.63, 493.88],
      [87.31, 174.61, 220.0, 261.63, 392.0],
    ],
    padGain: 0.15,
    pluckGain: 0.14,
    waveform: 'triangle',
  },
};

const AMBIENT_PROFILES: Record<
  Exclude<AmbientVenueMood, 'none' | 'camera-nat-only' | 'custom-ambient'>,
  {
    filterType: BiquadFilterType;
    centerFreq: number;
    q: number;
    noiseBaseGain: number;
    textureIntervalMs: number;
  }
> = {
  'garden-breeze-birds': {
    filterType: 'bandpass',
    centerFreq: 520,
    q: 0.85,
    noiseBaseGain: 0.14,
    textureIntervalMs: 1100,
  },
  'cathedral-vows-room': {
    filterType: 'lowpass',
    centerFreq: 310,
    q: 0.65,
    noiseBaseGain: 0.16,
    textureIntervalMs: 1600,
  },
  'warm-crowd-applause': {
    filterType: 'bandpass',
    centerFreq: 880,
    q: 0.75,
    noiseBaseGain: 0.18,
    textureIntervalMs: 420,
  },
  'champagne-sparkler-cheer': {
    filterType: 'bandpass',
    centerFreq: 1450,
    q: 0.9,
    noiseBaseGain: 0.16,
    textureIntervalMs: 320,
  },
};

function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 4): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * durationSec;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const output = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.035;
    b6 = white * 0.115926;
  }
  return buffer;
}

/**
 * Dual-Bus Multi-Track Web Audio Engine:
 * - Bus A1: AI Musical Score (felt piano, warm cello, golden hour harp, celebration pulse, or custom song)
 * - Bus A2: Ambient Venue & Nat Sound (courtyard breeze & birds, sacred hall room tone, guest applause, sparkler crackle, or custom venue recording)
 */
class CinematicAudioEngine {
  private ctx: AudioContext | null = null;

  // Bus A1: Musical Score
  private scoreGain: GainNode | null = null;
  private scoreFilter: BiquadFilterNode | null = null;
  private stepTimer: number | null = null;
  private chordIndex = 0;
  private noteIndex = 0;
  private currentMood: SoundtrackMood = 'acoustic-piano-strings';
  private scoreVolume = 0.75;
  private isScoreMuted = false;
  private beatIntensity = 0.75;
  private customAudioEl: HTMLAudioElement | null = null;
  private customAudioSource: MediaElementAudioSourceNode | null = null;
  private customUrl: string | null = null;

  // Bus A2: Ambient Venue Soundscape
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientNoiseSource: AudioBufferSourceNode | null = null;
  private ambientNoiseBuffer: AudioBuffer | null = null;
  private ambientTextureTimer: number | null = null;
  private currentAmbientMood: AmbientVenueMood = 'garden-breeze-birds';
  private ambientVolume = 0.55;
  private isAmbientMuted = false;
  private beatAmbientIntensity = 0.65;
  private customAmbientEl: HTMLAudioElement | null = null;
  private customAmbientSource: MediaElementAudioSourceNode | null = null;
  private customAmbientUrl: string | null = null;

  private isRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();

      // Track A1 Bus
      this.scoreFilter = this.ctx.createBiquadFilter();
      this.scoreFilter.type = 'lowpass';
      this.scoreFilter.frequency.value = 1850;
      this.scoreFilter.Q.value = 0.7;

      this.scoreGain = this.ctx.createGain();
      this.scoreGain.gain.value = 0.0001;
      this.scoreFilter.connect(this.scoreGain);
      this.scoreGain.connect(this.ctx.destination);

      // Track A2 Bus
      this.ambientFilter = this.ctx.createBiquadFilter();
      this.ambientFilter.type = 'bandpass';
      this.ambientFilter.frequency.value = 520;
      this.ambientFilter.Q.value = 0.85;

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.0001;
      this.ambientFilter.connect(this.ambientGain);
      this.ambientGain.connect(this.ctx.destination);

      this.ambientNoiseBuffer = createPinkNoiseBuffer(this.ctx, 4);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyScoreGain() {
    if (!this.ctx || !this.scoreGain) return;
    const active =
      this.isRunning && !this.isScoreMuted && this.currentMood !== 'none';
    const target = active
      ? Math.max(0.0001, this.scoreVolume * (0.45 + 0.55 * this.beatIntensity))
      : 0.0001;
    this.scoreGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.22);
    if (this.scoreFilter) {
      this.scoreFilter.frequency.setTargetAtTime(
        1100 + this.beatIntensity * 1400,
        this.ctx.currentTime,
        0.3
      );
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = active
        ? Math.max(0, Math.min(1, this.scoreVolume * (0.5 + 0.5 * this.beatIntensity)))
        : 0;
    }
  }

  private applyAmbientGain() {
    if (!this.ctx || !this.ambientGain) return;
    const active =
      this.isRunning &&
      !this.isAmbientMuted &&
      this.currentAmbientMood !== 'none' &&
      this.currentAmbientMood !== 'camera-nat-only';

    const profileGain =
      this.currentAmbientMood !== 'none' &&
      this.currentAmbientMood !== 'camera-nat-only' &&
      this.currentAmbientMood !== 'custom-ambient'
        ? AMBIENT_PROFILES[this.currentAmbientMood].noiseBaseGain
        : 0.5;

    const target = active
      ? Math.max(0.0001, this.ambientVolume * this.beatAmbientIntensity * (profileGain * 4.2))
      : 0.0001;
    this.ambientGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);

    if (
      this.ambientFilter &&
      this.currentAmbientMood !== 'none' &&
      this.currentAmbientMood !== 'camera-nat-only' &&
      this.currentAmbientMood !== 'custom-ambient'
    ) {
      const prof = AMBIENT_PROFILES[this.currentAmbientMood];
      this.ambientFilter.type = prof.filterType;
      this.ambientFilter.frequency.setTargetAtTime(prof.centerFreq, this.ctx.currentTime, 0.25);
      this.ambientFilter.Q.setTargetAtTime(prof.q, this.ctx.currentTime, 0.25);
    }

    if (this.customAmbientEl) {
      this.customAmbientEl.volume =
        this.isRunning && !this.isAmbientMuted && this.currentAmbientMood === 'custom-ambient'
          ? Math.max(0, Math.min(1, this.ambientVolume * this.beatAmbientIntensity))
          : 0;
    }
  }

  // Track A1 Controls
  public setVolume(vol: number) {
    this.scoreVolume = Math.max(0, Math.min(1, vol));
    this.applyScoreGain();
  }

  public setScoreMuted(muted: boolean) {
    this.isScoreMuted = muted;
    this.applyScoreGain();
  }

  public setBeatIntensity(intensity: number) {
    this.beatIntensity = Math.max(0.2, Math.min(1, intensity));
    this.applyScoreGain();
  }

  public setCustomAudioUrl(url: string | null) {
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl.src = '';
    }
    this.customAudioSource = null;
    this.customAudioEl = null;
    this.customUrl = url;
  }

  // Track A2 Controls
  public setAmbientVolume(vol: number) {
    this.ambientVolume = Math.max(0, Math.min(1, vol));
    this.applyAmbientGain();
  }

  public setAmbientMuted(muted: boolean) {
    this.isAmbientMuted = muted;
    this.applyAmbientGain();
  }

  public setBeatAmbientIntensity(intensity: number) {
    this.beatAmbientIntensity = Math.max(0, Math.min(1, intensity));
    this.applyAmbientGain();
  }

  public setCustomAmbientUrl(url: string | null) {
    if (this.customAmbientEl) {
      this.customAmbientEl.pause();
      this.customAmbientEl.src = '';
    }
    this.customAmbientSource = null;
    this.customAmbientEl = null;
    this.customAmbientUrl = url;
  }

  public updateAmbientLayer(mood: AmbientVenueMood, beatIntensity?: number) {
    if (typeof beatIntensity === 'number') {
      this.beatAmbientIntensity = Math.max(0, Math.min(1, beatIntensity));
    }
    const moodChanged = this.currentAmbientMood !== mood;
    this.currentAmbientMood = mood;
    this.applyAmbientGain();
    if (this.isRunning && moodChanged) {
      this.startAmbientBus();
    }
  }

  private triggerAmbientTextureAccent() {
    if (!this.isRunning || !this.ctx || !this.ambientGain || this.isAmbientMuted) return;
    const mood = this.currentAmbientMood;
    if (mood === 'none' || mood === 'camera-nat-only' || mood === 'custom-ambient') return;

    const now = this.ctx.currentTime;

    if (mood === 'garden-breeze-birds') {
      // Delicate distant birdsong / wind-chime harmonic double-chirp
      const freqs = [1760, 2093, 2349, 2637];
      const f1 = freqs[Math.floor(Math.random() * freqs.length)];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.exponentialRampToValueAtTime(f1 * 1.12, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.018 * this.beatAmbientIntensity, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(g);
      g.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (mood === 'cathedral-vows-room') {
      // Deep resonant sanctuary air swell
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.03 * this.beatAmbientIntensity, now + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      osc.connect(g);
      g.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 1.55);
    } else if (mood === 'warm-crowd-applause' || mood === 'champagne-sparkler-cheer') {
      // Soft organic applause / sparkler shimmer burst
      if (!this.ambientNoiseBuffer) return;
      const burst = this.ctx.createBufferSource();
      burst.buffer = this.ambientNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value =
        mood === 'warm-crowd-applause'
          ? 1100 + Math.random() * 500
          : 2400 + Math.random() * 1200;
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      const peak = (mood === 'warm-crowd-applause' ? 0.09 : 0.07) * this.beatAmbientIntensity;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      burst.connect(bp);
      bp.connect(g);
      g.connect(this.ambientGain);
      burst.start(now, Math.random() * 2, 0.18);
    }
  }

  private startAmbientBus() {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain) return;
    this.stopAmbientBusOnly();

    const mood = this.currentAmbientMood;
    if (mood === 'none' || mood === 'camera-nat-only') {
      this.applyAmbientGain();
      return;
    }

    if (mood === 'custom-ambient') {
      if (!this.customAmbientUrl) return;
      if (!this.customAmbientEl) {
        const audio = new Audio(this.customAmbientUrl);
        audio.loop = true;
        audio.crossOrigin = 'anonymous';
        this.customAmbientEl = audio;
        try {
          this.customAmbientSource = this.ctx.createMediaElementSource(audio);
          this.customAmbientSource.connect(this.ambientGain);
        } catch {
          // fallback to element volume
        }
      }
      this.applyAmbientGain();
      void this.customAmbientEl.play().catch(() => {});
      return;
    }

    // Start continuous filtered pink-noise venue room/air bed
    if (this.ambientNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.ambientNoiseBuffer;
      src.loop = true;
      src.connect(this.ambientFilter);
      src.start(0);
      this.ambientNoiseSource = src;
    }

    this.applyAmbientGain();
    const prof = AMBIENT_PROFILES[mood];
    this.ambientTextureTimer = window.setInterval(
      () => this.triggerAmbientTextureAccent(),
      prof.textureIntervalMs
    );
  }

  private stopAmbientBusOnly() {
    if (this.ambientTextureTimer !== null) {
      window.clearInterval(this.ambientTextureTimer);
      this.ambientTextureTimer = null;
    }
    if (this.ambientNoiseSource) {
      try {
        this.ambientNoiseSource.stop();
        this.ambientNoiseSource.disconnect();
      } catch {
        // ignore
      }
      this.ambientNoiseSource = null;
    }
    if (this.customAmbientEl) {
      this.customAmbientEl.pause();
    }
  }

  private triggerSynthBeat() {
    if (!this.isRunning || !this.ctx || !this.scoreFilter) return;
    if (this.currentMood === 'none' || this.currentMood === 'custom-upload') return;

    const preset = CHORD_PROGRESSIONS[this.currentMood];
    const chord = preset.chords[this.chordIndex % preset.chords.length];
    const now = this.ctx.currentTime;

    // On first beat of each bar, bloom lush warm string pad voices
    if (this.noteIndex % 4 === 0) {
      const padFreqs = [chord[0], chord[1], chord[2]];
      padFreqs.forEach((freq, idx) => {
        if (!this.ctx || !this.scoreFilter) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = preset.waveform;
        osc.frequency.value = freq;
        osc.detune.value = idx === 1 ? -6 : idx === 2 ? 6 : 0;

        const dur = (preset.stepMs * 4) / 1000;
        const peak = (preset.padGain / padFreqs.length) * (0.65 + 0.35 * this.beatIntensity);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.65);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.4);

        osc.connect(gain);
        gain.connect(this.scoreFilter);
        osc.start(now);
        osc.stop(now + dur + 0.45);
      });
    }

    // Play delicate felt-piano / harp melodic arpeggio note
    const arpFreq = chord[(this.noteIndex % (chord.length - 1)) + 1];
    const arpOsc = this.ctx.createOscillator();
    const arpGain = this.ctx.createGain();
    arpOsc.type = 'sine';
    arpOsc.frequency.value = arpFreq;
    const pluckPeak = preset.pluckGain * (0.7 + 0.3 * this.beatIntensity);
    arpGain.gain.setValueAtTime(0.0001, now);
    arpGain.gain.linearRampToValueAtTime(pluckPeak, now + 0.03);
    arpGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    arpOsc.connect(arpGain);
    arpGain.connect(this.scoreFilter);
    arpOsc.start(now);
    arpOsc.stop(now + 1.5);

    this.noteIndex++;
    if (this.noteIndex % 4 === 0) {
      this.chordIndex = (this.chordIndex + 1) % preset.chords.length;
    }
  }

  public start(
    mood: SoundtrackMood,
    programTimeSec = 0,
    ambientMood: AmbientVenueMood = this.currentAmbientMood
  ) {
    this.currentMood = mood;
    this.currentAmbientMood = ambientMood;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopScoreTimersOnly();
    this.isRunning = true;
    this.applyScoreGain();

    // Start Track A2 Ambient Venue Bus alongside Track A1
    this.startAmbientBus();

    if (mood === 'none') {
      if (this.customAudioEl) this.customAudioEl.pause();
      return;
    }

    if (mood === 'custom-upload') {
      if (!this.customUrl) return;
      if (!this.customAudioEl) {
        const audio = new Audio(this.customUrl);
        audio.loop = true;
        audio.crossOrigin = 'anonymous';
        this.customAudioEl = audio;
        try {
          this.customAudioSource = ctx.createMediaElementSource(audio);
          if (this.scoreGain) {
            this.customAudioSource.connect(this.scoreGain);
          }
        } catch {
          // Fallback to native element volume if already routed
        }
      }
      this.customAudioEl.currentTime =
        programTimeSec % Math.max(1, this.customAudioEl.duration || 120);
      this.applyScoreGain();
      void this.customAudioEl.play().catch(() => {});
      return;
    }

    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }

    const preset = CHORD_PROGRESSIONS[mood];
    this.chordIndex =
      Math.floor(programTimeSec / ((preset.stepMs * 4) / 1000)) % preset.chords.length;
    this.noteIndex = 0;
    this.triggerSynthBeat();
    this.stepTimer = window.setInterval(() => this.triggerSynthBeat(), preset.stepMs);
  }

  private stopScoreTimersOnly() {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  public stop() {
    this.isRunning = false;
    this.stopScoreTimersOnly();
    this.stopAmbientBusOnly();
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
    this.applyScoreGain();
    this.applyAmbientGain();
  }
}

export const cinematicAudioEngine = new CinematicAudioEngine();

/**
 * Dual-Bus Multi-Track Render Audio Stream Helper for WebM MediaRecorder export:
 * Mixes Track A1 (Musical Score) and Track A2 (Ambient Venue Soundscape) into a single
 * MediaStreamAudioDestinationNode so exported `.webm` videos carry both layered tracks.
 */
export function createRenderScoreAudioTrack(
  mood: SoundtrackMood,
  volume: number,
  customAudioUrl?: string | null,
  defaultAmbientMood: AmbientVenueMood = 'garden-breeze-birds',
  ambientVolume = 0.55,
  customAmbientUrl?: string | null
): {
  stream: MediaStream | null;
  setIntensity: (intensity: number) => void;
  setAmbientState: (mood: AmbientVenueMood, intensity: number) => void;
  stop: () => void;
} {
  const scoreActive = mood !== 'none' && volume > 0.01;
  const ambientActive = defaultAmbientMood !== 'none' && ambientVolume > 0.01;
  if (!scoreActive && !ambientActive) {
    return {
      stream: null,
      setIntensity: () => {},
      setAmbientState: () => {},
      stop: () => {},
    };
  }

  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) {
    return {
      stream: null,
      setIntensity: () => {},
      setAmbientState: () => {},
      stop: () => {},
    };
  }

  const ctx = new Ctx();
  const dest = ctx.createMediaStreamDestination();

  // Bus A1: Musical Score
  const lowPass = ctx.createBiquadFilter();
  lowPass.type = 'lowpass';
  lowPass.frequency.value = 1800;

  const scoreMaster = ctx.createGain();
  scoreMaster.gain.value = scoreActive ? Math.max(0.01, volume) : 0.0001;
  lowPass.connect(scoreMaster);
  scoreMaster.connect(dest);

  // Bus A2: Ambient Venue Layer
  const ambientFilter = ctx.createBiquadFilter();
  ambientFilter.type = 'bandpass';
  ambientFilter.frequency.value = 520;
  ambientFilter.Q.value = 0.85;

  const ambientMaster = ctx.createGain();
  ambientMaster.gain.value = ambientActive ? Math.max(0.01, ambientVolume * 0.45) : 0.0001;
  ambientFilter.connect(ambientMaster);
  ambientMaster.connect(dest);

  const noiseBuf = createPinkNoiseBuffer(ctx, 4);
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = noiseBuf;
  noiseSrc.loop = true;
  noiseSrc.connect(ambientFilter);
  noiseSrc.start(0);

  let customEl: HTMLAudioElement | null = null;
  let customAmbEl: HTMLAudioElement | null = null;
  let timer: number | null = null;
  let stopped = false;

  if (customAmbientUrl) {
    customAmbEl = new Audio(customAmbientUrl);
    customAmbEl.loop = true;
    customAmbEl.crossOrigin = 'anonymous';
    try {
      const aSrc = ctx.createMediaElementSource(customAmbEl);
      aSrc.connect(ambientMaster);
      void customAmbEl.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  if (mood === 'custom-upload' && customAudioUrl) {
    customEl = new Audio(customAudioUrl);
    customEl.loop = true;
    customEl.crossOrigin = 'anonymous';
    try {
      const src = ctx.createMediaElementSource(customEl);
      src.connect(scoreMaster);
      void customEl.play().catch(() => {});
    } catch {
      // ignore
    }
  } else if (mood !== 'custom-upload' && mood !== 'none') {
    const preset = CHORD_PROGRESSIONS[mood];
    let chordIdx = 0;
    let noteIdx = 0;

    const tick = () => {
      if (stopped) return;
      const chord = preset.chords[chordIdx % preset.chords.length];
      const now = ctx.currentTime;
      if (noteIdx % 4 === 0) {
        [chord[0], chord[1], chord[2]].forEach((freq) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = preset.waveform;
          osc.frequency.value = freq;
          const dur = (preset.stepMs * 4) / 1000;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(preset.padGain / 3, now + 0.5);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.35);
          osc.connect(g);
          g.connect(lowPass);
          osc.start(now);
          osc.stop(now + dur + 0.4);
        });
      }
      const arpOsc = ctx.createOscillator();
      const arpG = ctx.createGain();
      arpOsc.type = 'sine';
      arpOsc.frequency.value = chord[(noteIdx % (chord.length - 1)) + 1];
      arpG.gain.setValueAtTime(0.0001, now);
      arpG.gain.linearRampToValueAtTime(preset.pluckGain, now + 0.03);
      arpG.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      arpOsc.connect(arpG);
      arpG.connect(lowPass);
      arpOsc.start(now);
      arpOsc.stop(now + 1.4);

      noteIdx++;
      if (noteIdx % 4 === 0) chordIdx = (chordIdx + 1) % preset.chords.length;
    };

    tick();
    timer = window.setInterval(tick, preset.stepMs);
  }

  return {
    stream: dest.stream,
    setIntensity: (intensity: number) => {
      if (!scoreActive) return;
      const clamped = Math.max(0.2, Math.min(1, intensity));
      scoreMaster.gain.setTargetAtTime(volume * (0.45 + 0.55 * clamped), ctx.currentTime, 0.22);
    },
    setAmbientState: (clipAmbientMood: AmbientVenueMood, intensity: number) => {
      const effectiveMood = clipAmbientMood || defaultAmbientMood;
      if (effectiveMood === 'none' || effectiveMood === 'camera-nat-only' || ambientVolume <= 0.01) {
        ambientMaster.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
        return;
      }
      if (effectiveMood !== 'custom-ambient') {
        const prof = AMBIENT_PROFILES[effectiveMood];
        ambientFilter.type = prof.filterType;
        ambientFilter.frequency.setTargetAtTime(prof.centerFreq, ctx.currentTime, 0.2);
        ambientFilter.Q.setTargetAtTime(prof.q, ctx.currentTime, 0.2);
      }
      const clamped = Math.max(0, Math.min(1, intensity));
      ambientMaster.gain.setTargetAtTime(
        Math.max(0.0001, ambientVolume * clamped * 0.65),
        ctx.currentTime,
        0.22
      );
    },
    stop: () => {
      stopped = true;
      if (timer !== null) window.clearInterval(timer);
      try {
        noiseSrc.stop();
      } catch {
        // ignore
      }
      if (customEl) {
        customEl.pause();
        customEl.src = '';
      }
      if (customAmbEl) {
        customAmbEl.pause();
        customAmbEl.src = '';
      }
      void ctx.close().catch(() => {});
    },
  };
}

import { SoundtrackMood } from '../types/cinema';

export interface SoundtrackOption {
  id: SoundtrackMood;
  label: string;
  bpm: number;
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
    description: 'Original camera audio only without musical underscore.',
  },
];

export function getSoundtrackLabel(mood: SoundtrackMood, customName?: string | null): string {
  if (mood === 'custom-upload') {
    return customName || 'Custom Music Track';
  }
  return SOUNDTRACK_OPTIONS.find((s) => s.id === mood)?.label || 'Felt Piano & Strings';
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

/**
 * Live Web Audio Cinematic Score Engine:
 * Plays warm, dynamic wedding underscore synchronized with Program Monitor playback,
 * swelling intensity automatically per storyboard beat, or plays user-uploaded audio.
 */
class CinematicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private lowPass: BiquadFilterNode | null = null;
  private stepTimer: number | null = null;
  private chordIndex = 0;
  private noteIndex = 0;
  private isRunning = false;
  private currentMood: SoundtrackMood = 'acoustic-piano-strings';
  private userVolume = 0.72;
  private beatIntensity = 0.75;
  private customAudioEl: HTMLAudioElement | null = null;
  private customAudioSource: MediaElementAudioSourceNode | null = null;
  private customUrl: string | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.lowPass = this.ctx.createBiquadFilter();
      this.lowPass.type = 'lowpass';
      this.lowPass.frequency.value = 1850;
      this.lowPass.Q.value = 0.7;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      this.lowPass.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyTargetGain() {
    if (!this.ctx || !this.masterGain) return;
    const target =
      this.isRunning && this.currentMood !== 'none'
        ? Math.max(0.0001, this.userVolume * (0.45 + 0.55 * this.beatIntensity))
        : 0.0001;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.22);
    if (this.lowPass) {
      this.lowPass.frequency.setTargetAtTime(
        1100 + this.beatIntensity * 1400,
        this.ctx.currentTime,
        0.3
      );
    }
  }

  public setVolume(vol: number) {
    this.userVolume = Math.max(0, Math.min(1, vol));
    if (this.customAudioEl) {
      this.customAudioEl.volume = Math.max(0, Math.min(1, this.userVolume * (0.5 + 0.5 * this.beatIntensity)));
    }
    this.applyTargetGain();
  }

  public setBeatIntensity(intensity: number) {
    this.beatIntensity = Math.max(0.25, Math.min(1, intensity));
    if (this.customAudioEl) {
      this.customAudioEl.volume = Math.max(0, Math.min(1, this.userVolume * (0.5 + 0.5 * this.beatIntensity)));
    }
    this.applyTargetGain();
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

  private triggerSynthBeat() {
    if (!this.isRunning || !this.ctx || !this.lowPass) return;
    if (this.currentMood === 'none' || this.currentMood === 'custom-upload') return;

    const preset = CHORD_PROGRESSIONS[this.currentMood];
    const chord = preset.chords[this.chordIndex % preset.chords.length];
    const now = this.ctx.currentTime;

    // On first beat of each bar, bloom lush warm string pad voices
    if (this.noteIndex % 4 === 0) {
      const padFreqs = [chord[0], chord[1], chord[2]];
      padFreqs.forEach((freq, idx) => {
        if (!this.ctx || !this.lowPass) return;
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
        gain.connect(this.lowPass);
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
    arpGain.connect(this.lowPass);
    arpOsc.start(now);
    arpOsc.stop(now + 1.5);

    this.noteIndex++;
    if (this.noteIndex % 4 === 0) {
      this.chordIndex = (this.chordIndex + 1) % preset.chords.length;
    }
  }

  public start(mood: SoundtrackMood, programTimeSec = 0) {
    this.currentMood = mood;
    if (mood === 'none') {
      this.stop();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopTimersOnly();
    this.isRunning = true;
    this.applyTargetGain();

    if (mood === 'custom-upload' && this.customUrl) {
      if (!this.customAudioEl) {
        const audio = new Audio(this.customUrl);
        audio.loop = true;
        audio.crossOrigin = 'anonymous';
        this.customAudioEl = audio;
        try {
          this.customAudioSource = ctx.createMediaElementSource(audio);
          if (this.masterGain) {
            this.customAudioSource.connect(this.masterGain);
          }
        } catch {
          // Fallback to native element volume if already routed
        }
      }
      this.customAudioEl.currentTime = programTimeSec % Math.max(1, this.customAudioEl.duration || 120);
      this.customAudioEl.volume = Math.max(0, Math.min(1, this.userVolume));
      void this.customAudioEl.play().catch(() => {});
      return;
    }

    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }

    const preset = CHORD_PROGRESSIONS[mood];
    this.chordIndex = Math.floor(programTimeSec / ((preset.stepMs * 4) / 1000)) % preset.chords.length;
    this.noteIndex = 0;
    this.triggerSynthBeat();
    this.stepTimer = window.setInterval(() => this.triggerSynthBeat(), preset.stepMs);
  }

  private stopTimersOnly() {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  public stop() {
    this.isRunning = false;
    this.stopTimersOnly();
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
    this.applyTargetGain();
  }
}

export const cinematicAudioEngine = new CinematicAudioEngine();

/**
 * Offline/Real-time Render Audio Stream Helper for WebM MediaRecorder export:
 * Generates synchronized background score audio routed directly into a MediaStreamAudioDestinationNode
 * so exported `.webm` reels carry real cinematic background music!
 */
export function createRenderScoreAudioTrack(
  mood: SoundtrackMood,
  volume: number,
  customAudioUrl?: string | null
): {
  stream: MediaStream | null;
  setIntensity: (intensity: number) => void;
  stop: () => void;
} {
  if (mood === 'none' || volume <= 0.01) {
    return { stream: null, setIntensity: () => {}, stop: () => {} };
  }

  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return { stream: null, setIntensity: () => {}, stop: () => {} };

  const ctx = new Ctx();
  const dest = ctx.createMediaStreamDestination();
  const lowPass = ctx.createBiquadFilter();
  lowPass.type = 'lowpass';
  lowPass.frequency.value = 1800;

  const master = ctx.createGain();
  master.gain.value = Math.max(0.01, volume);
  lowPass.connect(master);
  master.connect(dest);

  let customEl: HTMLAudioElement | null = null;
  let timer: number | null = null;
  let stopped = false;

  if (mood === 'custom-upload' && customAudioUrl) {
    customEl = new Audio(customAudioUrl);
    customEl.loop = true;
    customEl.crossOrigin = 'anonymous';
    try {
      const src = ctx.createMediaElementSource(customEl);
      src.connect(master);
      void customEl.play().catch(() => {});
    } catch {
      // ignore
    }
  } else if (mood !== 'custom-upload') {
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
      const clamped = Math.max(0.25, Math.min(1, intensity));
      master.gain.setTargetAtTime(volume * (0.45 + 0.55 * clamped), ctx.currentTime, 0.25);
    },
    stop: () => {
      stopped = true;
      if (timer !== null) window.clearInterval(timer);
      if (customEl) {
        customEl.pause();
        customEl.src = '';
      }
      void ctx.close().catch(() => {});
    },
  };
}

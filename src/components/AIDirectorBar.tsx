import React, { useRef } from 'react';
import { Clapperboard, Loader2, Music, Upload, Volume2 } from 'lucide-react';
import {
  AssembledReel,
  PacingStyle,
  SoundtrackMood,
  StoryMoodFormat,
} from '../types/cinema';
import { SOUNDTRACK_OPTIONS, getSoundtrackLabel } from '../utils/cinematicAudio';

interface AIDirectorBarProps {
  prompt: string;
  onChangePrompt: (val: string) => void;
  pacing: PacingStyle;
  onChangePacing: (p: PacingStyle) => void;
  storyMoodFormat: StoryMoodFormat;
  onChangeStoryMoodFormat: (m: StoryMoodFormat) => void;
  soundtrackMood: SoundtrackMood;
  onChangeSoundtrackMood: (s: SoundtrackMood) => void;
  soundtrackVolume: number;
  onChangeSoundtrackVolume: (vol: number) => void;
  customAudioName: string | null;
  onUploadCustomAudio: (file: File) => void;
  targetDuration: number;
  onChangeTargetDuration: (sec: number) => void;
  onAssembleReel: () => void;
  isAssembling: boolean;
  assembleError: string | null;
  analyzedCount: number;
  totalAssetsCount: number;
  assembledReel: AssembledReel | null;
}

const DIRECTOR_PRESETS: Array<{
  title: string;
  mood: StoryMoodFormat;
  soundtrack: SoundtrackMood;
  pacing: PacingStyle;
  prompt: string;
}> = [
  {
    title: 'Golden Hour Love Story & Vows',
    mood: 'cinematic-love-story',
    soundtrack: 'acoustic-piano-strings',
    pacing: 'cinematic-build',
    prompt:
      'Direct a multi-act romantic wedding storyboard opening with a center title card over the golden hour venue, slowing to 0.75x for tearful vows with poetic quote overlays, and cresting at the first kiss.',
  },
  {
    title: 'Editorial Fine-Art Monograph',
    mood: 'editorial-monograph',
    soundtrack: 'ethereal-harp-pads',
    pacing: 'slow-emotional',
    prompt:
      'Craft an editorial fine-art monograph sequence with chapter headers, lingering macro ring details, gentle Ken Burns framing, and poetic serif wedding typography.',
  },
  {
    title: 'Sacred Vows & Emotional Tears',
    mood: 'intimate-vows',
    soundtrack: 'warm-cello-ambient',
    pacing: 'slow-emotional',
    prompt:
      'Direct an intimate slow-motion vows film focusing on heartfelt expressions, clasped hands, warm cello underscore swells, and tender vow subtitles.',
  },
  {
    title: 'Euphoric Sparkler Celebration',
    mood: 'euphoric-celebration',
    soundtrack: 'euphoric-celebration-pulse',
    pacing: 'upbeat-celebration',
    prompt:
      'Assemble a joyful high-energy celebration storyboard moving from the aisle applause and petal kiss into an upbeat sparkler first dance finale.',
  },
];

const STORY_MOOD_FORMATS: Array<{ id: StoryMoodFormat; label: string }> = [
  { id: 'cinematic-love-story', label: 'Cinematic Love Story' },
  { id: 'editorial-monograph', label: 'Editorial Monograph' },
  { id: 'intimate-vows', label: 'Intimate Vows' },
  { id: 'euphoric-celebration', label: 'Euphoric Celebration' },
];

const PACING_OPTIONS: Array<{ id: PacingStyle; label: string }> = [
  { id: 'slow-emotional', label: 'Slow Emotional' },
  { id: 'cinematic-build', label: 'Cinematic Build' },
  { id: 'upbeat-celebration', label: 'Upbeat Celebration' },
];

const DURATION_OPTIONS = [20, 30, 45, 60];

export const AIDirectorBar: React.FC<AIDirectorBarProps> = ({
  prompt,
  onChangePrompt,
  pacing,
  onChangePacing,
  storyMoodFormat,
  onChangeStoryMoodFormat,
  soundtrackMood,
  onChangeSoundtrackMood,
  soundtrackVolume,
  onChangeSoundtrackVolume,
  customAudioName,
  onUploadCustomAudio,
  targetDuration,
  onChangeTargetDuration,
  onAssembleReel,
  isAssembling,
  assembleError,
  analyzedCount,
  totalAssetsCount,
  assembledReel,
}) => {
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <section
      id="ai-director-section"
      aria-label="AI Wedding Cinematographer and Storyboard Director Studio"
      className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 flex flex-col gap-4"
    >
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onUploadCustomAudio(f);
        }}
        className="hidden"
      />

      {/* Top Row: Title + Pacing & Target Duration */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            AI Wedding Cinematographer & Storyboard Director
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Directs multi-act wedding storyboards with emotional text overlays, 0.75× slow-motion vow beats, color LUT grading, and live background music swells across your {analyzedCount} of {totalAssetsCount} analyzed assets.
          </p>
        </div>

        {/* Pacing & Target Duration Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
            {PACING_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePacing(opt.id)}
                className={`min-h-[38px] px-3 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  pacing === opt.id
                    ? 'bg-zinc-700 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
            {DURATION_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChangeTargetDuration(sec)}
                className={`min-h-[38px] px-2.5 text-xs font-mono tabular-nums font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  targetDuration === sec
                    ? 'bg-zinc-700 text-amber-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Storyboard Mood Format & Background Music Score Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {/* Storyboard Mood Format Selector */}
        <div className="rounded-xl bg-[#0b0b0f] border border-zinc-800/80 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Storyboard Mood Format</span>
            <span className="text-zinc-500">Controls act structure, speed & title style</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {STORY_MOOD_FORMATS.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => onChangeStoryMoodFormat(fmt.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  storyMoodFormat === fmt.id
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Background Music Score & Volume Mixer */}
        <div className="rounded-xl bg-[#0b0b0f] border border-zinc-800/80 p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-zinc-300 font-medium">
              <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Background Score · {getSoundtrackLabel(soundtrackMood, customAudioName)}</span>
            </div>
            <div className="flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={soundtrackVolume}
                onChange={(e) => onChangeSoundtrackVolume(Number(e.target.value))}
                aria-label="Background music volume"
                className="w-24 accent-amber-500 cursor-pointer"
              />
              <span className="font-mono tabular-nums text-zinc-400 w-9 text-right">
                {Math.round(soundtrackVolume * 100)}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SOUNDTRACK_OPTIONS.map((score) => (
              <button
                key={score.id}
                type="button"
                onClick={() => onChangeSoundtrackMood(score.id)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  soundtrackMood === score.id
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                }`}
              >
                {score.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                soundtrackMood === 'custom-upload'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  : 'bg-zinc-900 text-zinc-300 hover:text-zinc-100 border border-zinc-800'
              }`}
            >
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>{customAudioName ? `Track: ${customAudioName.slice(0, 16)}` : 'Upload Song'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Prompt Input & Assemble CTA */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => onChangePrompt(e.target.value)}
          placeholder="Example: Direct a 35-second emotional wedding storyboard with romantic vow text overlays, 0.75x slow-motion on the bridal entry and first kiss, and a swelling piano-and-strings score..."
          className="flex-1 min-h-[56px] rounded-xl bg-[#09090c] border border-zinc-800 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70 resize-none"
        />
        <button
          type="button"
          onClick={onAssembleReel}
          disabled={isAssembling || !prompt.trim() || totalAssetsCount === 0}
          className="inline-flex items-center justify-center gap-2.5 min-h-[52px] px-6 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-sm font-semibold whitespace-nowrap shrink-0 active:scale-[0.98] transition-all duration-150"
        >
          {isAssembling ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Directing Storyboard...</span>
            </>
          ) : (
            <>
              <Clapperboard className="w-4 h-4" />
              <span>Direct Storyboard Cut</span>
            </>
          )}
        </button>
      </div>

      {/* Curated Cinematographer Brief Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500 mr-1">Director treatments:</span>
        {DIRECTOR_PRESETS.map((preset, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              onChangeStoryMoodFormat(preset.mood);
              onChangeSoundtrackMood(preset.soundtrack);
              onChangePacing(preset.pacing);
              onChangePrompt(preset.prompt);
            }}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800/80 text-xs text-zinc-300 text-left transition-colors whitespace-nowrap shrink-0"
          >
            {preset.title}
          </button>
        ))}
      </div>

      {/* Error Message */}
      {assembleError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-sm text-rose-200"
        >
          {assembleError}
        </div>
      )}

      {/* Director Story Arc Summary (Clean Unboxed Editorial Row) */}
      {assembledReel && (
        <div className="pt-3 border-t border-zinc-800/70 flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
              <span className="font-display text-sm font-semibold text-zinc-100">
                {assembledReel.reelTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">
                {STORY_MOOD_FORMATS.find((f) => f.id === (assembledReel.storyMoodFormat || storyMoodFormat))?.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{assembledReel.clips.length} Storyboard Beats</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              {assembledReel.storyArcSummary}
            </p>
          </div>
          <div className="flex items-start gap-2 text-xs text-zinc-400 shrink-0 max-w-sm">
            <Music className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-zinc-200 font-medium">Active Score:</strong>{' '}
              {getSoundtrackLabel(soundtrackMood, customAudioName)} · {assembledReel.musicMoodSuggestion}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};

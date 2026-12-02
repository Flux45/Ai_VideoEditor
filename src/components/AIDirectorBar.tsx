import React from 'react';
import { Clapperboard, Loader2, Music } from 'lucide-react';
import { AssembledReel, PacingStyle } from '../types/cinema';

interface AIDirectorBarProps {
  prompt: string;
  onChangePrompt: (val: string) => void;
  pacing: PacingStyle;
  onChangePacing: (p: PacingStyle) => void;
  targetDuration: number;
  onChangeTargetDuration: (sec: number) => void;
  onAssembleReel: () => void;
  isAssembling: boolean;
  assembleError: string | null;
  analyzedCount: number;
  totalAssetsCount: number;
  assembledReel: AssembledReel | null;
}

const DIRECTOR_PRESETS = [
  'Create a 35s emotional slow-burn teaser starting with the sunset venue, building through tearful vows, and climaxing at the first kiss.',
  'Assemble an energetic 30s celebration reel focusing on the bridal entry, ring exchange detail, petal kiss, and sparkler first dance.',
  'Direct an intimate 25s vows-and-details micro-story prioritizing close-up emotional expressions and golden hour framing.',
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
  targetDuration,
  onChangeTargetDuration,
  onAssembleReel,
  isAssembling,
  assembleError,
  analyzedCount,
  totalAssetsCount,
  assembledReel,
}) => {
  return (
    <section
      id="ai-director-section"
      aria-label="AI Wedding Cinematographer Prompt Studio"
      className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            AI Wedding Cinematographer
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Describe the story arc or shots you want — the AI selects peak emotional moments, trims In/Out handles, and builds a playable highlight cut from your {analyzedCount} of {totalAssetsCount} analyzed assets.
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

      {/* Prompt Input & Assemble CTA */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => onChangePrompt(e.target.value)}
          placeholder="Example: Act as a wedding cinematographer and cut a 35-second emotional highlight moving from the golden hour palace drone shot to tearful vows and the first kiss..."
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
              <span>Directing Shots...</span>
            </>
          ) : (
            <>
              <Clapperboard className="w-4 h-4" />
              <span>Assemble Highlight Cut</span>
            </>
          )}
        </button>
      </div>

      {/* Quick Prompt Starters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500 mr-1">Quick briefs:</span>
        {DIRECTOR_PRESETS.map((preset, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => onChangePrompt(preset)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800/80 text-xs text-zinc-300 text-left transition-colors truncate max-w-full sm:max-w-[340px]"
          >
            {preset}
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
            <h3 className="font-display text-sm font-semibold text-zinc-100">
              {assembledReel.reelTitle}
            </h3>
            <p className="text-xs leading-relaxed text-zinc-300">
              {assembledReel.storyArcSummary}
            </p>
          </div>
          <div className="flex items-start gap-2 text-xs text-zinc-400 shrink-0 max-w-sm">
            <Music className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-zinc-200 font-medium">Score cue:</strong>{' '}
              {assembledReel.musicMoodSuggestion}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};

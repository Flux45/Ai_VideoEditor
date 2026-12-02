import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Trash2,
  SlidersHorizontal,
  Film,
} from 'lucide-react';
import { MediaAsset, TimelineClip, TransitionType } from '../types/cinema';
import { formatSMPTE, formatShortDuration } from '../utils/mediaProcessor';

interface TouchTimelineProps {
  clips: TimelineClip[];
  assetMap: Map<string, MediaAsset>;
  programTime: number;
  totalDuration: number;
  activeClipIndex: number;
  selectedClipId: string | null;
  onSelectClip: (clipId: string, startTimeSec: number) => void;
  onSeekProgram: (sec: number) => void;
  onMoveClip: (clipId: string, direction: -1 | 1) => void;
  onAdjustDuration: (clipId: string, deltaSec: number) => void;
  onCycleTransition: (clipId: string) => void;
  onRemoveClip: (clipId: string) => void;
}

const TRANSITION_LABELS: Record<TransitionType, string> = {
  'cross-dissolve': 'Cross-Dissolve',
  'hard-cut': 'Hard Cut',
  'dip-to-black': 'Dip to Black',
};

export const TouchTimeline: React.FC<TouchTimelineProps> = ({
  clips,
  assetMap,
  programTime,
  totalDuration,
  activeClipIndex,
  selectedClipId,
  onSelectClip,
  onSeekProgram,
  onMoveClip,
  onAdjustDuration,
  onCycleTransition,
  onRemoveClip,
}) => {
  // Compute cumulative start timestamps for each shot
  const clipRanges = clips.reduce<Array<{ clip: TimelineClip; start: number; end: number }>>(
    (acc, clip) => {
      const start = acc.length > 0 ? acc[acc.length - 1].end : 0;
      acc.push({ clip, start, end: start + clip.duration });
      return acc;
    },
    []
  );

  const selectedEntry =
    clipRanges.find((c) => c.clip.id === selectedClipId) ||
    clipRanges[activeClipIndex] ||
    null;

  const tickCount = 6;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) =>
    totalDuration > 0 ? (totalDuration / tickCount) * i : i * 5
  );

  return (
    <section
      id="timeline-section"
      aria-label="Touch-first multi-track highlight timeline"
      className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 flex flex-col gap-4"
    >
      {/* Header & Selected Clip Quick Edit Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Highlight Sequence Timeline
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-0.5">
            <span className="font-mono tabular-nums">{clips.length} Shots</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Total {formatSMPTE(totalDuration)} ({formatShortDuration(totalDuration)})
            </span>
            <span aria-hidden="true">·</span>
            <span>Drag amber scrubber or tap any shot to refine timing</span>
          </div>
        </div>

        {/* Selected Shot Tactile Editing Controls */}
        {selectedEntry && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onMoveClip(selectedEntry.clip.id, -1)}
              aria-label="Move shot earlier"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onMoveClip(selectedEntry.clip.id, 1)}
              aria-label="Move shot later"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onAdjustDuration(selectedEntry.clip.id, -0.5)}
              aria-label="Trim 0.5 seconds shorter"
              className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono tabular-nums transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>0.5s</span>
            </button>
            <button
              type="button"
              onClick={() => onAdjustDuration(selectedEntry.clip.id, 0.5)}
              aria-label="Extend 0.5 seconds longer"
              className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono tabular-nums transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>0.5s</span>
            </button>

            <button
              type="button"
              onClick={() => onCycleTransition(selectedEntry.clip.id)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              <span>{TRANSITION_LABELS[selectedEntry.clip.transitionType]}</span>
            </button>

            <button
              type="button"
              onClick={() => onRemoveClip(selectedEntry.clip.id)}
              aria-label="Remove shot from timeline"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-rose-950/70 hover:text-rose-300 text-zinc-400 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* LARGE TABLET THUMB-FRIENDLY PLAYHEAD SCRUBBER */}
      <div className="rounded-xl bg-[#09090c] border border-zinc-800/80 px-4 py-3">
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500 mb-2">
          {ticks.map((t, idx) => (
            <span key={idx}>{formatSMPTE(t)}</span>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(0.1, totalDuration)}
          step={0.05}
          value={Math.min(programTime, Math.max(0.1, totalDuration))}
          disabled={clips.length === 0}
          onChange={(e) => onSeekProgram(Number(e.target.value))}
          aria-label="Timeline playhead scrubber"
          className="cinema-scrubber w-full h-10"
        />
      </div>

      {/* TRACK V1: VISUAL FILMSTRIP SEQUENCE */}
      {clips.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-[#0b0b0f] py-10 px-4 text-center flex flex-col items-center gap-2">
          <Film className="w-7 h-7 text-zinc-600" />
          <p className="text-sm text-zinc-300">Timeline is empty</p>
          <p className="text-xs text-zinc-500 max-w-md">
            Enter a cinematography prompt above to auto-assemble a highlight reel, or add individual trimmed sub-clips from the Source Monitor.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="flex items-stretch gap-2.5 min-w-max">
            {clipRanges.map(({ clip, start }, index) => {
              const asset = assetMap.get(clip.assetId);
              const isPlayingHere = index === activeClipIndex;
              const isSelected = selectedEntry?.clip.id === clip.id;
              const widthPx = Math.max(196, Math.round(clip.duration * 46));

              return (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() => onSelectClip(clip.id, start)}
                  style={{ width: `${widthPx}px` }}
                  className={`group text-left rounded-xl overflow-hidden border transition-all duration-150 flex flex-col shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    isSelected
                      ? 'border-amber-500 bg-[#17161a]'
                      : isPlayingHere
                      ? 'border-amber-500/50 bg-[#141418]'
                      : 'border-zinc-800 bg-[#0d0d11] hover:border-zinc-700'
                  }`}
                >
                  {/* Filmstrip Preview Band */}
                  <div className="relative h-24 w-full bg-black overflow-hidden">
                    {asset?.thumbnailUrl ? (
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.aiMetadata?.momentLabel || asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-600">
                        <Film className="w-5 h-5" />
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 py-1.5 flex items-center justify-between">
                      <span className="font-mono text-[11px] tabular-nums text-amber-300 font-medium">
                        {String(index + 1).padStart(2, '0')} · {formatShortDuration(clip.duration)}
                      </span>
                      <span className="text-[11px] text-zinc-300 truncate ml-2">
                        {TRANSITION_LABELS[clip.transitionType]}
                      </span>
                    </div>
                  </div>

                  {/* Director Track D1 Metadata (Unboxed Clean Text) */}
                  <div className="p-2.5 flex flex-col gap-1 flex-1">
                    <p className="text-xs font-medium text-zinc-100 truncate">
                      {asset?.aiMetadata?.momentLabel || asset?.name || 'Missing Clip'}
                    </p>
                    <p className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                      {clip.directorRationale}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};

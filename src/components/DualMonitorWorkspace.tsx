import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Plus,
  Sparkles,
  Subtitles,
  Film,
  Loader2,
} from 'lucide-react';
import {
  AspectRatio,
  LutPreset,
  MediaAsset,
  TimelineClip,
} from '../types/cinema';
import {
  formatSMPTE,
  formatShortDuration,
  getLutCssFilter,
  getLutLabel,
} from '../utils/mediaProcessor';

interface DualMonitorWorkspaceProps {
  sourceAsset: MediaAsset | null;
  sourcePlaybackUrl: string | null;
  isLoadingSourceUrl: boolean;
  onSourceMetadataDecoded: (assetId: string, duration: number, width: number, height: number) => void;
  onUpdateSourceTrim: (assetId: string, inSec: number, outSec: number) => void;
  onAddSubClipToTimeline: (asset: MediaAsset, inSec: number, outSec: number) => void;
  onAnalyzeSingleAsset: (assetId: string) => void;
  timelineClips: TimelineClip[];
  assetMap: Map<string, MediaAsset>;
  programPlaybackUrl: string | null;
  programTime: number;
  totalDuration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeekProgram: (sec: number) => void;
  onStepClip: (direction: -1 | 1) => void;
  activeClipIndex: number;
  activeClipLocalTime: number;
  aspectRatio: AspectRatio;
  onChangeAspectRatio: (ar: AspectRatio) => void;
  lut: LutPreset;
  onChangeLut: (lut: LutPreset) => void;
  showCaptions: boolean;
  onToggleCaptions: () => void;
}

const ASPECT_RATIOS: AspectRatio[] = ['16:9', '2.39:1', '9:16'];
const LUTS: LutPreset[] = ['natural', 'kodak-2383', 'airy-editorial', 'moody-anamorphic'];

export const DualMonitorWorkspace: React.FC<DualMonitorWorkspaceProps> = ({
  sourceAsset,
  sourcePlaybackUrl,
  isLoadingSourceUrl,
  onSourceMetadataDecoded,
  onUpdateSourceTrim,
  onAddSubClipToTimeline,
  onAnalyzeSingleAsset,
  timelineClips,
  assetMap,
  programPlaybackUrl,
  programTime,
  totalDuration,
  isPlaying,
  onTogglePlay,
  onSeekProgram,
  onStepClip,
  activeClipIndex,
  activeClipLocalTime,
  aspectRatio,
  onChangeAspectRatio,
  lut,
  onChangeLut,
  showCaptions,
  onToggleCaptions,
}) => {
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const programVideoRef = useRef<HTMLVideoElement | null>(null);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const [sourceCurrentTime, setSourceCurrentTime] = useState(0);
  const [sourceImgError, setSourceImgError] = useState(false);
  const [programImgError, setProgramImgError] = useState(false);

  const effectiveSourceDuration = Math.max(sourceAsset?.duration || 5, 1.5);
  const trimIn = sourceAsset?.aiMetadata?.recommendedIn ?? 0;
  const trimOut = Math.min(
    effectiveSourceDuration,
    sourceAsset?.aiMetadata?.recommendedOut ?? Math.min(effectiveSourceDuration, 5)
  );

  useEffect(() => {
    setSourcePlaying(false);
    setSourceCurrentTime(trimIn);
    setSourceImgError(false);
    if (sourceVideoRef.current && sourceAsset?.type === 'video') {
      sourceVideoRef.current.pause();
      sourceVideoRef.current.currentTime = trimIn;
    }
  }, [sourceAsset?.id]);

  const activeClip = timelineClips[activeClipIndex] || null;
  const activeProgramAsset = activeClip ? assetMap.get(activeClip.assetId) || null : null;

  useEffect(() => {
    setProgramImgError(false);
  }, [activeProgramAsset?.id, programPlaybackUrl]);

  // Synchronize Program Monitor <video> element with timeline playhead
  useEffect(() => {
    const vid = programVideoRef.current;
    if (!vid || !activeClip || activeProgramAsset?.type !== 'video' || !programPlaybackUrl) return;
    const maxVidDur = activeProgramAsset.duration > 0 ? activeProgramAsset.duration : vid.duration || 30;
    const targetSec = activeClip.inPoint + activeClipLocalTime;
    if (Math.abs(vid.currentTime - targetSec) > 0.35) {
      vid.currentTime = Math.min(maxVidDur, Math.max(0, targetSec));
    }
    if (isPlaying && vid.paused) {
      vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [
    isPlaying,
    activeClip?.id,
    activeClipLocalTime,
    activeProgramAsset?.id,
    activeProgramAsset?.type,
    activeProgramAsset?.duration,
    programPlaybackUrl,
  ]);

  const handleToggleSourcePlay = () => {
    if (!sourceAsset || sourceAsset.type !== 'video' || !sourceVideoRef.current) return;
    const v = sourceVideoRef.current;
    if (sourcePlaying) {
      v.pause();
      setSourcePlaying(false);
    } else {
      if (v.currentTime < trimIn || v.currentTime >= trimOut) {
        v.currentTime = trimIn;
      }
      v.play().catch(() => {});
      setSourcePlaying(true);
    }
  };

  const handleSourceTimeUpdate = () => {
    if (!sourceVideoRef.current) return;
    const ct = sourceVideoRef.current.currentTime;
    setSourceCurrentTime(ct);
    if (sourcePlaying && ct >= trimOut) {
      sourceVideoRef.current.currentTime = trimIn;
    }
  };

  const handleScrubSource = (val: number) => {
    setSourceCurrentTime(val);
    if (sourceVideoRef.current) {
      sourceVideoRef.current.currentTime = val;
    }
  };

  const lutFilter = getLutCssFilter(lut);

  const getKenBurnsClass = () => {
    if (!activeClip || activeProgramAsset?.type === 'video' || !isPlaying) return '';
    if (activeClip.motionEffect === 'ken-burns-zoom-in') return 'kb-zoom-in';
    if (activeClip.motionEffect === 'ken-burns-pan-right') return 'kb-pan-right';
    if (activeClip.motionEffect === 'ken-burns-zoom-out') return 'kb-zoom-out';
    return '';
  };

  const getTransitionOpacity = () => {
    if (!activeClip) return 1;
    if (activeClip.transitionType === 'cross-dissolve' && activeClipLocalTime < 0.35) {
      return Math.max(0.2, activeClipLocalTime / 0.35);
    }
    if (activeClip.transitionType === 'dip-to-black') {
      if (activeClipLocalTime < 0.35) return Math.max(0.1, activeClipLocalTime / 0.35);
      if (activeClip.duration - activeClipLocalTime < 0.4) {
        return Math.max(0.05, (activeClip.duration - activeClipLocalTime) / 0.4);
      }
    }
    return 1;
  };

  const resolvedSourceImg = sourcePlaybackUrl || sourceAsset?.thumbnailUrl || '';
  const resolvedProgramImg = programPlaybackUrl || activeProgramAsset?.thumbnailUrl || '';

  return (
    <section
      aria-label="Dual cinema preview monitors"
      className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-stretch"
    >
      {/* LEFT BAY: SOURCE CLIP INSPECTOR */}
      <div className="flex flex-col rounded-2xl bg-[#111115] border border-zinc-800/80 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-zinc-800/70">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-zinc-100 truncate">
              Source Clip Inspector
            </h2>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {sourceAsset
                ? `${sourceAsset.folderPath} / ${sourceAsset.name}`
                : 'Select a wedding clip or still from the Media Pool'}
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-zinc-300 shrink-0">
            {sourceAsset ? formatSMPTE(sourceCurrentTime) : '00:00:00:00'}
          </span>
        </div>

        {/* Source Video/Photo Canvas */}
        <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
          {sourceAsset ? (
            isLoadingSourceUrl && !sourcePlaybackUrl ? (
              <div className="flex flex-col items-center justify-center gap-2 text-zinc-400 p-6">
                <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                <span className="text-xs">Opening file stream from external drive...</span>
              </div>
            ) : sourceAsset.type === 'video' && sourcePlaybackUrl ? (
              <video
                ref={sourceVideoRef}
                src={sourcePlaybackUrl}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (Number.isFinite(el.duration) && el.duration > 0) {
                    onSourceMetadataDecoded(
                      sourceAsset.id,
                      Number(el.duration.toFixed(1)),
                      el.videoWidth || 1920,
                      el.videoHeight || 1080
                    );
                  }
                }}
                onTimeUpdate={handleSourceTimeUpdate}
                onEnded={() => setSourcePlaying(false)}
                playsInline
                className="w-full h-full object-contain"
              />
            ) : resolvedSourceImg && !sourceImgError ? (
              <img
                src={resolvedSourceImg}
                alt={sourceAsset.aiMetadata?.momentLabel || sourceAsset.name}
                referrerPolicy="no-referrer"
                onError={() => setSourceImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 text-zinc-500 p-6 text-center">
                <Film className="w-8 h-8 text-zinc-600" />
                <span className="text-sm text-zinc-300">{sourceAsset.name}</span>
              </div>
            )
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-zinc-500 p-6 text-center">
              <Film className="w-8 h-8 text-zinc-700" />
              <p className="text-sm text-zinc-400">No clip selected</p>
            </div>
          )}

          {/* Measured bottom scrim showing unboxed AI metadata */}
          {sourceAsset?.aiMetadata && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-8 pb-3">
              <p className="text-sm font-medium text-zinc-100 truncate">
                {sourceAsset.aiMetadata.momentLabel}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-300 mt-0.5">
                <span>{sourceAsset.aiMetadata.momentCategory}</span>
                <span aria-hidden="true">·</span>
                <span>{sourceAsset.aiMetadata.emotionTone}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Emotion {sourceAsset.aiMetadata.emotionIntensity}%
                </span>
                <span aria-hidden="true">·</span>
                <span>{sourceAsset.aiMetadata.shotScale}</span>
              </div>
            </div>
          )}
        </div>

        {/* Source Touch Trim Controls & Actions */}
        <div className="p-4 flex flex-col gap-3.5 bg-[#0e0e12]">
          {sourceAsset ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>In Point</span>
                    <span className="font-mono tabular-nums text-amber-400">
                      {formatShortDuration(trimIn)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.5, effectiveSourceDuration - 1)}
                    step={0.1}
                    value={trimIn}
                    onChange={(e) => {
                      const nextIn = Number(e.target.value);
                      const nextOut = Math.max(nextIn + 1, trimOut);
                      onUpdateSourceTrim(
                        sourceAsset.id,
                        nextIn,
                        Math.min(effectiveSourceDuration, nextOut)
                      );
                      handleScrubSource(nextIn);
                    }}
                    className="cinema-scrubber w-full h-8"
                    aria-label="Clip in point"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Out Point</span>
                    <span className="font-mono tabular-nums text-amber-400">
                      {formatShortDuration(trimOut)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(effectiveSourceDuration, trimIn + 1)}
                    max={effectiveSourceDuration}
                    step={0.1}
                    value={trimOut}
                    onChange={(e) => {
                      const nextOut = Number(e.target.value);
                      onUpdateSourceTrim(sourceAsset.id, trimIn, nextOut);
                      handleScrubSource(nextOut);
                    }}
                    className="cinema-scrubber w-full h-8"
                    aria-label="Clip out point"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {sourceAsset.type === 'video' && (
                    <button
                      type="button"
                      disabled={!sourcePlaybackUrl}
                      onClick={handleToggleSourcePlay}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
                    >
                      {sourcePlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{sourcePlaying ? 'Pause Clip' : 'Preview Trim'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={sourceAsset.analysisStatus === 'analyzing'}
                    onClick={() => onAnalyzeSingleAsset(sourceAsset.id)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
                  >
                    {sourceAsset.analysisStatus === 'analyzing' ? (
                      <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-400" />
                    )}
                    <span>
                      {sourceAsset.analysisStatus === 'analyzing'
                        ? 'Analyzing...'
                        : sourceAsset.analysisStatus === 'analyzed'
                        ? 'Re-Analyze HD'
                        : 'Analyze 6-Frame HD'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onAddSubClipToTimeline(sourceAsset, trimIn, trimOut)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Sub-Clip ({formatShortDuration(Math.max(1, trimOut - trimIn))})</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-zinc-400 py-3">
              Tap any wedding video or photograph below to inspect its frames, adjust In/Out trim points, or run high-detail AI moment analysis.
            </p>
          )}
        </div>
      </div>

      {/* RIGHT BAY: PROGRAM HIGHLIGHT REEL MONITOR */}
      <div className="flex flex-col rounded-2xl bg-[#111115] border border-zinc-800/80 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-800/70">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-zinc-100 truncate">
              Program Highlight Monitor
            </h2>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {timelineClips.length > 0
                ? `Shot ${activeClipIndex + 1} of ${timelineClips.length} · ${getLutLabel(lut)} · ${aspectRatio}`
                : 'No shots assembled yet'}
            </p>
          </div>
          <div className="font-mono text-xs tabular-nums text-amber-400 shrink-0">
            {formatSMPTE(programTime)} <span className="text-zinc-500">/ {formatSMPTE(totalDuration)}</span>
          </div>
        </div>

        {/* Program Output Canvas with Aspect Framing & LUT */}
        <div className="relative aspect-video bg-[#050507] flex items-center justify-center overflow-hidden">
          {activeClip && activeProgramAsset ? (
            <div
              className={`relative overflow-hidden bg-black flex items-center justify-center transition-all duration-200 ${
                aspectRatio === '9:16'
                  ? 'h-full aspect-[9/16]'
                  : aspectRatio === '2.39:1'
                  ? 'w-full aspect-[2.39/1]'
                  : 'w-full h-full'
              }`}
            >
              {activeProgramAsset.type === 'video' && programPlaybackUrl ? (
                <video
                  key={activeClip.id}
                  ref={programVideoRef}
                  src={programPlaybackUrl}
                  playsInline
                  preload="auto"
                  muted={false}
                  style={{
                    filter: lutFilter,
                    opacity: getTransitionOpacity(),
                  }}
                  className="w-full h-full object-cover transition-opacity duration-150"
                />
              ) : resolvedProgramImg && !programImgError ? (
                <img
                  key={activeClip.id}
                  src={resolvedProgramImg}
                  alt={activeProgramAsset.aiMetadata?.momentLabel || activeProgramAsset.name}
                  referrerPolicy="no-referrer"
                  onError={() => setProgramImgError(true)}
                  style={{
                    filter: lutFilter,
                    opacity: getTransitionOpacity(),
                  }}
                  className={`w-full h-full object-cover transition-opacity duration-150 ${getKenBurnsClass()}`}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-zinc-500 p-6">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                  <span className="text-xs text-zinc-300">{activeProgramAsset.name}</span>
                </div>
              )}

              {/* Optional Cinematic Title / Caption Overlay */}
              {showCaptions && activeClip.captionOverlay && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-6 pt-10 pb-4 text-center">
                  <p className="font-display text-base sm:text-lg font-medium tracking-wide text-zinc-50 drop-shadow">
                    {activeClip.captionOverlay}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-zinc-500 p-6 text-center">
              <Film className="w-9 h-9 text-zinc-700" />
              <p className="text-sm text-zinc-400">
                Use the AI Director prompt below to auto-assemble a highlight reel.
              </p>
            </div>
          )}
        </div>

        {/* Program Transport, Framing & Color Grade Controls */}
        <div className="p-4 flex flex-col gap-3.5 bg-[#0e0e12]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onStepClip(-1)}
                disabled={timelineClips.length === 0}
                aria-label="Previous shot"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={timelineClips.length === 0}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? 'Pause Reel' : 'Play Highlight'}</span>
              </button>

              <button
                type="button"
                onClick={() => onStepClip(1)}
                disabled={timelineClips.length === 0}
                aria-label="Next shot"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleCaptions}
                aria-label="Toggle title overlays"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                  showCaptions
                    ? 'bg-zinc-700 text-amber-400'
                    : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Subtitles className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
              {ASPECT_RATIOS.map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => onChangeAspectRatio(ar)}
                  className={`min-h-[36px] px-2.5 text-xs font-mono font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    aspectRatio === ar
                      ? 'bg-zinc-700 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {ar}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-zinc-800/70">
            <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
              {LUTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeLut(preset)}
                  className={`min-h-[36px] px-2.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    lut === preset
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 border border-transparent'
                  }`}
                >
                  {getLutLabel(preset)}
                </button>
              ))}
            </div>

            {timelineClips.length > 0 && (
              <button
                type="button"
                onClick={() => onSeekProgram(0)}
                className="text-xs text-zinc-400 hover:text-zinc-200 whitespace-nowrap shrink-0 min-h-[36px] px-2 text-left sm:text-right"
              >
                Restart 00:00
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

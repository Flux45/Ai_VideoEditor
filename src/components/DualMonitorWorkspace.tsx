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
  Music,
  Waves,
  Wand2,
  Gauge,
} from 'lucide-react';
import {
  AmbientVenueMood,
  AspectRatio,
  LutPreset,
  MediaAsset,
  SoundtrackMood,
  TimelineClip,
} from '../types/cinema';
import {
  SPEED_RAMP_LABELS,
  TRANSITION_LABELS,
  computeSpeedRampRate,
  computeSpeedRampSourceOffset,
  formatSMPTE,
  formatShortDuration,
  getLutCssFilter,
  getLutLabel,
} from '../utils/mediaProcessor';
import {
  cinematicAudioEngine,
  getAmbientVenueShortLabel,
  getSoundtrackLabel,
} from '../utils/cinematicAudio';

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
  soundtrackMood: SoundtrackMood;
  soundtrackVolume: number;
  isScoreMuted: boolean;
  customAudioUrl: string | null;
  customAudioName: string | null;
  ambientVenueMood: AmbientVenueMood;
  ambientVolume: number;
  isAmbientMuted: boolean;
  customAmbientUrl: string | null;
  customAmbientName: string | null;
  onGenerateAiShot?: (clipId: string) => void;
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
  soundtrackMood,
  soundtrackVolume,
  isScoreMuted,
  customAudioUrl,
  customAudioName,
  ambientVenueMood,
  ambientVolume,
  isAmbientMuted,
  customAmbientUrl,
  customAmbientName,
  onGenerateAiShot,
}) => {
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const programVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastSyncedClipIdRef = useRef<string | null>(null);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const [sourceCurrentTime, setSourceCurrentTime] = useState(0);
  const [sourceImgError, setSourceImgError] = useState(false);
  const [programImgError, setProgramImgError] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);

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
  const prevClip = activeClipIndex > 0 ? timelineClips[activeClipIndex - 1] || null : null;
  const activeProgramAsset = activeClip ? assetMap.get(activeClip.assetId) || null : null;
  const prevProgramAsset = prevClip ? assetMap.get(prevClip.assetId) || null : null;

  const clipProgress =
    activeClip && activeClip.duration > 0
      ? Math.max(0, Math.min(1, activeClipLocalTime / activeClip.duration))
      : 0;
  const livePlaybackRate = activeClip
    ? computeSpeedRampRate(activeClip.speedRamp, activeClip.playbackSpeed || 1.0, clipProgress)
    : 1.0;

  useEffect(() => {
    setProgramImgError(false);
  }, [activeProgramAsset?.id, programPlaybackUrl]);

  // Synchronize custom uploaded audio URLs with Dual-Bus Web Audio engine
  useEffect(() => {
    cinematicAudioEngine.setCustomAudioUrl(customAudioUrl);
  }, [customAudioUrl]);

  useEffect(() => {
    cinematicAudioEngine.setCustomAmbientUrl(customAmbientUrl);
  }, [customAmbientUrl]);

  // Synchronize Track A1 & Track A2 master volumes and mute flags
  useEffect(() => {
    cinematicAudioEngine.setVolume(soundtrackVolume);
    cinematicAudioEngine.setScoreMuted(isScoreMuted);
  }, [soundtrackVolume, isScoreMuted]);

  useEffect(() => {
    cinematicAudioEngine.setAmbientVolume(ambientVolume);
    cinematicAudioEngine.setAmbientMuted(isAmbientMuted);
  }, [ambientVolume, isAmbientMuted]);

  // Dynamically swell Track A1 background music & Track A2 ambient venue soundscape per storyboard beat
  useEffect(() => {
    cinematicAudioEngine.setBeatIntensity(activeClip?.audioIntensity ?? 0.75);
    const beatAmbMood = activeClip?.ambientMood || ambientVenueMood;
    const beatAmbIntensity = activeClip?.ambientIntensity ?? 0.65;
    cinematicAudioEngine.updateAmbientLayer(beatAmbMood, beatAmbIntensity);
  }, [
    activeClip?.id,
    activeClip?.audioIntensity,
    activeClip?.ambientMood,
    activeClip?.ambientIntensity,
    ambientVenueMood,
  ]);

  // Start / Stop synchronized Dual-Bus audio (A1 Score + A2 Venue) with Program Monitor playback
  useEffect(() => {
    const effectiveAmbMood = activeClip?.ambientMood || ambientVenueMood;
    if (isPlaying && timelineClips.length > 0 && (soundtrackMood !== 'none' || effectiveAmbMood !== 'none')) {
      cinematicAudioEngine.start(soundtrackMood, programTime, effectiveAmbMood);
    } else {
      cinematicAudioEngine.stop();
    }
    return () => {
      if (!isPlaying) {
        cinematicAudioEngine.stop();
      }
    };
  }, [isPlaying, soundtrackMood, ambientVenueMood, timelineClips.length]);

  useEffect(() => {
    return () => {
      cinematicAudioEngine.stop();
    };
  }, []);

  // Synchronize Program Monitor <video> element with timeline playhead, dynamic speedRamp curve, and Track A2 Camera Nat Audio
  useEffect(() => {
    const vid = programVideoRef.current;
    if (!vid || !activeClip || activeProgramAsset?.type !== 'video' || !programPlaybackUrl) return;

    const rate = computeSpeedRampRate(
      activeClip.speedRamp,
      activeClip.playbackSpeed || 1.0,
      clipProgress
    );
    if (Math.abs(vid.playbackRate - rate) > 0.03) {
      vid.playbackRate = rate;
    }

    const allowNatMic =
      !isAmbientMuted &&
      (activeClip.keepCameraNatAudio ?? true) &&
      (activeClip.ambientMood || ambientVenueMood) !== 'none';
    vid.muted = !allowNatMic;
    vid.volume = allowNatMic
      ? Math.max(0, Math.min(1, ambientVolume * (activeClip.ambientIntensity ?? 0.65)))
      : 0;

    const maxVidDur = activeProgramAsset.duration > 0 ? activeProgramAsset.duration : vid.duration || 30;
    const sourceOffset = computeSpeedRampSourceOffset(
      activeClip.speedRamp,
      activeClip.playbackSpeed || 1.0,
      activeClipLocalTime,
      activeClip.duration
    );
    const targetSec = Math.min(maxVidDur, Math.max(0, activeClip.inPoint + sourceOffset));

    const clipJustChanged = lastSyncedClipIdRef.current !== activeClip.id;
    lastSyncedClipIdRef.current = activeClip.id;

    // Seek immediately on clip switch or user scrub; allow smooth hardware playback during speed ramps
    const driftThreshold = !isPlaying || clipJustChanged ? 0.15 : 0.75;
    if (Math.abs(vid.currentTime - targetSec) > driftThreshold) {
      vid.currentTime = targetSec;
    }

    if (isPlaying && vid.paused) {
      vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [
    isPlaying,
    activeClip?.id,
    activeClip?.inPoint,
    activeClip?.duration,
    activeClip?.playbackSpeed,
    activeClip?.speedRamp,
    activeClip?.keepCameraNatAudio,
    activeClip?.ambientMood,
    activeClip?.ambientIntensity,
    ambientVenueMood,
    ambientVolume,
    isAmbientMuted,
    activeClipLocalTime,
    clipProgress,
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

  // Real-time Transition Window Calculations (first 0.48s & last 0.48s of a clip — NEVER leaves a 2-second black gap)
  const transType = activeClip?.transitionType || 'cross-dissolve';
  const entryWindow = activeClip ? Math.min(0.48, activeClip.duration * 0.35) : 0.45;
  const exitWindow = activeClip ? Math.min(0.45, activeClip.duration * 0.32) : 0.42;
  const isEntryTransition = Boolean(
    activeClip && activeClipIndex > 0 && activeClipLocalTime < entryWindow
  );
  const entryProgress = isEntryTransition
    ? Math.max(0, Math.min(1, activeClipLocalTime / Math.max(0.05, entryWindow)))
    : 1;
  const tailRemaining = activeClip ? Math.max(0, activeClip.duration - activeClipLocalTime) : 99;
  const isExitTransition = Boolean(activeClip && tailRemaining < exitWindow);
  const exitProgress = isExitTransition
    ? Math.max(0, Math.min(1, (exitWindow - tailRemaining) / Math.max(0.05, exitWindow)))
    : 0;

  // Compute CSS filter + transform for whip-pan and blur-wipe without dimming to black
  const getActiveMediaStyle = (): React.CSSProperties => {
    const filters: string[] = [];
    if (lutFilter && lutFilter !== 'none') filters.push(lutFilter);

    let transform = 'translate3d(0, 0, 0) scale(1)';
    let opacity = 1;

    if (isEntryTransition) {
      if (transType === 'whip-pan') {
        const ease = 1 - Math.pow(1 - entryProgress, 3);
        const blurPx = ((1 - ease) * 12).toFixed(1);
        const shiftPct = ((1 - ease) * 26).toFixed(1);
        filters.push(`blur(${blurPx}px)`);
        transform = `translate3d(${shiftPct}%, 0, 0) scale(1.04)`;
      } else if (transType === 'blur-wipe') {
        const blurPx = (Math.sin(entryProgress * Math.PI) * 14).toFixed(1);
        filters.push(`blur(${blurPx}px)`);
        opacity = Math.max(0.35, entryProgress);
      } else if (
        transType === 'cross-dissolve' ||
        transType === 'light-leak-flash' ||
        transType === 'white-haze-fade'
      ) {
        // Cross-dissolve over previous shot's backdrop image (never over bare black)
        opacity = prevProgramAsset?.thumbnailUrl ? entryProgress : 1;
      }
    } else if (isExitTransition && transType === 'whip-pan') {
      const ease = exitProgress * exitProgress;
      const blurPx = (ease * 12).toFixed(1);
      const shiftPct = (-ease * 24).toFixed(1);
      filters.push(`blur(${blurPx}px)`);
      transform = `translate3d(${shiftPct}%, 0, 0) scale(1.04)`;
    }

    return {
      filter: filters.length > 0 ? filters.join(' ') : 'none',
      transform,
      opacity,
    };
  };

  // Bloom intensity for light-leak-flash, white-haze-fade, blur-wipe, and dip-to-black overlays
  const entryBloom = isEntryTransition ? Math.sin(entryProgress * Math.PI) : 0;
  const exitBloom = isExitTransition ? Math.sin(exitProgress * (Math.PI / 2)) : 0;
  const bloomIntensity = Math.max(entryBloom, exitBloom * 0.85);

  const resolvedSourceImg = sourcePlaybackUrl || sourceAsset?.thumbnailUrl || '';
  const resolvedProgramImg = programPlaybackUrl || activeProgramAsset?.thumbnailUrl || '';
  const prevBackdropThumb = prevProgramAsset?.thumbnailUrl || activeProgramAsset?.thumbnailUrl || '';

  const hasVisibleOverlay =
    showCaptions &&
    activeClip &&
    activeClip.overlayStyle !== 'none' &&
    Boolean(activeClip.captionOverlay || activeClip.overlayKicker);

  const isAiPlaceholderClip =
    Boolean(activeClip) &&
    (activeClip?.sourceType === 'ai-generated' || activeClip?.assetId.startsWith('ai-gen-')) &&
    !activeProgramAsset;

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
                poster={sourceAsset.thumbnailUrl || undefined}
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
                ? `Beat ${activeClipIndex + 1}/${timelineClips.length} · ${
                    activeClip?.chapterBeat || getLutLabel(lut)
                  } · ${TRANSITION_LABELS[transType]} · ${
                    SPEED_RAMP_LABELS[activeClip?.speedRamp || 'none']
                  }`
                : 'No shots assembled yet'}
            </p>
          </div>
          <div className="font-mono text-xs tabular-nums text-amber-400 shrink-0">
            {formatSMPTE(programTime)} <span className="text-zinc-500">/ {formatSMPTE(totalDuration)}</span>
          </div>
        </div>

        {/* Program Output Canvas with Aspect Framing, LUT, Speed Ramps & Wedding-Reel Transitions */}
        <div className="relative aspect-video bg-[#050507] flex items-center justify-center overflow-hidden">
          {activeClip && (activeProgramAsset || isAiPlaceholderClip) ? (
            <div
              className={`relative overflow-hidden bg-black flex items-center justify-center transition-all duration-200 ${
                aspectRatio === '9:16'
                  ? 'h-full aspect-[9/16]'
                  : aspectRatio === '2.39:1'
                  ? 'w-full aspect-[2.39/1]'
                  : 'w-full h-full'
              }`}
            >
              {/* Under-layer Poster / Outgoing Shot Bridge — Prevents any 2-second black screen gap during cuts or video seeks */}
              {prevBackdropThumb && !isAiPlaceholderClip && (
                <img
                  src={
                    isEntryTransition && prevProgramAsset?.thumbnailUrl
                      ? prevProgramAsset.thumbnailUrl
                      : activeProgramAsset?.thumbnailUrl || prevBackdropThumb
                  }
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  style={{ filter: lutFilter }}
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                />
              )}

              {isAiPlaceholderClip ? (
                <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#191324] via-[#111018] to-[#08080c]">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-medium mb-3">
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>AI Director Text-to-Video Shot · {activeClip.cameraMotion || 'Slow 85mm push-in'}</span>
                  </div>
                  <p className="font-serif italic text-base sm:text-lg text-zinc-100 max-w-lg line-clamp-3 mb-4">
                    “{activeClip.generationPrompt || activeClip.directorRationale}”
                  </p>
                  {onGenerateAiShot && (
                    <button
                      type="button"
                      disabled={activeClip.generationStatus === 'generating'}
                      onClick={() => onGenerateAiShot(activeClip.id)}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-semibold transition-colors"
                    >
                      {activeClip.generationStatus === 'generating' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Synthesizing AI B-Roll Shot (Free Gemini 4 Flash)...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>Generate Video Shot Now</span>
                        </>
                      )}
                    </button>
                  )}
                  {activeClip.generationError && (
                    <p className="text-xs text-rose-300 mt-2 max-w-md">{activeClip.generationError}</p>
                  )}
                </div>
              ) : activeProgramAsset?.type === 'video' && programPlaybackUrl ? (
                <video
                  ref={programVideoRef}
                  src={programPlaybackUrl}
                  poster={activeProgramAsset.thumbnailUrl || undefined}
                  playsInline
                  preload="auto"
                  muted={false}
                  onLoadStart={() => setIsVideoReady(false)}
                  onLoadedData={() => setIsVideoReady(true)}
                  onCanPlay={() => setIsVideoReady(true)}
                  style={{
                    ...getActiveMediaStyle(),
                    opacity: isVideoReady ? getActiveMediaStyle().opacity : 0.01,
                  }}
                  className="relative z-10 w-full h-full object-cover transition-transform duration-150"
                />
              ) : resolvedProgramImg && !programImgError ? (
                <img
                  key={activeClip.id}
                  src={resolvedProgramImg}
                  alt={activeProgramAsset?.aiMetadata?.momentLabel || activeProgramAsset?.name || 'Shot'}
                  referrerPolicy="no-referrer"
                  onError={() => setProgramImgError(true)}
                  style={getActiveMediaStyle()}
                  className={`relative z-10 w-full h-full object-cover ${getKenBurnsClass()}`}
                />
              ) : (
                <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-zinc-500 p-6">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                  <span className="text-xs text-zinc-300">{activeProgramAsset?.name}</span>
                </div>
              )}

              {/* REAL-TIME WEDDING-REEL TRANSITION OVERLAYS (Light-Leak Flash, White Haze Fade, Blur Wipe, Dip to Black) */}
              {transType === 'light-leak-flash' && bloomIntensity > 0.02 && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: Math.min(1, bloomIntensity * 0.95),
                    mixBlendMode: 'screen',
                    background:
                      'radial-gradient(circle at 76% 26%, rgba(255, 244, 180, 0.98) 0%, rgba(245, 158, 11, 0.85) 38%, rgba(225, 29, 72, 0.4) 72%, rgba(0, 0, 0, 0) 100%)',
                  }}
                  className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-75"
                />
              )}

              {transType === 'white-haze-fade' && bloomIntensity > 0.02 && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: Math.min(1, bloomIntensity * 0.9),
                    mixBlendMode: 'screen',
                    background:
                      'radial-gradient(circle at 50% 45%, rgba(255, 250, 245, 0.95) 0%, rgba(254, 205, 211, 0.68) 54%, rgba(251, 113, 133, 0.25) 100%)',
                  }}
                  className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-75"
                />
              )}

              {transType === 'blur-wipe' && bloomIntensity > 0.02 && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: Math.min(1, bloomIntensity * 0.85),
                    backdropFilter: `blur(${Math.round(bloomIntensity * 16)}px)`,
                    WebkitBackdropFilter: `blur(${Math.round(bloomIntensity * 16)}px)`,
                    background:
                      'linear-gradient(110deg, rgba(255,255,255,0.04) 0%, rgba(253,230,138,0.16) 50%, rgba(255,255,255,0.04) 100%)',
                  }}
                  className="pointer-events-none absolute inset-0 z-20"
                />
              )}

              {transType === 'dip-to-black' && isExitTransition && (
                <div
                  aria-hidden="true"
                  style={{ opacity: Math.min(1, exitProgress) }}
                  className="pointer-events-none absolute inset-0 z-20 bg-[#050507]"
                />
              )}

              {/* Subtle Top Storyboard Act, Live Speed Ramp Telemetry & Audio Swell HUD */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/80 via-black/30 to-transparent px-4 pt-3 pb-6 flex items-center justify-between text-[11px] text-zinc-300">
                <div className="flex items-center gap-2 truncate">
                  {activeClip.chapterBeat && (
                    <span className="font-medium text-amber-300">{activeClip.chapterBeat}</span>
                  )}
                  {activeClip.moodTag && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeClip.moodTag}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-200">
                    <Gauge className="w-3 h-3 text-amber-400" />
                    <span>
                      {livePlaybackRate.toFixed(2)}×
                      {activeClip.speedRamp && activeClip.speedRamp !== 'none'
                        ? ` (${SPEED_RAMP_LABELS[activeClip.speedRamp]})`
                        : ''}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-zinc-300 shrink-0">
                  {soundtrackMood !== 'none' && !isScoreMuted && (
                    <span className="inline-flex items-center gap-1">
                      <Music className="w-3 h-3 text-amber-400" />
                      <span>A1 {Math.round((activeClip.audioIntensity ?? 0.75) * 100)}%</span>
                    </span>
                  )}
                  {(activeClip.ambientMood || ambientVenueMood) !== 'none' && !isAmbientMuted && (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Waves className="w-3 h-3 text-emerald-400" />
                      <span>
                        A2 {getAmbientVenueShortLabel(activeClip.ambientMood || ambientVenueMood, customAmbientName)}{' '}
                        {Math.round((activeClip.ambientIntensity ?? 0.65) * 100)}%
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* Expressive Wedding Typography Overlays */}
              {hasVisibleOverlay && (
                <div
                  className={`pointer-events-none absolute inset-x-0 z-30 px-6 transition-opacity duration-200 ${
                    activeClip.overlayPosition === 'center' ||
                    activeClip.overlayStyle === 'center-title-card'
                      ? 'inset-y-0 bg-black/35 flex flex-col items-center justify-center text-center'
                      : activeClip.overlayPosition === 'top-left'
                      ? 'top-10 text-left'
                      : 'bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-12 pb-5 text-center'
                  }`}
                >
                  {activeClip.overlayKicker && (
                    <p className="text-[11px] font-mono tracking-[0.22em] text-amber-300/95 mb-1 drop-shadow">
                      {activeClip.overlayKicker}
                    </p>
                  )}
                  {activeClip.captionOverlay && (
                    <p
                      className={
                        activeClip.overlayStyle === 'center-title-card'
                          ? 'font-display text-xl sm:text-2xl font-semibold tracking-wide text-zinc-50 drop-shadow-md max-w-lg'
                          : activeClip.overlayStyle === 'editorial-serif'
                          ? 'font-serif italic text-base sm:text-xl text-zinc-50 tracking-wide drop-shadow max-w-xl mx-auto'
                          : 'font-display text-sm sm:text-base font-medium tracking-wide text-zinc-100 drop-shadow'
                      }
                    >
                      {activeClip.captionOverlay}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-zinc-500 p-6 text-center">
              <Film className="w-9 h-9 text-zinc-700" />
              <p className="text-sm text-zinc-400">
                Use the AI Director prompt below to direct a multi-act wedding storyboard.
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
                <span>{isPlaying ? 'Pause Reel & Score' : 'Play With Score'}</span>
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

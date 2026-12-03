import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Trash2,
  SlidersHorizontal,
  Film,
  LayoutGrid,
  Rows3,
  Type,
  Music,
  Gauge,
  Volume2,
  VolumeX,
  Waves,
  Upload,
  Wand2,
  Mic,
  Sparkles,
  Loader2,
  Zap,
} from 'lucide-react';
import {
  AmbientVenueMood,
  BeatSpeed,
  MediaAsset,
  OverlayPosition,
  OverlayStyle,
  SoundtrackMood,
  SpeedRamp,
  TimelineClip,
  TransitionType,
  VideoProviderAvailability,
  VideoProviderMode,
} from '../types/cinema';
import {
  SPEED_RAMP_LABELS,
  SPEED_RAMP_OPTIONS,
  TRANSITION_LABELS,
  TRANSITION_OPTIONS,
  formatSMPTE,
  formatShortDuration,
} from '../utils/mediaProcessor';
import {
  AMBIENT_VENUE_OPTIONS,
  SOUNDTRACK_OPTIONS,
  getAmbientVenueLabel,
  getAmbientVenueShortLabel,
  getSoundtrackLabel,
} from '../utils/cinematicAudio';

interface TouchTimelineProps {
  clips: TimelineClip[];
  assetMap: Map<string, MediaAsset>;
  programTime: number;
  totalDuration: number;
  activeClipIndex: number;
  selectedClipId: string | null;
  // Track A1: Musical Score
  soundtrackMood: SoundtrackMood;
  onChangeSoundtrackMood: (mood: SoundtrackMood) => void;
  soundtrackVolume: number;
  onChangeSoundtrackVolume: (vol: number) => void;
  isScoreMuted: boolean;
  onToggleScoreMute: () => void;
  customAudioName: string | null;
  onUploadCustomAudio: (file: File) => void;
  // Track A2: Ambient Venue & Nat Sound
  ambientVenueMood: AmbientVenueMood;
  onChangeAmbientVenueMood: (mood: AmbientVenueMood) => void;
  ambientVolume: number;
  onChangeAmbientVolume: (vol: number) => void;
  isAmbientMuted: boolean;
  onToggleAmbientMute: () => void;
  customAmbientName: string | null;
  onUploadCustomAmbient: (file: File) => void;
  onAutoBalanceAudioMix: () => void;
  // Timeline Beat Editing
  onSelectClip: (clipId: string, startTimeSec: number) => void;
  onSeekProgram: (sec: number) => void;
  onMoveClip: (clipId: string, direction: -1 | 1) => void;
  onAdjustDuration: (clipId: string, deltaSec: number) => void;
  onCycleTransition: (clipId: string) => void;
  onUpdateClipDirection: (clipId: string, patch: Partial<TimelineClip>) => void;
  onRemoveClip: (clipId: string) => void;
  // Hybrid Text-to-Video (T2V) Generation
  onGenerateAiShot: (clipId: string) => void;
  onGenerateAllAiShots: () => void;
  onAddAiPlaceholderShot: () => void;
  isGeneratingAllAiShots: boolean;
  videoProviderMode: VideoProviderMode;
  onChangeVideoProviderMode: (mode: VideoProviderMode) => void;
  videoProviders: VideoProviderAvailability;
}

const OVERLAY_STYLE_OPTIONS: Array<{ id: OverlayStyle; label: string }> = [
  { id: 'editorial-serif', label: 'Editorial Vow Serif' },
  { id: 'center-title-card', label: 'Center Title Card' },
  { id: 'minimal-sub', label: 'Minimal Lower-Third' },
  { id: 'none', label: 'No Text Overlay' },
];

const OVERLAY_POSITION_OPTIONS: Array<{ id: OverlayPosition; label: string }> = [
  { id: 'lower-third', label: 'Lower-Third' },
  { id: 'center', label: 'Center Screen' },
  { id: 'top-left', label: 'Top Chapter' },
];

const SPEED_OPTIONS: Array<{ speed: BeatSpeed; label: string }> = [
  { speed: 0.75, label: '0.75× Slow-Mo' },
  { speed: 1.0, label: '1.0× Natural' },
  { speed: 1.25, label: '1.25× Upbeat' },
];

const EMOTION_TEXT_SUGGESTIONS: Array<{
  kicker: string;
  caption: string;
  style: OverlayStyle;
  pos: OverlayPosition;
}> = [
  {
    kicker: 'THE VOWS',
    caption: '“In quiet tears, a lifetime spoken”',
    style: 'editorial-serif',
    pos: 'lower-third',
  },
  {
    kicker: 'GOLDEN HOUR',
    caption: 'Where Two Stories Became One',
    style: 'center-title-card',
    pos: 'center',
  },
  {
    kicker: 'THE AISLE',
    caption: 'Every step towards forever',
    style: 'editorial-serif',
    pos: 'lower-third',
  },
  {
    kicker: 'FOREVER BEGINS',
    caption: 'Sealed beneath falling petals',
    style: 'center-title-card',
    pos: 'center',
  },
  {
    kicker: 'FIRST DANCE',
    caption: 'Dancing beneath a thousand sparklers',
    style: 'minimal-sub',
    pos: 'lower-third',
  },
];

export const TouchTimeline: React.FC<TouchTimelineProps> = ({
  clips,
  assetMap,
  programTime,
  totalDuration,
  activeClipIndex,
  selectedClipId,
  soundtrackMood,
  onChangeSoundtrackMood,
  soundtrackVolume,
  onChangeSoundtrackVolume,
  isScoreMuted,
  onToggleScoreMute,
  customAudioName,
  onUploadCustomAudio,
  ambientVenueMood,
  onChangeAmbientVenueMood,
  ambientVolume,
  onChangeAmbientVolume,
  isAmbientMuted,
  onToggleAmbientMute,
  customAmbientName,
  onUploadCustomAmbient,
  onAutoBalanceAudioMix,
  onSelectClip,
  onSeekProgram,
  onMoveClip,
  onAdjustDuration,
  onCycleTransition,
  onUpdateClipDirection,
  onRemoveClip,
  onGenerateAiShot,
  onGenerateAllAiShots,
  onAddAiPlaceholderShot,
  isGeneratingAllAiShots,
  videoProviderMode,
  onChangeVideoProviderMode,
  videoProviders,
}) => {
  const [viewMode, setViewMode] = useState<'multitrack' | 'storyboard'>('multitrack');
  const scoreUploadRef = useRef<HTMLInputElement | null>(null);
  const ambientUploadRef = useRef<HTMLInputElement | null>(null);

  const pendingAiShotsCount = clips.filter(
    (c) =>
      (c.sourceType === 'ai-generated' || c.assetId.startsWith('ai-gen-')) &&
      !assetMap.has(c.assetId)
  ).length;

  // Compute cumulative start timestamps for each shot
  const clipRanges = clips.reduce<
    Array<{ clip: TimelineClip; start: number; end: number; index: number }>
  >((acc, clip, index) => {
    const start = acc.length > 0 ? acc[acc.length - 1].end : 0;
    acc.push({ clip, start, end: start + clip.duration, index });
    return acc;
  }, []);

  const selectedEntry =
    clipRanges.find((c) => c.clip.id === selectedClipId) ||
    clipRanges[activeClipIndex] ||
    null;

  const selectedAsset = selectedEntry
    ? assetMap.get(selectedEntry.clip.assetId) || null
    : null;

  const tickCount = 6;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) =>
    totalDuration > 0 ? (totalDuration / tickCount) * i : i * 5
  );

  return (
    <section
      id="timeline-section"
      aria-label="Storyboard Director and Multi-Track Highlight Timeline"
      className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 flex flex-col gap-4"
    >
      {/* Hidden File Inputs for Custom Track A1 Score & Custom Track A2 Venue Ambience */}
      <input
        ref={scoreUploadRef}
        type="file"
        accept="audio/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onUploadCustomAudio(f);
        }}
        className="hidden"
      />
      <input
        ref={ambientUploadRef}
        type="file"
        accept="audio/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onUploadCustomAmbient(f);
        }}
        className="hidden"
      />

      {/* Header: Mode Switcher + Selected Beat Quick Edit Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Storyboard & Multi-Track Audio Timeline
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-0.5">
            <span className="font-mono tabular-nums">{clips.length} Story Beats</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Total {formatSMPTE(totalDuration)} ({formatShortDuration(totalDuration)})
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">
              A1 Score: {isScoreMuted ? 'Muted' : getSoundtrackLabel(soundtrackMood, customAudioName)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-300">
              A2 Venue: {isAmbientMuted ? 'Muted' : getAmbientVenueLabel(ambientVenueMood, customAmbientName)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Free 3-Tier B-Roll & Open-Source Video Source Selector */}
          <label className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 whitespace-nowrap shrink-0">
            <span className="text-zinc-500 font-medium">B-Roll Source:</span>
            <select
              value={videoProviderMode}
              onChange={(e) => onChangeVideoProviderMode(e.target.value as VideoProviderMode)}
              aria-label="Free AI B-Roll Video Source"
              className="bg-transparent text-amber-200 font-medium focus:outline-none cursor-pointer"
            >
              <option value="auto" className="bg-zinc-950 text-zinc-100">
                Auto (Best Free
                {videoProviders.pixabayConfigured
                  ? ' · Pixabay 4K'
                  : videoProviders.pexelsConfigured
                  ? ' · Pexels 4K'
                  : videoProviders.huggingfaceConfigured
                  ? ' · HF AI'
                  : ' · Free Synth'}
                )
              </option>
              <option value="pixabay" className="bg-zinc-950 text-zinc-100">
                Real 4K B-Roll · Pixabay ({videoProviders.pixabayConfigured ? 'Ready' : 'Add PIXABAY_API_KEY'})
              </option>
              <option value="pexels" className="bg-zinc-950 text-zinc-100">
                Real 4K B-Roll · Pexels ({videoProviders.pexelsConfigured ? 'Ready' : 'Add PEXELS_API_KEY'})
              </option>
              <option value="huggingface" className="bg-zinc-950 text-zinc-100">
                Open-Source AI · HF ({videoProviders.huggingfaceConfigured ? videoProviders.hfModel.split('/')[1] || 'Ready' : 'Add HF_TOKEN'})
              </option>
              <option value="free-synth" className="bg-zinc-950 text-zinc-100">
                Built-in Free AI Synth (Zero Key)
              </option>
            </select>
          </label>

          {/* Hybrid AI Text-to-Video Toolbar Actions */}
          <button
            type="button"
            onClick={onAddAiPlaceholderShot}
            title="Insert a custom AI Text-to-Video B-Roll placeholder beat onto the timeline"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/35 text-xs font-medium text-amber-200 whitespace-nowrap shrink-0 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>+ AI B-Roll Shot</span>
          </button>

          <button
            type="button"
            onClick={onGenerateAllAiShots}
            disabled={pendingAiShotsCount === 0 || isGeneratingAllAiShots}
            title={
              pendingAiShotsCount > 0
                ? `Generate all ${pendingAiShotsCount} pending AI B-Roll shots using the selected free source`
                : 'No pending AI Text-to-Video placeholder shots on the timeline'
            }
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            {isGeneratingAllAiShots ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating AI Shots...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  Generate All AI Shots{pendingAiShotsCount > 0 ? ` (${pendingAiShotsCount})` : ''}
                </span>
              </>
            )}
          </button>

          {/* View Mode Toggle: Multi-Track Timeline vs Storyboard Cards */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode('multitrack')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'multitrack'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Rows3 className="w-3.5 h-3.5" />
              <span>Multi-Track Timeline (A1 + A2)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('storyboard')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'storyboard'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Storyboard Cards</span>
            </button>
          </div>

          {/* Selected Shot Tactile Editing Controls */}
          {selectedEntry && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onMoveClip(selectedEntry.clip.id, -1)}
                aria-label="Move beat earlier"
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onMoveClip(selectedEntry.clip.id, 1)}
                aria-label="Move beat later"
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onAdjustDuration(selectedEntry.clip.id, -0.5)}
                aria-label="Trim 0.5 seconds shorter"
                className="inline-flex items-center gap-1 min-h-[42px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono tabular-nums transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>0.5s</span>
              </button>
              <button
                type="button"
                onClick={() => onAdjustDuration(selectedEntry.clip.id, 0.5)}
                aria-label="Extend 0.5 seconds longer"
                className="inline-flex items-center gap-1 min-h-[42px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono tabular-nums transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>0.5s</span>
              </button>

              {/* Quick Transition Override Dropdown */}
              <div className="inline-flex items-center gap-1.5 min-h-[42px] px-2.5 rounded-xl bg-zinc-800 border border-zinc-700/70 text-xs text-zinc-200">
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <select
                  value={selectedEntry.clip.transitionType}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      transitionType: e.target.value as TransitionType,
                    })
                  }
                  aria-label="Selected beat wedding transition"
                  className="bg-transparent text-xs text-zinc-100 focus:outline-none cursor-pointer"
                >
                  {TRANSITION_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id} className="bg-zinc-900 text-zinc-100">
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Speed Ramp Override Dropdown */}
              <div className="inline-flex items-center gap-1.5 min-h-[42px] px-2.5 rounded-xl bg-zinc-800 border border-zinc-700/70 text-xs text-zinc-200">
                <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <select
                  value={selectedEntry.clip.speedRamp || 'none'}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      speedRamp: e.target.value as SpeedRamp,
                    })
                  }
                  aria-label="Selected beat cinematic speed ramp"
                  className="bg-transparent text-xs text-zinc-100 focus:outline-none cursor-pointer"
                >
                  {SPEED_RAMP_OPTIONS.map((sr) => (
                    <option key={sr.id} value={sr.id} className="bg-zinc-900 text-zinc-100">
                      {sr.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => onRemoveClip(selectedEntry.clip.id)}
                aria-label="Remove beat from sequence"
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-zinc-800 hover:bg-rose-950/70 hover:text-rose-300 text-zinc-400 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* DUAL-BUS MULTI-TRACK AUDIO MIXER BAR: TRACK A1 (MUSICAL SCORE) + TRACK A2 (AMBIENT VENUE SOUND) */}
      <div className="rounded-xl bg-[#0b0b0f] border border-zinc-800/90 p-3.5 grid grid-cols-1 xl:grid-cols-12 gap-3 items-center">
        {/* Track A1 Bus Controls */}
        <div className="xl:col-span-5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-[#070709] border border-zinc-800/80 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onToggleScoreMute}
              aria-label={isScoreMuted ? 'Unmute Track A1 Musical Score' : 'Mute Track A1 Musical Score'}
              className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center border transition-colors ${
                isScoreMuted
                  ? 'bg-zinc-900 border-zinc-800 text-zinc-500'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              {isScoreMuted ? <VolumeX className="w-4 h-4" /> : <Music className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] font-semibold text-amber-400">A1</span>
                <span className="text-xs font-medium text-zinc-100 truncate">
                  AI Musical Score
                </span>
              </div>
              <select
                value={soundtrackMood}
                onChange={(e) => onChangeSoundtrackMood(e.target.value as SoundtrackMood)}
                aria-label="Select Track A1 Musical Score"
                className="mt-0.5 bg-transparent text-xs text-amber-300 focus:outline-none cursor-pointer max-w-[190px] truncate"
              >
                {SOUNDTRACK_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-zinc-900 text-zinc-100">
                    {opt.label} {opt.bpm > 0 ? `(${opt.bpm} BPM)` : ''}
                  </option>
                ))}
                {customAudioName && (
                  <option value="custom-upload" className="bg-zinc-900 text-zinc-100">
                    Custom: {customAudioName}
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isScoreMuted ? 0 : soundtrackVolume}
              onChange={(e) => onChangeSoundtrackVolume(Number(e.target.value))}
              aria-label="Track A1 Musical Score master volume"
              className="w-20 accent-amber-500 cursor-pointer"
            />
            <span className="font-mono text-xs tabular-nums text-amber-300 w-9 text-right">
              {isScoreMuted ? 'MUTE' : `${Math.round(soundtrackVolume * 100)}%`}
            </span>
            <button
              type="button"
              onClick={() => scoreUploadRef.current?.click()}
              title="Upload custom song for Track A1"
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 whitespace-nowrap transition-colors"
            >
              <Upload className="w-3 h-3 text-amber-400" />
              <span>Song</span>
            </button>
          </div>
        </div>

        {/* Track A2 Bus Controls */}
        <div className="xl:col-span-5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-[#070709] border border-zinc-800/80 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onToggleAmbientMute}
              aria-label={isAmbientMuted ? 'Unmute Track A2 Ambient Venue Sound' : 'Mute Track A2 Ambient Venue Sound'}
              className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center border transition-colors ${
                isAmbientMuted
                  ? 'bg-zinc-900 border-zinc-800 text-zinc-500'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
            >
              {isAmbientMuted ? <VolumeX className="w-4 h-4" /> : <Waves className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] font-semibold text-emerald-400">A2</span>
                <span className="text-xs font-medium text-zinc-100 truncate">
                  Ambient Venue & Nat Sound
                </span>
              </div>
              <select
                value={ambientVenueMood}
                onChange={(e) => onChangeAmbientVenueMood(e.target.value as AmbientVenueMood)}
                aria-label="Select Track A2 Ambient Venue Soundscape"
                className="mt-0.5 bg-transparent text-xs text-emerald-300 focus:outline-none cursor-pointer max-w-[200px] truncate"
              >
                {AMBIENT_VENUE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-zinc-900 text-zinc-100">
                    {opt.label}
                  </option>
                ))}
                {customAmbientName && (
                  <option value="custom-ambient" className="bg-zinc-900 text-zinc-100">
                    Custom: {customAmbientName}
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isAmbientMuted ? 0 : ambientVolume}
              onChange={(e) => onChangeAmbientVolume(Number(e.target.value))}
              aria-label="Track A2 Ambient Venue master volume"
              className="w-20 accent-emerald-400 cursor-pointer"
            />
            <span className="font-mono text-xs tabular-nums text-emerald-300 w-9 text-right">
              {isAmbientMuted ? 'MUTE' : `${Math.round(ambientVolume * 100)}%`}
            </span>
            <button
              type="button"
              onClick={() => ambientUploadRef.current?.click()}
              title="Upload custom ambient venue recording for Track A2"
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 whitespace-nowrap transition-colors"
            >
              <Upload className="w-3 h-3 text-emerald-400" />
              <span>Ambience</span>
            </button>
          </div>
        </div>

        {/* One-Tap AI Audio Ducking & Scene Ambience Pairing */}
        <div className="xl:col-span-2 flex items-center justify-end">
          <button
            type="button"
            onClick={onAutoBalanceAudioMix}
            disabled={clips.length === 0}
            title="Automatically pair venue ambience by scene and duck musical score under emotional vows"
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 border border-zinc-700/80 text-xs font-medium text-zinc-100 whitespace-nowrap transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Auto-Mix Vows & Venue</span>
          </button>
        </div>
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

      {clips.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-[#0b0b0f] py-10 px-4 text-center flex flex-col items-center gap-2">
          <Film className="w-7 h-7 text-zinc-600" />
          <p className="text-sm text-zinc-300">Storyboard is empty</p>
          <p className="text-xs text-zinc-500 max-w-md">
            Enter a cinematography prompt above to direct a multi-act wedding storyboard, or add trimmed sub-clips from the Source Monitor.
          </p>
        </div>
      ) : viewMode === 'storyboard' ? (
        /* VIEW 1: STORYBOARD & MOOD DIRECTOR CARDS */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {clipRanges.map(({ clip, start, end, index }) => {
            const asset = assetMap.get(clip.assetId);
            const isAiPlaceholder =
              (clip.sourceType === 'ai-generated' || clip.assetId.startsWith('ai-gen-')) &&
              !asset;
            const isGenerating = clip.generationStatus === 'generating';
            const isPlayingHere = index === activeClipIndex;
            const isSelected = selectedEntry?.clip.id === clip.id;
            const audioPct = Math.round((clip.audioIntensity ?? 0.75) * 100);
            const ambientPct = Math.round((clip.ambientIntensity ?? 0.6) * 100);
            const effectiveAmbMood = clip.ambientMood || ambientVenueMood;

            return (
              <div
                key={clip.id}
                onClick={() => onSelectClip(clip.id, start)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectClip(clip.id, start);
                  }
                }}
                className={`group rounded-xl overflow-hidden border transition-all duration-150 cursor-pointer flex flex-col ${
                  isSelected
                    ? 'border-amber-500 bg-[#16151a]'
                    : isPlayingHere
                    ? 'border-amber-500/50 bg-[#131317]'
                    : isAiPlaceholder
                    ? 'border-amber-500/35 bg-[#121018] hover:border-amber-500/60'
                    : 'border-zinc-800/90 bg-[#0d0d11] hover:border-zinc-700'
                }`}
              >
                {/* Top Storyboard Act & Timecode Header */}
                <div className="px-3.5 py-2 border-b border-zinc-800/70 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono tabular-nums text-amber-400 font-semibold">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span className="font-medium text-zinc-200 truncate">
                      {clip.chapterBeat || `Act ${Math.min(5, Math.floor(index / 2) + 1)} · Story Beat`}
                    </span>
                    {clip.sourceType === 'ai-generated' && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300 shrink-0">
                        <Sparkles className="w-2.5 h-2.5" />
                        AI T2V
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-400 shrink-0">
                    {formatShortDuration(start)}–{formatShortDuration(end)}
                  </span>
                </div>

                {/* 16:9 Storyboard Frame or AI T2V Placeholder Card */}
                {isAiPlaceholder ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="relative aspect-video bg-gradient-to-br from-[#14111d] via-[#0c0b12] to-[#17121a] p-3.5 flex flex-col justify-between border-b border-amber-500/20"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-amber-300">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>AI Text-to-Video Placeholder</span>
                      </span>
                      {clip.cameraMotion && (
                        <span className="text-[10px] font-mono text-zinc-400 truncate max-w-[160px]">
                          {clip.cameraMotion}
                        </span>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      value={clip.generationPrompt || ''}
                      onChange={(e) =>
                        onUpdateClipDirection(clip.id, {
                          generationPrompt: e.target.value,
                          sourceType: 'ai-generated',
                        })
                      }
                      placeholder="Describe 4K wedding B-roll shot (subject, lighting, lens motion)..."
                      aria-label="Editable AI Text-to-Video generation prompt"
                      className="w-full rounded-lg bg-black/60 border border-zinc-800 focus:border-amber-500/70 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 resize-none focus:outline-none"
                    />

                    <div className="flex items-center justify-between gap-2">
                      {clip.generationError ? (
                        <span className="text-[11px] text-rose-300 truncate">
                          {clip.generationError}
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-400 truncate">
                          {videoProviderMode === 'pixabay'
                            ? 'Real 4K Pixabay B-Roll'
                            : videoProviderMode === 'pexels'
                            ? 'Real 4K Pexels B-Roll'
                            : videoProviderMode === 'huggingface'
                            ? `HF Open-Source (${videoProviders.hfModel.split('/')[1] || 'T2V'})`
                            : videoProviderMode === 'free-synth'
                            ? 'Free AI Cinema Synth'
                            : videoProviders.pixabayConfigured
                            ? 'Auto · Real 4K Pixabay B-Roll'
                            : videoProviders.pexelsConfigured
                            ? 'Auto · Real 4K Pexels B-Roll'
                            : videoProviders.huggingfaceConfigured
                            ? `Auto · HF (${videoProviders.hfModel.split('/')[1] || 'T2V'})`
                            : 'Auto · Free AI Cinema Synth'}{' '}
                          · {formatShortDuration(clip.duration)}
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => onGenerateAiShot(clip.id)}
                        className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-400 text-zinc-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                      >
                        {isGenerating ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Generating...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Generate Video</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative aspect-video bg-black overflow-hidden">
                    {asset?.thumbnailUrl ? (
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.aiMetadata?.momentLabel || asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-600">
                        <Film className="w-6 h-6" />
                      </div>
                    )}

                    {/* Overlay Preview on Storyboard Card */}
                    {clip.overlayStyle !== 'none' && (clip.captionOverlay || clip.overlayKicker) && (
                      <div
                        className={`pointer-events-none absolute inset-x-0 px-3 ${
                          clip.overlayPosition === 'center' || clip.overlayStyle === 'center-title-card'
                            ? 'inset-y-0 bg-black/35 flex flex-col items-center justify-center text-center'
                            : 'bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-6 pb-2.5 text-center'
                        }`}
                      >
                        {clip.overlayKicker && (
                          <p className="text-[10px] font-mono tracking-[0.18em] text-amber-300">
                            {clip.overlayKicker}
                          </p>
                        )}
                        {clip.captionOverlay && (
                          <p className="text-xs font-serif italic text-zinc-100 line-clamp-1">
                            {clip.captionOverlay}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Storyboard Direction Metadata + Interactive Transition & SpeedRamp Badges */}
                <div className="p-3.5 flex flex-col gap-2.5 flex-1 justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-400">
                      <span className="text-zinc-100 font-medium truncate">
                        {asset?.aiMetadata?.momentLabel ||
                          asset?.name ||
                          (isAiPlaceholder ? 'AI Generated B-Roll Shot' : 'Clip')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300">
                        {clip.moodTag || asset?.aiMetadata?.emotionTone || 'Romantic'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                      {clip.directorRationale}
                    </p>
                  </div>

                  {/* Interactive Transition & Speed Ramp Badges */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="grid grid-cols-2 gap-1.5 pt-1"
                  >
                    <label className="flex items-center gap-1 rounded-lg bg-zinc-900/90 border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300">
                      <SlidersHorizontal className="w-3 h-3 text-amber-400 shrink-0" />
                      <select
                        value={clip.transitionType}
                        onChange={(e) =>
                          onUpdateClipDirection(clip.id, {
                            transitionType: e.target.value as TransitionType,
                          })
                        }
                        aria-label={`Beat ${index + 1} transition type`}
                        className="bg-transparent text-[11px] text-zinc-200 focus:outline-none w-full truncate cursor-pointer"
                      >
                        {TRANSITION_OPTIONS.map((t) => (
                          <option key={t.id} value={t.id} className="bg-zinc-900 text-zinc-100">
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center gap-1 rounded-lg bg-zinc-900/90 border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300">
                      <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                      <select
                        value={clip.speedRamp || 'none'}
                        onChange={(e) =>
                          onUpdateClipDirection(clip.id, {
                            speedRamp: e.target.value as SpeedRamp,
                          })
                        }
                        aria-label={`Beat ${index + 1} speed ramp`}
                        className="bg-transparent text-[11px] text-amber-300 focus:outline-none w-full truncate cursor-pointer"
                      >
                        {SPEED_RAMP_OPTIONS.map((sr) => (
                          <option key={sr.id} value={sr.id} className="bg-zinc-900 text-zinc-100">
                            {sr.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="pt-2 border-t border-zinc-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-400">
                    <span>{formatShortDuration(clip.duration)}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-amber-300/90">A1 {audioPct}%</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-300/90">
                        A2 {getAmbientVenueShortLabel(effectiveAmbMood, customAmbientName)} {ambientPct}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* VIEW 2: SYNCHRONIZED 5-TRACK CINEMATOGRAPHER TIMELINE (D1, V1, T1, A1 Musical Score, A2 Ambient Venue Sound) */
        <div className="overflow-x-auto pb-2">
          <div className="flex flex-col gap-2 min-w-max">
            {/* TRACK D1: STORYBOARD ACT & MOOD RIBBON */}
            <div className="flex items-stretch gap-2.5">
              <div className="w-28 shrink-0 rounded-lg bg-[#09090c] border border-zinc-800/80 px-2.5 py-1.5 flex flex-col justify-center">
                <span className="font-mono text-[11px] font-semibold text-amber-400">D1 · STORY</span>
                <span className="text-[10px] text-zinc-400 truncate">Act & Mood</span>
              </div>
              {clipRanges.map(({ clip, start }, index) => {
                const widthPx = Math.max(240, Math.round(clip.duration * 52));
                return (
                  <button
                    key={`d1-${clip.id}`}
                    type="button"
                    onClick={() => onSelectClip(clip.id, start)}
                    style={{ width: `${widthPx}px` }}
                    className="px-3 py-1.5 rounded-lg bg-[#0b0b0f] border border-zinc-800/80 text-left flex items-center justify-between text-[11px] shrink-0"
                  >
                    <span className="font-medium text-amber-300 truncate">
                      {clip.chapterBeat || `Act ${Math.min(5, Math.floor(index / 2) + 1)}`}
                    </span>
                    <span className="text-zinc-400 truncate ml-2">
                      {clip.moodTag || 'Romantic'}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* TRACK V1: VISUAL FILMSTRIP SEQUENCE WITH SPEED RAMP & TRANSITION DROPDOWNS + AI T2V PLACEHOLDER CARDS */}
            <div className="flex items-stretch gap-2.5">
              <div className="w-28 shrink-0 rounded-xl bg-[#09090c] border border-zinc-800/80 px-2.5 py-2 flex flex-col justify-center">
                <span className="font-mono text-[11px] font-semibold text-zinc-100">V1 · PICTURE</span>
                <span className="text-[10px] text-zinc-400 truncate">Cuts & AI T2V</span>
              </div>
              {clipRanges.map(({ clip, start }, index) => {
                const asset = assetMap.get(clip.assetId);
                const isAiPlaceholder =
                  (clip.sourceType === 'ai-generated' || clip.assetId.startsWith('ai-gen-')) &&
                  !asset;
                const isGenerating = clip.generationStatus === 'generating';
                const isPlayingHere = index === activeClipIndex;
                const isSelected = selectedEntry?.clip.id === clip.id;
                const widthPx = Math.max(240, Math.round(clip.duration * 52));

                return (
                  <div
                    key={clip.id}
                    onClick={() => onSelectClip(clip.id, start)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectClip(clip.id, start);
                      }
                    }}
                    style={{ width: `${widthPx}px` }}
                    className={`group text-left rounded-xl overflow-hidden border transition-all duration-150 flex flex-col shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      isSelected
                        ? 'border-amber-500 bg-[#17161a]'
                        : isPlayingHere
                        ? 'border-amber-500/50 bg-[#141418]'
                        : isAiPlaceholder
                        ? 'border-amber-500/40 bg-[#121018] hover:border-amber-500/70'
                        : 'border-zinc-800 bg-[#0d0d11] hover:border-zinc-700'
                    }`}
                  >
                    {isAiPlaceholder ? (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="p-2.5 bg-gradient-to-br from-[#161222] via-[#0e0c14] to-[#19131c] border-b border-amber-500/20 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-amber-300">
                            <Sparkles className="w-3 h-3 text-amber-400" />
                            <span>
                              {String(index + 1).padStart(2, '0')} · AI T2V Shot ({formatShortDuration(clip.duration)})
                            </span>
                          </span>
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => onGenerateAiShot(clip.id)}
                            className="inline-flex items-center gap-1 min-h-[26px] px-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-400 text-zinc-950 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                          >
                            {isGenerating ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Generating...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3 h-3" />
                                <span>Generate Video</span>
                              </>
                            )}
                          </button>
                        </div>

                        <input
                          type="text"
                          value={clip.generationPrompt || ''}
                          onChange={(e) =>
                            onUpdateClipDirection(clip.id, {
                              generationPrompt: e.target.value,
                              sourceType: 'ai-generated',
                            })
                          }
                          placeholder="Edit 4K cinematic T2V prompt..."
                          aria-label={`Beat ${index + 1} AI generation prompt`}
                          className="w-full min-h-[30px] rounded-md bg-black/65 border border-zinc-800 focus:border-amber-500/70 px-2 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                        />

                        {clip.generationError && (
                          <span className="text-[10px] text-rose-300 truncate">
                            {clip.generationError}
                          </span>
                        )}
                      </div>
                    ) : (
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
                        {clip.sourceType === 'ai-generated' && (
                          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/75 border border-amber-500/40 text-[10px] font-mono text-amber-300">
                            <Sparkles className="w-2.5 h-2.5" />
                            AI T2V
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 py-1.5 flex items-center justify-between">
                          <span className="font-mono text-[11px] tabular-nums text-amber-300 font-medium">
                            {String(index + 1).padStart(2, '0')} · {formatShortDuration(clip.duration)}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-300 truncate ml-2">
                            {SPEED_RAMP_LABELS[clip.speedRamp || 'none']}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="p-2.5 flex flex-col gap-1.5 flex-1 justify-between">
                      <div>
                        <p className="text-xs font-medium text-zinc-100 truncate">
                          {asset?.aiMetadata?.momentLabel ||
                            asset?.name ||
                            (isAiPlaceholder ? clip.cameraMotion || 'AI B-Roll Shot' : 'Missing Clip')}
                        </p>
                        <p className="text-[11px] text-zinc-400 line-clamp-1 leading-snug">
                          {clip.directorRationale}
                        </p>
                      </div>

                      {/* Per-Clip Transition & Speed Ramp Override Badges */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="grid grid-cols-2 gap-1 pt-1 border-t border-zinc-800/70"
                      >
                        <select
                          value={clip.transitionType}
                          onChange={(e) =>
                            onUpdateClipDirection(clip.id, {
                              transitionType: e.target.value as TransitionType,
                            })
                          }
                          aria-label={`Beat ${index + 1} transition type`}
                          className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-1 text-[10px] text-zinc-200 focus:outline-none truncate cursor-pointer"
                        >
                          {TRANSITION_OPTIONS.map((t) => (
                            <option key={t.id} value={t.id} className="bg-zinc-900 text-zinc-100">
                              {t.label}
                            </option>
                          ))}
                        </select>

                        <select
                          value={clip.speedRamp || 'none'}
                          onChange={(e) =>
                            onUpdateClipDirection(clip.id, {
                              speedRamp: e.target.value as SpeedRamp,
                            })
                          }
                          aria-label={`Beat ${index + 1} speed ramp`}
                          className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-1 text-[10px] text-amber-300 focus:outline-none truncate cursor-pointer"
                        >
                          {SPEED_RAMP_OPTIONS.map((sr) => (
                            <option key={sr.id} value={sr.id} className="bg-zinc-900 text-zinc-100">
                              {sr.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* TRACK T1: EMOTIONAL WEDDING TEXT OVERLAYS */}
            <div className="flex items-stretch gap-2.5">
              <div className="w-28 shrink-0 rounded-lg bg-[#09090c] border border-zinc-800/80 px-2.5 py-1.5 flex flex-col justify-center">
                <span className="font-mono text-[11px] font-semibold text-amber-300">T1 · TITLES</span>
                <span className="text-[10px] text-zinc-400 truncate">Vow Overlays</span>
              </div>
              {clipRanges.map(({ clip, start }) => {
                const widthPx = Math.max(240, Math.round(clip.duration * 52));
                const hasText = clip.overlayStyle !== 'none' && (clip.captionOverlay || clip.overlayKicker);
                return (
                  <button
                    key={`t1-${clip.id}`}
                    type="button"
                    onClick={() => onSelectClip(clip.id, start)}
                    style={{ width: `${widthPx}px` }}
                    className={`px-3 py-2 rounded-lg border text-left flex items-center gap-2 text-xs shrink-0 transition-colors ${
                      hasText
                        ? 'bg-[#121116] border-amber-500/30 text-zinc-100'
                        : 'bg-[#09090c] border-zinc-800/70 text-zinc-500'
                    }`}
                  >
                    <Type className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">
                      {hasText
                        ? `${clip.overlayKicker ? `${clip.overlayKicker}: ` : ''}${clip.captionOverlay}`
                        : 'Pure visual breath (tap to add text)'}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* TRACK A1: AI MUSICAL SCORE SWELL CURVE */}
            <div className="flex items-stretch gap-2.5">
              <div className="w-28 shrink-0 rounded-lg bg-[#09090c] border border-amber-500/25 px-2.5 py-1.5 flex flex-col justify-center">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-amber-400">A1 · SCORE</span>
                  {isScoreMuted && <VolumeX className="w-3 h-3 text-zinc-500" />}
                </div>
                <span className="text-[10px] text-zinc-400 truncate">
                  {getSoundtrackLabel(soundtrackMood, customAudioName)}
                </span>
              </div>
              {clipRanges.map(({ clip, start }) => {
                const widthPx = Math.max(240, Math.round(clip.duration * 52));
                const intensityPct = Math.round((clip.audioIntensity ?? 0.75) * 100);
                const isSelected = selectedEntry?.clip.id === clip.id;
                return (
                  <button
                    key={`a1-${clip.id}`}
                    type="button"
                    onClick={() => onSelectClip(clip.id, start)}
                    style={{ width: `${widthPx}px` }}
                    className={`px-3 py-2 rounded-lg bg-[#09090c] border text-left flex flex-col gap-1.5 shrink-0 transition-colors ${
                      isSelected ? 'border-amber-500/60' : 'border-zinc-800/80 hover:border-zinc-700'
                    } ${isScoreMuted ? 'opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-zinc-300">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Music className="w-3 h-3 text-amber-400 shrink-0" />
                        <span className="truncate">
                          {intensityPct < 60 ? 'Score Ducked for Vows' : 'Musical Swell'}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-amber-300">{intensityPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-500/85 transition-all"
                        style={{ width: `${intensityPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* TRACK A2: AMBIENT VENUE & NAT SOUND LAYER */}
            <div className="flex items-stretch gap-2.5">
              <div className="w-28 shrink-0 rounded-lg bg-[#09090c] border border-emerald-500/25 px-2.5 py-1.5 flex flex-col justify-center">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-emerald-400">A2 · VENUE</span>
                  {isAmbientMuted && <VolumeX className="w-3 h-3 text-zinc-500" />}
                </div>
                <span className="text-[10px] text-zinc-400 truncate">
                  {getAmbientVenueShortLabel(ambientVenueMood, customAmbientName)}
                </span>
              </div>
              {clipRanges.map(({ clip, start }) => {
                const widthPx = Math.max(240, Math.round(clip.duration * 52));
                const effectiveAmbMood = clip.ambientMood || ambientVenueMood;
                const ambientPct =
                  effectiveAmbMood === 'none'
                    ? 0
                    : Math.round((clip.ambientIntensity ?? 0.6) * 100);
                const isSelected = selectedEntry?.clip.id === clip.id;
                return (
                  <button
                    key={`a2-${clip.id}`}
                    type="button"
                    onClick={() => onSelectClip(clip.id, start)}
                    style={{ width: `${widthPx}px` }}
                    className={`px-3 py-2 rounded-lg bg-[#09090c] border text-left flex flex-col gap-1.5 shrink-0 transition-colors ${
                      isSelected ? 'border-emerald-500/60' : 'border-zinc-800/80 hover:border-zinc-700'
                    } ${isAmbientMuted ? 'opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-zinc-300">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Waves className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {getAmbientVenueShortLabel(effectiveAmbMood, customAmbientName)}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-emerald-300">{ambientPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500/80 transition-all"
                        style={{ width: `${ambientPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SELECTED BEAT CREATIVE DIRECTOR INSPECTOR: EDIT WEDDING TEXT OVERLAYS, MOOD, SPEED RAMPS, TRANSITIONS, AI T2V & DUAL AUDIO */}
      {selectedEntry && (
        <div className="rounded-xl bg-[#0b0b0f] border border-zinc-800/90 p-4 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-semibold text-amber-400">
                Directing Beat {String(selectedEntry.index + 1).padStart(2, '0')}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="text-zinc-200 font-medium">
                {selectedAsset?.aiMetadata?.momentLabel ||
                  selectedAsset?.name ||
                  (selectedEntry.clip.sourceType === 'ai-generated'
                    ? 'AI Text-to-Video Shot'
                    : 'Selected Shot')}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="font-mono tabular-nums text-zinc-400">
                {formatSMPTE(selectedEntry.start)} to {formatSMPTE(selectedEntry.end)}
              </span>
            </div>

            {/* Quick One-Tap Wedding Emotion Text Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-500 mr-1">Quick overlay lines:</span>
              {EMOTION_TEXT_SUGGESTIONS.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      overlayKicker: item.kicker,
                      captionOverlay: item.caption,
                      overlayStyle: item.style,
                      overlayPosition: item.pos,
                    })
                  }
                  className="min-h-[32px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 whitespace-nowrap shrink-0 transition-colors"
                >
                  {item.kicker}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {/* 1. Emotional Wedding Text Overlay & Kicker */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-amber-400" />
                <span>Overlay Kicker (Upper Label)</span>
              </label>
              <input
                type="text"
                value={selectedEntry.clip.overlayKicker || ''}
                onChange={(e) =>
                  onUpdateClipDirection(selectedEntry.clip.id, {
                    overlayKicker: e.target.value,
                    overlayStyle:
                      selectedEntry.clip.overlayStyle === 'none'
                        ? 'editorial-serif'
                        : selectedEntry.clip.overlayStyle,
                  })
                }
                placeholder="e.g. THE VOWS · GOLDEN HOUR"
                className="min-h-[40px] rounded-lg bg-[#070709] border border-zinc-800 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="flex flex-col gap-1.5 xl:col-span-2">
              <label className="text-xs text-zinc-400">
                Emotional Wedding Text Overlay / Vow Quote (Burned into Monitor & Export)
              </label>
              <input
                type="text"
                value={selectedEntry.clip.captionOverlay}
                onChange={(e) =>
                  onUpdateClipDirection(selectedEntry.clip.id, {
                    captionOverlay: e.target.value,
                    overlayStyle:
                      e.target.value && selectedEntry.clip.overlayStyle === 'none'
                        ? 'editorial-serif'
                        : selectedEntry.clip.overlayStyle,
                  })
                }
                placeholder="Write a romantic wedding line, vow quote, or chapter title..."
                className="min-h-[40px] rounded-lg bg-[#070709] border border-zinc-800 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            {/* 2. Storyboard Chapter Act & Mood Tag */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-zinc-400">Storyboard Act & Mood</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={selectedEntry.clip.chapterBeat || ''}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, { chapterBeat: e.target.value })
                  }
                  placeholder="Act I · Prelude"
                  className="min-h-[40px] rounded-lg bg-[#070709] border border-zinc-800 px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
                />
                <input
                  type="text"
                  value={selectedEntry.clip.moodTag || ''}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, { moodTag: e.target.value })
                  }
                  placeholder="Tearful Joy"
                  className="min-h-[40px] rounded-lg bg-[#070709] border border-zinc-800 px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
                />
              </div>
            </div>
          </div>

          {/* Hybrid Text-to-Video (T2V) Prompt & Camera Motion Editor for Selected Beat */}
          <div className="rounded-lg bg-[#070709] border border-amber-500/25 p-3 grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-end">
            <div className="xl:col-span-6 flex flex-col gap-1">
              <label className="text-[11px] font-medium text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  AI Text-to-Video Generation Prompt (Free AI Cinema Synth · Saves to Media Pool)
                </span>
              </label>
              <input
                type="text"
                value={selectedEntry.clip.generationPrompt || ''}
                onChange={(e) =>
                  onUpdateClipDirection(selectedEntry.clip.id, {
                    generationPrompt: e.target.value,
                    sourceType: 'ai-generated',
                  })
                }
                placeholder="Cinematic 4K wedding B-roll prompt: e.g., Golden hour aerial palace fireworks over royal courtyard, 85mm anamorphic bokeh..."
                className="min-h-[38px] rounded-lg bg-[#0d0d12] border border-zinc-800 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="xl:col-span-2 flex flex-col gap-1">
              <label className="text-[11px] text-zinc-400">Camera Motion</label>
              <input
                type="text"
                value={selectedEntry.clip.cameraMotion || ''}
                onChange={(e) =>
                  onUpdateClipDirection(selectedEntry.clip.id, {
                    cameraMotion: e.target.value,
                  })
                }
                placeholder="Slow 85mm push-in"
                className="min-h-[38px] rounded-lg bg-[#0d0d12] border border-zinc-800 px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="xl:col-span-2 flex flex-col gap-1">
              <label className="text-[11px] text-zinc-400">Negative Prompt</label>
              <input
                type="text"
                value={selectedEntry.clip.negativePrompt || ''}
                onChange={(e) =>
                  onUpdateClipDirection(selectedEntry.clip.id, {
                    negativePrompt: e.target.value,
                  })
                }
                placeholder="blurry face, extra limbs, flickering"
                className="min-h-[38px] rounded-lg bg-[#0d0d12] border border-zinc-800 px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="xl:col-span-2 flex items-center">
              <button
                type="button"
                disabled={selectedEntry.clip.generationStatus === 'generating'}
                onClick={() => onGenerateAiShot(selectedEntry.clip.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-400 text-zinc-950 text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {selectedEntry.clip.generationStatus === 'generating' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Generating Shot...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate Video</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Bottom Row of Beat Inspector: Typography Style, Placement, Base Speed, Track A1 Score Swell & Track A2 Venue Layer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/70">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                {OVERLAY_STYLE_OPTIONS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      onUpdateClipDirection(selectedEntry.clip.id, { overlayStyle: st.id })
                    }
                    className={`min-h-[34px] px-2.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      (selectedEntry.clip.overlayStyle || 'editorial-serif') === st.id
                        ? 'bg-zinc-700 text-amber-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                {OVERLAY_POSITION_OPTIONS.map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() =>
                      onUpdateClipDirection(selectedEntry.clip.id, { overlayPosition: pos.id })
                    }
                    className={`min-h-[34px] px-2.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      (selectedEntry.clip.overlayPosition || 'lower-third') === pos.id
                        ? 'bg-zinc-700 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>

              {/* Base Playback Speed Selector */}
              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                <Gauge className="w-3.5 h-3.5 text-amber-400 ml-1.5 mr-0.5" />
                {SPEED_OPTIONS.map((opt) => (
                  <button
                    key={opt.speed}
                    type="button"
                    onClick={() =>
                      onUpdateClipDirection(selectedEntry.clip.id, { playbackSpeed: opt.speed })
                    }
                    className={`min-h-[34px] px-2.5 rounded-md text-xs font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                      (selectedEntry.clip.playbackSpeed || 1.0) === opt.speed
                        ? 'bg-zinc-700 text-amber-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Track A1: Per-Beat Musical Score Swell Slider */}
              <div className="flex items-center gap-2 text-xs text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg px-3 min-h-[42px]">
                <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="whitespace-nowrap">A1 Score</span>
                <input
                  type="range"
                  min={0.25}
                  max={1.0}
                  step={0.05}
                  value={selectedEntry.clip.audioIntensity ?? 0.75}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      audioIntensity: Number(e.target.value),
                    })
                  }
                  aria-label="Beat Track A1 music swell intensity"
                  className="w-16 accent-amber-500 cursor-pointer"
                />
                <span className="font-mono tabular-nums text-amber-300 w-9 text-right">
                  {Math.round((selectedEntry.clip.audioIntensity ?? 0.75) * 100)}%
                </span>
              </div>

              {/* Track A2: Per-Beat Ambient Venue Preset & Level Slider */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg px-3 min-h-[42px]">
                <Waves className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="whitespace-nowrap text-emerald-300 font-medium">A2 Venue</span>
                <select
                  value={selectedEntry.clip.ambientMood || ambientVenueMood}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      ambientMood: e.target.value as AmbientVenueMood,
                    })
                  }
                  aria-label="Beat Track A2 Ambient Venue Preset"
                  className="bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500/60"
                >
                  {AMBIENT_VENUE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                  {customAmbientName && (
                    <option value="custom-ambient">Custom: {customAmbientName}</option>
                  )}
                </select>
                <input
                  type="range"
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={selectedEntry.clip.ambientIntensity ?? 0.6}
                  onChange={(e) =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      ambientIntensity: Number(e.target.value),
                    })
                  }
                  aria-label="Beat Track A2 ambient venue level"
                  className="w-16 accent-emerald-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums text-emerald-300 w-9 text-right">
                  {Math.round((selectedEntry.clip.ambientIntensity ?? 0.6) * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClipDirection(selectedEntry.clip.id, {
                      keepCameraNatAudio: !(selectedEntry.clip.keepCameraNatAudio ?? true),
                    })
                  }
                  title="Blend natural camera microphone audio from video clips into Track A2"
                  className={`inline-flex items-center gap-1 min-h-[30px] px-2 rounded-md border text-[11px] transition-colors ${
                    (selectedEntry.clip.keepCameraNatAudio ?? true)
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                  }`}
                >
                  <Mic className="w-3 h-3" />
                  <span>Nat Mic</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

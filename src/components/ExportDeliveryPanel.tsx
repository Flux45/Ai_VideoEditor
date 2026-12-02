import React, { useState } from 'react';
import {
  Download,
  FileCode2,
  FileText,
  Film,
  Loader2,
  Check,
  Copy,
} from 'lucide-react';
import {
  AmbientVenueMood,
  AspectRatio,
  AssembledReel,
  LutPreset,
  MediaAsset,
  SoundtrackMood,
  TimelineClip,
} from '../types/cinema';
import {
  formatSMPTE,
  formatShortDuration,
  generateEDL,
  generateFCPXML,
  getLutLabel,
  renderHighlightReelToWebM,
  triggerTextDownload,
} from '../utils/mediaProcessor';
import {
  getAmbientVenueLabel,
  getAmbientVenueShortLabel,
  getSoundtrackMoodLabel,
} from '../utils/cinematicAudio';

interface ExportDeliveryPanelProps {
  assembledReel: AssembledReel | null;
  clips: TimelineClip[];
  assetMap: Map<string, MediaAsset>;
  aspectRatio: AspectRatio;
  lut: LutPreset;
  soundtrackMood: SoundtrackMood;
  soundtrackVolume: number;
  customAudioUrl: string | null;
  customAudioName: string | null;
  ambientVenueMood: AmbientVenueMood;
  ambientVolume: number;
  customAmbientUrl: string | null;
  customAmbientName: string | null;
}

export const ExportDeliveryPanel: React.FC<ExportDeliveryPanelProps> = ({
  assembledReel,
  clips,
  assetMap,
  aspectRatio,
  lut,
  soundtrackMood,
  soundtrackVolume,
  customAudioUrl,
  customAudioName,
  ambientVenueMood,
  ambientVolume,
  customAmbientUrl,
  customAmbientName,
}) => {
  const [isRendering, setIsRendering] = useState(false);
  const [renderPct, setRenderPct] = useState(0);
  const [renderStatus, setRenderStatus] = useState('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copiedSheet, setCopiedSheet] = useState(false);

  const reelTitle = assembledReel?.reelTitle || 'Lumina_Wedding_Highlight';
  const safeFileSlug = reelTitle.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 48);
  const totalDuration = clips.reduce((acc, c) => acc + c.duration, 0);
  const scoreLabel =
    soundtrackMood === 'custom-upload' && customAudioName
      ? customAudioName
      : getSoundtrackMoodLabel(soundtrackMood);
  const ambientLabel = getAmbientVenueLabel(ambientVenueMood, customAmbientName);

  const handleExportFCPXML = () => {
    const xml = generateFCPXML(reelTitle, clips, assetMap);
    triggerTextDownload(`${safeFileSlug}.fcpxml`, xml, 'application/xml');
  };

  const handleExportEDL = () => {
    const edl = generateEDL(reelTitle, clips, assetMap);
    triggerTextDownload(`${safeFileSlug}.edl`, edl, 'text/plain');
  };

  const handleCopyShotSheet = async () => {
    let cursor = 0;
    const lines = [
      `LUMINA CINEMA STUDIO — WEDDING STORYBOARD & SHOT SHEET`,
      `Title: ${reelTitle}`,
      `Format: ${aspectRatio} · Grade: ${getLutLabel(lut)} · A1 Score: ${scoreLabel} · A2 Venue: ${ambientLabel} · Total: ${formatSMPTE(totalDuration)}`,
      assembledReel?.musicMoodSuggestion ? `Music Direction: ${assembledReel.musicMoodSuggestion}` : '',
      '',
      ...clips.map((clip, idx) => {
        const asset = assetMap.get(clip.assetId);
        const speedStr = clip.playbackSpeed && clip.playbackSpeed !== 1 ? ` · ${clip.playbackSpeed}x Slow-Mo` : '';
        const actStr = clip.chapterBeat ? `${clip.chapterBeat} (${clip.moodTag || 'Cinematic'})` : 'Story Beat';
        const ambStr = getAmbientVenueShortLabel(clip.ambientMood || ambientVenueMood, customAmbientName);
        const audioMixStr = `\n    Audio Mix: A1 Score ${Math.round((clip.audioIntensity ?? 0.75) * 100)}% + A2 Venue (${ambStr}) ${Math.round((clip.ambientIntensity ?? 0.65) * 100)}%`;
        const overlayStr =
          clip.overlayKicker || clip.captionOverlay
            ? `\n    Text Overlay: ${[clip.overlayKicker, clip.captionOverlay].filter(Boolean).join(' — ')}`
            : '';
        const line = `${String(idx + 1).padStart(2, '0')}. [${formatSMPTE(cursor)} -> ${formatSMPTE(cursor + clip.duration)}] ${actStr}\n    Source: ${asset?.name || clip.assetId} (${formatShortDuration(clip.duration)} · ${clip.transitionType}${speedStr})\n    Moment: ${asset?.aiMetadata?.momentLabel || 'Unclassified'}${audioMixStr}${overlayStr}\n    Director Note: ${clip.directorRationale}`;
        cursor += clip.duration;
        return line;
      }),
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSheet(true);
      window.setTimeout(() => setCopiedSheet(false), 2200);
    } catch {
      triggerTextDownload(`${safeFileSlug}_shot_sheet.txt`, lines.join('\n'));
    }
  };

  const handleRenderVideo = async () => {
    if (clips.length === 0 || isRendering) return;
    setIsRendering(true);
    setRenderError(null);
    setRenderPct(2);
    setRenderStatus('Preparing tablet canvas & dual-track audio encoder (A1 Score + A2 Venue)...');

    try {
      const blob = await renderHighlightReelToWebM(
        clips,
        assetMap,
        aspectRatio,
        lut,
        (pct, label) => {
          setRenderPct(pct);
          setRenderStatus(label);
        },
        soundtrackMood,
        soundtrackVolume,
        customAudioUrl,
        ambientVenueMood,
        ambientVolume,
        customAmbientUrl
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeFileSlug}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setRenderStatus('Highlight video with A1 musical score & A2 ambient venue audio saved to Downloads.');
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Unable to render highlight video.');
    } finally {
      setIsRendering(false);
    }
  };

  return (
    <section
      id="export-section"
      aria-label="Export and Delivery Suite"
      className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 flex flex-col gap-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Export & Delivery Suite
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-1">
            <span>{reelTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{clips.length} Shots</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatSMPTE(totalDuration)}</span>
            <span aria-hidden="true">·</span>
            <span>{aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span>{getLutLabel(lut)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">A1: {scoreLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-300">A2: {ambientLabel}</span>
          </div>
        </div>
      </div>

      {/* Delivery Formats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Render Playable Highlight Video (.webm) */}
        <div className="rounded-xl bg-[#0c0c10] border border-zinc-800/90 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-amber-400">
              <Film className="w-4 h-4 shrink-0" />
              <h3 className="font-display text-sm font-semibold text-zinc-100">
                Render Highlight Video
              </h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Renders your cut locally with LUT color grading, wedding typography overlays, slow-motion beats, and mixed background musical score into a shareable WebM video.
            </p>
          </div>
          <button
            type="button"
            disabled={clips.length === 0 || isRendering}
            onClick={handleRenderVideo}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-sm font-semibold whitespace-nowrap transition-colors"
          >
            {isRendering ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Rendering {renderPct}%</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Render .WebM Reel</span>
              </>
            )}
          </button>
        </div>

        {/* 2. DaVinci Resolve / FCPXML */}
        <div className="rounded-xl bg-[#0c0c10] border border-zinc-800/90 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-300">
              <FileCode2 className="w-4 h-4 shrink-0" />
              <h3 className="font-display text-sm font-semibold text-zinc-100">
                DaVinci Resolve / FCPXML
              </h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Relinks directly to the original full-resolution 4K RAW files on your external drive inside DaVinci Resolve or Final Cut Pro.
            </p>
          </div>
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleExportFCPXML}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download .FCPXML</span>
          </button>
        </div>

        {/* 3. CMX 3600 EDL */}
        <div className="rounded-xl bg-[#0c0c10] border border-zinc-800/90 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-300">
              <FileText className="w-4 h-4 shrink-0" />
              <h3 className="font-display text-sm font-semibold text-zinc-100">
                Premiere Pro / CMX EDL
              </h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Universal SMPTE timecode Edit Decision List preserving every AI-selected In/Out trim handle and dissolve duration.
            </p>
          </div>
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleExportEDL}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download .EDL</span>
          </button>
        </div>

        {/* 4. Director Shot Sheet */}
        <div className="rounded-xl bg-[#0c0c10] border border-zinc-800/90 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-300">
              <Copy className="w-4 h-4 shrink-0" />
              <h3 className="font-display text-sm font-semibold text-zinc-100">
                Director Shot Sheet
              </h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Copy or save the full shot-by-shot timecode log, detected emotions, and AI cinematographer cut notes for client review.
            </p>
          </div>
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleCopyShotSheet}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap transition-colors"
          >
            {copiedSheet ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span>Shot Sheet Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Shot Sheet</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Video Render Progress */}
      {(isRendering || renderStatus) && !renderError && (
        <div className="rounded-xl bg-[#09090c] border border-zinc-800 px-4 py-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-200">{renderStatus}</span>
            <span className="font-mono tabular-nums text-amber-400">{renderPct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-all duration-150"
              style={{ width: `${renderPct}%` }}
            />
          </div>
        </div>
      )}

      {renderError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200"
        >
          {renderError}
        </div>
      )}
    </section>
  );
};

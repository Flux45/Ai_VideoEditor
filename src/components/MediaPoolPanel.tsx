import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Folder,
  FilePlus2,
  ScanEye,
  Loader2,
  Plus,
  Film,
  Image as ImageIcon,
  Search,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Pause,
  Play,
  SkipForward,
  Square,
  HardDrive,
  Database,
  Trash2,
  Cloud,
  RefreshCw,
  LogIn,
  LogOut,
  Download,
  Upload,
} from 'lucide-react';
import {
  AnalysisQueueState,
  DriveConnectionInfo,
  FolderSummary,
  MediaAsset,
  WeddingMomentCategory,
} from '../types/cinema';
import { formatBytes, formatShortDuration } from '../utils/mediaProcessor';

interface MediaPoolPanelProps {
  assets: MediaAsset[];
  folders: FolderSummary[];
  selectedFolder: string;
  onSelectFolder: (folderPath: string) => void;
  selectedAssetId: string | null;
  driveInfo: DriveConnectionInfo;
  isScanningDrive: boolean;
  scanProgress: string | null;
  queueState: AnalysisQueueState;
  cachedTotalCount: number;
  onSelectAsset: (assetId: string) => void;
  onQuickAddAsset: (asset: MediaAsset) => void;
  onRequestThumbnail: (assetId: string) => void;
  onMountFolder: () => void;
  onSelectFiles: () => void;
  onStartQueue: (targetAssets: MediaAsset[], scopeLabel: string) => void;
  onPauseQueue: () => void;
  onResumeQueue: () => void;
  onSkipCurrentClip: () => void;
  onStopQueue: () => void;
  onAnalyzeSingleAsset: (assetId: string) => void;
  onClearCache: () => void;
  onResetStarterDailies: () => void;
  cloudUserEmail: string | null;
  isAuthBusy: boolean;
  isCloudSyncing: boolean;
  cloudCachedCount: number;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncCloudNow: () => void;
  onExportSidecarCache: () => void;
  onImportSidecarCache: () => void;
  isCloudQuotaReached?: boolean;
}

const MOMENT_FILTERS: Array<'All' | WeddingMomentCategory> = [
  'All',
  'Venue & Establishing',
  'Bridal Entry',
  'Ceremony & Vows',
  'Ring Exchange',
  'First Kiss',
  'Reception & First Dance',
  'Couple Portraits',
];

const PAGE_SIZE = 24;

interface LazyMediaCardProps {
  asset: MediaAsset;
  isSelected: boolean;
  onSelect: () => void;
  onQuickAdd: () => void;
  onAnalyze: () => void;
  onVisible: (assetId: string) => void;
}

const LazyMediaCard: React.FC<LazyMediaCardProps> = React.memo(
  ({ asset, isSelected, onSelect, onQuickAdd, onAnalyze, onVisible }) => {
    const cardRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (asset.thumbnailUrl || asset.thumbnailStatus !== 'idle') return;
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        onVisible(asset.id);
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            onVisible(asset.id);
            observer.disconnect();
          }
        },
        { rootMargin: '160px 0px' }
      );
      observer.observe(el);
      return () => observer.disconnect();
    }, [asset.id, asset.thumbnailUrl, asset.thumbnailStatus, onVisible]);

    return (
      <div
        ref={cardRef}
        onClick={onSelect}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className={`group rounded-xl overflow-hidden border transition-all duration-150 cursor-pointer flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
          isSelected
            ? 'border-amber-500 bg-[#17161a]'
            : 'border-zinc-800/90 bg-[#0d0d11] hover:border-zinc-700'
        }`}
      >
        {/* 16:9 Cinema Frame Thumbnail (Lazily decoded 320px preview) */}
        <div className="relative aspect-video bg-[#08080b] overflow-hidden">
          {asset.thumbnailUrl ? (
            <img
              src={asset.thumbnailUrl}
              alt={asset.aiMetadata?.momentLabel || asset.name}
              referrerPolicy="no-referrer"
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
            />
          ) : asset.thumbnailStatus === 'loading' ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-zinc-900/70 text-zinc-500">
              <Loader2 className="w-5 h-5 animate-spin text-amber-400/80" />
              <span className="text-[11px]">Decoding preview...</span>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-zinc-900/50 text-zinc-600 px-3 text-center">
              {asset.type === 'video' ? (
                <Film className="w-6 h-6" />
              ) : (
                <ImageIcon className="w-6 h-6" />
              )}
              <span className="text-[11px] text-zinc-500 truncate max-w-full">
                {asset.thumbnailStatus === 'unsupported'
                  ? 'Codec preview unavailable'
                  : 'Queued on demand'}
              </span>
            </div>
          )}

          {/* Measured bottom scrim with duration & byte size */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-3 pt-7 pb-2 flex items-center justify-between text-xs">
            <span className="font-mono tabular-nums text-zinc-200">
              {asset.type === 'video' ? 'VIDEO' : 'STILL'} · {formatShortDuration(asset.duration)}
            </span>
            <span className="font-mono tabular-nums text-zinc-400">
              {formatBytes(asset.sizeBytes)}
            </span>
          </div>
        </div>

        {/* Unboxed Zero-Pill Metadata & Actions */}
        <div className="p-3.5 flex flex-col gap-2 flex-1 justify-between">
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-medium text-zinc-100 leading-snug line-clamp-1">
                {asset.aiMetadata?.momentLabel || asset.name}
              </h3>
              {asset.analysisStatus === 'analyzing' && (
                <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0 mt-0.5" />
              )}
              {asset.analysisStatus === 'analyzed' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              )}
              {asset.analysisStatus === 'error' && (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
            </div>

            {asset.aiMetadata ? (
              <>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-400">
                  <span className="text-amber-300 font-medium">
                    {asset.aiMetadata.momentCategory}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{asset.aiMetadata.emotionTone}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {asset.aiMetadata.emotionIntensity}%
                  </span>
                </div>
                <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed pt-0.5">
                  {asset.aiMetadata.keyVisualCue}
                </p>
              </>
            ) : (
              <div className="space-y-1">
                <p className="text-xs text-zinc-500 truncate">{asset.name}</p>
                {asset.analysisStatus === 'error' ? (
                  <p className="text-xs text-rose-300 line-clamp-2">
                    {asset.analysisError || 'Skipped or failed. Tap Analyze to retry.'}
                  </p>
                ) : (
                  <p className="text-xs text-zinc-400">
                    Ready for 6-frame HD emotion & moment scan.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60">
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 truncate">
              {!asset.isStarterAsset && !asset.fileRef && !asset.fileHandle
                ? 'Synced Cache · Mount SSD for 4K'
                : asset.aiMetadata
                ? `Trim ${formatShortDuration(asset.aiMetadata.recommendedIn)}–${formatShortDuration(asset.aiMetadata.recommendedOut)}`
                : asset.width > 0
                ? `${asset.width}×${asset.height}`
                : 'Zero-Copy Indexed'}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              {asset.analysisStatus !== 'analyzed' &&
                (asset.isStarterAsset || Boolean(asset.fileRef || asset.fileHandle)) && (
                  <button
                    type="button"
                    disabled={asset.analysisStatus === 'analyzing'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAnalyze();
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-medium whitespace-nowrap transition-colors"
                  >
                    Analyze
                  </button>
                )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickAdd();
                }}
                aria-label={`Add ${asset.name} to timeline`}
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Cut</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

LazyMediaCard.displayName = 'LazyMediaCard';

export const MediaPoolPanel: React.FC<MediaPoolPanelProps> = ({
  assets,
  folders,
  selectedFolder,
  onSelectFolder,
  selectedAssetId,
  driveInfo,
  isScanningDrive,
  scanProgress,
  queueState,
  cachedTotalCount,
  onSelectAsset,
  onQuickAddAsset,
  onRequestThumbnail,
  onMountFolder,
  onSelectFiles,
  onStartQueue,
  onPauseQueue,
  onResumeQueue,
  onSkipCurrentClip,
  onStopQueue,
  onAnalyzeSingleAsset,
  onClearCache,
  onResetStarterDailies,
  cloudUserEmail,
  isAuthBusy,
  isCloudSyncing,
  cloudCachedCount,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncCloudNow,
  onExportSidecarCache,
  onImportSidecarCache,
  isCloudQuotaReached = false,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | 'video' | 'photo'>('all');
  const [momentFilter, setMomentFilter] = useState<'All' | WeddingMomentCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_SIZE);

  // Reset pagination whenever active folder or filter changes
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [selectedFolder, typeFilter, momentFilter, searchQuery]);

  const folderAssets = useMemo(() => {
    if (selectedFolder === '__ALL__') return assets;
    return assets.filter((a) => a.folderPath === selectedFolder);
  }, [assets, selectedFolder]);

  const pendingInFolder = useMemo(
    () => folderAssets.filter((a) => a.analysisStatus === 'pending' || a.analysisStatus === 'error'),
    [folderAssets]
  );

  const analyzedTotalCount = useMemo(
    () => assets.filter((a) => a.analysisStatus === 'analyzed').length,
    [assets]
  );

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return folderAssets.filter((a) => {
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (momentFilter !== 'All' && a.aiMetadata?.momentCategory !== momentFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.folderPath.toLowerCase().includes(q) ||
        (a.aiMetadata?.momentLabel || '').toLowerCase().includes(q) ||
        (a.aiMetadata?.emotionTone || '').toLowerCase().includes(q) ||
        (a.aiMetadata?.keyVisualCue || '').toLowerCase().includes(q)
      );
    });
  }, [folderAssets, typeFilter, momentFilter, searchQuery]);

  const displayedAssets = useMemo(
    () => filteredAssets.slice(0, visibleLimit),
    [filteredAssets, visibleLimit]
  );

  const activeFolderDisplay =
    selectedFolder === '__ALL__'
      ? 'All Drive Folders'
      : folders.find((f) => f.folderPath === selectedFolder)?.displayName || selectedFolder;

  const isQueueActive = queueState.status !== 'idle';
  const queueDoneCount = queueState.completed + queueState.failed + queueState.skipped;
  const queuePercent =
    queueState.total > 0 ? Math.min(100, Math.round((queueDoneCount / queueState.total) * 100)) : 0;

  return (
    <section
      id="media-pool-section"
      aria-label="External Drive Folder Explorer and Deep AI Analysis"
      className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 flex flex-col gap-5"
    >
      {/* Header Row: Drive Telemetry & Primary Mount / Batch Queue Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="font-display text-base font-semibold text-zinc-100 truncate">
              External Drive Explorer & Media Pool
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-1">
            <span className="text-zinc-200 font-medium">{driveInfo.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-zinc-200">
              {formatBytes(driveInfo.totalBytes)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{assets.length} Files</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{driveInfo.videoCount} Videos</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{driveInfo.photoCount} Photos</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-amber-400">
              {analyzedTotalCount}/{assets.length} AI Analyzed
            </span>
            {driveInfo.cachedHydratedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {driveInfo.cachedHydratedCount} Instant from Cache
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onMountFolder}
            disabled={isScanningDrive}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            <FolderOpen className="w-4 h-4 text-amber-400" />
            <span>Mount 150GB+ Folder</span>
          </button>

          <button
            type="button"
            onClick={onSelectFiles}
            disabled={isScanningDrive}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            <FilePlus2 className="w-4 h-4 text-zinc-300" />
            <span>Select Files</span>
          </button>

          {cachedTotalCount > 0 && (
            <button
              type="button"
              onClick={onClearCache}
              disabled={isQueueActive}
              title="Clear saved local tablet cache"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <Database className="w-3.5 h-3.5 text-zinc-400" />
              <span className="font-mono tabular-nums">{cachedTotalCount} Cached</span>
              <Trash2 className="w-3 h-3 ml-0.5 text-zinc-500" />
            </button>
          )}

          {driveInfo.isExternalMounted && (
            <button
              type="button"
              onClick={onResetStarterDailies}
              disabled={isQueueActive}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sample Dailies</span>
            </button>
          )}
        </div>
      </div>

      {/* Cross-Device Cloud Sync (Tablet <-> Laptop) & Portable Drive Sidecar Cache */}
      <div className="rounded-xl bg-[#0b0b0f] border border-zinc-800/80 px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <Cloud className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          <div className="text-xs text-zinc-400 min-w-0">
            {cloudUserEmail ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-zinc-200 font-medium truncate">
                  Cross-Device Cloud Sync · {cloudUserEmail}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono tabular-nums ${
                    cloudCachedCount > 0 ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {cloudCachedCount} Cloud Entries
                </span>
                <span aria-hidden="true">·</span>
                {isCloudQuotaReached ? (
                  <span className="text-amber-300">
                    Daily free cloud write quota reached (resets tomorrow) · Use{' '}
                    <strong className="text-zinc-100">Save Cache File</strong> /{' '}
                    <strong className="text-zinc-100">Load Cache File</strong> for instant offline transfer
                  </span>
                ) : (
                  <span>
                    {cloudCachedCount > 0
                      ? 'Synced across tablet & laptop (mount SSD for full 4K playback)'
                      : 'Sign in with this same Google account on your tablet to upload its analyzed cache, or Load Cache File.'}
                  </span>
                )}
              </div>
            ) : (
              <span>
                <strong className="text-zinc-200 font-medium">Cross-Device Cache Sync</strong>
                <span className="mx-1.5" aria-hidden="true">·</span>
                Sign in with Google on both tablet & laptop to share analyzed clips, or save a portable cache file directly onto your hard drive.
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {cloudUserEmail ? (
            <>
              <button
                type="button"
                onClick={onSyncCloudNow}
                disabled={isCloudSyncing || isCloudQuotaReached}
                title={
                  isCloudQuotaReached
                    ? 'Daily free cloud write quota reached (resets tomorrow). Use Save Cache File / Load Cache File.'
                    : 'Sync analyzed clips with cloud'
                }
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isCloudSyncing ? 'animate-spin' : ''}`} />
                <span>
                  {isCloudQuotaReached
                    ? 'Cloud Quota Reached'
                    : isCloudSyncing
                    ? 'Syncing...'
                    : 'Sync Now'}
                </span>
              </button>
              <button
                type="button"
                onClick={onGoogleSignOut}
                disabled={isAuthBusy}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-zinc-400" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={isAuthBusy}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {isAuthBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              <span>Sign In for Tablet ↔ Laptop Sync</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportSidecarCache}
            disabled={cachedTotalCount === 0}
            title="Save portable .lumina-cache.json onto your external drive"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-800 text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-zinc-400" />
            <span>Save Cache File</span>
          </button>

          <button
            type="button"
            onClick={onImportSidecarCache}
            title="Load portable .lumina-cache.json from your external drive"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-zinc-400" />
            <span>Load Cache File</span>
          </button>
        </div>
      </div>

      {/* Zero-Copy Fast Folder Scanning Strip */}
      {isScanningDrive && (
        <div className="rounded-xl bg-[#09090c] border border-amber-500/40 px-4 py-3 flex items-center gap-3">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
          <span className="text-xs text-zinc-200 font-medium truncate">
            {scanProgress || 'Indexing external drive folder tree (zero-copy metadata scan)...'}
          </span>
        </div>
      )}

      {/* NON-BLOCKING PIPELINED HIGH-DETAIL AI QUEUE CONTROL BAR */}
      {isQueueActive ? (
        <div className="rounded-xl bg-[#09090c] border border-amber-500/40 p-4 flex flex-col gap-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <span className="font-semibold text-amber-400">
                  {queueState.status === 'paused' ? 'AI Queue Paused' : 'Fast 2×2 HD Pipelined Analysis (2× Parallel)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-zinc-200">{queueState.scopeLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-zinc-300">
                  {queueDoneCount} / {queueState.total} ({queuePercent}%)
                </span>
                {queueState.avgSecondsPerClip !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      ~{queueState.avgSecondsPerClip.toFixed(1)}s / clip
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-400">
                {queueState.activeGeminiName && (
                  <span className="truncate">
                    Gemini Vision: <strong className="text-zinc-200 font-normal">{queueState.activeGeminiName}</strong>
                  </span>
                )}
                {queueState.activeExtractName && (
                  <span className="truncate">
                    Building 2×2 HD sheet: <strong className="text-zinc-300 font-normal">{queueState.activeExtractName}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Large Touch-Friendly Queue Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {queueState.status === 'paused' ? (
                <button
                  type="button"
                  onClick={onResumeQueue}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Resume</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPauseQueue}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium whitespace-nowrap transition-colors"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
              )}

              <button
                type="button"
                onClick={onSkipCurrentClip}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium whitespace-nowrap transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Skip Clip</span>
              </button>

              <button
                type="button"
                onClick={onStopQueue}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-800/60 text-rose-200 text-xs font-medium whitespace-nowrap transition-colors"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-all duration-200"
              style={{ width: `${Math.max(4, queuePercent)}%` }}
            />
          </div>
        </div>
      ) : (
        /* Batch Launch Strip when Queue is Idle */
        <div className="rounded-xl bg-[#0b0b0f] border border-zinc-800/80 px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="text-xs text-zinc-400">
            <span className="text-zinc-200 font-medium">Fast 2×2 HD Contact-Sheet AI Scan</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>
              Stitches 4 crisp timestamped frames per video into one HD sheet, runs 2 parallel Gemini Vision workers with auto rate-limit retry, and saves each clip permanently to tablet cache for instant drive reconnect.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {pendingInFolder.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onStartQueue(
                      pendingInFolder.slice(0, 15),
                      `${activeFolderDisplay} (Next ${Math.min(15, pendingInFolder.length)})`
                    )
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <ScanEye className="w-4 h-4" />
                  <span>Analyze Next {Math.min(15, pendingInFolder.length)}</span>
                </button>
                {pendingInFolder.length > 15 && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartQueue(
                        pendingInFolder,
                        `${activeFolderDisplay} (${pendingInFolder.length} Pending)`
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium whitespace-nowrap transition-colors"
                  >
                    <span>Analyze Entire Folder ({pendingInFolder.length})</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={folderAssets.length === 0}
                onClick={() =>
                  onStartQueue(
                    folderAssets.slice(0, 15),
                    `Re-Scan ${activeFolderDisplay}`
                  )
                }
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-medium whitespace-nowrap transition-colors"
              >
                <ScanEye className="w-4 h-4 text-amber-400" />
                <span>Re-Run 6-Frame HD Scan ({Math.min(15, folderAssets.length)})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* MAIN TWO-COLUMN EXPLORER: FOLDER TREE (LEFT) + LAZY PAGINATED MEDIA GRID (RIGHT) */}
      <div className="grid grid-cols-1 xl:grid-cols-[260px_1fr] gap-5 items-start">
        {/* INSTANT EXTERNAL DRIVE FOLDER TREE */}
        <aside
          aria-label="External drive folders"
          className="rounded-xl bg-[#0b0b0f] border border-zinc-800/80 p-3 flex flex-col gap-1.5 max-h-[540px] overflow-y-auto"
        >
          <div className="px-2 py-1 text-xs font-medium text-zinc-400">
            Drive Folders ({folders.length})
          </div>

          <button
            type="button"
            onClick={() => onSelectFolder('__ALL__')}
            className={`w-full min-h-[44px] px-3 py-2 rounded-lg text-left transition-colors flex flex-col gap-0.5 ${
              selectedFolder === '__ALL__'
                ? 'bg-amber-500/15 text-zinc-50 border border-amber-500/40'
                : 'text-zinc-300 hover:bg-zinc-800/70 border border-transparent'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-medium">
              <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">All Drive Folders</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-zinc-400 pl-5">
              {assets.length} files · {formatBytes(driveInfo.totalBytes)}
            </div>
          </button>

          {folders.map((folder) => {
            const isActive = selectedFolder === folder.folderPath;
            return (
              <button
                key={folder.folderPath}
                type="button"
                onClick={() => onSelectFolder(folder.folderPath)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg text-left transition-colors flex flex-col gap-0.5 ${
                  isActive
                    ? 'bg-amber-500/15 text-zinc-50 border border-amber-500/40'
                    : 'text-zinc-300 hover:bg-zinc-800/70 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Folder
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-amber-400' : 'text-zinc-500'
                    }`}
                  />
                  <span className="truncate">{folder.displayName}</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-zinc-400 pl-5 truncate">
                  {folder.fileCount} files · {formatBytes(folder.totalBytes)} · {folder.analyzedCount} AI
                </div>
              </button>
            );
          })}
        </aside>

        {/* RIGHT PANE: FILTERS + LAZY MEDIA GRID + PAGINATION */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Filter & Search Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800 shrink-0">
                {(['all', 'video', 'photo'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`min-h-[36px] px-3 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                      typeFilter === t
                        ? 'bg-zinc-700 text-zinc-50'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t === 'all' ? 'All' : t === 'video' ? 'Videos' : 'Photos'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                {MOMENT_FILTERS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setMomentFilter(cat)}
                    className={`min-h-[36px] px-3 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                      momentFilter === cat
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {cat === 'All' ? 'All Moments' : cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-60 shrink-0">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search emotion, moment, file..."
                className="w-full min-h-[42px] rounded-xl bg-[#09090c] border border-zinc-800 pl-10 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>
          </div>

          {/* Media Cards Grid */}
          {displayedAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-[#0b0b0f] py-12 px-4 text-center flex flex-col items-center gap-2">
              <FolderOpen className="w-8 h-8 text-zinc-600" />
              <p className="text-sm text-zinc-300">No wedding assets match this folder or filter</p>
              <p className="text-xs text-zinc-500">
                Pick another folder from the drive tree or mount your external wedding SSD.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayedAssets.map((asset) => (
                  <LazyMediaCard
                    key={asset.id}
                    asset={asset}
                    isSelected={asset.id === selectedAssetId}
                    onSelect={() => onSelectAsset(asset.id)}
                    onQuickAdd={() => onQuickAddAsset(asset)}
                    onAnalyze={() => onAnalyzeSingleAsset(asset.id)}
                    onVisible={onRequestThumbnail}
                  />
                ))}
              </div>

              {/* Clean Pagination Load More */}
              {filteredAssets.length > visibleLimit && (
                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                  <span className="text-xs font-mono tabular-nums text-zinc-400">
                    Showing {displayedAssets.length} of {filteredAssets.length} files in {activeFolderDisplay}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                    className="min-h-[44px] px-5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    Load {Math.min(PAGE_SIZE, filteredAssets.length - visibleLimit)} More Files
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AIMetadata,
  AmbientVenueMood,
  AnalysisQueueState,
  AspectRatio,
  AssembledReel,
  CachedAssetRecord,
  DriveConnectionInfo,
  LutPreset,
  MediaAsset,
  PacingStyle,
  SoundtrackMood,
  StoryMoodFormat,
  TimelineClip,
  TransitionType,
  VideoProviderAvailability,
  VideoProviderMode,
  WorkspaceTab,
} from './types/cinema';
import {
  STARTER_ASSEMBLED_REEL,
  STARTER_WEDDING_ASSETS,
} from './data/starterDailies';
import {
  buildFolderSummaries,
  extractHighDetailFramesForAI,
  extractLightweightThumbnail,
  formatBytes,
  FreeCinemaShotBlueprint,
  isSupportedMediaFileName,
  playbackUrlPool,
  renderFreeCinemaShotToWebM,
  scanDirectoryHandlesZeroCopy,
  scanFileListZeroCopy,
} from './utils/mediaProcessor';
import {
  buildPortableKey,
  bulkSaveCachedRecords,
  clearMediaCache,
  exportCacheBundleJson,
  extractFileMetaFromFingerprint,
  getAllCachedRecords,
  getCacheCount,
  getCachedBatch,
  parseCacheBundleJson,
  portableKeyFromRecord,
  saveCachedRecord,
} from './utils/cacheDb';
import {
  clearCloudCacheForUser,
  pushLocalRecordsToCloud,
  signInWithGooglePopup,
  signOutUser,
  subscribeAuthState,
  subscribeCloudCache,
  subscribeQuotaStatus,
  upsertCloudCacheEntry,
} from './firebase';
import { TopBar } from './components/TopBar';
import { DualMonitorWorkspace } from './components/DualMonitorWorkspace';
import { AIDirectorBar } from './components/AIDirectorBar';
import { TouchTimeline } from './components/TouchTimeline';
import { MediaPoolPanel } from './components/MediaPoolPanel';
import { ExportDeliveryPanel } from './components/ExportDeliveryPanel';
import { MobileBottomNav } from './components/MobileBottomNav';

const TRANSITION_ORDER: TransitionType[] = [
  'light-leak-flash',
  'whip-pan',
  'white-haze-fade',
  'blur-wipe',
  'cross-dissolve',
  'hard-cut',
  'dip-to-black',
];

const INITIAL_QUEUE_STATE: AnalysisQueueState = {
  status: 'idle',
  scopeLabel: '',
  total: 0,
  completed: 0,
  failed: 0,
  skipped: 0,
  activeExtractName: null,
  activeGeminiName: null,
  avgSecondsPerClip: null,
};

export default function App() {
  const [assets, setAssets] = useState<MediaAsset[]>(STARTER_WEDDING_ASSETS);
  const [selectedFolder, setSelectedFolder] = useState<string>('__ALL__');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(
    STARTER_WEDDING_ASSETS[2]?.id || STARTER_WEDDING_ASSETS[0]?.id || null
  );
  const [driveInfo, setDriveInfo] = useState<DriveConnectionInfo>({
    sourceLabel: 'Sample Dailies · SSD_WEDDING_01',
    isExternalMounted: false,
    totalFilesScanned: STARTER_WEDDING_ASSETS.length,
    totalBytes: STARTER_WEDDING_ASSETS.reduce((acc, a) => acc + a.sizeBytes, 0),
    videoCount: 0,
    photoCount: STARTER_WEDDING_ASSETS.length,
    cachedHydratedCount: 0,
    lastScannedAt: new Date().toISOString(),
  });

  // Timeline & Program Monitor State
  const [assembledReel, setAssembledReel] = useState<AssembledReel | null>(
    STARTER_ASSEMBLED_REEL
  );
  const [timelineClips, setTimelineClips] = useState<TimelineClip[]>(
    STARTER_ASSEMBLED_REEL.clips
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    STARTER_ASSEMBLED_REEL.clips[0]?.id || null
  );
  const [programTime, setProgramTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [lut, setLut] = useState<LutPreset>('kodak-2383');
  const [showCaptions, setShowCaptions] = useState<boolean>(true);

  // Lazy LRU Playback URLs for Source & Program Monitors
  const [sourcePlaybackUrl, setSourcePlaybackUrl] = useState<string | null>(
    STARTER_WEDDING_ASSETS[2]?.objectUrl || null
  );
  const [isLoadingSourceUrl, setIsLoadingSourceUrl] = useState<boolean>(false);
  const [programPlaybackUrl, setProgramPlaybackUrl] = useState<string | null>(
    STARTER_WEDDING_ASSETS[0]?.objectUrl || null
  );

  // AI Director Prompt, Storyboard Mood & Musical Score State
  const [directorPrompt, setDirectorPrompt] = useState<string>(
    STARTER_ASSEMBLED_REEL.promptUsed
  );
  const [pacing, setPacing] = useState<PacingStyle>('cinematic-build');
  const [targetDuration, setTargetDuration] = useState<number>(30);
  const [storyMoodFormat, setStoryMoodFormat] = useState<StoryMoodFormat>(
    STARTER_ASSEMBLED_REEL.storyMoodFormat || 'cinematic-love-story'
  );
  const [soundtrackMood, setSoundtrackMood] = useState<SoundtrackMood>(
    STARTER_ASSEMBLED_REEL.soundtrackMood || 'acoustic-piano-strings'
  );
  const [soundtrackVolume, setSoundtrackVolume] = useState<number>(0.75);
  const [isScoreMuted, setIsScoreMuted] = useState<boolean>(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [customAudioName, setCustomAudioName] = useState<string | null>(null);

  // Track A2: Ambient Venue & Nat Sound Layer
  const [ambientVenueMood, setAmbientVenueMood] = useState<AmbientVenueMood>(
    STARTER_ASSEMBLED_REEL.ambientVenueMood || 'garden-breeze-birds'
  );
  const [ambientVolume, setAmbientVolume] = useState<number>(0.55);
  const [isAmbientMuted, setIsAmbientMuted] = useState<boolean>(false);
  const [customAmbientUrl, setCustomAmbientUrl] = useState<string | null>(null);
  const [customAmbientName, setCustomAmbientName] = useState<string | null>(null);

  const [isAssembling, setIsAssembling] = useState<boolean>(false);
  const [assembleError, setAssembleError] = useState<string | null>(null);
  const [isGeneratingAllAiShots, setIsGeneratingAllAiShots] = useState<boolean>(false);
  const [videoProviderMode, setVideoProviderMode] = useState<VideoProviderMode>('auto');
  const [videoProviders, setVideoProviders] = useState<VideoProviderAvailability>({
    pixabayConfigured: false,
    pexelsConfigured: false,
    huggingfaceConfigured: false,
    externalConfigured: false,
    hfModel: 'Lightricks/LTX-Video',
  });

  // Zero-Copy Drive Scan, Pipelined HD AI Queue & Local Tablet Cache State
  const [isScanningDrive, setIsScanningDrive] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<string | null>(null);
  const [queueState, setQueueState] = useState<AnalysisQueueState>(INITIAL_QUEUE_STATE);
  const [cachedTotalCount, setCachedTotalCount] = useState<number>(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<WorkspaceTab>('timeline');

  // Cross-Device Cloud Sync State (Firebase Auth + Firestore)
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isAuthBusy, setIsAuthBusy] = useState<boolean>(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState<boolean>(false);
  const [cloudCachedCount, setCloudCachedCount] = useState<number>(0);
  const [isCloudQuotaReached, setIsCloudQuotaReached] = useState<boolean>(false);
  const [cloudFatalError, setCloudFatalError] = useState<Error | null>(null);

  if (cloudFatalError) {
    throw cloudFatalError;
  }

  // Refs for non-blocking background queues & latest state access
  const assetsRef = useRef<MediaAsset[]>(assets);
  assetsRef.current = assets;

  const timelineClipsRef = useRef<TimelineClip[]>(timelineClips);
  timelineClipsRef.current = timelineClips;

  const cloudUserRef = useRef<User | null>(cloudUser);
  cloudUserRef.current = cloudUser;

  const isExternalMountedRef = useRef<boolean>(driveInfo.isExternalMounted);
  isExternalMountedRef.current = driveInfo.isExternalMounted;

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const sidecarInputRef = useRef<HTMLInputElement | null>(null);

  // Single-slot Tier 1 lazy thumbnail queue (strictly 1 decoder at a time)
  const thumbQueueIdsRef = useRef<string[]>([]);
  const thumbWorkerBusyRef = useRef<boolean>(false);

  // Pipelined Tier 2 High-Detail AI queue controller
  const aiQueueControlRef = useRef<{
    running: boolean;
    paused: boolean;
    stopped: boolean;
    skipSignal: boolean;
    activeAbort: AbortController | null;
  }>({
    running: false,
    paused: false,
    stopped: false,
    skipSignal: false,
    activeAbort: null,
  });

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 5500);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  useEffect(() => {
    let active = true;
    fetch('/api/video-providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((info) => {
        if (active && info && typeof info.pexelsConfigured === 'boolean') {
          setVideoProviders(info as VideoProviderAvailability);
        }
      })
      .catch(() => {
        // Non-blocking: defaults to built-in free synth
      });
    return () => {
      active = false;
    };
  }, []);

  // Live-hydrate mounted assets AND surface cloud/imported cached clips even before an SSD is plugged in
  const applyCacheRecordsToMountedAssets = useCallback(
    (records: CachedAssetRecord[], options?: { switchToCloudFolder?: boolean }) => {
      if (records.length === 0) return;
      const byPortableKey = new Map<string, CachedAssetRecord>();
      for (const rec of records) {
        const pKey = portableKeyFromRecord(rec);
        if (!pKey) continue;
        const prev = byPortableKey.get(pKey);
        if (!prev || (!prev.aiMetadata && rec.aiMetadata) || rec.updatedAt > prev.updatedAt) {
          byPortableKey.set(pKey, rec);
        }
      }
      if (byPortableKey.size === 0) return;

      const starterKeys = new Set(
        STARTER_WEDDING_ASSETS.map((s) => buildPortableKey(s.name, s.sizeBytes))
      );

      const currentAssets = assetsRef.current;
      let newlyHydrated = 0;

      const updatedExisting = currentAssets.map((asset) => {
        const hit = byPortableKey.get(buildPortableKey(asset.name, asset.sizeBytes));
        if (!hit) return asset;
        const shouldApplyMeta = Boolean(hit.aiMetadata && !asset.aiMetadata);
        const shouldApplyThumb = Boolean(hit.thumbnailUrl && !asset.thumbnailUrl);
        if (!shouldApplyMeta && !shouldApplyThumb) return asset;
        newlyHydrated++;
        return {
          ...asset,
          thumbnailUrl: asset.thumbnailUrl || hit.thumbnailUrl || '',
          thumbnailStatus:
            asset.thumbnailUrl || hit.thumbnailUrl ? ('ready' as const) : asset.thumbnailStatus,
          duration: asset.duration > 0 ? asset.duration : hit.duration,
          width: asset.width || hit.width,
          height: asset.height || hit.height,
          aiMetadata: asset.aiMetadata || hit.aiMetadata,
          analysisStatus:
            asset.aiMetadata || hit.aiMetadata ? ('analyzed' as const) : asset.analysisStatus,
        };
      });

      const cloudPreviewAdditions: MediaAsset[] = [];
      if (!isExternalMountedRef.current) {
        const existingKeys = new Set(
          updatedExisting.map((a) => buildPortableKey(a.name, a.sizeBytes))
        );

        for (const [pKey, rec] of byPortableKey.entries()) {
          if (starterKeys.has(pKey) || existingKeys.has(pKey)) continue;
          if (!rec.aiMetadata && !rec.thumbnailUrl) continue;

          const extracted = extractFileMetaFromFingerprint(rec.fingerprint);
          const fileName = rec.fileName || extracted?.fileName;
          const sizeBytes =
            typeof rec.sizeBytes === 'number' ? rec.sizeBytes : extracted?.sizeBytes ?? 0;
          if (!fileName) continue;

          const mediaType = isSupportedMediaFileName(fileName) || 'video';
          cloudPreviewAdditions.push({
            id: `synced-${pKey}`,
            fingerprint: rec.fingerprint,
            name: fileName,
            folderPath: 'Synced_Device_Cache',
            type: mediaType,
            mimeType: mediaType === 'video' ? 'video/mp4' : 'image/jpeg',
            sizeBytes,
            lastModified: rec.updatedAt || 0,
            objectUrl: null,
            thumbnailUrl: rec.thumbnailUrl || '',
            thumbnailStatus: rec.thumbnailUrl ? 'ready' : 'unsupported',
            duration: rec.duration || (mediaType === 'photo' ? 5.0 : 0),
            width: rec.width || 0,
            height: rec.height || 0,
            analysisStatus: rec.aiMetadata ? 'analyzed' : 'pending',
            aiMetadata: rec.aiMetadata,
            isStarterAsset: false,
          });
        }
      }

      if (newlyHydrated === 0 && cloudPreviewAdditions.length === 0) {
        return;
      }

      const merged =
        cloudPreviewAdditions.length > 0
          ? [...cloudPreviewAdditions, ...updatedExisting]
          : updatedExisting;

      setAssets(merged);
      setDriveInfo((prev) => ({
        ...prev,
        totalFilesScanned: merged.length,
        totalBytes: merged.reduce((acc, a) => acc + a.sizeBytes, 0),
        videoCount: merged.filter((a) => a.type === 'video').length,
        photoCount: merged.filter((a) => a.type === 'photo').length,
        cachedHydratedCount: prev.cachedHydratedCount + newlyHydrated + cloudPreviewAdditions.length,
      }));

      if (options?.switchToCloudFolder && cloudPreviewAdditions.length > 0 && !isExternalMountedRef.current) {
        setSelectedFolder('Synced_Device_Cache');
        setSelectedAssetId(cloudPreviewAdditions[0].id);
      }
    },
    []
  );

  // Helper to replicate newly saved local cache entries up to Firestore when signed in
  const syncRecordToCloudIfSignedIn = useCallback((record: CachedAssetRecord) => {
    const user = cloudUserRef.current;
    if (!user || !user.emailVerified) return;
    void upsertCloudCacheEntry(user.uid, {
      fingerprint: record.fingerprint,
      fileName: record.fileName,
      sizeBytes: record.sizeBytes,
      thumbnailUrl: record.thumbnailUrl,
      duration: record.duration,
      width: record.width,
      height: record.height,
      aiMetadata: record.aiMetadata,
    }).catch((err) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('"operationType"')) {
        setCloudFatalError(err instanceof Error ? err : new Error(msg));
      }
    });
  }, []);

  // Load initial IndexedDB cache count/records & listen to Firebase Auth state
  useEffect(() => {
    getAllCachedRecords()
      .then((records) => {
        setCachedTotalCount(records.length);
        if (records.length > 0) {
          applyCacheRecordsToMountedAssets(records);
        }
      })
      .catch(() => {});

    const unsubscribeAuth = subscribeAuthState((user) => {
      setCloudUser(user);
      if (!user) {
        setCloudCachedCount(0);
      }
    });
    const unsubscribeQuota = subscribeQuotaStatus((exhausted) => {
      setIsCloudQuotaReached(exhausted);
    });
    return () => {
      unsubscribeAuth();
      unsubscribeQuota();
      playbackUrlPool.revokeAll();
    };
  }, [applyCacheRecordsToMountedAssets]);

  // Subscribe to realtime cross-device Firestore cache on sign-in (without auto-burning write quota on every reload)
  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified) return;

    let active = true;
    const unsubscribeCloud = subscribeCloudCache(
      cloudUser.uid,
      async (cloudRecords) => {
        if (!active) return;
        setCloudCachedCount(cloudRecords.length);
        if (cloudRecords.length > 0) {
          await bulkSaveCachedRecords(cloudRecords);
          const countNow = await getCacheCount();
          if (active) {
            setCachedTotalCount(countNow);
            applyCacheRecordsToMountedAssets(cloudRecords, { switchToCloudFolder: true });
          }
        }
      },
      (fatalErr) => {
        if (active) setCloudFatalError(fatalErr);
      }
    );

    return () => {
      active = false;
      unsubscribeCloud();
    };
  }, [cloudUser, applyCacheRecordsToMountedAssets]);

  // Derived Asset Lookup Map & Instant Folder Tree
  const assetMap = useMemo(() => {
    const m = new Map<string, MediaAsset>();
    assets.forEach((a) => m.set(a.id, a));
    return m;
  }, [assets]);

  const folderSummaries = useMemo(() => buildFolderSummaries(assets), [assets]);

  const sourceAsset = useMemo(
    () => (selectedAssetId ? assetMap.get(selectedAssetId) || null : null),
    [selectedAssetId, assetMap]
  );

  const totalDuration = useMemo(
    () => Number(timelineClips.reduce((acc, c) => acc + c.duration, 0).toFixed(2)),
    [timelineClips]
  );

  const analyzedCount = useMemo(
    () => assets.filter((a) => a.analysisStatus === 'analyzed').length,
    [assets]
  );

  // Active Program Clip & Local Time
  const { activeClipIndex, activeClipLocalTime } = useMemo(() => {
    if (timelineClips.length === 0) {
      return { activeClipIndex: 0, activeClipLocalTime: 0 };
    }
    let cursor = 0;
    for (let i = 0; i < timelineClips.length; i++) {
      const end = cursor + timelineClips[i].duration;
      if (programTime < end || i === timelineClips.length - 1) {
        return {
          activeClipIndex: i,
          activeClipLocalTime: Math.max(0, Math.min(timelineClips[i].duration, programTime - cursor)),
        };
      }
      cursor = end;
    }
    return { activeClipIndex: 0, activeClipLocalTime: 0 };
  }, [timelineClips, programTime]);

  const activeProgramAssetId = timelineClips[activeClipIndex]?.assetId || null;
  const nextProgramAssetId = timelineClips[activeClipIndex + 1]?.assetId || null;

  // Pin active Source + Program + Next Program assets in the max-6 LRU playback pool
  useEffect(() => {
    playbackUrlPool.setPinned([
      selectedAssetId || '',
      activeProgramAssetId || '',
      nextProgramAssetId || '',
    ]);
  }, [selectedAssetId, activeProgramAssetId, nextProgramAssetId]);

  // Lazy LRU Source Monitor URL Resolution
  useEffect(() => {
    let cancelled = false;
    if (!sourceAsset) {
      setSourcePlaybackUrl(null);
      setIsLoadingSourceUrl(false);
      return;
    }
    if (sourceAsset.isStarterAsset && sourceAsset.objectUrl) {
      setSourcePlaybackUrl(sourceAsset.objectUrl);
      setIsLoadingSourceUrl(false);
      return;
    }
    setIsLoadingSourceUrl(true);
    playbackUrlPool
      .acquire(sourceAsset)
      .then((url) => {
        if (!cancelled) {
          setSourcePlaybackUrl(url);
          setIsLoadingSourceUrl(false);
        }
      })
      .catch(() => {
        if (!cancelled) setIsLoadingSourceUrl(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceAsset?.id]);

  // Lazy LRU Program Monitor URL Resolution + Next-Clip Pre-Warm (Synchronous Cache Hit for Zero-Delay Cuts)
  useEffect(() => {
    let cancelled = false;
    const activeAsset = activeProgramAssetId ? assetMap.get(activeProgramAssetId) || null : null;
    if (!activeAsset) {
      setProgramPlaybackUrl(null);
      return;
    }

    const cachedOrDirect =
      activeAsset.objectUrl || playbackUrlPool.getCached(activeAsset.id);
    if (cachedOrDirect) {
      setProgramPlaybackUrl(cachedOrDirect);
    } else {
      playbackUrlPool
        .acquire(activeAsset)
        .then((url) => {
          if (!cancelled) setProgramPlaybackUrl(url);
        })
        .catch(() => {});
    }

    // Pre-warm the next timeline shot in the LRU pool so playback cuts smoothly with zero black gap
    const nextAsset = nextProgramAssetId ? assetMap.get(nextProgramAssetId) || null : null;
    if (nextAsset && !nextAsset.isStarterAsset) {
      playbackUrlPool.acquire(nextAsset).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [activeProgramAssetId, nextProgramAssetId, assetMap]);

  // Real-time 60fps Program Monitor Playhead Clock
  useEffect(() => {
    if (!isPlaying || totalDuration <= 0) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setProgramTime((prev) => {
        const next = prev + dt;
        return next >= totalDuration ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration]);

  const handleNavigate = useCallback((section: WorkspaceTab) => {
    setActiveSection(section);
    const idMap: Record<WorkspaceTab, string> = {
      'media-pool': 'media-pool-section',
      'ai-director': 'ai-director-section',
      timeline: 'timeline-section',
      export: 'export-section',
    };
    document.getElementById(idMap[section])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // TIER 1: Single-Slot Lazy Thumbnail Decoder Worker (never blocks main thread or fights Tier 2 HD AI queue)
  const pumpThumbnailQueue = useCallback(async () => {
    if (thumbWorkerBusyRef.current) return;
    // Pause lazy UI thumbnail decoding while Tier 2 HD AI pipeline is actively decoding videos
    if (aiQueueControlRef.current.running && !aiQueueControlRef.current.paused) return;

    thumbWorkerBusyRef.current = true;
    try {
      while (thumbQueueIdsRef.current.length > 0) {
        if (aiQueueControlRef.current.running && !aiQueueControlRef.current.paused) {
          break;
        }
        const nextId = thumbQueueIdsRef.current.shift();
        if (!nextId) continue;

        const target = assetsRef.current.find((a) => a.id === nextId);
        if (!target || target.thumbnailUrl || target.thumbnailStatus !== 'idle') continue;

        setAssets((prev) =>
          prev.map((a) => (a.id === nextId ? { ...a, thumbnailStatus: 'loading' } : a))
        );

        try {
          const decoded = await extractLightweightThumbnail(target);
          const resolvedSize = decoded.sizeBytes || target.sizeBytes;
          setAssets((prev) =>
            prev.map((a) =>
              a.id === nextId
                ? {
                    ...a,
                    thumbnailUrl: decoded.thumbnailUrl,
                    thumbnailStatus: 'ready',
                    duration: a.duration > 0 ? a.duration : decoded.duration,
                    width: decoded.width || a.width,
                    height: decoded.height || a.height,
                    sizeBytes: resolvedSize,
                  }
                : a
            )
          );
          const thumbRecord: CachedAssetRecord = {
            fingerprint: target.fingerprint,
            portableKey: buildPortableKey(target.name, resolvedSize),
            fileName: target.name,
            sizeBytes: resolvedSize,
            thumbnailUrl: decoded.thumbnailUrl,
            duration: decoded.duration,
            width: decoded.width,
            height: decoded.height,
            aiMetadata: target.aiMetadata,
            updatedAt: Date.now(),
          };
          void saveCachedRecord(thumbRecord);
          void getCacheCount().then(setCachedTotalCount).catch(() => {});
        } catch {
          setAssets((prev) =>
            prev.map((a) => (a.id === nextId ? { ...a, thumbnailStatus: 'unsupported' } : a))
          );
        }

        // Yield briefly between files so scrolling & touch remain buttery 60fps
        await new Promise((r) => window.setTimeout(r, 30));
      }
    } finally {
      thumbWorkerBusyRef.current = false;
    }
  }, []);

  const handleRequestThumbnail = useCallback(
    (assetId: string) => {
      if (!thumbQueueIdsRef.current.includes(assetId)) {
        // Keep queue bounded to most recently scrolled-to cards
        if (thumbQueueIdsRef.current.length > 36) {
          thumbQueueIdsRef.current.shift();
        }
        thumbQueueIdsRef.current.push(assetId);
      }
      pumpThumbnailQueue();
    },
    [pumpThumbnailQueue]
  );

  // Hydrate newly mounted zero-copy assets with Instant Non-Blocking IndexedDB Tablet Cache
  const finalizeZeroCopyMount = useCallback(
    async (rawAssets: MediaAsset[], sourceLabel: string) => {
      if (rawAssets.length === 0) {
        showToast('No supported wedding videos (.mp4, .mov, .webm) or photos (.jpg, .png, .webp) found.');
        return;
      }

      // 1. Stop any running queue & revoke old Blob URLs cleanly
      aiQueueControlRef.current.stopped = true;
      aiQueueControlRef.current.activeAbort?.abort();
      thumbQueueIdsRef.current = [];
      playbackUrlPool.revokeAll();

      const initialBytes = rawAssets.reduce((acc, a) => acc + a.sizeBytes, 0);
      const videoCount = rawAssets.filter((a) => a.type === 'video').length;
      const photoCount = rawAssets.filter((a) => a.type === 'photo').length;

      // 2. Render the mounted drive immediately so the UI NEVER gets stuck waiting on IndexedDB!
      setAssets(rawAssets);
      setSelectedFolder('__ALL__');
      setSelectedAssetId(rawAssets[0]?.id || null);
      setDriveInfo({
        sourceLabel,
        isExternalMounted: true,
        totalFilesScanned: rawAssets.length,
        totalBytes: initialBytes,
        videoCount,
        photoCount,
        cachedHydratedCount: 0,
        lastScannedAt: new Date().toISOString(),
      });
      setIsScanningDrive(false);
      setScanProgress(null);
      handleNavigate('media-pool');

      // 3. Asynchronously overlay any matching local tablet cache entries in the background
      try {
        const cachedMap = await getCachedBatch(
          rawAssets.map((a) => ({
            fingerprint: a.fingerprint,
            name: a.name,
            sizeBytes: a.sizeBytes,
          }))
        );

        let hydratedCount = 0;
        if (cachedMap.size > 0) {
          const hydratedAssets = rawAssets.map((asset) => {
            const hit = cachedMap.get(asset.fingerprint);
            if (!hit) return asset;
            hydratedCount++;
            return {
              ...asset,
              sizeBytes: asset.sizeBytes > 0 ? asset.sizeBytes : hit.sizeBytes || 0,
              thumbnailUrl: hit.thumbnailUrl || '',
              thumbnailStatus: hit.thumbnailUrl ? ('ready' as const) : ('idle' as const),
              duration: hit.duration > 0 ? hit.duration : asset.duration,
              width: hit.width || asset.width,
              height: hit.height || asset.height,
              aiMetadata: hit.aiMetadata,
              analysisStatus: hit.aiMetadata ? ('analyzed' as const) : ('pending' as const),
            };
          });

          const totalBytes = hydratedAssets.reduce((acc, a) => acc + a.sizeBytes, 0);
          setAssets(hydratedAssets);
          setDriveInfo((prev) => ({
            ...prev,
            totalBytes: totalBytes > 0 ? totalBytes : prev.totalBytes,
            cachedHydratedCount: hydratedCount,
          }));
        }

        const cacheCountNow = await getCacheCount();
        setCachedTotalCount(cacheCountNow);

        showToast(
          `Mounted ${rawAssets.length} files from ${sourceLabel}${
            hydratedCount > 0 ? ` — ${hydratedCount} restored instantly from cache` : ''
          }.`
        );
      } catch {
        showToast(`Mounted ${rawAssets.length} files from ${sourceLabel}.`);
      }
    },
    [handleNavigate, showToast]
  );

  // Mount 100GB-150GB+ External Drive Folder (Zero-IO Instant Mount!)
  const handleMountFolder = useCallback(async () => {
    const win = window as Window & {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
    };

    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker({ mode: 'read' });
        setIsScanningDrive(true);
        setScanProgress(`Mounting "${dirHandle.name}" (instant zero-IO directory walk)...`);

        const scanned = await scanDirectoryHandlesZeroCopy(
          dirHandle,
          ({ scannedCount, currentFolder, partialAssets }) => {
            setScanProgress(`Indexed ${scannedCount} files · ${currentFolder}`);
            if (partialAssets && partialAssets.length > 0) {
              setAssets(partialAssets);
            }
          }
        );

        await finalizeZeroCopyMount(scanned, `External Drive · ${dirHandle.name}`);
        return;
      } catch (err) {
        setIsScanningDrive(false);
        setScanProgress(null);
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall through to webkitdirectory if blocked inside sandboxed iframe
      }
    }

    folderInputRef.current?.click();
  }, [finalizeZeroCopyMount]);

  const handleSelectFiles = useCallback(() => {
    filesInputRef.current?.click();
  }, []);

  const handleNativeFolderChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setIsScanningDrive(true);
    setScanProgress(`Mounting ${fileList.length} files from external drive...`);
    try {
      const { assets: scanned, rootFolderName } = await scanFileListZeroCopy(
        fileList,
        'External Drive Folder',
        ({ scannedCount, totalBytes, partialAssets }) => {
          setScanProgress(`Indexing ${scannedCount} media files (${formatBytes(totalBytes)})...`);
          if (partialAssets && partialAssets.length > 0) {
            setAssets(partialAssets);
          }
        }
      );
      await finalizeZeroCopyMount(scanned, `External Drive · ${rootFolderName}`);
    } finally {
      e.target.value = '';
      setIsScanningDrive(false);
      setScanProgress(null);
    }
  };

  const handleNativeFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setIsScanningDrive(true);
    setScanProgress(`Indexing ${fileList.length} selected files...`);
    try {
      const { assets: scanned } = await scanFileListZeroCopy(
        fileList,
        'Tablet File Manager',
        ({ scannedCount, totalBytes, partialAssets }) => {
          setScanProgress(`Indexing ${scannedCount} files (${formatBytes(totalBytes)})...`);
          if (partialAssets && partialAssets.length > 0) {
            setAssets(partialAssets);
          }
        }
      );
      await finalizeZeroCopyMount(scanned, 'Tablet File Manager Selection');
    } finally {
      e.target.value = '';
      setIsScanningDrive(false);
      setScanProgress(null);
    }
  };

  // Send extracted 2x2 HD cinema contact sheet (or photo) to Gemini server endpoint with 25s anti-stall timeout
  const callGeminiAnalysisApi = async (
    asset: MediaAsset,
    extracted: {
      frames: Array<{ timestampSec: number; mimeType: string; dataUrl: string }>;
      frameTimestamps?: number[];
      isContactSheet?: boolean;
      thumbnailUrl: string;
      duration: number;
      width: number;
      height: number;
    },
    externalSignal?: AbortSignal
  ): Promise<AIMetadata> => {
    const timeoutController = new AbortController();
    const timer = window.setTimeout(() => timeoutController.abort(), 25000);
    const onExternalAbort = () => timeoutController.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const resp = await fetch('/api/gemini/analyze-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: timeoutController.signal,
        body: JSON.stringify({
          fileName: asset.name,
          folderPath: asset.folderPath,
          mediaType: asset.type,
          durationSec: extracted.duration,
          isContactSheet: Boolean(extracted.isContactSheet),
          frameTimestamps: extracted.frameTimestamps || [],
          frames: extracted.frames.map((f) => ({
            timestampSec: f.timestampSec,
            mimeType: f.mimeType,
            data: f.dataUrl,
          })),
        }),
      });

      const data = await resp.json();
      if (!resp.ok || !data.analysis) {
        throw new Error(data.error || `Server returned status ${resp.status}`);
      }
      return data.analysis as AIMetadata;
    } catch (err) {
      if (timeoutController.signal.aborted && !externalSignal?.aborted) {
        throw new Error('Request timed out (25s) — skipped so the queue keeps moving.');
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  };

  // Single Clip 6-Frame HD Analysis
  const handleAnalyzeSingleAsset = useCallback(
    async (assetId: string) => {
      const target = assetsRef.current.find((a) => a.id === assetId);
      if (!target) return;

      setAssets((prev) =>
        prev.map((a) =>
          a.id === assetId ? { ...a, analysisStatus: 'analyzing', analysisError: undefined } : a
        )
      );

      try {
        const extracted = await extractHighDetailFramesForAI(target);
        const analysis = await callGeminiAnalysisApi(target, extracted);

        setAssets((prev) =>
          prev.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  thumbnailUrl: extracted.thumbnailUrl || a.thumbnailUrl,
                  thumbnailStatus: 'ready',
                  duration: extracted.duration,
                  width: extracted.width,
                  height: extracted.height,
                  analysisStatus: 'analyzed',
                  analysisError: undefined,
                  aiMetadata: analysis,
                }
              : a
          )
        );

        const analyzedRecord: CachedAssetRecord = {
          fingerprint: target.fingerprint,
          portableKey: buildPortableKey(target.name, target.sizeBytes),
          fileName: target.name,
          sizeBytes: target.sizeBytes,
          thumbnailUrl: extracted.thumbnailUrl || target.thumbnailUrl,
          duration: extracted.duration,
          width: extracted.width,
          height: extracted.height,
          aiMetadata: analysis,
          updatedAt: Date.now(),
        };
        await saveCachedRecord(analyzedRecord);
        syncRecordToCloudIfSignedIn(analyzedRecord);
        getCacheCount().then(setCachedTotalCount).catch(() => {});
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'High-detail AI analysis failed.';
        setAssets((prev) =>
          prev.map((a) =>
            a.id === assetId ? { ...a, analysisStatus: 'error', analysisError: msg } : a
          )
        );
        showToast(`Analysis error on ${target.name}: ${msg}`);
      }
    },
    [showToast]
  );

  // FAST 2-WORKER PIPELINED HD CONTACT-SHEET AI QUEUE:
  // Single-slot tablet hardware decoder feeds crisp 2x2 HD contact sheets into a 2-slot buffer
  // while 2 parallel Gemini Vision workers analyze clips concurrently and persist immediately to IndexedDB!
  const startPipelinedQueue = useCallback(
    async (targetAssets: MediaAsset[], scopeLabel: string) => {
      if (targetAssets.length === 0 || aiQueueControlRef.current.running) return;

      aiQueueControlRef.current = {
        running: true,
        paused: false,
        stopped: false,
        skipSignal: false,
        activeAbort: null,
      };

      const total = targetAssets.length;
      let completed = 0;
      let failed = 0;
      let skipped = 0;
      const startWallMs = performance.now();

      setQueueState({
        status: 'running',
        scopeLabel,
        total,
        completed: 0,
        failed: 0,
        skipped: 0,
        activeExtractName: targetAssets[0].name,
        activeGeminiName: null,
        avgSecondsPerClip: null,
      });

      const waitWhilePaused = async () => {
        while (aiQueueControlRef.current.paused && !aiQueueControlRef.current.stopped) {
          await new Promise((r) => window.setTimeout(r, 200));
        }
      };

      const updateAvgSpeed = () => {
        const done = completed + failed + skipped;
        if (done === 0) return null;
        return (performance.now() - startWallMs) / 1000 / done;
      };

      type ReadyWorkItem = {
        asset: MediaAsset;
        extracted: Awaited<ReturnType<typeof extractHighDetailFramesForAI>>;
      };

      const readyBuffer: ReadyWorkItem[] = [];
      let producerDone = false;
      const activeGeminiNames = new Set<string>();
      const activeControllers = new Set<AbortController>();

      const syncActiveGeminiLabel = () => {
        const names = Array.from(activeGeminiNames);
        setQueueState((prev) => ({
          ...prev,
          completed,
          failed,
          skipped,
          activeGeminiName: names.length > 0 ? names.join(' · ') : null,
          avgSecondsPerClip: updateAvgSpeed(),
        }));
      };

      // Stage A Producer: strictly 1 hardware video decoder at a time, bounded buffer = 3
      const runProducer = async () => {
        for (let i = 0; i < targetAssets.length; i++) {
          await waitWhilePaused();
          if (aiQueueControlRef.current.stopped) break;

          // Backpressure: wait if 3 contact sheets are already queued for Gemini so RAM stays flat
          while (readyBuffer.length >= 3 && !aiQueueControlRef.current.stopped) {
            await new Promise((r) => window.setTimeout(r, 80));
          }
          if (aiQueueControlRef.current.stopped) break;

          const asset = targetAssets[i];
          setQueueState((prev) => ({ ...prev, activeExtractName: asset.name }));
          setAssets((prev) =>
            prev.map((a) =>
              a.id === asset.id
                ? { ...a, analysisStatus: 'analyzing', analysisError: undefined }
                : a
            )
          );

          try {
            const extracted = await extractHighDetailFramesForAI(asset);
            if (aiQueueControlRef.current.stopped) {
              setAssets((prev) =>
                prev.map((a) =>
                  a.id === asset.id && a.analysisStatus === 'analyzing'
                    ? { ...a, analysisStatus: 'pending' }
                    : a
                )
              );
              break;
            }
            readyBuffer.push({ asset, extracted });
          } catch (err) {
            failed++;
            const msg = err instanceof Error ? err.message : 'Unable to decode clip frames.';
            setAssets((prev) =>
              prev.map((a) =>
                a.id === asset.id ? { ...a, analysisStatus: 'error', analysisError: msg } : a
              )
            );
            syncActiveGeminiLabel();
          }
        }
        producerDone = true;
        setQueueState((prev) => ({ ...prev, activeExtractName: null }));
      };

      // Stage B Consumer Worker: runs 2 concurrent Gemini Vision calls with immediate IndexedDB persistence
      const runConsumerWorker = async () => {
        while (true) {
          await waitWhilePaused();
          if (aiQueueControlRef.current.stopped) break;

          const item = readyBuffer.shift();
          if (!item) {
            if (producerDone) break;
            await new Promise((r) => window.setTimeout(r, 60));
            continue;
          }

          const { asset, extracted } = item;
          const controller = new AbortController();
          activeControllers.add(controller);
          aiQueueControlRef.current.activeAbort = controller;
          activeGeminiNames.add(asset.name);
          syncActiveGeminiLabel();

          try {
            const analysis = await callGeminiAnalysisApi(asset, extracted, controller.signal);

            completed++;
            setAssets((prev) =>
              prev.map((a) =>
                a.id === asset.id
                  ? {
                      ...a,
                      thumbnailUrl: extracted.thumbnailUrl || a.thumbnailUrl,
                      thumbnailStatus: 'ready',
                      duration: extracted.duration,
                      width: extracted.width,
                      height: extracted.height,
                      analysisStatus: 'analyzed',
                      analysisError: undefined,
                      aiMetadata: analysis,
                    }
                  : a
              )
            );

            // Persist IMMEDIATELY after each clip so unplugging or reloading never loses progress
            const queueRecord: CachedAssetRecord = {
              fingerprint: asset.fingerprint,
              portableKey: buildPortableKey(asset.name, asset.sizeBytes),
              fileName: asset.name,
              sizeBytes: asset.sizeBytes,
              thumbnailUrl: extracted.thumbnailUrl || asset.thumbnailUrl,
              duration: extracted.duration,
              width: extracted.width,
              height: extracted.height,
              aiMetadata: analysis,
              updatedAt: Date.now(),
            };
            await saveCachedRecord(queueRecord);
            syncRecordToCloudIfSignedIn(queueRecord);
          } catch (err) {
            if (aiQueueControlRef.current.skipSignal) {
              aiQueueControlRef.current.skipSignal = false;
              skipped++;
              setAssets((prev) =>
                prev.map((a) =>
                  a.id === asset.id ? { ...a, analysisStatus: 'pending' } : a
                )
              );
            } else if (aiQueueControlRef.current.stopped) {
              setAssets((prev) =>
                prev.map((a) =>
                  a.id === asset.id ? { ...a, analysisStatus: 'pending' } : a
                )
              );
              break;
            } else {
              failed++;
              const msg = err instanceof Error ? err.message : 'AI vision analysis error';
              setAssets((prev) =>
                prev.map((a) =>
                  a.id === asset.id
                    ? { ...a, analysisStatus: 'error', analysisError: msg }
                    : a
                )
              );
              // Gentle cool-down if server returned 429 rate limit
              if (msg.includes('rate limit') || msg.includes('429')) {
                await new Promise((r) => window.setTimeout(r, 2500));
              }
            }
          } finally {
            activeControllers.delete(controller);
            activeGeminiNames.delete(asset.name);
            syncActiveGeminiLabel();
          }
        }
      };

      try {
        await Promise.all([
          runProducer(),
          runConsumerWorker(),
          runConsumerWorker(),
        ]);
      } finally {
        activeControllers.forEach((c) => c.abort());
        // Reset any buffered items that didn't get processed when stopped
        for (const leftover of readyBuffer) {
          setAssets((prev) =>
            prev.map((a) =>
              a.id === leftover.asset.id && a.analysisStatus === 'analyzing'
                ? { ...a, analysisStatus: 'pending' }
                : a
            )
          );
        }

        const wasStopped = aiQueueControlRef.current.stopped;
        aiQueueControlRef.current.running = false;
        aiQueueControlRef.current.paused = false;
        aiQueueControlRef.current.stopped = false;
        aiQueueControlRef.current.activeAbort = null;
        setQueueState(INITIAL_QUEUE_STATE);

        getCacheCount().then(setCachedTotalCount).catch(() => {});
        pumpThumbnailQueue();

        showToast(
          wasStopped
            ? `AI Queue stopped — ${completed} clips saved to tablet cache (safe to unplug drive).`
            : `Fast HD Scan complete: ${completed} analyzed${
                skipped > 0 ? `, ${skipped} skipped` : ''
              }${failed > 0 ? `, ${failed} unsupported` : ''}. Saved to tablet cache for instant drive reconnect.`
        );
      }
    },
    [pumpThumbnailQueue, showToast]
  );

  const handlePauseQueue = useCallback(() => {
    aiQueueControlRef.current.paused = true;
    setQueueState((prev) => ({ ...prev, status: 'paused' }));
  }, []);

  const handleResumeQueue = useCallback(() => {
    aiQueueControlRef.current.paused = false;
    setQueueState((prev) => ({ ...prev, status: 'running' }));
  }, []);

  const handleSkipCurrentClip = useCallback(() => {
    aiQueueControlRef.current.skipSignal = true;
    aiQueueControlRef.current.activeAbort?.abort();
  }, []);

  const handleStopQueue = useCallback(() => {
    aiQueueControlRef.current.stopped = true;
    aiQueueControlRef.current.paused = false;
    aiQueueControlRef.current.activeAbort?.abort();
  }, []);

  const handleClearCache = useCallback(async () => {
    await clearMediaCache();
    setCachedTotalCount(0);
    const user = cloudUserRef.current;
    if (user && user.emailVerified) {
      try {
        await clearCloudCacheForUser(user.uid);
        setCloudCachedCount(0);
        showToast('Cleared local tablet & synced cloud cache.');
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('"operationType"')) {
          setCloudFatalError(err instanceof Error ? err : new Error(msg));
          return;
        }
      }
    }
    showToast('Cleared local tablet thumbnail & AI tag cache.');
  }, [showToast]);

  const handleGoogleSignIn = useCallback(async () => {
    setIsAuthBusy(true);
    try {
      const user = await signInWithGooglePopup();
      showToast(
        `Signed in as ${user.email || 'Google user'} — your analyzed clips will sync between tablet and laptop.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      showToast(msg);
    } finally {
      setIsAuthBusy(false);
    }
  }, [showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    setIsAuthBusy(true);
    try {
      await signOutUser();
      setCloudCachedCount(0);
      showToast('Signed out of Cross-Device Cloud Sync.');
    } finally {
      setIsAuthBusy(false);
    }
  }, [showToast]);

  const handleSyncCloudNow = useCallback(async () => {
    const user = cloudUserRef.current;
    if (!user || !user.emailVerified || isCloudSyncing) return;
    setIsCloudSyncing(true);
    try {
      const localRecords = await getAllCachedRecords();
      const pushed = await pushLocalRecordsToCloud(user.uid, localRecords);
      if (pushed === 0 && cloudCachedCount === 0) {
        showToast(
          '0 cloud entries found yet — sign in with this same Google ID on your tablet once so your tablet uploads its analyzed cache.'
        );
      } else {
        showToast(`Cloud sync complete — ${pushed} local cache entries synced for laptop & tablet.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
      if (msg.includes('"operationType"')) {
        setCloudFatalError(err instanceof Error ? err : new Error(msg));
      } else {
        showToast(msg);
      }
    } finally {
      setIsCloudSyncing(false);
    }
  }, [cloudCachedCount, isCloudSyncing, showToast]);

  const handleExportSidecarCache = useCallback(async () => {
    const records = await getAllCachedRecords();
    if (records.length === 0) {
      showToast('No cached clips yet to save.');
      return;
    }
    const json = exportCacheBundleJson(records);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lumina-cache.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Saved ${records.length} cached clips to lumina-cache.json — copy it onto your hard drive for offline use on any laptop.`);
  }, [showToast]);

  const handleImportSidecarCache = useCallback(() => {
    sidecarInputRef.current?.click();
  }, []);

  const handleSidecarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseCacheBundleJson(text);
      if (imported.length === 0) {
        showToast('No cached entries found in that file.');
        return;
      }
      await bulkSaveCachedRecords(imported);
      const countNow = await getCacheCount();
      setCachedTotalCount(countNow);
      applyCacheRecordsToMountedAssets(imported, { switchToCloudFolder: true });

      const user = cloudUserRef.current;
      if (user && user.emailVerified) {
        void pushLocalRecordsToCloud(user.uid, imported).catch((err) => {
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('"operationType"')) {
            setCloudFatalError(err instanceof Error ? err : new Error(msg));
          }
        });
      }

      showToast(`Loaded ${imported.length} cached clips from ${file.name}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to read cache file.');
    }
  };

  const handleResetStarterDailies = () => {
    handleStopQueue();
    setIsPlaying(false);
    setProgramTime(0);
    thumbQueueIdsRef.current = [];
    playbackUrlPool.revokeAll();
    setAssets(STARTER_WEDDING_ASSETS);
    setSelectedFolder('__ALL__');
    setSelectedAssetId(STARTER_WEDDING_ASSETS[2]?.id || null);
    setAssembledReel(STARTER_ASSEMBLED_REEL);
    setTimelineClips(STARTER_ASSEMBLED_REEL.clips);
    setSelectedClipId(STARTER_ASSEMBLED_REEL.clips[0]?.id || null);
    setDriveInfo({
      sourceLabel: 'Sample Dailies · SSD_WEDDING_01',
      isExternalMounted: false,
      totalFilesScanned: STARTER_WEDDING_ASSETS.length,
      totalBytes: STARTER_WEDDING_ASSETS.reduce((acc, a) => acc + a.sizeBytes, 0),
      videoCount: 0,
      photoCount: STARTER_WEDDING_ASSETS.length,
      cachedHydratedCount: 0,
      lastScannedAt: new Date().toISOString(),
    });
    showToast('Restored starter wedding dailies.');
  };

  // AI Wedding Cinematographer Prompt-to-Timeline Assembly
  const handleAssembleReel = useCallback(async () => {
    if (!directorPrompt.trim() || isAssembling || assets.length === 0) return;

    setIsAssembling(true);
    setAssembleError(null);
    setIsPlaying(false);

    try {
      // Prioritize analyzed assets from the active folder (or entire drive)
      const folderPool =
        selectedFolder === '__ALL__'
          ? assets
          : assets.filter((a) => a.folderPath === selectedFolder);
      const analyzedPool = folderPool.filter((a) => a.analysisStatus === 'analyzed');
      const fallbackAnalyzed =
        analyzedPool.length > 0
          ? analyzedPool
          : assets.filter((a) => a.analysisStatus === 'analyzed');

      if (fallbackAnalyzed.length === 0) {
        setIsAssembling(false);
        setAssembleError(
          'None of your mounted drive clips have been analyzed yet. Click "Analyze Next 15" in the External Drive Explorer below so the AI Cinematographer can see your wedding moments first.'
        );
        handleNavigate('media-pool');
        return;
      }

      const catalog = fallbackAnalyzed.slice(0, 60).map((a) => ({
        id: a.id,
        name: a.name,
        folderPath: a.folderPath,
        type: a.type,
        duration: a.duration > 0 ? a.duration : 5,
        momentCategory: a.aiMetadata?.momentCategory || 'Unclassified',
        momentLabel: a.aiMetadata?.momentLabel || a.name,
        emotionTone: a.aiMetadata?.emotionTone || 'Natural',
        emotionIntensity: a.aiMetadata?.emotionIntensity || 70,
        shotScale: a.aiMetadata?.shotScale || 'Medium',
        cameraMovement: a.aiMetadata?.cameraMovement || 'Smooth',
        lightingMood: a.aiMetadata?.lightingMood || 'Natural Light',
        recommendedIn: a.aiMetadata?.recommendedIn ?? 0,
        recommendedOut: a.aiMetadata?.recommendedOut ?? Math.min(a.duration || 5, 5),
        keyVisualCue: a.aiMetadata?.keyVisualCue || a.name,
        cinematographerNote: a.aiMetadata?.cinematographerNote || '',
      }));

      const resp = await fetch('/api/gemini/assemble-shots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: directorPrompt,
          pacing,
          targetDurationSec: targetDuration,
          aspectRatio,
          storyMoodFormat,
          soundtrackMood,
          assets: catalog,
        }),
      });

      const data = await resp.json();
      if (!resp.ok || !data.reel) {
        throw new Error(data.error || `Failed to assemble highlight reel (${resp.status})`);
      }

      const newReel = data.reel as AssembledReel;
      setAssembledReel(newReel);
      setTimelineClips(newReel.clips);
      setSelectedClipId(newReel.clips[0]?.id || null);
      if (
        newReel.soundtrackMood &&
        soundtrackMood !== 'custom-upload' &&
        soundtrackMood !== 'none'
      ) {
        setSoundtrackMood(newReel.soundtrackMood);
      }
      if (newReel.suggestedLut) {
        setLut(newReel.suggestedLut);
      }
      setProgramTime(0);
      setIsPlaying(true);
      showToast(
        `AI Director assembled "${newReel.reelTitle}" (${newReel.clips.length} storyboard beats with musical score & overlays).`
      );
    } catch (err) {
      setAssembleError(
        err instanceof Error ? err.message : 'Unable to assemble highlight sequence.'
      );
    } finally {
      setIsAssembling(false);
    }
  }, [
    directorPrompt,
    isAssembling,
    assets,
    selectedFolder,
    pacing,
    targetDuration,
    aspectRatio,
    storyMoodFormat,
    soundtrackMood,
    handleNavigate,
    showToast,
  ]);

  const handleUploadCustomAudio = useCallback(
    (file: File) => {
      if (customAudioUrl) {
        URL.revokeObjectURL(customAudioUrl);
      }
      const url = URL.createObjectURL(file);
      setCustomAudioUrl(url);
      setCustomAudioName(file.name);
      setSoundtrackMood('custom-upload');
      setIsScoreMuted(false);
      showToast(`Loaded custom Track A1 score "${file.name}" for live playback & WebM export.`);
    },
    [customAudioUrl, showToast]
  );

  const handleUploadCustomAmbient = useCallback(
    (file: File) => {
      if (customAmbientUrl) {
        URL.revokeObjectURL(customAmbientUrl);
      }
      const url = URL.createObjectURL(file);
      setCustomAmbientUrl(url);
      setCustomAmbientName(file.name);
      setAmbientVenueMood('custom-ambient');
      setIsAmbientMuted(false);
      showToast(`Loaded custom Track A2 venue ambience "${file.name}" layered underneath your score.`);
    },
    [customAmbientUrl, showToast]
  );

  const handleAutoBalanceAudioMix = useCallback(() => {
    setTimelineClips((prev) =>
      prev.map((clip) => {
        const asset = assetMap.get(clip.assetId);
        const cat = asset?.aiMetadata?.momentCategory || 'Unclassified';
        if (cat === 'Ceremony & Vows') {
          return {
            ...clip,
            audioIntensity: 0.5, // Duck A1 score so emotional vows & sanctuary ambience breathe
            ambientMood: 'cathedral-vows-room',
            ambientIntensity: 0.85,
            keepCameraNatAudio: true,
          };
        }
        if (cat === 'Ring Exchange') {
          return {
            ...clip,
            audioIntensity: 0.78,
            ambientMood: 'cathedral-vows-room',
            ambientIntensity: 0.5,
            keepCameraNatAudio: true,
          };
        }
        if (cat === 'Bridal Entry' || cat === 'First Kiss') {
          return {
            ...clip,
            audioIntensity: cat === 'First Kiss' ? 1.0 : 0.72,
            ambientMood: 'warm-crowd-applause',
            ambientIntensity: cat === 'First Kiss' ? 0.88 : 0.62,
            keepCameraNatAudio: true,
          };
        }
        if (cat === 'Reception & First Dance') {
          return {
            ...clip,
            audioIntensity: 0.8,
            ambientMood: 'champagne-sparkler-cheer',
            ambientIntensity: 0.76,
            keepCameraNatAudio: true,
          };
        }
        return {
          ...clip,
          audioIntensity: 0.55,
          ambientMood: 'garden-breeze-birds',
          ambientIntensity: 0.68,
          keepCameraNatAudio: true,
        };
      })
    );
    setIsScoreMuted(false);
    setIsAmbientMuted(false);
    showToast(
      'Auto-balanced Track A1 Score & Track A2 Venue Ambience: score ducked under vows and scene soundscapes paired per beat.'
    );
  }, [assetMap, showToast]);

  const handleUpdateClipDirection = useCallback(
    (clipId: string, patch: Partial<TimelineClip>) => {
      setTimelineClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      );
    },
    []
  );

  // Update decoded video metadata when played in Source Monitor
  const handleSourceMetadataDecoded = useCallback(
    (assetId: string, duration: number, width: number, height: number) => {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === assetId && (a.duration === 0 || a.width === 0)
            ? { ...a, duration, width, height }
            : a
        )
      );
    },
    []
  );

  // Source Trim Update
  const handleUpdateSourceTrim = (assetId: string, inSec: number, outSec: number) => {
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id !== assetId) return a;
        const baseMeta: AIMetadata = a.aiMetadata || {
          momentCategory: 'Unclassified',
          momentLabel: a.name,
          emotionTone: 'Natural',
          emotionIntensity: 70,
          shotScale: 'Medium',
          cameraMovement: 'Smooth',
          lightingMood: 'Ambient',
          recommendedIn: inSec,
          recommendedOut: outSec,
          keyVisualCue: a.name,
          cinematographerNote: 'Manually trimmed sub-clip.',
        };
        return {
          ...a,
          aiMetadata: {
            ...baseMeta,
            recommendedIn: Number(inSec.toFixed(1)),
            recommendedOut: Number(outSec.toFixed(1)),
          },
        };
      })
    );
  };

  // Add trimmed sub-clip to timeline
  const handleAddSubClipToTimeline = (asset: MediaAsset, inSec: number, outSec: number) => {
    const dur = Number(Math.max(1.5, outSec - inSec).toFixed(1));
    const newClip: TimelineClip = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      assetId: asset.id,
      inPoint: Number(inSec.toFixed(1)),
      outPoint: Number(outSec.toFixed(1)),
      duration: dur,
      transitionType: 'cross-dissolve',
      motionEffect: asset.type === 'photo' ? 'ken-burns-zoom-in' : 'none',
      captionOverlay: '',
      directorRationale:
        asset.aiMetadata?.cinematographerNote ||
        `Added trimmed sub-clip (${inSec.toFixed(1)}s–${outSec.toFixed(1)}s) from Source Monitor.`,
    };
    setTimelineClips((prev) => [...prev, newClip]);
    setSelectedClipId(newClip.id);
    showToast(`Added "${asset.aiMetadata?.momentLabel || asset.name}" to the timeline.`);
  };

  const handleQuickAddAsset = (asset: MediaAsset) => {
    const fallbackDur = asset.duration > 0 ? asset.duration : 5.0;
    const inPt = asset.aiMetadata?.recommendedIn ?? 0;
    const outPt = asset.aiMetadata?.recommendedOut ?? Math.min(fallbackDur, 4.5);
    handleAddSubClipToTimeline(asset, inPt, outPt);
  };

  // Timeline Clip Editing Handlers
  const handleStepClip = (direction: -1 | 1) => {
    if (timelineClips.length === 0) return;
    const nextIdx = Math.max(0, Math.min(timelineClips.length - 1, activeClipIndex + direction));
    let startSec = 0;
    for (let i = 0; i < nextIdx; i++) startSec += timelineClips[i].duration;
    setProgramTime(startSec);
    setSelectedClipId(timelineClips[nextIdx].id);
  };

  const handleMoveClip = (clipId: string, direction: -1 | 1) => {
    setTimelineClips((prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleAdjustDuration = (clipId: string, deltaSec: number) => {
    setTimelineClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const asset = assetMap.get(c.assetId);
        const maxDur =
          asset?.type === 'video' && asset.duration > 0
            ? Math.max(2, asset.duration - c.inPoint)
            : 12;
        const nextDur = Number(Math.max(1.5, Math.min(maxDur, c.duration + deltaSec)).toFixed(1));
        return {
          ...c,
          duration: nextDur,
          outPoint: Number((c.inPoint + nextDur).toFixed(1)),
        };
      })
    );
  };

  const handleCycleTransition = (clipId: string) => {
    setTimelineClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const idx = TRANSITION_ORDER.indexOf(c.transitionType);
        return {
          ...c,
          transitionType: TRANSITION_ORDER[(idx + 1) % TRANSITION_ORDER.length],
        };
      })
    );
  };

  const handleRemoveClip = (clipId: string) => {
    setTimelineClips((prev) => {
      const next = prev.filter((c) => c.id !== clipId);
      if (selectedClipId === clipId) {
        setSelectedClipId(next[0]?.id || null);
      }
      return next;
    });
    setProgramTime(0);
    setIsPlaying(false);
  };

  // Hybrid Text-to-Video (T2V) Shot Generator via POST /api/gemini/generate-shot
  const handleGenerateAiShot = useCallback(
    async (clipId: string) => {
      const targetClip = timelineClipsRef.current.find((c) => c.id === clipId);
      if (!targetClip || targetClip.generationStatus === 'generating') return;

      const promptText =
        targetClip.generationPrompt?.trim() ||
        targetClip.directorRationale?.trim() ||
        'Cinematic 4K luxury wedding B-roll shot, golden hour warm anamorphic bokeh, gentle slow motion';

      setTimelineClips((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? {
                ...c,
                sourceType: 'ai-generated',
                generationPrompt: promptText,
                generationStatus: 'generating',
                generationError: undefined,
              }
            : c
        )
      );

      try {
        const resp = await fetch('/api/gemini/generate-shot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptText,
            cameraMotion: targetClip.cameraMotion || 'Slow 85mm push-in',
            negativePrompt:
              targetClip.negativePrompt ||
              'blurry face, extra limbs, flickering, watermark, deformed hands',
            aspectRatio,
            durationSec: targetClip.duration || 5,
            providerMode: videoProviderMode,
          }),
        });

        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || `Video generation failed (${resp.status})`);
        }

        const shortSlug = promptText
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 28);

        let videoBlob: Blob;
        let mimeType: string;
        let fileExt: string;
        let resolvedThumbnailUrl = '';
        let resolvedWidth = aspectRatio === '9:16' ? 720 : 1280;
        let resolvedHeight = aspectRatio === '9:16' ? 1280 : aspectRatio === '2.39:1' ? 536 : 720;
        let resolvedDuration = Number(data.durationSec) || targetClip.duration || 4.5;
        let blueprintMeta: FreeCinemaShotBlueprint | null = null;

        if (data.mode === 'free-cinema-blueprint' && data.blueprint) {
          blueprintMeta = data.blueprint as FreeCinemaShotBlueprint;
          const synthesized = await renderFreeCinemaShotToWebM(
            blueprintMeta,
            aspectRatio,
            resolvedDuration
          );
          videoBlob = synthesized.blob;
          mimeType = synthesized.mimeType || 'video/webm';
          fileExt = 'webm';
          resolvedThumbnailUrl = synthesized.thumbnailUrl;
          resolvedWidth = synthesized.width;
          resolvedHeight = synthesized.height;
          resolvedDuration = synthesized.duration;
        } else if (data.videoBase64) {
          // External T2V provider adapter (e.g., Wan 2.2 / LTX Video) returning raw base64 video
          const byteChars = atob(data.videoBase64);
          const byteNumbers = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteNumbers[i] = byteChars.charCodeAt(i);
          }
          mimeType = data.mimeType || 'video/mp4';
          fileExt = mimeType.includes('webm') ? 'webm' : 'mp4';
          videoBlob = new Blob([byteNumbers], { type: mimeType });
        } else {
          throw new Error(data.error || 'Video generator returned neither a scene blueprint nor video data.');
        }

        const fileName = `ai_t2v_${shortSlug || 'shot'}_${Date.now().toString().slice(-4)}.${fileExt}`;
        const videoFile = new File([videoBlob], fileName, {
          type: mimeType,
          lastModified: Date.now(),
        });
        const objectUrl = URL.createObjectURL(videoBlob);
        const generatedAssetId = `ai-asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        const baseGeneratedAsset: MediaAsset = {
          id: generatedAssetId,
          fingerprint: `${fileName}::${videoBlob.size}::${Date.now()}`,
          name: fileName,
          folderPath: 'AI_Generated_BRoll',
          type: 'video',
          mimeType,
          sizeBytes: videoBlob.size,
          lastModified: Date.now(),
          fileRef: videoFile,
          objectUrl,
          thumbnailUrl: resolvedThumbnailUrl,
          thumbnailStatus: resolvedThumbnailUrl ? 'ready' : 'loading',
          duration: resolvedDuration,
          width: resolvedWidth,
          height: resolvedHeight,
          analysisStatus: 'analyzed',
          isStarterAsset: true,
          aiMetadata: {
            momentCategory: 'Venue & Establishing',
            momentLabel: blueprintMeta?.sceneTitle
              ? `AI B-Roll · ${blueprintMeta.sceneTitle}`
              : `AI T2V · ${promptText.slice(0, 42)}`,
            emotionTone: targetClip.moodTag || 'Cinematic',
            emotionIntensity: 92,
            shotScale: 'Wide',
            cameraMovement: targetClip.cameraMotion || 'Slow 85mm push-in',
            lightingMood: 'Golden Hour Anamorphic',
            recommendedIn: 0,
            recommendedOut: resolvedDuration,
            keyVisualCue: promptText,
            cinematographerNote:
              blueprintMeta?.cinematographerNote ||
              [
                `Generated via ${data.provider || 'Free AI Cinema Synth'}.`,
                data.sourceQuery ? `Matched query: "${data.sourceQuery}".` : '',
                data.credit ? `Credit: ${data.credit}.` : '',
              ]
                .filter(Boolean)
                .join(' '),
          },
        };

        // Decode a poster frame thumbnail if external video didn't provide one yet
        let finalGeneratedAsset = baseGeneratedAsset;
        if (!resolvedThumbnailUrl) {
          try {
            const decoded = await extractLightweightThumbnail(baseGeneratedAsset);
            finalGeneratedAsset = {
              ...baseGeneratedAsset,
              thumbnailUrl: decoded.thumbnailUrl,
              thumbnailStatus: 'ready',
              duration: decoded.duration > 0 ? decoded.duration : baseGeneratedAsset.duration,
              width: decoded.width || baseGeneratedAsset.width,
              height: decoded.height || baseGeneratedAsset.height,
            };
          } catch {
            finalGeneratedAsset = {
              ...baseGeneratedAsset,
              thumbnailStatus: 'ready',
            };
          }
        }

        const resolvedClipDur = Number(
          Math.max(1.5, Math.min(finalGeneratedAsset.duration || 5, targetClip.duration || 5)).toFixed(1)
        );

        setAssets((prev) => [finalGeneratedAsset, ...prev]);
        setDriveInfo((prev) => ({
          ...prev,
          totalFilesScanned: prev.totalFilesScanned + 1,
          totalBytes: prev.totalBytes + finalGeneratedAsset.sizeBytes,
          videoCount: prev.videoCount + 1,
        }));

        setTimelineClips((prev) =>
          prev.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  assetId: finalGeneratedAsset.id,
                  sourceType: 'ai-generated',
                  inPoint: 0,
                  outPoint: resolvedClipDur,
                  duration: resolvedClipDur,
                  generationStatus: 'ready',
                  generationError: undefined,
                }
              : c
          )
        );

        const providerSummary = data.provider || 'Free AI Cinema Synth';
        const fallbackSuffix = data.fallbackNote ? ` (${data.fallbackNote})` : '';
        showToast(
          `Added "${finalGeneratedAsset.name}" via ${providerSummary}${fallbackSuffix} to Timeline & Media Pool.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI video generation failed.';
        setTimelineClips((prev) =>
          prev.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  generationStatus: 'error',
                  generationError: msg,
                }
              : c
          )
        );
        showToast(`AI Video Generation Error: ${msg}`);
      }
    },
    [aspectRatio, showToast, videoProviderMode]
  );

  const handleGenerateAllAiShots = useCallback(async () => {
    if (isGeneratingAllAiShots) return;
    const currentAssetsMap = new Map<string, MediaAsset>();
    assetsRef.current.forEach((a) => currentAssetsMap.set(a.id, a));

    const pendingClips = timelineClipsRef.current.filter(
      (c) =>
        (c.sourceType === 'ai-generated' || c.assetId.startsWith('ai-gen-')) &&
        !currentAssetsMap.has(c.assetId)
    );
    if (pendingClips.length === 0) {
      showToast('All AI-generated shots on the timeline are already rendered.');
      return;
    }

    setIsGeneratingAllAiShots(true);
    try {
      for (const clip of pendingClips) {
        await handleGenerateAiShot(clip.id);
      }
    } finally {
      setIsGeneratingAllAiShots(false);
    }
  }, [handleGenerateAiShot, isGeneratingAllAiShots, showToast]);

  const handleAddAiPlaceholderShot = useCallback(() => {
    const nextIdx = timelineClipsRef.current.length + 1;
    const newClip: TimelineClip = {
      id: `ai-clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      assetId: `ai-gen-${nextIdx}`,
      sourceType: 'ai-generated',
      inPoint: 0,
      outPoint: 4.5,
      duration: 4.5,
      transitionType: 'light-leak-flash',
      speedRamp: 'fast-to-slow',
      motionEffect: 'none',
      chapterBeat: `Act ${Math.min(5, Math.ceil(nextIdx / 2))} · AI Cinema B-Roll`,
      moodTag: 'Ethereal',
      overlayKicker: '',
      captionOverlay: '',
      overlayStyle: 'none',
      overlayPosition: 'lower-third',
      playbackSpeed: 1.0,
      audioIntensity: 0.85,
      ambientMood: ambientVenueMood,
      ambientIntensity: 0.65,
      keepCameraNatAudio: true,
      generationPrompt:
        '4K anamorphic wedding B-roll: golden hour candlelit palace courtyard with floating rose petals and warm lens flare',
      cameraMotion: 'Slow 85mm gimbal push-in',
      negativePrompt: 'blurry face, extra limbs, flickering, watermark, text',
      generationStatus: 'idle',
      directorRationale:
        'Hybrid AI Text-to-Video B-Roll beat inserted to bridge the emotional narrative arc.',
    };

    const startTime = timelineClipsRef.current.reduce((acc, c) => acc + c.duration, 0);
    setTimelineClips((prev) => [...prev, newClip]);
    setSelectedClipId(newClip.id);
    setProgramTime(startTime);
    setIsPlaying(false);
    showToast('Added AI Text-to-Video placeholder shot to timeline — edit the prompt and click "Generate Video".');
  }, [ambientVenueMood, showToast]);

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 flex flex-col pb-20 md:pb-10">
      {/* Hidden native inputs for universal tablet external drive folder & multi-file access */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={handleNativeFolderChange}
        className="hidden"
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept="video/*,image/*"
        onChange={handleNativeFilesChange}
        className="hidden"
      />
      <input
        ref={sidecarInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleSidecarFileChange}
        className="hidden"
      />

      {/* Strict 3-Zone Top Bar */}
      <TopBar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onMountFolder={handleMountFolder}
      />

      {/* Quiet Toast Feedback Banner */}
      {statusNotice && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto z-50 md:max-w-md rounded-xl bg-zinc-900 border border-amber-500/40 px-4 py-3 text-xs text-zinc-100 shadow-2xl"
        >
          {statusNotice}
        </div>
      )}

      {/* Main Dark Cinema Studio Workspace */}
      <main className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8 pt-5 flex flex-col gap-5">
        {/* 1. Dual Cinema Monitors (Source Clip Inspector + Program Highlight Reel) */}
        <DualMonitorWorkspace
          sourceAsset={sourceAsset}
          sourcePlaybackUrl={sourcePlaybackUrl}
          isLoadingSourceUrl={isLoadingSourceUrl}
          onSourceMetadataDecoded={handleSourceMetadataDecoded}
          onUpdateSourceTrim={handleUpdateSourceTrim}
          onAddSubClipToTimeline={handleAddSubClipToTimeline}
          onAnalyzeSingleAsset={handleAnalyzeSingleAsset}
          timelineClips={timelineClips}
          assetMap={assetMap}
          programPlaybackUrl={programPlaybackUrl}
          programTime={programTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSeekProgram={(sec) => setProgramTime(sec)}
          onStepClip={handleStepClip}
          activeClipIndex={activeClipIndex}
          activeClipLocalTime={activeClipLocalTime}
          aspectRatio={aspectRatio}
          onChangeAspectRatio={setAspectRatio}
          lut={lut}
          onChangeLut={setLut}
          showCaptions={showCaptions}
          onToggleCaptions={() => setShowCaptions((v) => !v)}
          soundtrackMood={soundtrackMood}
          soundtrackVolume={soundtrackVolume}
          isScoreMuted={isScoreMuted}
          customAudioUrl={customAudioUrl}
          customAudioName={customAudioName}
          ambientVenueMood={ambientVenueMood}
          ambientVolume={ambientVolume}
          isAmbientMuted={isAmbientMuted}
          customAmbientUrl={customAmbientUrl}
          customAmbientName={customAmbientName}
          onGenerateAiShot={handleGenerateAiShot}
        />

        {/* 2. AI Wedding Cinematographer & Storyboard Director Studio */}
        <AIDirectorBar
          prompt={directorPrompt}
          onChangePrompt={setDirectorPrompt}
          pacing={pacing}
          onChangePacing={setPacing}
          targetDuration={targetDuration}
          onChangeTargetDuration={setTargetDuration}
          storyMoodFormat={storyMoodFormat}
          onChangeStoryMoodFormat={setStoryMoodFormat}
          soundtrackMood={soundtrackMood}
          onChangeSoundtrackMood={setSoundtrackMood}
          soundtrackVolume={soundtrackVolume}
          onChangeSoundtrackVolume={setSoundtrackVolume}
          customAudioName={customAudioName}
          onUploadCustomAudio={handleUploadCustomAudio}
          onAssembleReel={handleAssembleReel}
          isAssembling={isAssembling}
          assembleError={assembleError}
          analyzedCount={analyzedCount}
          totalAssetsCount={assets.length}
          assembledReel={assembledReel}
        />

        {/* 3. Touch-First Storyboard & Multi-Track Audio Timeline (A1 Score + A2 Venue) */}
        <TouchTimeline
          clips={timelineClips}
          assetMap={assetMap}
          programTime={programTime}
          totalDuration={totalDuration}
          activeClipIndex={activeClipIndex}
          selectedClipId={selectedClipId}
          onSelectClip={(clipId, startSec) => {
            setSelectedClipId(clipId);
            setProgramTime(startSec);
            const clip = timelineClips.find((c) => c.id === clipId);
            if (clip && assetMap.has(clip.assetId)) {
              setSelectedAssetId(clip.assetId);
            }
          }}
          onSeekProgram={(sec) => setProgramTime(sec)}
          onMoveClip={handleMoveClip}
          onAdjustDuration={handleAdjustDuration}
          onCycleTransition={handleCycleTransition}
          onRemoveClip={handleRemoveClip}
          onUpdateClipDirection={handleUpdateClipDirection}
          onGenerateAiShot={handleGenerateAiShot}
          onGenerateAllAiShots={handleGenerateAllAiShots}
          onAddAiPlaceholderShot={handleAddAiPlaceholderShot}
          isGeneratingAllAiShots={isGeneratingAllAiShots}
          videoProviderMode={videoProviderMode}
          onChangeVideoProviderMode={setVideoProviderMode}
          videoProviders={videoProviders}
          soundtrackMood={soundtrackMood}
          onChangeSoundtrackMood={setSoundtrackMood}
          soundtrackVolume={soundtrackVolume}
          onChangeSoundtrackVolume={setSoundtrackVolume}
          isScoreMuted={isScoreMuted}
          onToggleScoreMute={() => setIsScoreMuted((m) => !m)}
          customAudioName={customAudioName}
          onUploadCustomAudio={handleUploadCustomAudio}
          ambientVenueMood={ambientVenueMood}
          onChangeAmbientVenueMood={setAmbientVenueMood}
          ambientVolume={ambientVolume}
          onChangeAmbientVolume={setAmbientVolume}
          isAmbientMuted={isAmbientMuted}
          onToggleAmbientMute={() => setIsAmbientMuted((m) => !m)}
          customAmbientName={customAmbientName}
          onUploadCustomAmbient={handleUploadCustomAmbient}
          onAutoBalanceAudioMix={handleAutoBalanceAudioMix}
        />

        {/* 4. Instant 150GB+ External Drive Folder Explorer & Pipelined HD AI Queue */}
        <MediaPoolPanel
          assets={assets}
          folders={folderSummaries}
          selectedFolder={selectedFolder}
          onSelectFolder={setSelectedFolder}
          selectedAssetId={selectedAssetId}
          driveInfo={driveInfo}
          isScanningDrive={isScanningDrive}
          scanProgress={scanProgress}
          queueState={queueState}
          cachedTotalCount={cachedTotalCount}
          onSelectAsset={(id) => setSelectedAssetId(id)}
          onQuickAddAsset={handleQuickAddAsset}
          onRequestThumbnail={handleRequestThumbnail}
          onMountFolder={handleMountFolder}
          onSelectFiles={handleSelectFiles}
          onStartQueue={startPipelinedQueue}
          onPauseQueue={handlePauseQueue}
          onResumeQueue={handleResumeQueue}
          onSkipCurrentClip={handleSkipCurrentClip}
          onStopQueue={handleStopQueue}
          onAnalyzeSingleAsset={handleAnalyzeSingleAsset}
          onClearCache={handleClearCache}
          onResetStarterDailies={handleResetStarterDailies}
          cloudUserEmail={cloudUser?.email || null}
          isAuthBusy={isAuthBusy}
          isCloudSyncing={isCloudSyncing}
          cloudCachedCount={cloudCachedCount}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onSyncCloudNow={handleSyncCloudNow}
          onExportSidecarCache={handleExportSidecarCache}
          onImportSidecarCache={handleImportSidecarCache}
          isCloudQuotaReached={isCloudQuotaReached}
        />

        {/* 5. Export & Delivery Suite (WebM Video Render with Dual-Bus A1 + A2 Audio, FCPXML, EDL, Shot Sheet) */}
        <ExportDeliveryPanel
          assembledReel={assembledReel}
          clips={timelineClips}
          assetMap={assetMap}
          aspectRatio={aspectRatio}
          lut={lut}
          soundtrackMood={soundtrackMood}
          soundtrackVolume={isScoreMuted ? 0 : soundtrackVolume}
          customAudioUrl={customAudioUrl}
          customAudioName={customAudioName}
          ambientVenueMood={ambientVenueMood}
          ambientVolume={isAmbientMuted ? 0 : ambientVolume}
          customAmbientUrl={customAmbientUrl}
          customAmbientName={customAmbientName}
        />
      </main>

      {/* Tablet/Mobile Thumb-Zone Bottom Bar */}
      <MobileBottomNav activeSection={activeSection} onNavigate={handleNavigate} />
    </div>
  );
}

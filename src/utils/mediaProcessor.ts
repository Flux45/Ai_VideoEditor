import {
  AmbientVenueMood,
  AspectRatio,
  FolderSummary,
  FrameSample,
  LutPreset,
  MediaAsset,
  SoundtrackMood,
  SpeedRamp,
  TimelineClip,
  TransitionType,
} from '../types/cinema';
import { buildAssetFingerprint } from './cacheDb';
import { createRenderScoreAudioTrack } from './cinematicAudio';

const VIDEO_EXTS = ['.mp4', '.mov', '.webm', '.m4v', '.mkv'];
const PHOTO_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

export function isSupportedMediaFileName(name: string, mimeType = ''): 'video' | 'photo' | null {
  const mime = mimeType.toLowerCase();
  const lower = name.toLowerCase();
  if (lower.startsWith('._') || lower.startsWith('.')) return null; // ignore macOS/hidden resource forks
  if (mime.startsWith('video/') || VIDEO_EXTS.some((ext) => lower.endsWith(ext))) {
    return 'video';
  }
  if (mime.startsWith('image/') || PHOTO_EXTS.some((ext) => lower.endsWith(ext))) {
    return 'photo';
  }
  return null;
}

export function formatSMPTE(seconds: number, fps = 24): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalFrames = Math.floor(safe * fps);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(safe);
  const secs = totalSeconds % 60;
  const mins = Math.floor(totalSeconds / 60) % 60;
  const hrs = Math.floor(totalSeconds / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export function formatShortDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  if (safe === 0) return '—';
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  return `${secs}.${tenths}s`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getLutCssFilter(lut: LutPreset): string {
  switch (lut) {
    case 'kodak-2383':
      return 'contrast(1.09) saturate(1.14) sepia(0.14) brightness(0.98)';
    case 'airy-editorial':
      return 'brightness(1.07) contrast(0.95) saturate(0.94) sepia(0.05)';
    case 'moody-anamorphic':
      return 'contrast(1.16) saturate(0.88) brightness(0.92) hue-rotate(-5deg)';
    default:
      return 'none';
  }
}

export function getLutLabel(lut: LutPreset): string {
  switch (lut) {
    case 'kodak-2383':
      return 'Warm Kodak 2383';
    case 'airy-editorial':
      return 'Airy Editorial';
    case 'moody-anamorphic':
      return 'Moody Anamorphic';
    default:
      return 'Natural Rec.709';
  }
}

export const TRANSITION_LABELS: Record<TransitionType, string> = {
  'cross-dissolve': 'Cross-Dissolve',
  'hard-cut': 'Hard Cut',
  'dip-to-black': 'Dip to Black',
  'light-leak-flash': 'Light-Leak Flash',
  'whip-pan': 'Whip-Pan',
  'white-haze-fade': 'White Haze Fade',
  'blur-wipe': 'Blur Wipe',
};

export const TRANSITION_OPTIONS: Array<{ id: TransitionType; label: string }> = [
  { id: 'light-leak-flash', label: 'Light-Leak Flash' },
  { id: 'whip-pan', label: 'Whip-Pan' },
  { id: 'white-haze-fade', label: 'White Haze Fade' },
  { id: 'blur-wipe', label: 'Blur Wipe' },
  { id: 'cross-dissolve', label: 'Cross-Dissolve' },
  { id: 'hard-cut', label: 'Hard Cut' },
  { id: 'dip-to-black', label: 'Dip to Black' },
];

export const SPEED_RAMP_LABELS: Record<SpeedRamp, string> = {
  none: 'Normal Speed',
  'fast-to-slow': 'Fast → Slow (2×→0.5×)',
  'slow-to-fast': 'Slow → Fast (0.6×→2×)',
  'slow-mo-50': 'Slow-Mo 50% (0.5×)',
  'beat-ramp': 'Beat Pulse (1.8×→1×)',
};

export const SPEED_RAMP_OPTIONS: Array<{ id: SpeedRamp; label: string; shortLabel: string }> = [
  { id: 'none', label: 'Constant (No Ramp)', shortLabel: 'No Ramp' },
  { id: 'fast-to-slow', label: 'Fast-to-Slow (2.0× → 0.5×)', shortLabel: '2.0×→0.5×' },
  { id: 'slow-to-fast', label: 'Slow-to-Fast (0.6× → 2.0×)', shortLabel: '0.6×→2.0×' },
  { id: 'slow-mo-50', label: 'Dreamy Slow-Mo (0.5×)', shortLabel: '0.5× Slow' },
  { id: 'beat-ramp', label: 'Beat Pulse (1.8× → 1.0×)', shortLabel: '1.8× Pulse' },
];

/**
 * Dynamically modulates HTML5 video playbackRate (0.5x to 2.0x) across normalized clip progress (0.0 to 1.0).
 */
export function computeSpeedRampRate(
  speedRamp: SpeedRamp | undefined,
  baseSpeed = 1.0,
  clipProgress = 0
): number {
  const p = Math.max(0, Math.min(1, clipProgress));
  switch (speedRamp) {
    case 'fast-to-slow': {
      // 2.0x for first 30%, then smooth cosine ease down to 0.5x
      if (p <= 0.3) return 2.0;
      const t = (p - 0.3) / 0.7;
      const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);
      return Number((2.0 - 1.5 * ease).toFixed(2));
    }
    case 'slow-to-fast': {
      // 0.6x for first 70%, then ramp up to 2.0x in final 30%
      if (p <= 0.7) return 0.6;
      const t = (p - 0.7) / 0.3;
      const ease = t * t;
      return Number((0.6 + 1.4 * ease).toFixed(2));
    }
    case 'slow-mo-50':
      return 0.5;
    case 'beat-ramp': {
      // Brief 1.8x pulse at start (first 25%), then 1.0x
      if (p <= 0.25) {
        const t = p / 0.25;
        return Number((1.8 - 0.8 * (t * t)).toFixed(2));
      }
      return 1.0;
    }
    case 'none':
    default:
      return baseSpeed || 1.0;
  }
}

/**
 * Computes the integrated source video offset (in seconds from clip.inPoint) for any localTimeSec
 * under the active speedRamp curve so scrubbing/seeking never jumps.
 */
export function computeSpeedRampSourceOffset(
  speedRamp: SpeedRamp | undefined,
  baseSpeed = 1.0,
  localTimeSec = 0,
  clipDurationSec = 4
): number {
  const dur = Math.max(0.2, clipDurationSec);
  const clampedLocal = Math.max(0, Math.min(dur, localTimeSec));
  if (!speedRamp || speedRamp === 'none') {
    return clampedLocal * (baseSpeed || 1.0);
  }
  if (speedRamp === 'slow-mo-50') {
    return clampedLocal * 0.5;
  }
  // Numerical 16-step trapezoidal integration for smooth non-linear speed curves
  const steps = 16;
  const dt = clampedLocal / steps;
  let total = 0;
  for (let i = 0; i < steps; i++) {
    const tMid = (i + 0.5) * dt;
    total += computeSpeedRampRate(speedRamp, baseSpeed, tMid / dur) * dt;
  }
  return total;
}

/**
 * Resolves a File from an asset's fileRef or FileSystemFileHandle lazily (zero upfront disk reads).
 */
export async function resolveAssetFile(asset: MediaAsset): Promise<File | null> {
  if (asset.fileRef) return asset.fileRef;
  if (asset.fileHandle) {
    try {
      return await asset.fileHandle.getFile();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Strict LRU Playback URL Manager:
 * Keeps at most 6 live `blob:` URLs open simultaneously so a 150GB+ SSD never exhausts tablet RAM.
 */
class PlaybackUrlManager {
  private readonly maxEntries = 6;
  private cache = new Map<string, string>();
  private pinnedIds = new Set<string>();

  setPinned(ids: string[]) {
    this.pinnedIds = new Set(ids.filter(Boolean));
  }

  getCached(assetId: string): string | null {
    const existing = this.cache.get(assetId);
    if (!existing) return null;
    // Bump LRU recency
    this.cache.delete(assetId);
    this.cache.set(assetId, existing);
    return existing;
  }

  async acquire(asset: MediaAsset): Promise<string | null> {
    if (asset.isStarterAsset && asset.objectUrl) {
      return asset.objectUrl;
    }
    const cached = this.getCached(asset.id);
    if (cached) return cached;

    const file = await resolveAssetFile(asset);
    if (!file) return asset.objectUrl;

    const url = URL.createObjectURL(file);
    this.cache.set(asset.id, url);
    this.evictIfNeeded();
    return url;
  }

  private evictIfNeeded() {
    if (this.cache.size <= this.maxEntries) return;
    for (const [id, url] of this.cache.entries()) {
      if (this.cache.size <= this.maxEntries) break;
      if (this.pinnedIds.has(id)) continue;
      URL.revokeObjectURL(url);
      this.cache.delete(id);
    }
  }

  revokeAll() {
    for (const url of this.cache.values()) {
      URL.revokeObjectURL(url);
    }
    this.cache.clear();
  }
}

export const playbackUrlPool = new PlaybackUrlManager();

/**
 * Yields back to the browser paint loop so UI stays 60fps during massive 150GB folder indexing.
 */
function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/**
 * ZERO-IO Directory Handle Scanner:
 * Walks 100GB-500GB+ external USB-C / OTG hard disks by reading ONLY directory entry names
 * without calling `fileHandle.getFile()` upfront on hundreds of 4K files (which otherwise stalls USB bridges).
 * Streams discovered files to the UI every 24 entries so folders appear immediately.
 */
export async function scanDirectoryHandlesZeroCopy(
  rootHandle: FileSystemDirectoryHandle,
  onProgress: (info: {
    scannedCount: number;
    totalBytes: number;
    currentFolder: string;
    partialAssets?: MediaAsset[];
  }) => void
): Promise<MediaAsset[]> {
  const assets: MediaAsset[] = [];
  let totalBytes = 0;
  let stepCounter = 0;
  let lastYieldTs = performance.now();

  async function walk(dirHandle: FileSystemDirectoryHandle, currentPath: string) {
    for await (const [, handle] of dirHandle.entries()) {
      stepCounter++;
      const now = performance.now();
      if (stepCounter % 18 === 0 || now - lastYieldTs > 35) {
        lastYieldTs = now;
        onProgress({
          scannedCount: assets.length,
          totalBytes,
          currentFolder: currentPath,
          partialAssets: assets.length <= 240 ? [...assets] : undefined,
        });
        await yieldToMainThread();
      }

      if (handle.kind === 'directory') {
        const dirName = handle.name;
        if (
          dirName.startsWith('.') ||
          dirName === '$RECYCLE.BIN' ||
          dirName === 'System Volume Information' ||
          dirName === 'FOUND.000'
        ) {
          continue;
        }
        await walk(handle as FileSystemDirectoryHandle, `${currentPath}/${dirName}`);
      } else if (handle.kind === 'file') {
        const mediaType = isSupportedMediaFileName(handle.name);
        if (!mediaType) continue;

        const fileHandle = handle as FileSystemFileHandle;
        // Zero-IO instant fingerprint using relative path + filename (no slow USB stat call needed upfront!)
        const fingerprint = buildAssetFingerprint(currentPath, handle.name, 0, 0);

        assets.push({
          id: `ext-${assets.length}-${Math.random().toString(36).slice(2, 7)}`,
          fingerprint,
          name: handle.name,
          folderPath: currentPath,
          type: mediaType,
          mimeType: mediaType === 'video' ? 'video/mp4' : 'image/jpeg',
          sizeBytes: 0,
          lastModified: 0,
          objectUrl: null,
          thumbnailUrl: '',
          thumbnailStatus: 'idle',
          duration: mediaType === 'photo' ? 5.0 : 0,
          width: 0,
          height: 0,
          analysisStatus: 'pending',
          fileHandle,
        });
      }
    }
  }

  await walk(rootHandle, rootHandle.name);
  onProgress({ scannedCount: assets.length, totalBytes, currentFolder: rootHandle.name });
  return assets;
}

/**
 * ZERO-COPY Native FileList Scanner (for <input webkitdirectory> & multi-file picker fallback):
 * Streams batches without blocking the main thread via Array.from(fileList) on large external drives.
 */
export async function scanFileListZeroCopy(
  fileList: FileList,
  defaultFolderLabel: string,
  onProgress: (info: {
    scannedCount: number;
    totalBytes: number;
    currentFolder: string;
    partialAssets?: MediaAsset[];
  }) => void
): Promise<{ assets: MediaAsset[]; rootFolderName: string }> {
  const totalLen = fileList.length;
  const firstFile = totalLen > 0 ? fileList.item(0) : null;
  const firstRel = (firstFile as (File & { webkitRelativePath?: string }) | null)?.webkitRelativePath || '';
  const rootFolderName = firstRel ? firstRel.split('/')[0] : defaultFolderLabel;

  const assets: MediaAsset[] = [];
  let totalBytes = 0;
  let lastYieldTs = performance.now();

  for (let i = 0; i < totalLen; i++) {
    const now = performance.now();
    if (i > 0 && (i % 25 === 0 || now - lastYieldTs > 35)) {
      lastYieldTs = now;
      onProgress({
        scannedCount: assets.length,
        totalBytes,
        currentFolder: rootFolderName,
        partialAssets: assets.length <= 240 ? [...assets] : undefined,
      });
      await yieldToMainThread();
    }

    const file = fileList.item(i);
    if (!file) continue;
    const mediaType = isSupportedMediaFileName(file.name, file.type);
    if (!mediaType) continue;

    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    let folderPath = defaultFolderLabel;
    if (rel) {
      const parts = rel.split('/');
      parts.pop();
      folderPath = parts.join('/') || rootFolderName;
    }

    totalBytes += file.size;
    const fingerprint = buildAssetFingerprint(folderPath, file.name, file.size, file.lastModified);

    assets.push({
      id: `loc-${i}-${Math.random().toString(36).slice(2, 7)}`,
      fingerprint,
      name: file.name,
      folderPath,
      type: mediaType,
      mimeType: file.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
      sizeBytes: file.size,
      lastModified: file.lastModified,
      objectUrl: null,
      thumbnailUrl: '',
      thumbnailStatus: 'idle',
      duration: mediaType === 'photo' ? 5.0 : 0,
      width: 0,
      height: 0,
      analysisStatus: 'pending',
      fileRef: file,
    });
  }

  onProgress({ scannedCount: assets.length, totalBytes, currentFolder: rootFolderName });
  return { assets, rootFolderName };
}

/**
 * Computes the interactive External Drive Folder Tree with file counts and GB totals per folder.
 */
export function buildFolderSummaries(assets: MediaAsset[]): FolderSummary[] {
  const map = new Map<string, FolderSummary>();
  for (const a of assets) {
    const existing = map.get(a.folderPath);
    if (existing) {
      existing.fileCount++;
      if (a.type === 'video') existing.videoCount++;
      else existing.photoCount++;
      if (a.analysisStatus === 'analyzed') existing.analyzedCount++;
      existing.totalBytes += a.sizeBytes;
    } else {
      const segments = a.folderPath.split('/').filter(Boolean);
      const displayName = segments.length > 1 ? segments.slice(-2).join(' / ') : a.folderPath;
      map.set(a.folderPath, {
        folderPath: a.folderPath,
        displayName,
        fileCount: 1,
        videoCount: a.type === 'video' ? 1 : 0,
        photoCount: a.type === 'photo' ? 1 : 0,
        analyzedCount: a.analysisStatus === 'analyzed' ? 1 : 0,
        totalBytes: a.sizeBytes,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalBytes - a.totalBytes);
}

/**
 * Downsamples an image File or URL to a JPEG data URL with strict memory cleanup.
 */
async function decodeImageToJpeg(
  source: File | string,
  maxWidth: number,
  quality: number
): Promise<{ dataUrl: string; width: number; height: number }> {
  // Fast path: hardware-accelerated createImageBitmap for local Files
  if (source instanceof File && typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(source);
      const origW = bitmap.width || 1920;
      const origH = bitmap.height || 1080;
      const scale = Math.min(1, maxWidth / origW);
      const cw = Math.max(1, Math.round(origW * scale));
      const ch = Math.max(1, Math.round(origH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(bitmap, 0, 0, cw, ch);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      return { dataUrl, width: origW, height: origH };
    } finally {
      bitmap?.close();
    }
  }

  // Fallback path for URLs (starter assets) or browsers without createImageBitmap
  const tempUrl = source instanceof File ? URL.createObjectURL(source) : source;
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const origW = img.naturalWidth || 1920;
        const origH = img.naturalHeight || 1080;
        const scale = Math.min(1, maxWidth / origW);
        const cw = Math.max(1, Math.round(origW * scale));
        const ch = Math.max(1, Math.round(origH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', quality),
          width: origW,
          height: origH,
        });
      };
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = tempUrl;
    });
  } finally {
    if (source instanceof File) {
      URL.revokeObjectURL(tempUrl);
    }
  }
}

/**
 * TIER 1 — Ultra-Lightweight UI Thumbnail Decoder (~320px JPEG):
 * Used lazily ONLY for cards scrolled into view. Uses preload="metadata", single quick seek,
 * 6-second hardware watchdog timeout, and immediate Blob URL + decoder teardown.
 */
export async function extractLightweightThumbnail(
  asset: MediaAsset
): Promise<{
  thumbnailUrl: string;
  duration: number;
  width: number;
  height: number;
  sizeBytes?: number;
}> {
  if (asset.isStarterAsset && asset.objectUrl) {
    return {
      thumbnailUrl: asset.thumbnailUrl || asset.objectUrl,
      duration: asset.duration || 5.0,
      width: asset.width || 1920,
      height: asset.height || 1080,
      sizeBytes: asset.sizeBytes,
    };
  }

  const file = await resolveAssetFile(asset);
  if (!file) {
    throw new Error('File handle unavailable. Please re-mount the external drive.');
  }

  if (asset.type === 'photo') {
    const decoded = await decodeImageToJpeg(file, 320, 0.72);
    return {
      thumbnailUrl: decoded.dataUrl,
      duration: 5.0,
      width: decoded.width,
      height: decoded.height,
      sizeBytes: file.size,
    };
  }

  // Video Tier 1 fast single-frame thumbnail
  const tempUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    return await new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        fn();
      };

      const timer = window.setTimeout(() => {
        done(() => reject(new Error('Thumbnail decode timed out (large codec or unsupported format).')));
      }, 6500);

      video.onerror = () => {
        done(() => reject(new Error('Video codec not supported by tablet browser.')));
      };

      video.onloadedmetadata = () => {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 6;
        const targetSec = Math.min(1.5, dur * 0.15);
        video.onseeked = () => {
          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;
          const scale = Math.min(1, 320 / vw);
          const cw = Math.max(1, Math.round(vw * scale));
          const ch = Math.max(1, Math.round(vh * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            done(() => reject(new Error('Canvas unavailable')));
            return;
          }
          ctx.drawImage(video, 0, 0, cw, ch);
          const thumb = canvas.toDataURL('image/jpeg', 0.72);
          done(() =>
            resolve({
              thumbnailUrl: thumb,
              duration: Number(dur.toFixed(1)),
              width: vw,
              height: vh,
              sizeBytes: file.size,
            })
          );
        };
        video.currentTime = Math.min(Math.max(0, targetSec), Math.max(0, dur - 0.05));
      };

      video.src = tempUrl;
    });
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(tempUrl);
  }
}

/**
 * TIER 2 — Fast High-Detail 2x2 HD Cinema Contact Sheet (1280x720):
 * Extracts 4 crisp temporal keyframes (12%, 37%, 63%, 88%) and stitches them into ONE
 * 1280x720 HD contact sheet JPEG with exact timestamps burned into each corner.
 * Cuts USB-C 4K seek overhead & Gemini multimodal payload by ~75% while preserving full facial/emotional detail!
 */
export async function extractHighDetailFramesForAI(
  asset: MediaAsset
): Promise<{
  frames: FrameSample[];
  frameTimestamps: number[];
  isContactSheet: boolean;
  thumbnailUrl: string;
  duration: number;
  width: number;
  height: number;
}> {
  if (asset.isStarterAsset && asset.objectUrl) {
    const hd = await decodeImageToJpeg(asset.objectUrl, 960, 0.84);
    return {
      frames: [{ timestampSec: 0, mimeType: 'image/jpeg', dataUrl: hd.dataUrl }],
      frameTimestamps: [0],
      isContactSheet: false,
      thumbnailUrl: asset.thumbnailUrl || asset.objectUrl,
      duration: asset.duration || 5.0,
      width: hd.width,
      height: hd.height,
    };
  }

  const file = await resolveAssetFile(asset);
  if (!file) {
    throw new Error('File handle unavailable. Please re-mount the external drive folder.');
  }

  if (asset.type === 'photo') {
    const hd = await decodeImageToJpeg(file, 960, 0.84);
    const thumb = asset.thumbnailUrl || (await decodeImageToJpeg(file, 320, 0.72)).dataUrl;
    return {
      frames: [{ timestampSec: 0, mimeType: 'image/jpeg', dataUrl: hd.dataUrl }],
      frameTimestamps: [0],
      isContactSheet: false,
      thumbnailUrl: thumb,
      duration: 5.0,
      width: hd.width,
      height: hd.height,
    };
  }

  // Video Tier 2: 4 fast seeks stitched into a single 1280x720 2x2 HD contact sheet
  const tempUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    const metadata = await new Promise<{ duration: number; width: number; height: number }>((resolve, reject) => {
      const metaTimer = window.setTimeout(() => reject(new Error('Video metadata timed out.')), 5500);
      video.onerror = () => {
        window.clearTimeout(metaTimer);
        reject(new Error('Unsupported video codec (e.g. 10-bit RAW/ProRes not natively decoded in browser).'));
      };
      video.onloadedmetadata = () => {
        window.clearTimeout(metaTimer);
        resolve({
          duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 6,
          width: video.videoWidth || 1920,
          height: video.videoHeight || 1080,
        });
      };
      video.src = tempUrl;
    });

    const { duration, width, height } = metadata;
    const cellW = 640;
    const cellH = Math.max(240, Math.min(480, Math.round((height / Math.max(1, width)) * cellW)));

    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = cellW * 2;
    sheetCanvas.height = cellH * 2;
    const sheetCtx = sheetCanvas.getContext('2d');
    if (!sheetCtx) throw new Error('Canvas context unavailable');
    sheetCtx.fillStyle = '#070709';
    sheetCtx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);

    const thumbScale = Math.min(1, 320 / width);
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(width * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(height * thumbScale));
    const thumbCtx = thumbCanvas.getContext('2d');

    const ratios = [0.12, 0.37, 0.63, 0.88];
    const capturedTimestamps: number[] = [];
    let generatedThumb = asset.thumbnailUrl || '';

    for (let i = 0; i < ratios.length; i++) {
      const t = Number(
        Math.min(Math.max(0.05, duration * ratios[i]), Math.max(0.05, duration - 0.08)).toFixed(1)
      );
      const col = i % 2;
      const row = Math.floor(i / 2);
      const dx = col * cellW;
      const dy = row * cellH;

      const captured = await new Promise<boolean>((resolve) => {
        let done = false;
        const seekTimer = window.setTimeout(() => {
          if (!done) {
            done = true;
            video.removeEventListener('seeked', onSeeked);
            resolve(false);
          }
        }, 2400);

        const onSeeked = () => {
          if (done) return;
          done = true;
          window.clearTimeout(seekTimer);
          video.removeEventListener('seeked', onSeeked);
          try {
            sheetCtx.drawImage(video, dx, dy, cellW, cellH);
            // Burn subtle readable timestamp into top-left of quadrant for exact In/Out precision
            sheetCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
            sheetCtx.fillRect(dx + 10, dy + 10, 88, 28);
            sheetCtx.fillStyle = '#fbbf24';
            sheetCtx.font = '600 15px monospace';
            sheetCtx.fillText(`${t.toFixed(1)}s`, dx + 20, dy + 29);

            capturedTimestamps.push(t);

            if (!generatedThumb && i === 1 && thumbCtx) {
              thumbCtx.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
              generatedThumb = thumbCanvas.toDataURL('image/jpeg', 0.72);
            }
            resolve(true);
          } catch {
            resolve(false);
          }
        };

        video.addEventListener('seeked', onSeeked);
        video.currentTime = t;
      });

      if (!captured && capturedTimestamps.length === 0 && i >= 1) {
        throw new Error('Hardware video decoder stalled on this file.');
      }
    }

    if (capturedTimestamps.length === 0) {
      throw new Error('Could not capture visual frames from this video file.');
    }

    if (!generatedThumb && thumbCtx) {
      thumbCtx.drawImage(sheetCanvas, 0, 0, cellW, cellH, 0, 0, thumbCanvas.width, thumbCanvas.height);
      generatedThumb = thumbCanvas.toDataURL('image/jpeg', 0.72);
    }

    const contactSheetUrl = sheetCanvas.toDataURL('image/jpeg', 0.82);

    return {
      frames: [{ timestampSec: capturedTimestamps[0], mimeType: 'image/jpeg', dataUrl: contactSheetUrl }],
      frameTimestamps: capturedTimestamps,
      isContactSheet: true,
      thumbnailUrl: generatedThumb,
      duration: Number(duration.toFixed(1)),
      width,
      height,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(tempUrl);
  }
}

/**
 * Generates an industry-standard CMX 3600 Edit Decision List (EDL) for DaVinci Resolve / Premiere Pro.
 */
export function generateEDL(
  reelTitle: string,
  clips: TimelineClip[],
  assetMap: Map<string, MediaAsset>
): string {
  const lines: string[] = [
    `TITLE: ${reelTitle.toUpperCase()}`,
    `FCM: NON-DROP FRAME`,
    '',
  ];
  let recordCursor = 0;
  clips.forEach((clip, idx) => {
    const asset = assetMap.get(clip.assetId);
    const num = String(idx + 1).padStart(3, '0');
    const srcIn = formatSMPTE(clip.inPoint);
    const srcOut = formatSMPTE(clip.outPoint);
    const recIn = formatSMPTE(recordCursor);
    const recOut = formatSMPTE(recordCursor + clip.duration);
    const trans = clip.transitionType === 'hard-cut' ? 'C' : 'D    024';
    lines.push(`${num}  AX       V     ${trans.padEnd(8)} ${srcIn} ${srcOut} ${recIn} ${recOut}`);
    lines.push(`* FROM CLIP NAME: ${asset?.name || clip.assetId}`);
    lines.push(`* DIRECTOR NOTE: ${clip.directorRationale}`);
    lines.push('');
    recordCursor += clip.duration;
  });
  return lines.join('\n');
}

/**
 * Generates a Final Cut Pro / DaVinci Resolve compatible FCPXML v1.10 document.
 */
export function generateFCPXML(
  reelTitle: string,
  clips: TimelineClip[],
  assetMap: Map<string, MediaAsset>
): string {
  const totalSec = clips.reduce((acc, c) => acc + c.duration, 0);
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const uniqueAssets = Array.from(new Set(clips.map((c) => c.assetId)))
    .map((id) => assetMap.get(id))
    .filter((a): a is MediaAsset => Boolean(a));

  const resourcesXml = uniqueAssets
    .map(
      (a, i) =>
        `    <asset id="r${i + 2}" name="${esc(a.name)}" src="file:///${esc(a.folderPath)}/${esc(a.name)}" duration="${Math.round(Math.max(5, a.duration) * 24)}/24s" hasVideo="1" format="r1" />`
    )
    .join('\n');

  const idToRef = new Map(uniqueAssets.map((a, i) => [a.id, `r${i + 2}`]));

  let offsetFrames = 0;
  const spineXml = clips
    .map((clip) => {
      const asset = assetMap.get(clip.assetId);
      const ref = idToRef.get(clip.assetId) || 'r2';
      const durFrames = Math.max(24, Math.round(clip.duration * 24));
      const startFrames = Math.round(clip.inPoint * 24);
      const node = `            <asset-clip name="${esc(asset?.name || clip.assetId)}" ref="${ref}" offset="${offsetFrames}/24s" duration="${durFrames}/24s" start="${startFrames}/24s" tcFormat="NDF">
              <note>${esc(clip.directorRationale)}</note>
            </asset-clip>`;
      offsetFrames += durFrames;
      return node;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat1080p24" frameDuration="100/2400s" width="1920" height="1080" />
${resourcesXml}
  </resources>
  <library>
    <event name="Lumina AI Wedding Selects">
      <project name="${esc(reelTitle)}">
        <sequence format="r1" duration="${Math.round(totalSec * 24)}/24s" tcStart="0s" tcFormat="NDF">
          <spine>
${spineXml}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`;
}

export function triggerTextDownload(filename: string, content: string, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Renders the assembled highlight reel in real time on an offscreen HTML5 Canvas into a downloadable WebM video,
 * resolving each shot's local Blob URL strictly on-demand and revoking it right after encoding that shot.
 */
export async function renderHighlightReelToWebM(
  clips: TimelineClip[],
  assetMap: Map<string, MediaAsset>,
  aspectRatio: AspectRatio,
  lut: LutPreset,
  onProgress: (pct: number, label: string) => void,
  soundtrackMood: SoundtrackMood = 'acoustic-piano-strings',
  soundtrackVolume = 0.72,
  customAudioUrl: string | null = null,
  ambientVenueMood: AmbientVenueMood = 'garden-breeze-birds',
  ambientVolume = 0.55,
  customAmbientUrl: string | null = null
): Promise<Blob> {
  const width = aspectRatio === '9:16' ? 720 : 1280;
  const height = aspectRatio === '9:16' ? 1280 : aspectRatio === '2.39:1' ? 536 : 720;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas compositor.');

  const mimeCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const supportedMime = mimeCandidates.find(
    (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
  );
  if (!supportedMime) {
    throw new Error('This browser does not support WebM MediaRecorder export. Use FCPXML or EDL export instead.');
  }

  const stream = canvas.captureStream(24);
  const scoreAudio = createRenderScoreAudioTrack(
    soundtrackMood,
    soundtrackVolume,
    customAudioUrl,
    ambientVenueMood,
    ambientVolume,
    customAmbientUrl
  );
  if (scoreAudio.stream) {
    scoreAudio.stream.getAudioTracks().forEach((track) => {
      stream.addTrack(track);
    });
  }

  const recorder = new MediaRecorder(stream, { mimeType: supportedMime, videoBitsPerSecond: 4_500_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: supportedMime }));
    recorder.onerror = () => reject(new Error('Video encoder encountered an error during rendering.'));
  });

  recorder.start(100);

  const totalDuration = clips.reduce((acc, c) => acc + c.duration, 0);
  let elapsedTotal = 0;

  // Offscreen buffer holding the final frame of the previous shot so transitions never dip to a black gap
  const prevShotCanvas = document.createElement('canvas');
  prevShotCanvas.width = width;
  prevShotCanvas.height = height;
  const prevShotCtx = prevShotCanvas.getContext('2d');
  let hasPrevShotFrame = false;

  const drawCoverMedia = (
    media: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
    mediaW: number,
    mediaH: number,
    scaleFactor: number,
    panXRatio: number,
    alpha: number,
    extraFilter = '',
    translateXVal = 0
  ) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const baseLut = getLutCssFilter(lut);
    const combinedFilter = [baseLut !== 'none' ? baseLut : '', extraFilter].filter(Boolean).join(' ');
    ctx.filter = combinedFilter || 'none';
    const mediaAspect = mediaW / Math.max(1, mediaH);
    const canvasAspect = width / height;
    let drawW = width;
    let drawH = height;
    if (mediaAspect > canvasAspect) {
      drawH = height;
      drawW = height * mediaAspect;
    } else {
      drawW = width;
      drawH = width / mediaAspect;
    }
    drawW *= scaleFactor;
    drawH *= scaleFactor;
    const dx = (width - drawW) / 2 + panXRatio * (drawW - width) * 0.4 + translateXVal;
    const dy = (height - drawH) / 2;
    ctx.drawImage(media, dx, dy, drawW, drawH);
    ctx.restore();
  };

  /**
   * Renders the wedding-reel transition overlay and previous-shot cross-blend with zero black screen gap.
   */
  const renderShotWithTransition = (
    media: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
    mediaW: number,
    mediaH: number,
    scale: number,
    panX: number,
    clip: TimelineClip,
    localSec: number,
    shotIndex: number
  ) => {
    const transWindow = Math.min(0.5, clip.duration * 0.35);
    const inTrans = shotIndex > 0 && hasPrevShotFrame && localSec < transWindow;
    const transProgress = inTrans ? Math.max(0, Math.min(1, localSec / Math.max(0.05, transWindow))) : 1;
    const tailRemaining = clip.duration - localSec;
    const tType = clip.transitionType || 'cross-dissolve';

    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 0, width, height);

    if (inTrans && tType === 'whip-pan') {
      // Fast directional horizontal blur slide from previous shot into current shot
      const ease = 1 - Math.pow(1 - transProgress, 3);
      const blurPx = Math.round((1 - ease) * 14);
      ctx.save();
      ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
      ctx.drawImage(prevShotCanvas, -ease * width, 0, width, height);
      ctx.restore();
      drawCoverMedia(
        media,
        mediaW,
        mediaH,
        scale,
        panX,
        1,
        blurPx > 0 ? `blur(${blurPx}px)` : '',
        (1 - ease) * width
      );
    } else if (inTrans && tType === 'blur-wipe') {
      // Dreamy Gaussian defocus sweep across the frame
      ctx.drawImage(prevShotCanvas, 0, 0, width, height);
      const blurPx = Math.round(Math.sin(transProgress * Math.PI) * 14);
      drawCoverMedia(
        media,
        mediaW,
        mediaH,
        scale,
        panX,
        transProgress,
        blurPx > 1 ? `blur(${blurPx}px)` : ''
      );
    } else if (inTrans && tType !== 'hard-cut') {
      // Draw previous shot at full opacity underneath so cross-dissolve / light-leak / white-haze never dip to black
      ctx.drawImage(prevShotCanvas, 0, 0, width, height);
      drawCoverMedia(media, mediaW, mediaH, scale, panX, transProgress);
    } else {
      drawCoverMedia(media, mediaW, mediaH, scale, panX, 1);
    }

    // Add cinematic light-leak flash or white-haze bloom overlay during transition entry/exit
    const entryBloom = inTrans ? Math.sin(transProgress * Math.PI) : 0;
    const exitBloom =
      tailRemaining < 0.35 ? Math.sin(((0.35 - tailRemaining) / 0.35) * (Math.PI / 2)) : 0;

    if (tType === 'light-leak-flash' && (entryBloom > 0.02 || exitBloom > 0.02)) {
      const intensity = Math.max(entryBloom, exitBloom * 0.85);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createRadialGradient(
        width * 0.78,
        height * 0.25,
        10,
        width * 0.55,
        height * 0.45,
        width * 0.9
      );
      grad.addColorStop(0, `rgba(255, 243, 176, ${(0.95 * intensity).toFixed(3)})`);
      grad.addColorStop(0.38, `rgba(245, 158, 11, ${(0.82 * intensity).toFixed(3)})`);
      grad.addColorStop(0.72, `rgba(225, 29, 72, ${(0.38 * intensity).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (tType === 'white-haze-fade' && (entryBloom > 0.02 || exitBloom > 0.02)) {
      const intensity = Math.max(entryBloom, exitBloom * 0.8);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        20,
        width * 0.5,
        height * 0.5,
        width * 0.85
      );
      grad.addColorStop(0, `rgba(255, 250, 245, ${(0.92 * intensity).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(254, 205, 211, ${(0.64 * intensity).toFixed(3)})`);
      grad.addColorStop(1, `rgba(251, 113, 133, ${(0.22 * intensity).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (tType === 'dip-to-black' && tailRemaining < 0.4) {
      const blackOpacity = Math.max(0, Math.min(1, (0.4 - tailRemaining) / 0.4));
      ctx.save();
      ctx.fillStyle = `rgba(5, 5, 7, ${blackOpacity.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  };

  const drawTypographyOverlay = (clip: TimelineClip) => {
    const style = clip.overlayStyle || 'editorial-serif';
    if (style === 'none') return;
    if (!clip.captionOverlay && !clip.overlayKicker) return;

    const pos = clip.overlayPosition || (style === 'center-title-card' ? 'center' : 'lower-third');
    const centerY =
      pos === 'center' ? height * 0.52 : pos === 'top-chapter' || pos === 'top-left' ? 88 : height - 64;

    ctx.save();
    if (pos === 'lower-third') {
      const grad = ctx.createLinearGradient(0, height - 160, 0, height);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.68)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, height - 160, width, 160);
    } else if (pos === 'center') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.textAlign = 'center';
    if (clip.overlayKicker) {
      ctx.fillStyle = '#fcd34d';
      ctx.font = '600 13px "Outfit", sans-serif';
      ctx.fillText(clip.overlayKicker.toUpperCase(), width / 2, centerY - (clip.captionOverlay ? 28 : 0));
    }

    if (clip.captionOverlay) {
      ctx.fillStyle = '#fafafa';
      if (style === 'center-title-card') {
        ctx.font = '300 32px "Cormorant Garamond", Georgia, serif';
      } else if (style === 'editorial-serif') {
        ctx.font = 'italic 26px "Cormorant Garamond", Georgia, serif';
      } else {
        ctx.font = '500 20px "Outfit", sans-serif';
      }
      ctx.fillText(clip.captionOverlay, width / 2, centerY + 6);
    }
    ctx.restore();
  };

  try {
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const asset = assetMap.get(clip.assetId);

      // Pause MediaRecorder while loading/seeking the next shot from disk so zero dead/black frames are recorded
      if (recorder.state === 'recording') {
        recorder.pause();
      }

      scoreAudio.setIntensity(clip.audioIntensity ?? 0.75);
      scoreAudio.setAmbientState(
        clip.ambientMood || ambientVenueMood,
        clip.ambientIntensity ?? 0.65
      );

      onProgress(
        Math.min(98, Math.round((elapsedTotal / Math.max(1, totalDuration)) * 100)),
        `Rendering shot ${i + 1} of ${clips.length}: ${
          clip.chapterBeat || asset?.aiMetadata?.momentLabel || asset?.name || 'AI B-Roll Shot'
        }`
      );

      const mediaUrl = asset ? await playbackUrlPool.acquire(asset) : null;

      if (!asset || !mediaUrl) {
        // Fallback slate for ungenerated AI placeholder clip so export never breaks
        const slateCanvas = document.createElement('canvas');
        slateCanvas.width = width;
        slateCanvas.height = height;
        const sCtx = slateCanvas.getContext('2d');
        if (sCtx) {
          const g = sCtx.createLinearGradient(0, 0, width, height);
          g.addColorStop(0, '#17131c');
          g.addColorStop(1, '#09090d');
          sCtx.fillStyle = g;
          sCtx.fillRect(0, 0, width, height);
          sCtx.fillStyle = '#f59e0b';
          sCtx.textAlign = 'center';
          sCtx.font = '600 16px "Outfit", sans-serif';
          sCtx.fillText(clip.chapterBeat || 'AI CINEMA B-ROLL SLATE', width / 2, height * 0.44);
          sCtx.fillStyle = '#e4e4e7';
          sCtx.font = 'italic 22px "Cormorant Garamond", Georgia, serif';
          sCtx.fillText(
            (clip.generationPrompt || clip.directorRationale || '').slice(0, 72),
            width / 2,
            height * 0.52
          );
        }
        if (recorder.state === 'paused') {
          recorder.resume();
        }
        const fps = 24;
        const totalFrames = Math.max(12, Math.round(clip.duration * fps));
        for (let f = 0; f < totalFrames; f++) {
          const localSec = (f / Math.max(1, totalFrames - 1)) * clip.duration;
          renderShotWithTransition(slateCanvas, width, height, 1.0, 0, clip, localSec, i);
          drawTypographyOverlay(clip);
          await new Promise((r) => window.setTimeout(r, 1000 / fps));
        }
        if (prevShotCtx) {
          prevShotCtx.drawImage(canvas, 0, 0, width, height);
          hasPrevShotFrame = true;
        }
        elapsedTotal += clip.duration;
        continue;
      }

      if (asset.type === 'photo') {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => res(el);
          el.onerror = () => rej(new Error(`Failed to decode ${asset.name}`));
          el.src = mediaUrl;
        });

        if (recorder.state === 'paused') {
          recorder.resume();
        }

        const fps = 24;
        const totalFrames = Math.max(12, Math.round(clip.duration * fps));
        for (let f = 0; f < totalFrames; f++) {
          const progress = f / Math.max(1, totalFrames - 1);
          const localSec = progress * clip.duration;

          let scale = 1.0;
          let panX = 0;
          if (clip.motionEffect === 'ken-burns-zoom-in') scale = 1.0 + 0.1 * progress;
          else if (clip.motionEffect === 'ken-burns-zoom-out') scale = 1.1 - 0.1 * progress;
          else if (clip.motionEffect === 'ken-burns-pan-right') {
            scale = 1.1;
            panX = -0.5 + progress;
          }

          renderShotWithTransition(
            img,
            img.naturalWidth || 1920,
            img.naturalHeight || 1080,
            scale,
            panX,
            clip,
            localSec,
            i
          );
          drawTypographyOverlay(clip);

          await new Promise((r) => window.setTimeout(r, 1000 / fps));
        }
      } else {
        const video = document.createElement('video');
        video.src = mediaUrl;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        await new Promise<void>((res, rej) => {
          video.onloadeddata = () => res();
          video.onerror = () => rej(new Error(`Unable to decode video ${asset.name}`));
        });
        video.currentTime = clip.inPoint;
        const initialRate = computeSpeedRampRate(clip.speedRamp, clip.playbackSpeed || 1.0, 0);
        video.playbackRate = initialRate;
        await new Promise<void>((res) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              res();
            }
          };
          video.onseeked = finish;
          window.setTimeout(finish, 600);
        });
        await video.play().catch(() => {});

        // Resume recording only AFTER the video has decoded & seeked to inPoint (zero 2-second black gap)
        if (recorder.state === 'paused') {
          recorder.resume();
        }

        const startWall = performance.now();
        const targetMs = clip.duration * 1000;
        while (performance.now() - startWall < targetMs) {
          const elapsedMs = performance.now() - startWall;
          const t = Math.max(0, Math.min(1, elapsedMs / targetMs));
          const localSec = t * clip.duration;
          const dynamicRate = computeSpeedRampRate(clip.speedRamp, clip.playbackSpeed || 1.0, t);
          if (Math.abs(video.playbackRate - dynamicRate) > 0.03) {
            video.playbackRate = dynamicRate;
          }
          if (video.ended || video.currentTime >= (video.duration || 9999) - 0.05) {
            video.currentTime = clip.inPoint;
            void video.play().catch(() => {});
          }

          renderShotWithTransition(
            video,
            video.videoWidth || 1280,
            video.videoHeight || 720,
            1.0,
            0,
            clip,
            localSec,
            i
          );
          drawTypographyOverlay(clip);
          await new Promise((r) => window.setTimeout(r, 40));
        }
        video.pause();
        video.removeAttribute('src');
        video.load();
      }

      if (prevShotCtx) {
        prevShotCtx.drawImage(canvas, 0, 0, width, height);
        hasPrevShotFrame = true;
      }

      elapsedTotal += clip.duration;
    }
  } finally {
    scoreAudio.stop();
  }

  onProgress(100, 'Finalizing video container & audio score...');
  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  return recordingDone;
}

export interface FreeCinemaShotBlueprint {
  sceneTitle: string;
  atmosphere: 'fireworks' | 'petals' | 'sparklers' | 'bokeh-lights' | 'candlelight' | 'starlight-mist';
  palette: {
    skyTop: string;
    skyMid: string;
    skyBottom: string;
    horizonGlow: string;
    accentGlow: string;
    particleColor: string;
  };
  cameraPan: {
    startScale: number;
    endScale: number;
    panX: number;
    panY: number;
  };
  focalSubjectSvg: string;
  lightLeakIntensity: number;
  cinematographerNote: string;
}

/**
 * Free-Tier Cinematic B-Roll Video Synthesizer:
 * Turns a Gemini 4 Flash scene blueprint (color palette, atmosphere, camera pan, layered SVG matte)
 * into a genuine 24fps playable WebM video clip + thumbnail right in the browser with zero paid video API needed.
 */
export async function renderFreeCinemaShotToWebM(
  blueprint: FreeCinemaShotBlueprint,
  aspectRatio: AspectRatio,
  durationSec = 4.5
): Promise<{ blob: Blob; mimeType: string; thumbnailUrl: string; width: number; height: number; duration: number }> {
  const width = aspectRatio === '9:16' ? 720 : 1280;
  const height = aspectRatio === '9:16' ? 1280 : aspectRatio === '2.39:1' ? 536 : 720;
  const clampedDur = Math.max(2.5, Math.min(8, Number(durationSec) || 4.5));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas synthesizer.');
  }

  // Load Gemini-directed layered SVG artwork onto an image if present
  let svgImg: HTMLImageElement | null = null;
  if (blueprint.focalSubjectSvg && blueprint.focalSubjectSvg.startsWith('<svg')) {
    try {
      const svgBlob = new Blob([blueprint.focalSubjectSvg], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      svgImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(svgUrl);
          resolve(img);
        };
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          resolve(null);
        };
        img.src = svgUrl;
      });
    } catch {
      svgImg = null;
    }
  }

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const supportedMime =
    mimeCandidates.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
    ) || 'video/webm';

  const stream = canvas.captureStream(24);
  const recorder = new MediaRecorder(stream, {
    mimeType: supportedMime,
    videoBitsPerSecond: 3_500_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: supportedMime }));
    recorder.onerror = () => reject(new Error('Failed to encode synthesized WebM shot.'));
  });

  // Seed deterministic atmospheric particles based on blueprint.atmosphere
  const particleCount = blueprint.atmosphere === 'fireworks' ? 110 : 75;
  const particles = Array.from({ length: particleCount }, (_, idx) => {
    const seed = (idx * 9301 + 49297) % 233280;
    const r1 = seed / 233280;
    const r2 = ((seed * 37) % 233280) / 233280;
    const r3 = ((seed * 73) % 233280) / 233280;
    const burstIndex = idx % 4;
    const burstCx = width * (0.2 + burstIndex * 0.2);
    const burstCy = height * (0.22 + (burstIndex % 2) * 0.16);
    const angle = r1 * Math.PI * 2;
    const speed = 45 + r2 * 155;
    return {
      x: r1 * width,
      y: r2 * height,
      r: blueprint.atmosphere === 'bokeh-lights' ? 10 + r3 * 34 : 2 + r3 * 8,
      vx: (r1 - 0.5) * 45,
      vy: blueprint.atmosphere === 'petals' ? 35 + r2 * 55 : -(18 + r2 * 45),
      phase: r3 * Math.PI * 2,
      burstCx,
      burstCy,
      burstDelay: burstIndex * 0.22,
      angle,
      speed,
    };
  });

  let capturedThumb = '';
  const fps = 24;
  const totalFrames = Math.max(24, Math.round(clampedDur * fps));

  recorder.start(100);

  for (let f = 0; f < totalFrames; f++) {
    const progress = f / Math.max(1, totalFrames - 1);
    const sec = progress * clampedDur;

    // 1. Multi-stop cinema sky / ambient backdrop gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, blueprint.palette.skyTop);
    skyGrad.addColorStop(0.55, blueprint.palette.skyMid);
    skyGrad.addColorStop(1, blueprint.palette.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Volumetric horizon & golden-hour glow bloom
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const glowX = width * (0.5 + Math.sin(progress * Math.PI) * 0.08);
    const glowY = height * 0.62;
    const horizonGrad = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, width * 0.72);
    horizonGrad.addColorStop(0, `${blueprint.palette.horizonGlow}aa`);
    horizonGrad.addColorStop(0.45, `${blueprint.palette.accentGlow}44`);
    horizonGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // 3. Gemini-directed layered SVG architectural/wedding matte with smooth camera motion
    if (svgImg) {
      const scale =
        blueprint.cameraPan.startScale +
        (blueprint.cameraPan.endScale - blueprint.cameraPan.startScale) * progress;
      const dx = blueprint.cameraPan.panX * width * (progress - 0.5);
      const dy = blueprint.cameraPan.panY * height * (progress - 0.5);
      const drawW = width * scale;
      const drawH = height * scale;
      ctx.save();
      ctx.drawImage(svgImg, (width - drawW) / 2 + dx, (height - drawH) / 2 + dy, drawW, drawH);
      ctx.restore();
    }

    // 4. Dynamic wedding atmosphere physics layer
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const p of particles) {
      if (blueprint.atmosphere === 'fireworks') {
        const localT = (progress - p.burstDelay + 1) % 1;
        const burstLife = Math.min(1, localT * 1.45);
        const alpha = Math.max(0, 1 - burstLife);
        const px = p.burstCx + Math.cos(p.angle) * p.speed * burstLife * 1.6;
        const py = p.burstCy + Math.sin(p.angle) * p.speed * burstLife * 1.6 + burstLife * burstLife * 65;
        ctx.fillStyle = blueprint.palette.particleColor;
        ctx.globalAlpha = alpha * 0.9;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.4, p.r * 0.55 * (1 - burstLife * 0.4)), 0, Math.PI * 2);
        ctx.fill();
      } else if (blueprint.atmosphere === 'petals') {
        const px = (p.x + Math.sin(sec * 1.6 + p.phase) * 42 + width) % width;
        const py = (p.y + sec * p.vy) % (height + 40) - 20;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(sec * 1.2 + p.phase);
        ctx.fillStyle = blueprint.palette.accentGlow;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.3, p.r * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (blueprint.atmosphere === 'bokeh-lights' || blueprint.atmosphere === 'candlelight') {
        const px = (p.x + Math.sin(sec * 0.7 + p.phase) * 28 + width) % width;
        const py = (p.y + sec * p.vy * 0.4 + height * 4) % height;
        const pulse = 0.45 + 0.45 * Math.sin(sec * 2.4 + p.phase);
        const orbGrad = ctx.createRadialGradient(px, py, 0, px, py, p.r);
        orbGrad.addColorStop(0, `${blueprint.palette.particleColor}cc`);
        orbGrad.addColorStop(0.6, `${blueprint.palette.horizonGlow}55`);
        orbGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = pulse;
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // sparklers or starlight-mist
        const px = (p.x + sec * p.vx + Math.sin(sec * 2.5 + p.phase) * 18 + width * 4) % width;
        const py = (p.y + sec * p.vy * 0.7 + height * 4) % height;
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(sec * 4.2 + p.phase));
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = blueprint.palette.particleColor;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.5, p.r * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 5. Warm anamorphic light-leak sweep & cinema vignette
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const leakX = width * (0.15 + progress * 0.75);
    const leakGrad = ctx.createRadialGradient(leakX, height * 0.2, 10, leakX, height * 0.35, width * 0.55);
    leakGrad.addColorStop(0, `rgba(255, 226, 154, ${(blueprint.lightLeakIntensity * 0.42).toFixed(3)})`);
    leakGrad.addColorStop(0.5, `rgba(245, 158, 11, ${(blueprint.lightLeakIntensity * 0.18).toFixed(3)})`);
    leakGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leakGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Soft cinema vignette
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.25,
      width / 2,
      height / 2,
      width * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(4,4,8,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    if (f === Math.floor(totalFrames * 0.42)) {
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 320;
      thumbCanvas.height = Math.round((320 * height) / width);
      const tCtx = thumbCanvas.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        capturedThumb = thumbCanvas.toDataURL('image/jpeg', 0.8);
      }
    }

    await new Promise((r) => window.setTimeout(r, Math.round(1000 / fps)));
  }

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  const blob = await recordingDone;
  return {
    blob,
    mimeType: supportedMime,
    thumbnailUrl: capturedThumb,
    width,
    height,
    duration: clampedDur,
  };
}

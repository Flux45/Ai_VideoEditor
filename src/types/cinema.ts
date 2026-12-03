export type MediaType = 'video' | 'photo';

export type WeddingMomentCategory =
  | 'Venue & Establishing'
  | 'Getting Ready'
  | 'Bridal Entry'
  | 'Ceremony & Vows'
  | 'Ring Exchange'
  | 'First Kiss'
  | 'Couple Portraits'
  | 'Reception & First Dance'
  | 'Candid Guests'
  | 'Unclassified';

export type AnalysisStatus = 'pending' | 'analyzing' | 'analyzed' | 'error';
export type ThumbnailStatus = 'idle' | 'loading' | 'ready' | 'unsupported';

export interface FrameSample {
  timestampSec: number;
  mimeType: string;
  dataUrl: string;
}

export interface AIMetadata {
  momentCategory: WeddingMomentCategory;
  momentLabel: string;
  emotionTone: string;
  emotionIntensity: number; // 1 to 100
  shotScale: string;
  cameraMovement: string;
  lightingMood: string;
  recommendedIn: number; // seconds
  recommendedOut: number; // seconds
  keyVisualCue: string;
  cinematographerNote: string;
}

export interface MediaAsset {
  id: string;
  fingerprint: string;
  name: string;
  folderPath: string;
  type: MediaType;
  mimeType: string;
  sizeBytes: number;
  lastModified: number;
  /** Resolved lazily via LRU playback pool for local files; direct URL for starter assets */
  objectUrl: string | null;
  /** Compact 320px JPEG preview hydrated from IndexedDB or lazily decoded on scroll */
  thumbnailUrl: string;
  thumbnailStatus: ThumbnailStatus;
  duration: number; // seconds (0 until decoded for lazy videos; 5.0 for photos)
  width: number;
  height: number;
  analysisStatus: AnalysisStatus;
  analysisError?: string;
  aiMetadata?: AIMetadata;
  isStarterAsset?: boolean;
  fileRef?: File;
  fileHandle?: FileSystemFileHandle;
}

export interface FolderSummary {
  folderPath: string;
  displayName: string;
  fileCount: number;
  videoCount: number;
  photoCount: number;
  analyzedCount: number;
  totalBytes: number;
}

export interface CachedAssetRecord {
  fingerprint: string;
  portableKey?: string;
  fileName?: string;
  sizeBytes?: number;
  thumbnailUrl: string;
  duration: number;
  width: number;
  height: number;
  aiMetadata?: AIMetadata;
  updatedAt: number;
}

export type QueueStatus = 'idle' | 'running' | 'paused';

export interface AnalysisQueueState {
  status: QueueStatus;
  scopeLabel: string;
  total: number;
  completed: number;
  failed: number;
  skipped: number;
  activeExtractName: string | null;
  activeGeminiName: string | null;
  avgSecondsPerClip: number | null;
}

export type TransitionType =
  | 'cross-dissolve'
  | 'hard-cut'
  | 'dip-to-black'
  | 'light-leak-flash'
  | 'whip-pan'
  | 'white-haze-fade'
  | 'blur-wipe';

export type SpeedRamp =
  | 'none'
  | 'fast-to-slow'
  | 'slow-to-fast'
  | 'slow-mo-50'
  | 'beat-ramp';

export type ShotSourceType = 'media-pool' | 'ai-generated';
export type ShotGenerationStatus = 'idle' | 'generating' | 'ready' | 'error';

export type MotionEffect = 'ken-burns-zoom-in' | 'ken-burns-pan-right' | 'ken-burns-zoom-out' | 'none';
export type LutPreset = 'natural' | 'kodak-2383' | 'airy-editorial' | 'moody-anamorphic';
export type AspectRatio = '16:9' | '2.39:1' | '9:16';
export type PacingStyle = 'slow-emotional' | 'cinematic-build' | 'upbeat-celebration';
export type WorkspaceTab = 'media-pool' | 'ai-director' | 'timeline' | 'export';

export type SoundtrackMood =
  | 'acoustic-piano-strings'
  | 'warm-cello-ambient'
  | 'ethereal-harp-pads'
  | 'euphoric-celebration-pulse'
  | 'custom-upload'
  | 'none';

export type AmbientVenueMood =
  | 'garden-breeze-birds'
  | 'cathedral-vows-room'
  | 'warm-crowd-applause'
  | 'champagne-sparkler-cheer'
  | 'camera-nat-only'
  | 'custom-ambient'
  | 'none';

export type StoryMoodFormat =
  | 'cinematic-love-story'
  | 'editorial-monograph'
  | 'intimate-vows'
  | 'euphoric-celebration';

export type OverlayStyle = 'editorial-serif' | 'center-title-card' | 'minimal-sub' | 'none';
export type OverlayPosition = 'lower-third' | 'center' | 'top-left' | 'top-chapter';
export type BeatSpeed = 0.75 | 1.0 | 1.25;

export interface TimelineClip {
  id: string;
  assetId: string;
  inPoint: number;
  outPoint: number;
  duration: number;
  transitionType: TransitionType;
  speedRamp?: SpeedRamp;
  sourceType?: ShotSourceType;
  generationPrompt?: string;
  cameraMotion?: string;
  negativePrompt?: string;
  generationStatus?: ShotGenerationStatus;
  generationError?: string;
  motionEffect: MotionEffect;
  captionOverlay: string;
  directorRationale: string;
  chapterBeat?: string;
  moodTag?: string;
  overlayKicker?: string;
  overlayStyle?: OverlayStyle;
  overlayPosition?: OverlayPosition;
  playbackSpeed?: BeatSpeed;
  /** Track A1: AI Musical Score Swell (0.25 to 1.0) */
  audioIntensity?: number;
  /** Track A2: Ambient Venue Soundscape preset for this beat */
  ambientMood?: AmbientVenueMood;
  /** Track A2: Ambient Venue & Nat Audio level for this beat (0.0 to 1.0) */
  ambientIntensity?: number;
  /** Track A2: Blend original camera microphone audio when playing video clips */
  keepCameraNatAudio?: boolean;
}

export interface AssembledReel {
  reelTitle: string;
  storyArcSummary: string;
  musicMoodSuggestion: string;
  soundtrackMood?: SoundtrackMood;
  ambientVenueMood?: AmbientVenueMood;
  storyMoodFormat?: StoryMoodFormat;
  suggestedLut?: LutPreset;
  promptUsed: string;
  pacing: PacingStyle;
  createdAt: string;
  clips: TimelineClip[];
}

export interface DriveConnectionInfo {
  sourceLabel: string;
  isExternalMounted: boolean;
  totalFilesScanned: number;
  totalBytes: number;
  videoCount: number;
  photoCount: number;
  cachedHydratedCount: number;
  lastScannedAt: string;
}

export type VideoProviderMode = 'auto' | 'pixabay' | 'pexels' | 'huggingface' | 'free-synth';

export interface VideoProviderAvailability {
  pixabayConfigured: boolean;
  pexelsConfigured: boolean;
  huggingfaceConfigured: boolean;
  externalConfigured: boolean;
  hfModel: string;
}

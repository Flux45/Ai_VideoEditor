import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { AIMetadata, CachedAssetRecord, WeddingMomentCategory } from './types/cinema';
import { buildPortableKey, extractFileMetaFromFingerprint } from './utils/cacheDb';

// Silence @firebase/firestore internal WebChannel backoff console.error spam when free-tier daily quota is reached
try {
  setLogLevel('silent');
} catch {
  // Ignore if unsupported in environment
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const QUOTA_STORAGE_KEY = `lumina_firestore_quota_exhausted_${firebaseConfig.projectId}`;
// Project gen-lang-client-0457011201 hit its free daily write quota on 2026-12-02 UTC
const KNOWN_EXHAUSTED_UTC_DATE = '2026-12-02';

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function checkInitialQuotaExhausted(): boolean {
  const today = getTodayUtcDate();
  if (
    firebaseConfig.projectId === 'gen-lang-client-0457011201' &&
    today === KNOWN_EXHAUSTED_UTC_DATE
  ) {
    return true;
  }
  try {
    return window.localStorage.getItem(QUOTA_STORAGE_KEY) === today;
  } catch {
    return false;
  }
}

// Circuit breaker for Firestore free-tier daily quota exhaustion so the SDK stops retrying in the background
let cloudQuotaExhausted = checkInitialQuotaExhausted();
const quotaListeners = new Set<(exhausted: boolean) => void>();
// Tracks portableKeys already present in Firestore with AI metadata to avoid redundant reads/writes
const knownCloudAnalyzedKeys = new Set<string>();

if (cloudQuotaExhausted) {
  void disableNetwork(db).catch(() => {});
}

export function isCloudQuotaExhausted(): boolean {
  return cloudQuotaExhausted;
}

export function subscribeQuotaStatus(cb: (exhausted: boolean) => void): () => void {
  quotaListeners.add(cb);
  cb(cloudQuotaExhausted);
  return () => {
    quotaListeners.delete(cb);
  };
}

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string })?.code || '';
  return (
    code === 'resource-exhausted' ||
    msg.includes('resource-exhausted') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded') ||
    msg.includes('write-watchdog-timeout')
  );
}

function markQuotaExhausted(): void {
  try {
    window.localStorage.setItem(QUOTA_STORAGE_KEY, getTodayUtcDate());
  } catch {
    // Ignore storage restriction
  }
  // Always ensure network transport is disabled so any queued SDK writes stop looping with backoff errors
  void disableNetwork(db).catch(() => {});
  if (cloudQuotaExhausted) return;
  cloudQuotaExhausted = true;
  quotaListeners.forEach((cb) => cb(true));
}

export async function resetQuotaCircuitBreaker(): Promise<void> {
  try {
    window.localStorage.removeItem(QUOTA_STORAGE_KEY);
  } catch {
    // Ignore
  }
  cloudQuotaExhausted = false;
  quotaListeners.forEach((cb) => cb(false));
  await enableNetwork(db).catch(() => {});
}

/**
 * Wraps Firestore write calls (setDoc/updateDoc/batch.commit) with a 2.5s watchdog.
 * When Firestore free-tier write quota is exhausted, the SDK queues the write into exponential
 * backoff instead of rejecting the promise; timing out lets us immediately trip the circuit
 * breaker and disable network retries.
 */
async function withFirestoreWriteWatchdog<T>(operation: Promise<T>, timeoutMs = 2500): Promise<T> {
  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error('resource-exhausted: write-watchdog-timeout'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([operation, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isQuotaError(error)) {
    markQuotaExhausted();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (cloudQuotaExhausted) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExhausted();
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGooglePopup(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Produces a deterministic, collision-resistant Firestore document ID matching `^[a-zA-Z0-9_-]+$` (<= 64 chars)
 * from the cross-device portable key (`lowercase(filename)::sizeBytes`).
 */
export function portableKeyToDocId(portableKey: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < portableKey.length; i++) {
    const c = portableKey.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((h2 << 6) + (h2 >>> 2));
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const slug = portableKey
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return `clip_${slug ? `${slug}_` : ''}${hex1}${hex2}`.slice(0, 64);
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNonNeg(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(0, n);
}

function sanitizeAiMetadata(meta?: AIMetadata): AIMetadata | undefined {
  if (!meta) return undefined;
  const recommendedIn = Number(clampNonNeg(meta.recommendedIn, 0).toFixed(2));
  const rawOut = Number(clampNonNeg(meta.recommendedOut, recommendedIn).toFixed(2));
  const recommendedOut = Math.max(recommendedIn, rawOut);
  const rawIntensity =
    typeof meta.emotionIntensity === 'number' && Number.isFinite(meta.emotionIntensity)
      ? Math.round(meta.emotionIntensity)
      : 70;
  const emotionIntensity = Math.min(100, Math.max(1, rawIntensity));

  return {
    momentCategory: (clampString(meta.momentCategory, 80, 'Unclassified') ||
      'Unclassified') as WeddingMomentCategory,
    momentLabel: clampString(meta.momentLabel, 140, 'Wedding Moment') || 'Wedding Moment',
    emotionTone: clampString(meta.emotionTone, 80, 'Natural') || 'Natural',
    emotionIntensity,
    shotScale: clampString(meta.shotScale, 80, 'Medium') || 'Medium',
    cameraMovement: clampString(meta.cameraMovement, 80, 'Smooth') || 'Smooth',
    lightingMood: clampString(meta.lightingMood, 100, 'Natural Light') || 'Natural Light',
    recommendedIn,
    recommendedOut,
    keyVisualCue: clampString(meta.keyVisualCue, 500, 'Wedding clip') || 'Wedding clip',
    cinematographerNote: clampString(meta.cinematographerNote, 600, ''),
  };
}

export interface UpsertCloudCacheInput {
  fingerprint: string;
  fileName?: string;
  sizeBytes?: number;
  thumbnailUrl: string;
  duration: number;
  width: number;
  height: number;
  aiMetadata?: AIMetadata;
}

interface FirestoreMediaCacheDoc {
  ownerId: string;
  portableKey: string;
  fileName: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  aiMetadata?: AIMetadata;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export async function upsertCloudCacheEntry(
  userId: string,
  input: UpsertCloudCacheInput
): Promise<boolean> {
  if (cloudQuotaExhausted) return false;
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
    return false;
  }

  // Only consume precious Firestore write quota for AI-analyzed clips
  if (!input.aiMetadata) {
    return false;
  }

  const extracted = extractFileMetaFromFingerprint(input.fingerprint);
  const rawFileName = input.fileName || extracted?.fileName || '';
  const rawSizeBytes =
    typeof input.sizeBytes === 'number' ? input.sizeBytes : extracted?.sizeBytes ?? -1;

  if (!rawFileName || rawSizeBytes < 0) return false;

  const fileName = clampString(rawFileName, 260, 'clip');
  const sizeBytes = clampNonNeg(rawSizeBytes, 0);
  const portableKey = clampString(buildPortableKey(fileName, sizeBytes), 300);
  if (portableKey.length < 3) return false;

  // Skip write if cloud already has this analyzed clip
  if (knownCloudAnalyzedKeys.has(portableKey)) {
    return false;
  }

  const docId = portableKeyToDocId(portableKey);
  const docPath = `users/${userId}/mediaCache/${docId}`;
  const docRef = doc(db, 'users', userId, 'mediaCache', docId);

  const safeThumb =
    typeof input.thumbnailUrl === 'string' && input.thumbnailUrl.length <= 145000
      ? input.thumbnailUrl
      : '';
  const safeMeta = sanitizeAiMetadata(input.aiMetadata);

  let existingData: FirestoreMediaCacheDoc | null = null;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      existingData = snap.data() as FirestoreMediaCacheDoc;
    }
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExhausted();
      return false;
    }
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!existingData) {
    const createPayload: Record<string, unknown> = {
      ownerId: userId,
      portableKey,
      fileName,
      sizeBytes,
      duration: clampNonNeg(input.duration, 0),
      width: clampNonNeg(input.width, 0),
      height: clampNonNeg(input.height, 0),
      thumbnailUrl: safeThumb,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (safeMeta) {
      createPayload.aiMetadata = safeMeta;
    }

    try {
      await withFirestoreWriteWatchdog(setDoc(docRef, createPayload));
      knownCloudAnalyzedKeys.add(portableKey);
    } catch (error) {
      if (isQuotaError(error)) {
        markQuotaExhausted();
        return false;
      }
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
    return true;
  }

  const mergedMeta = safeMeta || sanitizeAiMetadata(existingData.aiMetadata);
  const updatePayload: Record<string, unknown> = {
    portableKey,
    fileName,
    sizeBytes,
    duration: input.duration > 0 ? clampNonNeg(input.duration, 0) : clampNonNeg(existingData.duration, 0),
    width: input.width > 0 ? clampNonNeg(input.width, 0) : clampNonNeg(existingData.width, 0),
    height: input.height > 0 ? clampNonNeg(input.height, 0) : clampNonNeg(existingData.height, 0),
    thumbnailUrl: safeThumb || (existingData.thumbnailUrl?.slice(0, 145000) || ''),
    updatedAt: serverTimestamp(),
  };
  if (mergedMeta) {
    updatePayload.aiMetadata = mergedMeta;
  }

  try {
    await withFirestoreWriteWatchdog(updateDoc(docRef, updatePayload));
    knownCloudAnalyzedKeys.add(portableKey);
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExhausted();
      return false;
    }
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
  return true;
}

export async function pushLocalRecordsToCloud(
  userId: string,
  records: CachedAssetRecord[]
): Promise<number> {
  if (cloudQuotaExhausted) return 0;
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
    return 0;
  }

  // Only sync clips that have completed AI analysis and aren't already in Firestore
  const meaningful = records.filter((r) => {
    if (!r.aiMetadata) return false;
    const extracted = extractFileMetaFromFingerprint(r.fingerprint);
    const fName = r.fileName || extracted?.fileName || '';
    const sBytes = typeof r.sizeBytes === 'number' ? r.sizeBytes : extracted?.sizeBytes ?? -1;
    if (!fName || sBytes < 0) return false;
    const pKey = buildPortableKey(fName, sBytes);
    return !knownCloudAnalyzedKeys.has(pKey);
  });

  if (meaningful.length === 0) return 0;

  let synced = 0;
  for (const rec of meaningful) {
    if (cloudQuotaExhausted) break;
    try {
      const ok = await upsertCloudCacheEntry(userId, {
        fingerprint: rec.fingerprint,
        fileName: rec.fileName,
        sizeBytes: rec.sizeBytes,
        thumbnailUrl: rec.thumbnailUrl,
        duration: rec.duration,
        width: rec.width,
        height: rec.height,
        aiMetadata: rec.aiMetadata,
      });
      if (ok) synced++;
    } catch (err) {
      if (isQuotaError(err)) {
        markQuotaExhausted();
        break;
      }
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('"operationType"')) {
        throw err;
      }
    }
  }

  return synced;
}

export function subscribeCloudCache(
  userId: string,
  onRecords: (records: CachedAssetRecord[]) => void,
  onFatalError: (error: Error) => void
): () => void {
  if (cloudQuotaExhausted) {
    return () => {};
  }

  const collectionPath = `users/${userId}/mediaCache`;
  const q = query(collection(db, 'users', userId, 'mediaCache'), where('ownerId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: CachedAssetRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as FirestoreMediaCacheDoc;
        if (!data || !data.portableKey || !data.fileName) return;
        if (data.aiMetadata) {
          knownCloudAnalyzedKeys.add(data.portableKey);
        }
        const updatedMs =
          data.updatedAt && typeof data.updatedAt.toMillis === 'function'
            ? data.updatedAt.toMillis()
            : Date.now();
        records.push({
          fingerprint: `cloud/${data.fileName}::${data.sizeBytes}::0`,
          portableKey: data.portableKey,
          fileName: data.fileName,
          sizeBytes: data.sizeBytes,
          thumbnailUrl: data.thumbnailUrl || '',
          duration: data.duration || 0,
          width: data.width || 0,
          height: data.height || 0,
          aiMetadata: data.aiMetadata,
          updatedAt: updatedMs,
        });
      });
      onRecords(records);
    },
    (error) => {
      if (isQuotaError(error)) {
        markQuotaExhausted();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (err) {
        onFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function clearCloudCacheForUser(userId: string): Promise<number> {
  if (cloudQuotaExhausted) return 0;
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
    return 0;
  }

  const collectionPath = `users/${userId}/mediaCache`;
  const q = query(collection(db, 'users', userId, 'mediaCache'), where('ownerId', '==', userId));

  let docsToDelete;
  try {
    docsToDelete = await getDocs(q);
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExhausted();
      return 0;
    }
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  if (docsToDelete.empty) return 0;

  let deleted = 0;
  const docs = docsToDelete.docs;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
    const chunk = docs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((d) => batch.delete(d.ref));
    try {
      await withFirestoreWriteWatchdog(batch.commit());
      deleted += chunk.length;
    } catch (error) {
      if (isQuotaError(error)) {
        markQuotaExhausted();
        return deleted;
      }
      handleFirestoreError(error, OperationType.DELETE, collectionPath);
    }
  }
  knownCloudAnalyzedKeys.clear();
  return deleted;
}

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
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { AIMetadata, CachedAssetRecord, WeddingMomentCategory } from './types/cinema';
import { buildPortableKey, extractFileMetaFromFingerprint } from './utils/cacheDb';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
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
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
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

  const docId = portableKeyToDocId(portableKey);
  const docPath = `users/${userId}/mediaCache/${docId}`;
  const docRef = doc(db, 'users', userId, 'mediaCache', docId);

  // Enforce 150KB Firestore string budget (keep thumbnail empty if oversized)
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
      await setDoc(docRef, createPayload);
    } catch (error) {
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
    await updateDoc(docRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
  return true;
}

export async function pushLocalRecordsToCloud(
  userId: string,
  records: CachedAssetRecord[]
): Promise<number> {
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
    return 0;
  }

  const meaningful = records.filter(
    (r) => Boolean(r.aiMetadata) || Boolean(r.thumbnailUrl) || r.duration > 0
  );
  if (meaningful.length === 0) return 0;

  let synced = 0;
  const CONCURRENCY = 4;
  let cursor = 0;

  const worker = async () => {
    while (cursor < meaningful.length) {
      const idx = cursor++;
      const rec = meaningful[idx];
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
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('"operationType"')) {
          throw err;
        }
        console.warn('Skipped malformed cache entry during cloud sync:', rec.fingerprint, err);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, meaningful.length) }, () => worker())
  );
  return synced;
}

export function subscribeCloudCache(
  userId: string,
  onRecords: (records: CachedAssetRecord[]) => void,
  onFatalError: (error: Error) => void
): () => void {
  const collectionPath = `users/${userId}/mediaCache`;
  const q = query(collection(db, 'users', userId, 'mediaCache'), where('ownerId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: CachedAssetRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as FirestoreMediaCacheDoc;
        if (!data || !data.portableKey || !data.fileName) return;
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
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (err) {
        onFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function clearCloudCacheForUser(userId: string): Promise<number> {
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
    return 0;
  }

  const collectionPath = `users/${userId}/mediaCache`;
  const q = query(collection(db, 'users', userId, 'mediaCache'), where('ownerId', '==', userId));

  let docsToDelete;
  try {
    docsToDelete = await getDocs(q);
  } catch (error) {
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
      await batch.commit();
      deleted += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, collectionPath);
    }
  }
  return deleted;
}

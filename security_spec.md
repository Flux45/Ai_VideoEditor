# Firestore Security Specification — Lumina Cinema Studio

## 1. Data Invariants
1. A `MediaCacheEntry` document under `/users/{userId}/mediaCache/{cacheDocId}` can ONLY be read, listed, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. `ownerId` MUST match `request.auth.uid` on creation and remain immutable on updates.
3. `createdAt` MUST equal `request.time` on creation and remain immutable on updates; `updatedAt` MUST equal `request.time` on both create and update.
4. Every string field (`ownerId`, `portableKey`, `fileName`, `thumbnailUrl`, and nested `aiMetadata` strings) is strictly bounded in size to prevent resource/wallet exhaustion.
5. `cacheDocId` and `userId` must match `^[a-zA-Z0-9_\-]+$` (max 128 chars) on single-document operations.
6. No shadow or undocumented fields are permitted (`keys().hasAll(...)` + `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update).

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Request without `request.auth` to `/users/u1/mediaCache/fp_123`.
2. **Unverified email write**: Request with `request.auth.token.email_verified == false`.
3. **Cross-user read/list**: User `u2` attempting `get` or `list` on `/users/u1/mediaCache`.
4. **Cross-user write / Identity spoofing**: User `u2` creating `/users/u2/mediaCache/fp_1` with `ownerId: "u1"`.
5. **Shadow field injection**: Creating a document with an extra ghost field `{ ..., isAdmin: true }`.
6. **ID Poisoning**: Creating `/users/u1/mediaCache/bad.doc..id` or a 200-char document ID.
7. **Oversized thumbnail payload**: Writing `thumbnailUrl` > 150,000 characters.
8. **Client-forged timestamps**: Creating or updating with a hardcoded `createdAt` or `updatedAt` != `request.time`.
9. **Immutable ownerId mutation**: Updating `ownerId` to a different UID.
10. **Immutable createdAt mutation**: Updating `createdAt` after initial creation.
11. **Invalid aiMetadata value poisoning**: Setting `aiMetadata` to a raw string instead of a map, or setting `emotionIntensity: 9999`.
12. **Blanket root collection access**: Attempting `get` or `list` on `/users` or any undocumented collection path.

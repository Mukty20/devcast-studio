# Security Spec — DevCast Studio Cloud Video Library

## 1. Threat Model & Data Invariants
- **Private user-owned data only**: Every user's profile (`/users/{userId}`) contains PII (`email`), and every saved video project (`/users/{userId}/projects/{projectId}`) belongs exclusively to its owner (`userId == request.auth.uid && resource.data.ownerId == request.auth.uid`).
- **Verified identity required**: Access requires `request.auth != null && request.auth.token.email_verified == true`.
- **Master Gate (Pillar 1)**: All single-document subcollection operations under `/users/{userId}/projects/{projectId}` verify `exists(/databases/$(database)/documents/users/$(userId))`.
- **Validation Blueprints (Pillar 2)**: Standalone `isValidUserProfile` and `isValidVideoProject` helpers validate create and update. `create` enforces `hasAll` + `hasOnly` (no shadow fields). `update` enforces `affectedKeys().hasOnly(...)` and rejects changes to immutable identity/timestamp fields (`uid`, `ownerId`, `id`, `createdAt`).
- **Path Variable Hardening (Pillar 3)**: `isValidId(id)` enforces `^[a-zA-Z0-9_\-]+$` and length bounds on single-document `get`, `create`, `update`, and `delete` operations (omitted on `list` queries).
- **Total Array Guarding (Pillar 5)**: `beats` is bounded to `1..20` with `beats[0] is map`; `hooks` is bounded to `0..10` with `(size == 0 || hooks[0] is map)`.
- **PII Isolation (Pillar 6)**: `/users/{userId}` has `allow list: if false;` and owner-only `allow get` so no user can enumerate or read another user's email.
- **Secure List Queries (Pillar 8)**: `allow list` on `/users/{userId}/projects/{projectId}` requires `isVerifiedOwner(userId) && resource.data.ownerId == request.auth.uid`.
- **Storage Size Protection**: Base64 images and rendered MP4 binaries are stripped client-side and kept in IndexedDB; Firestore documents store compact metadata and scene specs only.

## 2. Example Payloads & Dirty Dozen Verification Matrix
1. **Unauthenticated read/write** → DENIED (`request.auth == null`).
2. **Unverified email token** → DENIED (`request.auth.token.email_verified != true`).
3. **Cross-user read/list/write** (`userA` accessing `/users/userB/projects/...`) → DENIED (`isVerifiedOwner(userId)` fails).
4. **User profile enumeration (`list /users`)** → DENIED (`allow list: if false;`).
5. **Shadow field injection on create** (adding `isAdmin: true`) → DENIED (`hasOnly(...)` fails).
6. **Owner UID spoofing on create/update** (`ownerId: 'victim'`) → DENIED (`ownerId == request.auth.uid` and immutable check).
7. **Timestamp forgery** (`updatedAt: '2020-01-01'`) → DENIED (`updatedAt == request.time`).
8. **ID poisoning** (`projectId` containing spaces, slashes, or 200+ chars) → DENIED (`isValidId` regex + max length).
9. **Oversized strings / Denial-of-Wallet** (`rawInput` > 12000 chars or `title` > 140 chars) → DENIED (`.size() <= MAX`).
10. **Unbounded array / wrong element type** (`beats.size() > 20` or `beats: ["bad"]`) → DENIED (`size` + `[0] is map`).
11. **Orphaned subcollection write** (writing project before `/users/{uid}` exists) → DENIED (Master Gate `exists(...)`).
12. **Client-side status/field tampering outside allowed keys** (modifying `id`, `ownerId`, or `createdAt` on update) → DENIED (`affectedKeys().hasOnly(...)`).

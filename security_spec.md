# Swiggy Campus Connect — Firestore Security Specification

## 1. Architecture & Isolation Principles
- **Default-Deny Root**: `match /{document=**} { allow read, write: if false; }` locks all unmatched collections.
- **Phase 1 & Phase 2 Strict Separation**:
  - `phase1_summary/{docId}` and `phase1_votes/{voteId}` hold preserved Phase 1 records (`update, delete: if false` on `phase1_votes`, admin-only `phase1_votes` reads and writes).
  - `phase2_votes/{uid}` holds Phase 2 evaluations strictly keyed by the verified student UID (`request.auth.uid`), with `!exists(...)` and `allow update, delete: if false` to guarantee one immutable vote per verified student.
- **₹10 Voting Reward Cap & Isolation**:
  - `reward_claims/{uid}` requires `exists(/databases/$(database)/documents/phase2_votes/$(uid))` so only verified Phase 2 voters can claim once.
  - `reward_meta/counter` enforces `claimedCount <= 100` atomically via `getAfter` and `existsAfter`.
  - Financial payout fields (`upiId`, `qrImageData`, `bankingName`, `emailId`) are strictly restricted to `isOwner(uid) || isAdmin()`, never listable publicly.
- **Admin Authorization**:
  - Verified Google account (`request.auth.token.email_verified == true`) matching `snehith.agentesports@gmail.com` or an explicitly provisioned `/admins/{uid}` document.

## 2. Collection Schema & Rules Matrix

| Collection | Read (`get` / `list`) | Create | Update | Delete |
| :--- | :--- | :--- | :--- | :--- |
| `/admins/{adminUid}` | Owner or Admin (`get`), Admin (`list`) | Denied | Denied | Denied |
| `/users/{uid}` | Owner or Admin (`get`), Admin (`list`) | Verified owner, strict keys & server timestamps | Verified owner/admin (`displayName`, `college`, `updatedAt`) | Admin only |
| `/site_config/{docId}` | Public (`get`), Admin (`list`) | Admin only, validated site config + `votingOpenAt` + `votingStatus` | Admin only, validated site config + `votingStatus` | Denied |
| `/phase1_summary/{docId}` | Valid ID (`get`), Admin (`list`) | Admin only, validated stats | Admin only, validated stats | Denied |
| `/phase1_votes/{voteId}` | Admin only | Admin only | Denied | Denied |
| `/phase2_votes/{uid}` | Owner or Admin (`get`), Admin (`list`) | Verified owner, `!exists`, `termsAccepted == true`, `votingStatus != 'stopped'`, atomic `device_votes` lock, `submittedAt == request.time` | Denied (immutable) | Admin only |
| `/device_votes/{deviceId}` | Verified user (`get`), Admin (`list`) | Verified user (`!exists`, `voterUid == auth.uid`, `existsAfter(phase2_votes/{uid})`) | Denied | Admin only |
| `/student_feedback/{uid}` | Owner or Admin (`get`), Admin (`list`) | Verified voter (`exists(phase2_votes/{uid})`), owner only | Verified owner (`message`, `updatedAt` only) | Admin only |
| `/reward_meta/{docId}` | Valid ID (`get`), Admin (`list`) | Verified user (`claimedCount == 1`) with atomic claim or Admin | Atomic `+1` up to `maxClaims` with `existsAfter(reward_claims/{uid})` or Admin | Denied |
| `/reward_claims/{uid}` | Owner or Admin (`get`), Admin (`list`) | Verified owner who voted, `paymentStatus == 'Pending'`, matches counter amount & number, QR <= 700KB (720p) | Admin only (`paymentStatus`, `transactionRef`, `mailSent`, `mailSentAt`, `updatedAt`) | Admin only |
| `/group_orders/{groupId}` | Signed-in (`get`), Host or Admin (`list`) | Verified host (`hostUid == auth.uid`), `status == 'open'` | Admin or Host (`open` -> `placed` only) | Admin only |
| `/group_orders/{groupId}/items/{itemId}` | Signed-in (when parent valid) | Verified user (`addedByUid == auth.uid`) while parent `status == 'open'` | Admin or item creator (`quantity` only) while `open` | Admin or creator while `open` |
| `/demo_orders/{orderId}` | Owner or Admin | Verified owner (`studentUid == auth.uid`) | Admin or owner advancing `stageIndex` monotonically | Admin only |

# 2KCom Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Root**: Every unmatched document path is rejected (`allow read, write: if false`).
2. **Email-Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Path ID Poisoning Guard**: Every single-document target checks `isValidId(...)` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars).
4. **Master Gate**: Subcollections under `/users/{userId}/workspaces/{workspaceId}/...` verify parent workspace ownership via `get(/databases/$(database)/documents/users/$(userId)/workspaces/$(workspaceId)).data.ownerId == request.auth.uid`.
5. **PII Isolation**: User email lives exclusively at `/users/{userId}/private/info`, accessible only by `isOwner(userId)` or `isAdmin()`.
6. **Temporal & Immutable Integrity**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt`, `id`, `ownerId`, `workspaceId`, and `uid` are immutable on update.
7. **Terminal State Locking**: Once a repair `outcome` reaches `'completed'` or `'returned_unrepaired'`, or a calendar link `status` reaches `'completed'`/`'cancelled'`, non-admin updates are rejected.

## 2. The "Dirty Dozen" Payloads (All Expected `PERMISSION_DENIED`)
1. Unauthenticated read/write to `/users/u1/workspaces/ws1`.
2. Unverified email token (`email_verified: false`) even when email matches bootstrapped admin.
3. Cross-user read (`uid = "u2"` reading `/users/u1/private/info`).
4. Cross-user `list` query without owner filter on `/users/u1/workspaces`.
5. Self-privilege escalation: non-admin creating `/admins/u2` with `{ uid: "u2", role: "admin" }`.
6. Path ID poisoning: creating `/users/u1/workspaces/../../evil` or 200-char ID.
7. Shadow/Ghost field injection on create: `{ ..., isAdmin: true }`.
8. Ghost field injection on update: updating `storeName` while also injecting `extraField: 1`.
9. Identity spoofing: setting `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
10. Client-forged timestamps: `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time`.
11. Terminal state tampering: changing a repair ticket back to `outcome: "active"` after `outcome == "completed"`.
12. Orphaned subcollection write: creating `/users/u1/workspaces/nonexistent/repairs/r1` without an existing parent workspace.

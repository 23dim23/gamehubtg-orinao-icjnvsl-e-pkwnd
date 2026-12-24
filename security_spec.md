# Security Specification — NEXUS PLAY Firestore Rules

## 1. Data Invariants
1. **Owner-Only Private Data**: `/users/{userId}` and all subcollections (`inventory`, `achievements`, `transactions`, `sessions`, `gameLinks`) are strictly isolated to `request.auth.uid == userId` (with `email_verified == true`) or verified admin (`karpenkoov32@gmail.com`).
2. **PII Isolation**: No email, phone, or auth tokens are stored in `/leaderboard/{userId}` or `/games/{gameId}`.
3. **Immutable Audit Logs**: `transactions`, `achievements`, and terminal `sessions` (`completed`/`rejected`/`aborted`) cannot be updated or deleted by clients.
4. **Master Gate & Identity Sync**: Every subcollection write validates `ownerUid == request.auth.uid` and verifies the parent `/users/{userId}` exists (`exists(/databases/$(database)/documents/users/$(userId))`).
5. **Bounded Types & Strict Keys**: Every document enforces `hasAll`, `hasOnly`, `isValidId()`, string `.size()` limits, numeric range limits, and server `request.time` timestamps.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Cross-user profile read**: User B reads `/users/userA`.
2. **Shadow field injection on profile create**: `{"ownerUid": "userA", ..., "isAdmin": true}`.
3. **Identity spoofing**: User A creates `/users/userA` with `"ownerUid": "userB"`.
4. **Unverified email write**: Token with `email_verified: false` writes to `/users/userA`.
5. **Spoofed admin email**: Token with `email: "karpenkoov32@gmail.com"` and `email_verified: false` writes to `/games/neighbor`.
6. **Client-forged timestamp**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
7. **ID poisoning**: Document ID longer than 128 chars or containing spaces/slashes.
8. **Mutation of immutable `transactions` doc**: User A tries `update` or `delete` on `/users/userA/transactions/tx_1`.
9. **Mutation of terminal `sessions` doc**: User A modifies `score` on a `completed` session.
10. **Non-admin editing global `/games` registry**: Regular user updates `/games/neighbor`.
11. **Value poisoning on leaderboard**: User A updates `/leaderboard/userA` with `xp: "999999999"` (string) or `xp: 1000000000` (above max).
12. **Unbounded/blanket list scraping**: Querying `/users` list collection directly or querying `/leaderboard` with `limit > 50`.

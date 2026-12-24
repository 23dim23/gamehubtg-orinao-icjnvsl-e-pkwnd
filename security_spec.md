# Security Specification — NEXUS PLAY Firestore Rules

## 1. Data Invariants
1. **Owner-Only Private Data**: `/users/{userId}` and all subcollections (`inventory`, `achievements`, `transactions`, `sessions`, `gameLinks`) are strictly isolated to verified owners (`email_verified == true` OR server-minted Telegram Custom Token with `firebase.sign_in_provider == 'custom'`, `provider == 'telegram'`, `telegram_id is int`, and `userId == 'tg_' + string(telegram_id)`) or verified admin (`karpenkoov32@gmail.com`).
2. **PII Isolation**: No email, phone, or auth tokens are stored in `/leaderboard/{userId}` or `/games/{gameId}`.
3. **Immutable Audit Logs**: `transactions`, `achievements`, and terminal `sessions` (`completed`/`rejected`/`aborted`) cannot be updated or deleted by clients.
4. **Master Gate & Identity Sync**: Every subcollection write validates `ownerUid == request.auth.uid` and verifies the parent `/users/{userId}` exists (`exists(/databases/$(database)/documents/users/$(userId))`).
5. **Bounded Types & Strict Keys**: Every document enforces `hasAll`, `hasOnly`, `isValidId()`, string `.size()` limits, numeric range limits, and server `request.time` timestamps.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Cross-user profile read**: User B reads `/users/userA` or `tg_111` reads `/users/tg_222`.
2. **Shadow field injection on profile create**: `{"ownerUid": "tg_111", ..., "isAdmin": true}`.
3. **Identity spoofing**: `tg_111` creates `/users/tg_111` with `"ownerUid": "tg_222"` or `"telegramId": 222`.
4. **Unverified email write**: Token with `email_verified: false` (and no Telegram custom claim) writes to `/users/userA`.
5. **Spoofed admin email**: Token with `email: "karpenkoov32@gmail.com"` and `email_verified: false` writes to `/games/neighbor`.
6. **Client-forged timestamp**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
7. **ID poisoning**: Document ID longer than 128 chars or containing spaces/slashes.
8. **Mutation of immutable `transactions` doc**: User A tries `update` or `delete` on `/users/tg_111/transactions/tx_1`.
9. **Mutation of terminal `sessions` doc**: User A modifies `score` on a `completed` session.
10. **Non-admin editing global `/games` registry**: Regular or Telegram user updates `/games/neighbor`.
11. **Value poisoning on leaderboard**: User A updates `/leaderboard/tg_111` with `xp: "999999999"` (string) or `xp: 1000000000` (above max).
12. **Unbounded/blanket list scraping**: Querying `/users` list collection directly or querying `/leaderboard` with `limit > 50`.
13. **Unauthenticated Telegram ID guess**: Client with `request.auth == null` attempts to read/write `/users/tg_123456`.

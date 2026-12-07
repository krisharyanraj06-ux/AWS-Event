# Firestore Security Specification — AWS Student Builder Group

## 1. Data Invariants
1. **Default Deny**: Every unmatched path under `/databases/{database}/documents` is explicitly denied for both reads and writes.
2. **Verified Admin Authority**: Admin privileges require `request.auth != null && request.auth.token.email_verified == true` AND either matching the bootstrapped owner email (`krisharyanraj06@gmail.com`) or existing in `/admins/{request.auth.uid}`.
3. **No Self-Assigned Admin Roles**: A newly registered user creating `/profiles/{uid}` MUST set `role == 'participant'` unless already verified as an admin, and cannot modify `role` on update unless they are an admin.
4. **Private Suggestions**: Any visitor may submit a validated suggestion document to `/suggestions/{suggestionId}` with `status == 'new'`, empty `adminNotes`, and `createdAt == request.time`. Public/non-admin users can NEVER `get`, `list`, `update`, or `delete` any suggestion.
5. **Published-Only Public Lists**: Non-admin visitors can only `get` or `list` documents in `teams`, `leaderboard`, `winners`, `services`, and `announcements` where `resource.data.published == true`.
6. **Temporal Integrity**: All `createdAt` fields equal `request.time` on creation and remain immutable on update; all `updatedAt` fields equal `request.time` on both creation and update.
7. **Volumetric & Regex Guardrails**: All document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 128`. Every string enforces explicit `.size()` bounds and every array enforces `.size() <= MAX` plus first-element type validation.
8. **PII Isolation**: `/profiles/{userId}`, `/admins/{userId}`, and `/activity_logs/{logId}` are never publicly readable; profiles and admin grants are accessible only to the owning user or an admin, and activity logs strictly to admins.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Self-Assigned Admin Escalation**: Authenticated non-admin creates `/profiles/attacker` with `{ role: "admin", ... }`.
2. **Profile Role Tampering**: Authenticated non-admin updates `/profiles/attacker` setting `role: "admin"`.
3. **Spoofed Unverified Admin Email**: User token has `email: "krisharyanraj06@gmail.com"` with `email_verified: false` attempting write to `/events/main`.
4. **Shadow Field Injection**: Admin or public visitor submits extra ghost field `isVerified: true` on `/suggestions/s1` or `/teams/t1`.
5. **Public Suggestion Scraping**: Unauthenticated or participant user calls `get` or `list` on `/suggestions`.
6. **Suggestion Status Spoofing**: Public visitor creates `/suggestions/s2` with `status: "reviewed"` or non-empty `adminNotes`.
7. **Oversized Message / Denial of Wallet**: Public visitor creates `/suggestions/s3` with a 5,000-character `message` (limit: 1,500) or 200-char `suggestionId`.
8. **Score Tampering by Participant**: Non-admin authenticated user updates `/leaderboard/team-1` changing `totalScore: 9999`.
9. **Unpublished Winner Leak**: Public visitor queries `list` on `/winners` without `where('published', '==', true)` or reads an unpublished winner doc.
10. **Client-Forged Timestamp**: Admin creates `/teams/t2` with `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
11. **Immutable Timestamp Tampering**: Admin updates `/teams/t1` altering `createdAt`.
12. **PII Blanket Read**: Authenticated non-admin reads `/profiles/anotherUser` or lists `/profiles`.

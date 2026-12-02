# Security Specification — Dav I Portfolio Manager

## 1. Data Invariants
1. **Strict Multi-Tenant Ownership**: Every `Property`, `Unit`, `Application`, and `Certification` belongs to an authenticated verified user (`ownerId == request.auth.uid`). No cross-tenant reads or list scraping are permitted.
2. **Master Gate Relational Integrity**: No `Unit`, `Application`, or `Certification` may be created or updated unless its parent `Property` document exists in Firestore and is owned by `request.auth.uid` (verified via `get()`). Furthermore, every `Certification` must reference an existing `Unit` owned by `request.auth.uid`.
3. **PII & Role Isolation**: `users/{userId}` contains email/displayName PII and is strictly readable/writable only by `userId == request.auth.uid` or a verified admin (`crisis80215@gmail.com` with `email_verified == true` or `/admins/$(uid)`). Self-registration cannot assign `role: 'admin'`.
4. **Immutable Ownership & Timestamps**: `ownerId`, `propertyId`, and `createdAt` cannot change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **Terminal State Locking**: Once an `Application` reaches `LEASED` or `REJECTED`, or a `Certification` reaches `COMPLETED`, updates are denied unless performed by an admin (`isAdmin()`).
6. **Zero Shadow Fields & Bounded Strings/Arrays**: All creates enforce `keys().hasAll(...) && keys().hasOnly(...)`; all updates enforce `affectedKeys().hasOnly(...)` per named action and re-run `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Shadow Field Injection on Property Create**: `{ ..., "isVerified": true }` -> Rejected by `keys().hasOnly(...)`.
2. **Identity Spoofing on Application Create**: `{ ..., "ownerId": "victim_uid" }` -> Rejected by `data.ownerId == request.auth.uid`.
3. **Role Escalation on User Signup**: `/users/{uid}` create with `{ "role": "admin" }` by non-admin -> Rejected by `data.role == 'manager'`.
4. **Orphaned Unit Create**: `/units/{id}` referencing non-existent `propertyId: "fake_prop"` -> Rejected by Master Gate `exists(/properties/fake_prop)`.
5. **Cross-Tenant Unit Attachment**: `/units/{id}` with `ownerId: callerUid` referencing `propertyId` owned by another user -> Rejected by `get(/properties/$(propertyId)).data.ownerId == request.auth.uid`.
6. **Email Spoof Admin Bypass**: User with `email: "crisis80215@gmail.com"` and `email_verified: false` reading another user's `/users/{otherUid}` -> Rejected by `request.auth.token.email_verified == true`.
7. **ID Poisoning**: Document ID > 128 chars or containing `/` / `$` -> Rejected by `isValidId()`.
8. **Backdated Timestamp Forgery**: Property create with `createdAt: "2020-01-01T00:00:00Z"` -> Rejected by `incoming().createdAt == request.time`.
9. **Terminal State Override**: Updating a `LEASED` application back to `DRAFT` as regular manager -> Rejected by `existing().status != 'LEASED'`.
10. **Value Poisoning on Whitelisted Update Key**: Updating `unit.contractRent` to a string `"free"` -> Rejected because `isValidUnit(incoming())` wraps the entire `allow update` block.
11. **Unbounded Array / Resource Exhaustion**: Sending 100 entries in `application.members` or a 10KB string in `unitNumber` -> Rejected by `size()` bounds.
12. **Blanket List Query Scraping**: Querying `collection(db, 'applications')` without `where('ownerId', '==', uid)` -> Rejected by `allow list: if isSignedIn() && resource.data.ownerId == request.auth.uid`.

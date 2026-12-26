# Bucket List — Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to the authenticated user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. All writes require `request.auth.token.email_verified == true`.
3. `cities`, `legs`, and `pins` can only be created or modified when their parent `/users/{userId}/trips/{tripId}` document exists and is owned by `request.auth.uid` (Master Gate).
4. Document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
5. `ownerId`, `tripId`, `cityId`, `fromCityId`, `toCityId`, and `createdAt` are immutable after creation.
6. All `createdAt` and `updatedAt` fields must equal `request.time`.
7. Numeric costs must be non-negative and `<= 10000000`; coordinates must be valid (`latitude` in `[-85, 85]`, `longitude` in `[-180, 180]`); all strings enforce strict `.size()` upper bounds matching `firebase-blueprint.json`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Cross-user trip read**: User B attempts `get` on `/users/userA/trips/trip_1`.
2. **Cross-user list scraping**: User B attempts `list` on `/users/userA/trips`.
3. **Unverified email write**: User with `email_verified: false` creates `/users/userA/trips/trip_1`.
4. **Owner ID spoofing**: User A creates `/users/userA/trips/trip_1` with `{ ownerId: "userB", ... }`.
5. **Shadow field injection**: User A creates a trip with an extra `{ isAdmin: true }` field.
6. **ID poisoning**: User A creates a city with a 200-character or space-containing `cityId`.
7. **Orphaned subcollection write**: User A creates `/users/userA/trips/nonexistent/cities/city_1`.
8. **Immutable field mutation**: User A updates `trip_1` attempting to alter `createdAt` or `ownerId`.
9. **Client timestamp forgery**: User A creates a pin with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
10. **Cost poisoning**: User A updates a transit leg with `cost: -500` or `cost: 999999999`.
11. **Invalid enum value**: User A creates a leg with `mode: "submarine"` or currency `"XYZ"`.
12. **String payload DoS**: User A updates a pin with a 5,000-character `notes` string exceeding `maxLength: 1200`.

# Security Specification (Firestore Rules)

## 1. Data Invariants
1. Every document in `/users/{userId}` and its subcollections (`accounts`, `transactions`, `loans`, `subscriptions`, `budgets`) strictly belongs to `userId == request.auth.uid` and requires `request.auth.token.email_verified == true`.
2. Every subcollection document contains an immutable `ownerId` matching `request.auth.uid` and `userId`.
3. `createdAt` is immutable and strictly equals `request.time` on creation; `updatedAt` strictly equals `request.time` on create and update.
4. No arbitrary/shadow fields are permitted (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
5. All string fields enforce explicit `.size()` bounds; all ID path variables enforce `isValidId()`.
6. Every subscription references an existing account (`accountId`) owned by the same user (`existsAfter` check).
7. Workspace `securitySettings` only stores a bounded SHA-256 `pinHash` (never plaintext PIN), `pinEnabled` boolean, and `inactivityMinutes` in `[1, 120]`; `weeklyReportSettings` validates booleans and bounded optional `lastDeliveredWeekKey` / `recipientEmail` strings; `alertSettings` validates bounded `daysBeforeDue`, `maxDebtToIncomePct`, and boolean alert/push toggles (`enableLoanPushNotifications`, `notifyOverdueLoansPush`).
8. Transactions support verified-owner updates on explicit user-editable fields (`date`, `description`, `amount`, `type`, `category`, `accountId`, `currency`, `recurring`, `notes`, `tags`, `receiptDataUrl`, `updatedAt`) with immutable `ownerId` and `createdAt`, bounded `notes` (<=250 chars), bounded `tags` (<=10 items), and optional compressed image `receiptDataUrl` (<=140000 chars, valid image data URI); transfer records enforce optional `isTransfer` bool and bounded `transferGroupId` / `transferAccountId` (<=128 chars).
9. Workspace `goals` array stores up to 20 savings goal objects; `quickTemplates` stores up to 20 presets; `recurringRules` stores up to 30 rules; `customCategories` stores up to 40 custom category objects; `categorizationRules` stores up to 50 auto-categorization rules; `exchangeRates` restricts keys to supported ISO currency codes (`USD`, `NIO`) with strictly positive numeric multipliers; accounts, loans, and transactions allow optional `currency` constrained to `USD` or `NIO`.
10. Loans allow optional bounded `phone` (<=32 chars), `currency` enum, `tags` (<=10 items), and optional compressed image `receiptDataUrl` (<=140000 chars, valid image data URI).

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/{uid}/accounts/{id}` or `/users/{uid}/subscriptions/{id}`.
2. Cross-tenant read/list on `/users/{otherUid}/transactions` or `/users/{otherUid}/subscriptions` by another signed-in user.
3. Unverified email write (`email_verified == false`) on `/users/{uid}/loans/{id}` or `/users/{uid}/subscriptions/{id}`.
4. Shadow field injection (`isAdmin: true` or `extraField: 1`) on account or subscription creation.
5. Identity spoofing (`ownerId: 'victimUid'`) inside `/users/{uid}/subscriptions/{id}`.
6. Mutating immutable `ownerId` or `createdAt` during an account, loan, or subscription update.
7. Client-forged `updatedAt` timestamp (`updatedAt != request.time`) on update.
8. Oversized string DoS (`name.size() > 80` or `description.size() > 140`).
9. Invalid document ID poisoning (`subscriptionId = "bad/id.."` or length > 128).
10. Invalid enum value (`direction: "steal"`, `cycle: "daily_hack"`, or `status: "free"`).
11. Negative or zero loan principal / subscription / transaction amount (`amount <= 0`) or invalid `billingDay` (`< 1 || > 31`).
12. Unbounded array injection (`installments.size() > 360` or `dismissedAlertIds.size() > 200`) or orphaned `accountId` on subscription creation.

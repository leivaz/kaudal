# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unauthenticated AI Endpoint | `api/receipts/scan.ts` & `server.ts` | 125 & 120 | The receipt scanning route did not verify caller authentication or rate-limit requests, which would let unauthenticated visitors consume `GEMINI_API_KEY` quota if enabled in production. | High | Fixed | Added server-side Firebase ID token verification (requiring an active, email-verified user) plus a per-user 15 req/min rate limit, and attached the user's Bearer token from `TransactionAndDataModals.tsx`. |
| Spreadsheet Formula Injection | `src/utils/financeMath.ts` & `src/utils/weeklyReport.ts` | 880 & 355 | Exported CSV cells starting with `=`, `+`, `-`, `@`, tab, or carriage return were written raw into CSV files, allowing malicious imported descriptions to execute as formulas in Excel or Google Sheets. | Medium | Fixed | Added `neutralizeCsvCell` to prefix dangerous leading characters on non-numeric cells with a literal apostrophe (`'`) while keeping negative numbers untouched. |
| Unsafe Receipt Data URI Validation | `src/services/firestoreSync.ts`, `src/App.tsx`, `src/components/TransactionAndDataModals.tsx` | 373, 199 & 965 | Nested loan payment receipts, JSON backup imports, and local cache hydration accepted any `data:image/` prefix (including `data:image/svg+xml`) and unbounded backup files. | Medium | Fixed | Added `sanitizeSafeImageDataUrl` in `src/utils/imageCompress.ts` enforcing strict base64 `jpeg`/`png`/`webp` data URIs (`<= 140 KB`) across Firestore sync, cache hydration, and JSON imports (plus a 10 MB JSON file cap). |
| Leftover Local Cache on Sign-Out | `src/App.tsx` | 1172 | Explicitly signing out cleared the last-UID pointer and PIN state, but left `kaudal-cache-v1-<uid>` financial data in browser `localStorage` on shared devices. | Medium | Fixed | Updated `handleSignOut` to also delete the signed-out user's `kaudal-cache-v1-<uid>` entry from `localStorage`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Per-User Database Isolation | `firestore.rules` | Global deny-all default (`/{document=**}`) with strict `request.auth.uid == userId` and `email_verified == true` checks on writes, immutable `ownerId`/`createdAt`, `request.time` validation, and strict field whitelisting. |
| API Keys & Secrets | `server.ts` & `api/receipts/scan.ts` | `GEMINI_API_KEY` is read strictly from server-side `process.env` and never bundled into the client or stored in the repository. |
| HTML & Script Injection | `src/**` | All user-entered data (descriptions, notes, counterparties, tags) is rendered via React text bindings with zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or unsafe `window.open` sinks. |
| Local PIN & Biometrics | `src/utils/securityPin.ts` & `src/utils/biometricAuth.ts` | PIN uses per-UID salted SHA-256 hashing with attempt cooldown and Google revalidation fallback; biometrics use WebAuthn platform authenticators (`userVerification: 'required'`). |
| HTTP Headers | `vercel.json` | Adds `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict `no-cache` headers on service workers and `index.html`. |

## PoC Verification

### Unauthenticated Access to `/api/receipts/scan`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In Check & Rate Limit |
| Impact | High |
| Affected File | `api/receipts/scan.ts:125` and `server.ts:120` |
| Test Scenario | `POST /api/receipts/scan` sent without an `Authorization: Bearer <token>` header or with a forged token. |

#### How It Was Fixed
Both the Vercel serverless handler (`api/receipts/scan.ts`) and Express server (`server.ts`) now call `verifyFirebaseUser` before parsing the image payload or invoking `@google/genai`, validating the Firebase ID token against Firebase Identity Toolkit and enforcing a 15-requests/minute limit per `uid`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/receipts/scan` enters handler (`api/receipts/scan.ts:125` / `server.ts:120`) | Request enters auth check |
| 2 | `verifyFirebaseUser(req.headers.authorization)` checks for `Bearer <token>` (`<= 8192` chars) and verifies `localId`, `!disabled`, and `emailVerified === true` via Identity Toolkit | Missing/invalid token returns `401`; unverified/disabled returns `403` |
| 3 | Excess bursts from a valid `uid` hit `isRateLimited(authResult.uid)` | Returns `429` before body parsing or Gemini API call |

#### Conclusion
**Fix Verified** - Anonymous visitors cannot invoke the receipt scanning endpoint or consume server-side Gemini quota.

---

### CSV Formula Injection in Financial Exports
#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `src/utils/financeMath.ts:880` and `src/utils/weeklyReport.ts:355` |
| Test Scenario | Exporting a transaction whose description is `=HYPERLINK("https://evil.example","Click")` or `+1+1`. |

#### How It Was Fixed
Added `neutralizeCsvCell` in `src/utils/financeMath.ts` and applied it in both `exportToCSV` and `exportWeeklyReportCSV`. Non-numeric cells beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'` while valid numeric amounts remain unquoted numbers.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Transaction description `=HYPERLINK(...)` is passed into `exportToCSV` or `exportWeeklyReportCSV` | Cell enters `neutralizeCsvCell` |
| 2 | `isPureNumber` evaluates `false`; regex `/^[=+\-@\t\r]/` matches leading `=` (`src/utils/financeMath.ts:887`) | Returns `'=HYPERLINK(...)` |
| 3 | Resulting CSV contains `"'=HYPERLINK(...)"` | **Handled Safely** as literal text in Excel/Sheets |

#### Conclusion
**Fix Verified** - Crafted formula strings in transaction descriptions or imported backups are neutralized before CSV download.

---

### Unsafe Receipt Image Data URI on Backup Import & Payment History
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Data URI Scheme |
| Impact | Medium |
| Affected File | `src/utils/imageCompress.ts:4`, `src/services/firestoreSync.ts:419`, `src/App.tsx:200`, `src/components/TransactionAndDataModals.tsx:965` |
| Test Scenario | Importing a JSON backup containing `"receiptDataUrl": "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+"` inside a transaction or loan installment payment. |

#### How It Was Fixed
Introduced `sanitizeSafeImageDataUrl` requiring an exact `^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$` match within 140 KB and applied it across JSON backup imports, local cache hydration, and Firestore read/write paths.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | JSON backup enters `DataBackupModal.handleFileChange` (`src/components/TransactionAndDataModals.tsx:958`) | File size (`<= 10 MB`) and JSON structure are checked |
| 2 | Each transaction, loan, and nested `installments[].payments[]` passes through `sanitizeSafeImageDataUrl` | `data:image/svg+xml...` fails `SAFE_RECEIPT_DATA_URL_RE` (`src/utils/imageCompress.ts:1`) |
| 3 | `receiptDataUrl` resolves to `undefined` and is stripped before state/Firestore sync | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only compressed raster images (`jpeg`, `png`, `webp`) can enter receipt state or Firestore storage.

---

### Residual Local Cache After Sign-Out
#### Summary
| Field | Value |
|---|---|
| Issue Type | Shared-Device Local Data Exposure |
| Impact | Medium |
| Affected File | `src/App.tsx:1172` |
| Test Scenario | User A clicks "Cerrar sesión" on a shared computer and another person inspects browser `localStorage` or signs in afterward. |

#### How It Was Fixed
Updated `handleSignOut` (`src/App.tsx:1172`) to remove `kaudal-cache-v1-<uid>` alongside `kaudal-last-uid-v1` and PIN session keys before calling `signOut(auth)`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in user triggers `handleSignOut` (`src/App.tsx:1172`) | Captures `user.uid` |
| 2 | `localStorage.removeItem(\`${CACHE_PREFIX}${uid}\`)` executes (`src/App.tsx:1174`) | Cached accounts, balances, loans, and receipts are removed |
| 3 | `signOut(auth)` terminates Firebase session | **Handled Safely** |

#### Conclusion
**Fix Verified** - Signing out leaves zero cached financial records for that user in browser storage.

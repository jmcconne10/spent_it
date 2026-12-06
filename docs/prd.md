# Product Requirements Document — Spent It (v1)

## Problem Statement

When Joe or Robin buys something at a multi-category store like Walmart, Target, or Costco, the bank statement later shows only a merchant code and total dollar amount. Days later in Monarch Money, neither person remembers what was purchased or which budget category it belongs to. Existing workarounds require opening an app, navigating forms, or remembering details until reconciliation time—too much friction to stick.

## Solution

**Spent It** is a private, iPhone-only companion app for Monarch Money that makes recording a purchase effortless: say one sentence to Siri right after paying (`"Hey Siri, Spent It — just went to Walmart, about $50 on sporting equipment for the kids"`), and the app handles the rest. It saves the spoken note instantly, parses it into structured purchase details using on-device Apple Intelligence (or Gemini via Firebase AI Logic on unsupported iPhones), waits for the corresponding posted expense to appear in Monarch Money, and writes the right category, a clean note, and a per-person tag onto the transaction automatically.

---

## User Stories

### Capture
1. As Robin, I want to trigger Siri hands-free (`"Hey Siri, Spent It"`) and speak one sentence about a purchase without opening the app or unlocking with Face ID, so that logging a purchase takes seconds even in a parking lot or car.
2. As a user, I want Siri to save my raw spoken text locally right away and immediately confirm `"Saved"`, so that flaky cell reception or slow AI parsing never loses my note or times out Siri.
3. As a user, I want to log a purchase inside the app via voice dictation or typed text (Quick Add), so that I have an easy fallback when Siri isn't convenient.
4. As a user, I want to speak approximate dollar amounts (`"about $50"`) or omit the amount entirely, so that I don't have to pull out a receipt to log a note.
5. As a user, I want to mention when a purchase happened (`"Yesterday at Target..."`), so that late notes still match the right transaction window.

### Parsing & Category Guide
6. As a user with an Apple Intelligence-capable iPhone, I want my spoken note parsed on-device using Apple Foundation Models, so that parsing is private, fast, and works offline.
7. As a user whose iPhone does not support Apple Intelligence, I want my spoken note parsed automatically using Gemini via Firebase AI Logic protected by App Check, so that I get the exact same experience without embedding a raw API key.
8. As a user, I want the parser to pick strictly from my real Monarch Money categories guided by my markdown base category guide, so that categories always match my budget taxonomy.
9. As a user, I want multi-category spoken notes in v1 to choose the primary category and describe the remaining items in the Monarch note, so that no detail is lost before v2 splits arrive.
10. As a user, I want the note written to Monarch to be cleaned and concise while my exact spoken sentence remains visible inside Spent It, so that Monarch stays tidy without losing original context.
11. As a user, I want to view my base category guide and import an updated markdown file from iOS Files or the Share Sheet in Settings, so that I can refine category accuracy without shipping a new TestFlight build.
12. As a user, I want notes that the parser cannot understand (missing store or valid category) to stay saved in red as `"Needs review"` instead of writing bad data to Monarch, so that I can fix them later.

### Monarch Integration & Matching
13. As Joe or Robin, I want to sign in with my own Monarch household account (supporting both authenticator-app TOTP and email/SMS MFA codes) with only the session token stored in iOS Keychain, so that credentials stay secure and actions are attributed to my account.
14. As a user, I want Spent It to automatically derive my per-person tag (`"Joe's note"` / `"Robin's note"`) from my signed-in Monarch profile and create it in Monarch if missing, so that onboarding requires no manual Monarch setup.
15. As a household member, I want Spent It to re-fetch a candidate transaction right before claiming and skip it if it already carries any `"*'s note"` tag, so that Joe's phone and Robin's phone never overwrite each other's notes.
16. As a user, I want automatic matching to run on app open and during iOS Background App Refresh across posted expense transactions from 7 days before to 10 days after the purchase date, so that matches happen automatically without manual syncing.
17. As a user, I want pending charges, income, credit card payments, internal transfers, and refunds ignored by automatic matching, so that notes only attach to settled purchases.
18. As a user, I want bank statement merchant codes (like `WM SUPERCENTER #1234` or `AMZN MKTP`) matched reliably to spoken store names using a bundled alias table and fuzzy matching, so that everyday stores match accurately.
19. As a user, I want Spent It to append its note below any pre-existing Monarch note text rather than overwriting it, so that existing memos or notes are never lost.
20. As a user, I want a permanent link stored between a matched note and its Monarch transaction ID, so that later edits update that exact transaction directly without re-matching.
21. As a user, I want ambiguous ties to link the best guess, turn **on** Monarch's built-in **Needs Review** toggle, and show the entry in red in Spent It, so that uncertain matches are flagged in both places without cluttering Monarch with extra tags.
22. As a user, I want a note that finds no match after 10 days to turn red as `"Never matched"`, so that I know it needs attention.

### Today Log, Editing & Error Visibility
23. As a user, I want Face ID (with passcode fallback) to unlock the Spent It app UI, so that my purchase log and Monarch connection stay private on my phone.
24. As a user, I want the home screen to show **Needs Attention** (all unresolved red items from any date pinned at top), **Today**, and **Recent** (back to the earlier of 14 days ago or the 1st of the current month), so that I see today's notes first, never miss older red flags, and can review the current budget month.
25. As a user, I want a red banner at the top of the home screen whenever Monarch login or matching fails — telling me what failed, when it last worked, and offering one-tap re-login if the session expired — so that sync issues never fail silently.
26. As a user, I want to tap any entry to edit its store, amount, category, or note (syncing edits straight to Monarch if already matched), so that corrections are fast.
27. As a user, I want to tap any entry (pending, matched, tie, or `"Never matched"`) to manually pick or switch its Monarch transaction from the 7-day-back / 10-day-forward window, reverting the old transaction back to its pre-claim state and clearing Needs Review when resolved, so that fixing a tie or wrong match is clean.
28. As a user, I want deleting a matched entry from Spent It to also revert its linked Monarch transaction back to its pre-claim category, note, tags, and Needs Review state, so that accidental entries undo cleanly in one step.

---

## Implementation Decisions

### Module Architecture & Seams
The codebase is structured around narrow, testable interfaces with pure TypeScript domain logic isolated from I/O, network, and native bridges:

- **Monarch Client (`MonarchClient` interface):** Isolates all communication with Monarch's private GraphQL API (`api.monarch.com/graphql`) into one module. Exposes:
  - Authenticate with email, password, and MFA challenge (TOTP or email/SMS OTP) returning a session token.
  - Fetch signed-in user profile (`me`) to derive first name / default tag.
  - Fetch categories and tags; create tag if missing.
  - Fetch transactions by date range (including `pending`, amount/sign, merchant, category, notes, tags, `needsReview`) and fetch a single transaction by ID (for pre-claim re-fetch).
  - Update a transaction's category, note, tags, and `needsReview` flag.
- **Note Parser (`NoteParser` interface + Validator):** Both engines sit behind a single contract accepting `(rawText, capturedAt, categories, baseCategoryGuide)` and returning a validated `ParsedPurchase`:
  - `store: string`
  - `approximateAmount: number | null`
  - `purchasedAt: string` (ISO date/time; defaults to `capturedAt` if unstated)
  - `parts: Array<{ categoryId: string; amount: number | null; description: string }>` (supports v2 splits without schema rewrites; v1 uses `parts[0].categoryId` as the primary category)
  - `conciseNote: string` (cleaned summary; includes additional parts when `parts.length > 1`)
  - Runtime capability selector picks the native Swift Apple Foundation Models bridge when Apple Intelligence is available, or the Firebase AI Logic Gemini adapter (with Firebase App Check: App Attest in release, debug provider in simulator/debug) otherwise.
  - Strict post-parse validator verifies non-empty store, valid `categoryId` present in the real Monarch category list, valid numeric amounts if provided, and non-empty `conciseNote`. Validation failure transitions the note to `needs_review` (red) rather than guessing.
- **Matcher (`matchNote` pure domain module):** Stateless, deterministic scoring module taking a parsed note, candidate transactions, and merchant alias map, returning `matched` (confident winner), `tie` (best guess + runner-up candidates), or `no_match`:
  - Eligibility filter: `pending === false`, expense outflow only (`amount < 0` per Monarch sign convention, excluding transfers/income/refunds), date within `[purchasedAt - 7d, purchasedAt + 10d]`, and not carrying any `"*'s note"` tag.
  - Merchant matching: normalize casing/punctuation/store numbers, apply bundled starter alias table (e.g., `WM SUPERCENTER` → `Walmart`, `AMZN MKTP` → `Amazon`, `COSTCO WHSE` → `Costco`, `TARGET T-` → `Target`), and compute fuzzy string similarity.
  - Amount scoring: if spoken amount is present, candidate must fall within `max(25% of spoken amount, $10)` tolerance (closer amounts score higher). If spoken amount is omitted, match on store + date proximity; multiple eligible charges at the same store within the window produce a `tie`.
  - Date proximity scoring: closer to `purchasedAt` scores higher.
  - Tie detection: when the top two candidates fall within a narrow score margin (or share a store with omitted amount), return `tie` with the highest-scoring candidate as best guess.
- **Local Store & Sync Orchestrator (`NoteRepository` + `SyncService`):**
  - On-device SQLite database stored in an iOS App Group container shared between the Expo app and the Swift App Intents extension.
  - Note states: `raw_pending_parse` → `parsed_pending_match` → `matched` | `matched_tie` | `never_matched` | `needs_review`.
  - Pre-claim snapshot stored on each matched note: `monarchTransactionId`, `originalCategoryId`, `originalNote`, `originalNeedsReview`, `appliedNote`, `appliedTagId`, `claimedAt`.
  - Sync lifecycle:
    1. Parse any `raw_pending_parse` notes (retrying transient network/offline failures without marking red; marking `needs_review` only on semantic/validation failure).
    2. Refresh Monarch categories/tags cache and fetch posted transactions covering active notes' windows.
    3. Run matcher (supports a **dry-run mode** that logs planned writes without mutating Monarch).
    4. Before claiming a transaction, re-fetch it by ID; abort claim if another phone already tagged it with `"*'s note"`.
    5. Apply category, appended note (`originalNote ? originalNote + "\n" + appliedNote : appliedNote`), per-person tag, and `needsReview = true` (ties only; untouched on confident match).
    6. Mark notes older than `purchasedAt + 10 days` with no match as `never_matched`.
    7. Track `lastSyncSucceededAt` and `lastSyncError` for the top failure banner.
  - Edit, switch, and delete semantics:
    - Editing a matched note updates its linked Monarch transaction directly (rebuilding the note from `originalNote` + updated `appliedNote` so repeated edits never duplicate text).
    - Switching a matched note to another transaction reverts the old transaction using the pre-claim snapshot (restoring `originalCategoryId`, `originalNote`, `originalNeedsReview`, removing the per-person tag), then claims the new transaction and clears any tie flag.
    - Resolving a tie in place (confirming the linked transaction) clears `needsReview = false` in Monarch and transitions the note from `matched_tie` to `matched`.
    - Deleting a matched note reverts the Monarch transaction using the pre-claim snapshot before deleting locally.
- **Native Swift Module & App Intents:**
  - App Intent (`"Spent It"`) runs with `openAppWhenRun = false` and without requiring Face ID, accepting spoken free text, immediately inserting a `raw_pending_parse` row into the shared App Group SQLite store, triggering best-effort async parse/sync if available, and returning `"Saved"`.
  - Native Apple Foundation Models bridge exposes structured generation to TypeScript behind the `NoteParser` interface and reports device Apple Intelligence availability at runtime.
- **Security & UI Shell:**
  - Monarch session token stored exclusively in iOS Keychain.
  - Face ID (with passcode fallback) gates opening/resuming the React Native app UI.
  - Home screen groups entries into:
    1. **Needs Attention** — all `matched_tie`, `needs_review`, and `never_matched` entries regardless of age.
    2. **Today** — remaining entries from today.
    3. **Recent** — remaining entries back to `min(today - 14 days, 1st of current month)`.
  - Settings screen: Monarch account status & sign-out/re-login, active parsing engine indicator, per-person tag override (defaults to auto-derived `"<FirstName>'s note"`), base category guide viewer & markdown file importer.

---

## Testing Decisions

- **Testing philosophy:** Build every vertical slice test-first (TDD red-green-refactor). Test observable external behavior through module interfaces rather than internal helper details. Commit after each green slice.
- **Primary automated test seams:**
  1. **Monarch client module:** Tested against mocked GraphQL HTTP responses (auth + TOTP/email MFA flows, `me` profile parsing, tag creation/lookup, transaction query filtering, claim/update/revert mutations, expired-session error handling) plus an opt-in live proof script against one safe Monarch test transaction.
  2. **Parser validation & engine contract:** Tested across valid single-part notes, multi-part v1 notes (primary category + extra parts in `conciseNote`), omitted amounts, spoken past dates, invalid/hallucinated category IDs, and malformed engine responses using mocked parser engines.
  3. **Matcher & scoring engine (highest priority):** Pure unit/behavior tests covering store fuzzy matching, bundled alias normalization, ±25% / ±$10 amount tolerance boundaries, omitted amounts, 7-day-back / 10-day-forward window edges anchored on `purchasedAt`, pending/income/transfer/refund exclusion, tie detection, and `"Never matched"` 10-day expiry.
  4. **Sync orchestrator & note lifecycle:** Integration tests using an in-memory/test SQLite repository + mocked `MonarchClient` and `NoteParser`, verifying async parse retry, dry-run mode (zero writes), pre-claim re-fetch race prevention when partner already tagged a transaction, note appending + repeated edit stability, tie `needsReview` set & clear, transaction switch revert-and-reclaim, delete-with-revert, and home screen sectioning (`Needs Attention`, `Today`, `Recent` boundary on both day 3 and day 25 of a month).
- **Device & Simulator verification:**
  - **iOS Simulator (M3 Mac):** Test Apple Foundation Models path, Shortcuts-triggered App Intent, and Firebase App Check debug provider (register printed debug token in Firebase console).
  - **Real iPhone (TestFlight):** Test Firebase AI Logic + App Attest release path, real Siri voice recognition (`"Hey Siri, Spent It"`), Background App Refresh, and dual-phone claiming between Joe and Robin.

---

## Vertical Slices (v1 Build Plan)

Build strictly in v1 priority order, one small TDD slice at a time:

### Milestone 1 — Prove the Monarch API (v1 step 1)
- **Slice 1.1:** Initialize TypeScript + test runner workspace; define `MonarchClient` interface and implement login with TOTP / email MFA and `me` profile fetch (with mocked HTTP tests).
- **Slice 1.2:** Implement reading Monarch categories, tags (plus auto-creating per-person tag), and transactions over a date range (with tests).
- **Slice 1.3:** Implement single-transaction fetch and transaction update (category, appended note, tags, `needsReview`) plus pre-claim revert helper (with tests).
- **Slice 1.4:** Run an opt-in CLI proof script against Joe's real Monarch account to verify login/MFA, reading 2 weeks of transactions + categories, and updating/reverting one safe test transaction.

### Milestone 2 — Parsing Layer & Base Category Guide (v1 step 2)
- **Slice 2.1:** Define `NoteParser` interface, `ParsedPurchase` schema, strict output validator, and prompt builder consuming Monarch categories + markdown base category guide (with comprehensive TDD tests).
- **Slice 2.2:** Implement Gemini parser adapter via Firebase AI Logic (or Firebase JS SDK fallback if RN Firebase lacks AI Logic support) with App Check configuration + tests.
- **Slice 2.3:** Implement native Swift Apple Foundation Models module & runtime capability detector behind `NoteParser` + fallback routing tests.

### Milestone 3 — Local Storage & Matcher (v1 step 3)
- **Slice 3.1:** Implement local SQLite `NoteRepository` covering note states, raw transcript persistence, pre-claim snapshots, and home-screen date window queries (`min(14d, 1st of month)`).
- **Slice 3.2:** Implement merchant normalizer, bundled starter alias table, and `matchNote` scoring engine (window, posted expense filter, tolerance, omitted amount, tie detection).
- **Slice 3.3:** Implement `SyncService` orchestrating async parse retries, pre-claim re-fetch tag guard, claim/append/`needsReview` writes, 10-day `"Never matched"` transitions, edit sync, switch revert-and-reclaim, delete-with-revert, and **dry-run mode**.

### Milestone 4 — Expo App, Today Log & Settings (v1 step 4)
- **Slice 4.1:** Scaffold Expo iOS app with Keychain session storage, Face ID lock gate (with passcode fallback), and Monarch sign-in / MFA flow.
- **Slice 4.2:** Build Home screen (`Needs Attention`, `Today`, `Recent` sections), match status badges, and top failure banner (error reason, last success time, one-tap re-login on auth expiry).
- **Slice 4.3:** Build Entry Detail screen: edit store/amount/category/note with Monarch sync, manual transaction picker (7d back / 10d forward) with revert-and-reclaim, tie resolution clearing `needsReview`, and delete-with-revert.
- **Slice 4.4:** Build Quick Add screen (voice/text) and Settings screen (account status, active parser engine, per-person tag override, base category guide viewer & markdown importer).

### Milestone 5 — Siri App Intent & Background Refresh (v1 step 5)
- **Slice 5.1:** Build native Swift `"Spent It"` App Intent writing raw spoken notes into the shared App Group SQLite store without opening the app or requiring Face ID, returning `"Saved"` immediately.
- **Slice 5.2:** Wire async parse-and-match trigger after capture, on app foreground, and via iOS Background App Refresh; verify App Intent via Shortcuts on Simulator.

### Milestone 6 — TestFlight Release (v1 step 6)
- **Slice 6.1:** Configure production App Check (App Attest), bundle Joe's finalized base category guide, build via EAS/Xcode for TestFlight, and verify end-to-end on Joe's and Robin's iPhones.

---

## Out of Scope (v2+)

- Real Monarch split transactions (remainder on last part, over/under red flagging and proportional trimming).
- Learned category examples from corrections (separate file, export, import, reset).
- Optional pre-save confirmation toggle.
- Cash purchases.
- Refund / return matching and categorization.
- In-app merchant alias editor.
- Backend servers, cloud sync, or phone-to-phone sync.

---

## Further Notes

- **Parallel prep items (Joe):** Invite Robin to Monarch as a household member; verify Apple Intelligence support on Robin's iPhone; create Firebase project for Gemini fallback; draft base category guide markdown; pick one safe Monarch test transaction for Slice 1.4; enable Apple Intelligence on M3 MacBook for Simulator testing; verify Siri recognition of `"Spent It"`.
- **Firebase SDK check:** At Slice 2.2, verify whether `@react-native-firebase` supports Firebase AI Logic natively on the target Expo SDK; fall back cleanly to the Firebase JS SDK for the Gemini call behind the same `NoteParser` interface if not.

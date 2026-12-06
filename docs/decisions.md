# Design Decisions — Spent It

The app is iPhone-only: no backend, no container. Where earlier notes differ, the **Release priorities** section of `PROMPT.md` and the **Grilling Decisions** below govern **v1**.

**Guiding principle.** For Robin it must be as simple as possible: trigger Siri, speak one sentence, done. Any step beyond that has to earn its place with real value.

---

## Core Architecture & Scope (Dec 5 Review)

- **Platform & distribution:** Expo / React Native (TypeScript) + native Swift module (App Intents & Apple Foundation Models). iPhone-only, local SQLite storage, no backend, no phone-to-phone sync. Distributed via TestFlight using Joe's Apple Developer account.
- **Capture:** Siri is the primary trigger (`"Hey Siri, Spent It"` / `"Hey Siri, log it in Spent It"`) via App Intents, saving without opening the app. In-app Quick Add (voice or text) is also available.
- **Confirmation:** None by default (kept behind a setting to revisit in v2).
- **Parsing:** Runtime detection selects Apple Foundation Models on-device when Apple Intelligence is supported, or Gemini via Firebase AI Logic protected by Firebase App Check (App Attest in release, debug provider in simulator/debug) otherwise. Both engines return the identical structured output schema.
- **Categories:** AI chooses from the real Monarch category list using a base category guide (markdown with descriptions and examples per category). Multi-category purchases in v1 get the primary category, with other parts described in the Monarch note.
- **Monarch integration:** Private GraphQL API (`api.monarch.com/graphql`) isolated behind one TypeScript module. Each household member signs in with their own Monarch account.
- **Linking & coordination:** Matched notes store the Monarch transaction ID permanently; later edits update that transaction directly without re-matching. Two-phone coordination happens through Monarch itself via per-person tags.
- **Match timing:** Runs on app open and during iOS Background App Refresh.
- **Failure visibility:** Red banner at the top of the home screen whenever Monarch login or matching fails, stating what failed and when it last worked.

---

## Grilling Decisions (v1 Spec Resolution)

### Monarch Auth, Tags & Writes
1. **Token-only Keychain auth & MFA:** Store only Monarch's session token in the iOS Keychain (never store raw passwords or MFA secrets on-device). Login supports both authenticator-app TOTP codes and email/SMS verification codes. When a session expires, show the red banner with a one-tap re-login prompt.
2. **Auto-derived per-person tags:** Derive each phone's tag automatically from the signed-in Monarch user's first name (`"<FirstName>'s note"` via Monarch's `me` query, with an optional override in Settings). Auto-create the tag in Monarch on first sync if missing. Before claiming, re-fetch the transaction and skip any transaction carrying any `"*'s note"` tag.
3. **Built-in Monarch "Needs Review" flag (supersedes `"Please check"` tag):** Do **not** create or use a `"Please check"` tag. Instead, uncertain ties turn **on** Monarch's built-in **Needs Review** toggle (`needsReview = true`) and turn it back **off** when resolved in Spent It. Confident normal matches leave Monarch's existing `needsReview` state untouched.
4. **Note appending & category writes:** When claiming an eligible transaction, append Spent It's note below any existing Monarch note text (never silently wiping pre-existing notes) and set the Monarch category to the parsed category.
5. **Pre-claim snapshot & clean revert on switch:** Snapshot the transaction's pre-claim category, note, and `needsReview` state locally at claim time. When resolving a tie or switching a matched entry to a different transaction, revert the old Monarch transaction back to its pre-claim state (and remove the per-person tag) before claiming the new one.
6. **Delete reverts Monarch:** Deleting a matched entry from the log also reverts its linked Monarch transaction back to its pre-claim state (reusing the same snapshot).

### Capture & Parsing
7. **Instant raw save on Siri capture:** The Siri App Intent saves the raw spoken text immediately to local storage and returns `"Saved"` right away (offline-safe, avoiding Siri timeout/memory limits). AI parsing runs asynchronously right after and retries automatically on next app open or Background App Refresh if offline or slow.
8. **Unclear/unparseable notes:** If parsing fails to extract the essentials (such as a store name or a valid Monarch category), retain the raw spoken text, mark the entry red as **"Needs review"** in the log, and hold off on matching/writing to Monarch until edited.
9. **Cleaned Monarch note format (v1):** Write a cleaned, concise note produced by the parser to Monarch (for multi-part v1 purchases, include the additional parts in the note, e.g., `"Groceries; also ~$30 dog food"`), while preserving the original raw spoken transcript locally in Spent It.
10. **Base category guide in v1:** Bundle the initial base category guide markdown inside the app build **and** support viewing and importing a replacement markdown file in Settings (via iOS Files / Share Sheet), so categories can be tuned without pushing a new TestFlight build.

### Matching
11. **Pending and posted transactions:** Match both pending and posted Monarch expense transactions immediately (requires Monarch's *"Allow edits to pending transactions"* preference enabled).
12. **Expense-only auto-matching:** Automatic matching considers **expense (outflow)** transactions only — ignoring income, transfers, credit card payments, and refunds automatically (manual selection can still link any transaction if needed).
13. **Omitted & approximate amounts:** Omitted spoken amounts are allowed (match on store name + date proximity; multiple candidates in the window count as a tie). Approximate spoken amounts use a tolerance of **±25% or ±$10** (whichever is larger), with closer amounts scoring higher.
14. **Parsed purchase date anchor:** Anchor the 7-day-back / 10-day-forward match window and the 10-day `"Never matched"` timeout on the **parsed purchase date**, falling back to the capture timestamp when no date is spoken.
15. **Bundled starter merchant aliases:** Ship a starter merchant alias table (e.g., `WM SUPERCENTER` → `Walmart`, `AMZN MKTP` → `Amazon`, `COSTCO WHSE` → `Costco`, `TARGET T-` → `Target`) alongside fuzzy matching; no in-app alias editor UI in v1.

### App UX & Security
16. **Home screen sections:** Display three sections — **Needs Attention** (any unresolved red tie, parse error, or `"Never matched"` item from any date pinned at top), **Today**, and **Recent** (spanning back to the earlier of **14 days ago** or the **1st of the current month**).
17. **Unified edit & manual transaction picker:** Tapping any entry (pending, matched, red tie, or `"Never matched"`) lets the user edit store, amount, category, or note (syncing edits to Monarch if matched), delete the entry, or manually pick/switch a Monarch transaction from the 7-day-back / 10-day-forward window.
18. **Face ID vs. hands-free Siri:** Face ID (with standard iOS passcode fallback) protects opening the Spent It app UI, while the Siri App Intent runs without opening the app or requiring Face ID (exposing no Monarch data).

---

## Deferred to v2+ (Out of Scope for v1)

Design v1 cleanly so these fit without rewrites, but write no v2 code yet:

- **Monarch splits:** Real split transactions where stated parts take their amounts, the last part takes the remainder, over/under mismatches show red and note the discrepancy, and oversubscribed earlier parts trim proportionally.
- **Learned category examples:** Per-phone learned examples from user corrections, with export, import, and reset (never modifying the base guide).
- **Optional confirmation step:** Toggleable pre-save confirmation screen.
- **Cash purchases:** Capturing and tracking non-card cash spending.
- **Refund handling:** Matching and categorizing store returns/refund credits cleanly.
- **In-app merchant alias editor:** Editing custom store aliases inside Settings.

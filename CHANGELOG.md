# Changelog

All notable changes to **Spent It** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [1.1.2] (Build 11) — 2026-12-21

### Fixed
- **Pending-to-posted transaction healing:** Reconciles claims matched while pending before matching on every sync (and whenever opening a matched entry in Entry Detail). Automatically re-matches if Monarch deleted the pending transaction, updates `monarchTransactionId` when `redirectPosted` resolves to a new posted ID, and re-applies dropped categories, notes, and tags (snapshotting the posted transaction for clean Unlink/Delete revert and preserving `needsReview` on ties) without overwriting edits when the tag is already intact.

## [1.1.1] (Build 9) — 2026-12-15

### Fixed
- **Gemini REST model update:** Switched the default BYOK Gemini REST model from retired `gemini-2.5-flash-lite` to **`gemini-3.5-flash-lite`** so new and existing Google AI Studio API keys parse cleanly.

## [1.1.0] (Build 8) — 2026-12-13

Public App Store readiness release.

### Added
- **Bring Your Own Gemini API Key (BYOK) & Manual Fallback:** Replaces Firebase AI Logic / App Check with free on-device Apple Intelligence by default plus an optional user-provided Google AI Studio Gemini API key in **Settings → AI Parsing** (stored in iOS Keychain, calling `generativelanguage.googleapis.com` directly with a 20s timeout), and clean manual Entry Detail fallback when no AI parser is configured.
- **Offline Demo Mode:** Adds **Try Demo Mode (Offline)** on Welcome and Sign-In with realistic current-month sample Monarch accounts, categories, posted/pending transactions, a tie, and a deterministic local parser (supporting splits), plus a persistent **Demo Mode · Exit & Sign In** banner that tears down cleanly without touching real local notes, Keychain, or widgets.
- **Welcome Screen, Disclaimer & In-App Setup Guide:** Adds a first-run **Welcome** screen, independent-app disclaimers on Welcome, Sign In, and Settings, and an in-app **Siri, Lock Screen & Widgets** setup guide accessible from Settings.
- **Inline Base Category Guide Editor & Optional App Lock:** Makes the Base Category Guide editable directly in Settings (with **Save Guide**, **Reset Default**, and **Import (.md)**), adds **Settings → App Preferences → Require App Lock** (default ON) with generic Face ID / Touch ID / Passcode wording, and adds clear green `✓ Saved` confirmation flashes + tap opacity on Settings save buttons.
- **Legal & Support Docs:** Adds ready-to-host [docs/privacy-policy.md](docs/privacy-policy.md) and [docs/support.md](docs/support.md) linked from **Settings → About & Legal**.

### Changed
- **Generalized for public users:** Removed personal names, local venues, and two-spouse-only wording from the bundled category guide, Settings, Login, Lock Screen, and Widgets; updated split notes waiting on a posted charge to show **`Waiting to post (split)`**; collapsed sync logs under **Settings → Troubleshooting & Logs**; and removed all `@react-native-firebase/*` native dependencies.

## [1.0.6] (Build 7) — 2026-12-13

### Added
- **Split transactions for Monarch Money:** Speak or type rough purchase splits using fixed amounts plus remainder (e.g., *"$100 at Walmart, $40 to clothing and the rest to grocery"*), all-dollar rough breakdowns, or percentages/fractions (*"half groceries, half household"*), while casual multi-item mentions without a breakdown remain single transactions.
- **Exact-cent split calculation & safe posting rules:** Keeps fixed amounts exact with the penny-accurate remainder on *"the rest"*, scales proportionally when all parts have rough amounts or percentages, waits for pending charges to post before splitting (avoiding Monarch pending-split errors and ghost splits), defers splitting on ties until confirmed, and guards against already-split transactions.
- **Per-line Monarch notes, tags, & full revert:** Applies each split part's clean description (preserving any existing Monarch note) and your per-person tag to every split child, and automatically un-splits back to the original single transaction and restores its original category, note, and tags on both **Unlink** and **Delete**.
- **Split cards, filtering, & Entry Detail Split Breakdown editor:** Shows compact `Split · Category A + Category B` badges and applied split amounts on cards, filters split notes under any constituent category in **Transactions**, and adds an interactive **Split Breakdown** editor in **Entry Detail** with `$` / `%` / `Rest` modes, live exact-split preview, `+ Split` / `Use single category` toggles, and live Monarch re-sync when editing matched posted transactions.

## [1.0.5] (Build 6) — 2026-12-12

### Added
- **Swipe-left to delete cards:** Swiping left on any entry card on **Home** or **Transactions** reveals a red trash-can button (auto-closing any previously open row on sibling swipe, scroll, tap, or tab switch) and reuses `sync.deleteNote` so matched entries cleanly revert Monarch.
- **Delete confirmation modal & Settings toggle:** Custom iOS-style confirmation dialog explaining Monarch revert when matched, with a checked-by-default **"Show delete confirmation"** checkbox (persisting changes only when Delete succeeds) plus a matching **Settings → App Preferences → Confirm before deleting** switch controlling all deletes across swipe and Entry Detail.

## [1.0.4] (Build 5) — 2026-12-11

### Added
- **Per-phone Matching Accounts filter:** Fetches active Monarch accounts (`getAccounts()`) and adds a **Matching Accounts (This Phone)** checklist in Settings (keyed by immutable `account.id`, showing Credit Cards & Cash/Checking by default with a collapsible `"Show other accounts"` toggle and closed/hidden accounts omitted). Turn off solo cards belonging to the other spouse while keeping shared cards enabled on both phones; new Monarch cards work automatically without setup, and the shared household **Clear Month** ring remains unaffected.
- **Entry Detail excluded-account reveal:** Hides transactions from excluded accounts by default in Entry Detail's manual transaction picker with a one-tap `"Show excluded accounts (N)"` toggle for rare cross-card overrides.

## [1.0.3] (Build 4) — 2026-12-11

### Added
- **Explicit category override (two-layer):** Adds a top-priority prompt instruction plus a deterministic post-parse guard (`src/parser/explicitCategory.ts`) across both Apple Intelligence and Gemini parsers so spoken category commands (e.g., `"put in miscellaneous"`, `"put it under misc"`, `"categorize as Kids Clothing"`, `"budget: Travel"`, `"under Christmas"`) reliably win over item/merchant defaults and rescue shorthand model outputs without misfiring on casual descriptions or clobbering multi-part splits.

### Changed
- **Tighter amount matching:** Tightens amount tolerance from `max(25%, $10)` to `max(20%, $5)` and rebalances scoring weights from `50/35/15` to `45% store / 45% amount / 10% date` so near-exact dollar amounts cleanly beat off-amount charges at the same store instead of tying.

## [1.0.2] (Build 3) — 2026-12-11

### Added
- **Clear Month ring & Noted Weeks motivation system:** Shared household **Clear Month** ring (counting pending and posted eligible Monarch purchases `≥ $5`, excluding recurring bills, utilities, housing, insurance, taxes, transfers, and card payments; `80%` goal, `< 5` charge ratio view, 7-day unmatched credit, and 1st-of-month **Monthly Recap** with "mystery charges solved") paired with personal, local-only **Noted Weeks** (Monday–Sunday run, 1 auto-applied monthly pass, 3-day backdated late repair, zero guilt copy, and zero motivation push notifications).
- **Native iOS WidgetKit widgets (`SpentItWidgets`):** Circular **Lock Screen** widget (`accessoryCircular`) and small/medium **Home Screen** widgets (`systemSmall`, `systemMedium`) reading a shared App Group snapshot (`group.com.joemcconnell.spentit/widget_state.json`) updated immediately on capture, foreground sync, and Background App Refresh.
- **Instant capture feedback:** Native iOS success haptic on Quick Add and Siri/Shortcuts capture, immediate `"Noted · N weeks running"` / `"Noted"` confirmation (toggleable in Settings), and gentle ring-closed pulse animation.
- **Settings motivation controls & 30-day metrics:** Kill switch to hide the weekly run (keeping only the shared ring), capture confirmation toggle, online-orders toggle, adjustable monthly goal `%` and minimum `$` amount, excluded merchants list, and a collapsed **30-Day Habit Metrics** section with Share/Export.
- **3-tab bottom navigation & Transactions screen:** Dedicated **Home**, **Transactions** (with red `Needs Attention` count badge), and **Settings** tabs. **Transactions** provides a virtualized, newest-first log with combinable search, toggleable `Needs Attention` / `Waiting` / `Matched` status pills, and category filter chips.

### Changed
- **Calmer Home screen:** Streamlined top header (`Spent It`, `Monarch ↗`, `+ Add`) and focused Home layout showing **Needs Attention**, **Monthly Recap**, **Clear Month + Noted Weeks**, **Waiting for Match**, **Today**, and a quick **View all transactions** jump link.
- **Monarch transaction metadata:** Queries `isRecurring` and `category { group { id name type } }` on Monarch transactions to power household eligibility without a backend.

## [1.0.1] (Build 2) — 2026-12-07

### Added
- **Matched Monarch transaction details:** Pulls `account { id displayName }` and `categoryName` from Monarch, displays exact `$amount` and `Account • Date` on matched Home cards, adds a **Matched in Monarch** summary card at the top of Entry Detail, live-refreshes linked details on open, and automatically backfills Build 1 matched entries on sync.
- **Rich multi-match / tie picker:** Persists `tieCandidateIds` and pins a dedicated **Possible Matches** section at the top of Entry Detail showing merchant, exact amount, account, date, category, existing Monarch notes/tags, and pending/linked pills, with an expandable **Browse all transactions in window** list below.
- **Dispute / Unlink (Wrong Match):** Reverts the linked Monarch transaction to its pre-claim state, saves the transaction ID on a per-note exclusion list (`excludedTransactionIds`, persisted in SQLite with automatic v1 schema migration), returns the note to `Waiting for match`, and immediately runs a sync while allowing manual override if re-selected later.
- **Open Monarch links:** Adds a `Monarch ↗` button next to `Spent It` in the Home header (launching `monarchmoney://` on iPhone with fallback to `https://app.monarch.com/transactions`) and an `Open in Monarch ↗` direct transaction link (`https://app.monarch.com/transactions/<id>`) inside Entry Detail.
- **In-app version indicator:** Displays `v1.0.1 (2)` directly underneath `Spent It` on the Home screen, verified in sync across `src/app/version.ts`, `package.json`, and `app.config.ts`.

### Fixed
- Guarded `refreshMatchedNote` against concurrent delete/unlink races and mid-edit category clobbering, and cleared stale cached category names when Monarch clears a category.

## [1.0.0] (Build 1) — 2026-12-06

First production household release for iPhone (TestFlight).

### Added
- **Hands-free Siri & Shortcuts capture:** Native iOS `LogPurchaseIntent` + `SpentItShortcuts` (`"Hey Siri, log it in Spent It"`, `"Log a purchase in Spent It"`, plus one-tap Control Center / Shortcuts support) saving raw spoken text to the shared App Group inbox (`group.com.joemcconnell.spentit`) without opening the app or requiring Face ID.
- **Adaptive AI purchase parsing:** On-device **Apple Foundation Models** (iOS 26+) with automatic runtime and second-opinion fallback to **Gemini (`gemini-3.5-flash-lite`)** via Firebase AI Logic + Firebase App Check (App Attest in Release, Debug provider in Simulator).
- **Monarch Money integration:** Session-token auth (email, password, 6-digit TOTP / email OTP, or one-time Base32 TOTP setup key) with `trusted_device: true` long-lived sessions stored in iOS Keychain (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), auto-derived per-person tags (`"<FirstName>'s note"`), note appending, category assignment, and pre-claim snapshots so edits, transaction switches, and deletes cleanly update or revert Monarch.
- **Smart transaction matching:** Matches pending and posted Monarch expense transactions (7 days back / 10 days forward, ±25% or ±$10 tolerance, near-exact amount boost for abbreviated vendors, card-statement prefix normalization like `TM *TICKETMASTER`, multi-charge tie detection setting Monarch's built-in `needsReview` flag, and two-phone race protection via pre-claim re-fetch).
- **iPhone app UI:** Face ID lock gate, Today log (**Needs Attention**, **Today**, **Recent** back to `min(14 days, 1st of month)`), Quick Add, unified Entry Detail editor + manual Monarch transaction picker, Background App Refresh, and Settings (tag override, Markdown base category guide viewer/importer, and Recent Diagnostics Logs).
- **Release tooling:** `1024×1024` App Icon, TestFlight release configuration, and `.agents/skills/release/SKILL.md`.

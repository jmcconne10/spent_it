# Changelog

All notable changes to **Spent It** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [1.0.0] (Build 1) — 2026-12-06

First production household release for iPhone (TestFlight).

### Added
- **Hands-free Siri & Shortcuts capture:** Native iOS `LogPurchaseIntent` + `SpentItShortcuts` (`"Hey Siri, log it in Spent It"`, `"Log a purchase in Spent It"`, plus one-tap Control Center / Shortcuts support) saving raw spoken text to the shared App Group inbox (`group.com.joemcconnell.spentit`) without opening the app or requiring Face ID.
- **Adaptive AI purchase parsing:** On-device **Apple Foundation Models** (iOS 26+) with automatic runtime and second-opinion fallback to **Gemini (`gemini-3.5-flash-lite`)** via Firebase AI Logic + Firebase App Check (App Attest in Release, Debug provider in Simulator).
- **Monarch Money integration:** Session-token auth (email, password, 6-digit TOTP / email OTP, or one-time Base32 TOTP setup key) with `trusted_device: true` long-lived sessions stored in iOS Keychain (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), auto-derived per-person tags (`"<FirstName>'s note"`), note appending, category assignment, and pre-claim snapshots so edits, transaction switches, and deletes cleanly update or revert Monarch.
- **Smart transaction matching:** Matches pending and posted Monarch expense transactions (7 days back / 10 days forward, ±25% or ±$10 tolerance, near-exact amount boost for abbreviated vendors, card-statement prefix normalization like `TM *TICKETMASTER`, multi-charge tie detection setting Monarch's built-in `needsReview` flag, and two-phone race protection via pre-claim re-fetch).
- **iPhone app UI:** Face ID lock gate, Today log (**Needs Attention**, **Today**, **Recent** back to `min(14 days, 1st of month)`), Quick Add, unified Entry Detail editor + manual Monarch transaction picker, Background App Refresh, and Settings (tag override, Markdown base category guide viewer/importer, and Recent Diagnostics Logs).
- **Release tooling:** `1024×1024` App Icon, TestFlight release configuration, and `.agents/skills/release/SKILL.md`.

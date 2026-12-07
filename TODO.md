# Spent It — Testing TODO & Issue List

Track bugs, UX tweaks, and follow-ups discovered during live iPhone / TestFlight testing.
Tell the agent *"add X to TODO"* or *"triage TODO"* anytime to log or work through items.

## Bugs & Regressions
<!-- Add live-testing bugs here with: [ ] Short title — what happened, expected behavior, device/build -->

## Polish & v1.x Improvements
- [ ] **Improve multi-match / tie UI details** — when 2 or more Monarch transactions could match a Spent It entry (ties or manual transaction picker), show richer info to distinguish them (e.g., merchant name, exact amount, date, account/card, current Monarch category, existing notes/tags, pending status, and highlight the top tie candidates at the top of the list).
- [ ] **Show matched Monarch transaction details in Spent It** — display the linked Monarch transaction's exact **account**, **amount**, **date**, and **assigned category** right on the Spent It entry (and include account data in Monarch queries so both matched entries and multi-match/tie pickers show it).
- [ ] **Dispute / unlink a wrong match** — add an **"Unlink (Wrong Match)"** action on matched/tie entries that reverts the Monarch transaction back to its pre-claim state, saves that Monarch transaction ID on a per-note exclusion list (`excludedTransactionIds`), and moves the entry back to `Waiting for match` so future syncs keep searching without re-matching the rejected transaction.
- [ ] **Add "Open Monarch" button in Home header** — place a button to the right of the `Spent It` title at the top of the Home screen that launches the Monarch Money iOS app (via Monarch's universal link `https://app.monarch.com/transactions` or URL scheme, falling back gracefully to web if needed).
- [ ] **Customize base category guide** — tailor the starter `base-category-guide.md` to Joe & Robin's exact 44 Monarch categories so on-device Apple Intelligence and Gemini pick categories even more accurately.

## Ops & Household Rollout
- [ ] **Verify App Attest & enable Firebase App Check Enforcement** — once Gemini parsing is confirmed working on real iPhone(s), turn **Enforce** ON for Firebase AI Logic in Firebase Console → App Check → APIs, and revoke old Simulator debug tokens when done debugging.
- [ ] **Onboard Robin** — invite Robin to TestFlight (Internal or External Testing) and verify Monarch household login + Siri / Control Center shortcut on her iPhone.

## v2 Ideas (Deferred)
- [ ] Split transactions across multiple categories
- [ ] Learned category examples from user corrections
- [ ] Refund / return credit matching
- [ ] In-app merchant alias editor
- [ ] Cash purchase tracking

## Done
- [x] Fix `TM *TICKETMASTER` and `PREFIX *MERCHANT` normalization (`v1.0.0`, `40bc4e9`)
- [x] Allow matching pending Monarch expense transactions (`v1.0.0`, `a11a885`)
- [x] Enable Monarch `trusted_device: true` for long-lived sessions (`v1.0.0`, `b8d0f11`)
- [x] Fall back to Gemini second opinion when Apple Foundation Models returns `needs_review` (`v1.0.0`, `c7414b1`)

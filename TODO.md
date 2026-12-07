# Spent It — Testing TODO & Issue List

Track bugs, UX tweaks, and follow-ups discovered during live iPhone / TestFlight testing.
Tell the agent *"add X to TODO"* or *"triage TODO"* anytime to log or work through items.

## Bugs & Regressions
<!-- Add live-testing bugs here with: [ ] Short title — what happened, expected behavior, device/build -->

## Polish & v1.x Improvements
- [ ] **Customize base category guide** — tailor the starter `base-category-guide.md` to Joe & Robin's exact 44 Monarch categories so on-device Apple Intelligence and Gemini pick categories even more accurately.
- [ ] **Scoring & motivation system** — add lightweight gamification to encourage logging every purchase: e.g., a logging **streak** (consecutive purchases logged or active days) and a **monthly score/summary** (number of linked/matched entries or accuracy/coverage rate for the current month).
- [ ] **Improve record editing in Spent It** — expand/clarify editing an entry in Spent It (beyond Store / Amount / Note / Category on Entry Detail — e.g., editing purchase date, editing raw text / re-running AI parse, or making edit controls more discoverable).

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
- [x] Improve multi-match / tie UI details (`feat/match-details-and-unlink`)
- [x] Show matched Monarch transaction details (account, exact amount, date, assigned category) with live refresh & backfill (`feat/match-details-and-unlink`)
- [x] Dispute / unlink wrong match with pre-claim revert and per-note exclusion list (`feat/match-details-and-unlink`)
- [x] Add "Open Monarch" button in Home header and direct transaction link in Entry Detail (`feat/match-details-and-unlink`)
- [x] Fix `TM *TICKETMASTER` and `PREFIX *MERCHANT` normalization (`v1.0.0`, `40bc4e9`)
- [x] Allow matching pending Monarch expense transactions (`v1.0.0`, `a11a885`)
- [x] Enable Monarch `trusted_device: true` for long-lived sessions (`v1.0.0`, `b8d0f11`)
- [x] Fall back to Gemini second opinion when Apple Foundation Models returns `needs_review` (`v1.0.0`, `c7414b1`)

# Build: Spent It, purchase notes for Monarch (iPhone-only)

## Goal
A private iPhone app for two people (Joe and Robin) that captures a spoken note about a purchase right after it happens, then finds the matching transaction in Monarch Money and writes the category, splits and note onto it.

## Guiding principle
Robin must be able to use it with near-zero effort: trigger Siri, say one sentence, done. No forms, no confirmation screens. Any extra step must deliver clear value. When in doubt, choose the simpler UX.

## Platform and stack
- Expo / React Native app in TypeScript, plus a native Swift module for App Intents (Siri) and Apple Foundation Models.
- iPhone-only. No backend server, no container. All data stored on-device (SQLite or similar).
- Distributed via TestFlight (existing Apple Developer account).
- Each phone is independent; no phone-to-phone sync.

## Capture
- Primary trigger: Siri App Intent. The app is named "Spent It", so the phrase includes the name, e.g. "Hey Siri, Spent It" or "Hey Siri, log it in Spent It". The user speaks freely ("Just went to Walmart, about $50 on sporting equipment for the kids"). The note is saved without opening the app.
- Also allow voice or text entry inside the app.
- No confirmation step by default (keep this behind a setting so it can be revisited).

## Parsing (two interchangeable engines)
- At runtime, detect whether the device supports Apple Intelligence.
  - Supported: use Apple Foundation Models on-device.
  - Not supported: call Gemini through Firebase AI Logic, protected by Firebase App Check with App Attest. Never embed a raw Gemini API key.
- Both engines must return the identical structured output: store, approximate total, date/time, list of parts (category + optional amount + description), free-text note.
- Category choice is constrained to the real Monarch category list.

## Category guide
- Base guide: a markdown file written by Joe with a description and examples per Monarch category. Fed to the parser as context.
- Learned examples: a separate file on each phone that grows when the user corrects a category.
- Settings screen: view both files, export via the iOS share sheet, import a new base guide, and reset learned examples (reset never touches the base guide).

## Monarch integration
- Monarch has no official public API. Use its private GraphQL API, porting the needed calls from the unofficial Python `monarchmoney` library to TypeScript: login (with MFA), get transactions, get categories, update transaction (category, notes, tags), create/update splits.
- Each person signs in with their own Monarch login (household member). Credentials stored in the iOS Keychain; Face ID unlocks the app.
- Isolate all Monarch calls in one module so it is easy to fix if the private API changes.

## Matching
- Runs on app open and during iOS Background App Refresh.
- Window: transactions from 7 days before to 10 days after the note.
- Score by store/merchant name similarity (with fuzzy matching and an alias table, e.g. "WM SUPERCENTER #1234" -> Walmart), closeness of amount (spoken amounts are approximate; use a tolerance), and date proximity.
- On a match, store the Monarch transaction ID on the note permanently. Later edits update that transaction directly, no re-matching.
- Two-phone coordination via Monarch itself: when claiming a transaction, add a per-person tag ("Robin's note" or "Joe's note"). Before claiming, re-fetch the transaction and skip it if it already has either tag.
- Ties: link the best guess anyway, add a "Please check" tag in Monarch, and mark the entry red in the app.
- No match after 10 days: mark the entry red as "Never matched".
- Cash purchases are out of scope.

## Splits
- If the user names several parts, create a Monarch split.
- Parts with stated amounts get those amounts; the last part takes whatever remains of the real charge, whether over or under.
- If the stated amounts don't add up, mark the entry red and write a note in Monarch, e.g. "Only $21 was left; Robin said $30."
- If the earlier parts alone exceed the total, trim them proportionally and flag the same way.

## Screens
1. Today log (home): entries logged today and recently, each with match status (pending, matched, red flag). Tap to edit store, amount, category, splits or note, or to pick a different transaction. Edits on matched entries sync to Monarch and clear any "Please check" tag when resolved.
2. Quick add: voice or text entry.
3. Settings: Monarch sign-in, parsing engine in use, category guide view/export/import/reset, confirmation toggle (off).

## Build order
1. Prove the Monarch API from TypeScript: log in, read two weeks of transactions, write category, notes and a tag to one test transaction, create a split.
2. Parsing layer with both engines behind one interface, plus the category guide.
3. Local storage and the matcher, with a dry-run mode that logs what it would write.
4. Today log and editing.
5. Siri App Intent.
6. TestFlight build for both phones.

## Open questions
- Whether a lightweight confirmation is ever worth adding.
- Whether Robin's phone supports Apple Intelligence (verify on device).
- Whether React Native Firebase fully supports AI Logic; fall back to the Firebase JS SDK for the Gemini call if not.

## Release priorities (overrides scope above)

### v1 (build now, in this order)
1. Monarch API proof: login with MFA, read transactions and categories, write category, notes and tags.
2. Parsing: one sentence in, structured note out, both engines behind one interface. Category chosen from the Monarch list using the base category guide only.
3. Matcher: 7 days back, 10 forward, transaction ID linking, per-person tags, ties linked with a "Please check" tag and shown red, "Never matched" after 10 days.
4. Today log with editing that syncs to Monarch, plus a red banner at the top whenever Monarch login or matching fails, saying what failed and when it last worked.
5. Siri App Intent capture.
6. TestFlight build for both phones.

In v1, a purchase covering several categories gets the main category, with the other parts described in the Monarch note.

### v2 (future, do not build yet)
- Splits: real Monarch splits, last part takes the remainder, over/under flagged red and noted.
- Learned category examples from corrections, with export, import and reset.
- Optional confirmation step.
- Cash purchases.

Design v1 so these can be added later without rewrites (e.g. the parser can already return multiple parts), but write no v2 code.

## How we work
0. Setup first: install the agent skills from https://github.com/mattpocock/skills into this workspace (e.g. `npx skills add mattpocock/skills`, or clone the repo and copy the skill folders into the workspace skills directory the tool loads). At minimum: grill-me, the PRD skill and tdd. Confirm they load, then tell me which skills are available.
1. Grill first: before writing any code, use the grill-me skill on this spec. Interview me one question at a time until every open branch of the design is resolved. Record decisions in docs/decisions.md.
2. PRD: turn the resolved spec into a PRD in docs/prd.md, broken into small vertical slices.
3. TDD: build every slice with the tdd skill, red-green-refactor. Write a failing test first, the minimum code to pass, then refactor.
   - Highest priority for tests: the matcher (scoring, 7-day back / 10-day forward window, ties, tag-based claiming), split math (last part takes the remainder, over/under flagging, trimming), and parser output validation.
   - Mock the Monarch API and both parsing engines behind interfaces so the logic is testable without network or device.
4. Keep slices small and commit after each green test run.

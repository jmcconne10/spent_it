# Design decisions (Dec 5 review)

The app is iPhone-only: no backend, no container. Where these differ from PROMPT.md, the "Release priorities" section of PROMPT.md decides what is in v1.

**Guiding principle.** For Robin it must be as simple as possible: trigger, speak one sentence, done. Any step beyond that has to earn its place with real value.

- **Capture:** Siri is the primary trigger ("Hey Siri, log a purchase") via App Intents (app name "Spent It", e.g. "Hey Siri, Spent It"), saving without opening the app. Needs a native Swift module alongside the Expo app.
- **Confirmation:** none by default. Only genuinely unclear results ever ask for attention. Revisit later.
- **Parsing:** on-device Apple Foundation Models when the phone supports Apple Intelligence (likely Robin's); Gemini via Firebase AI Logic with App Check (App Attest) otherwise (Joe's). Detected at runtime. Both paths return the identical structured output.
- **Amounts:** approximate is fine ("about $50"); matching picks the closest charge at that store within a tolerance.
- **Storage:** per phone, no sharing between phones. Each phone keeps only its own notes.
- **Daily log:** the app opens to a Today list of what was logged and its match status. Tapping an entry lets her edit it; edits to a matched note update Monarch.
- **Linking:** once matched, the note stores the Monarch transaction ID permanently; later edits update that transaction directly, no re-matching.
- **Two-phone coordination:** Monarch is the shared record. A claimed transaction gets a per-person tag ("Robin's note" / "Joe's note"); before claiming, a phone checks Monarch and skips anything already tagged.
- **Ties:** the app links its best guess anyway, adds a "Please check" tag in Monarch, and shows the entry in red in the log. Tapping it lets her switch transactions, which clears the flag in both places.
- **Match window:** looks back 7 days and forward 10 days from the note. After 10 days with no match the entry turns red as "Never matched".
- **Matching runs** on app open and during iOS Background App Refresh.
- **Failure warning:** a red banner in the Today log when Monarch login or matching fails.
- **Cash purchases:** out of scope for now.
- **Logins:** each person has their own Monarch login (Robin invited as a household member), stored in the iOS Keychain; Face ID unlocks the app.
- **Categories:** the AI picks from the real Monarch category list using a base category guide (markdown, written by Joe: description plus examples per category). Learned examples from corrections are v2.
- **Splits (v2):** if she names several parts with amounts, create a Monarch split. The last split takes whatever remains, over or under. A mismatch shows red in the log, and the Monarch note records it (e.g. "only $21 left, Robin said $30"). If the earlier splits alone exceed the total, trim them.
- **Distribution:** TestFlight using Joe's existing Apple Developer account.

# Spent It — Motivation Design (v1.0.2)

Dec 7, 2026 · @Joe McConnell

## Summary

Ship one widget-first motivation system in v1.0.2. It rewards what she does, never grades her, and works even though you both share one card number.

1. **Noted Weeks.** Counts the weeks in a row in which she noted at least one purchase. It goes up with her first note each week, and every capture ends with a success haptic. One pass a month covers a travel week or a sick week. An un-noted charge never counts against her, because a shared card number can't say whose it was.
2. **Clear Month (shared).** One household ring: the share of this month's eligible charges with a note from either of you, with a target of 80%. Both phones show the same ring, and it's never split by person. On the 1st, a one-card recap shows the "mystery charges solved" and then the ring resets.

Both live on the Lock Screen and Home Screen widgets. Neither sends a push notification or lists an un-noted charge as hers. Success at 30 days means household note coverage is up at least 15 points from November. It also means her weekly notes hold up into weeks 3–4 and she says it doesn't feel like nagging.

## Research synthesis

For a busy user who is reluctant but agrees with the goal, the research points one way. Leave the 5-second behavior as easy as it is now. Reward it the instant it happens. Make lapses cheap and repairable. Let the data she already values serve as the scoreboard.

| # | Principle | Evidence | What it means for Spent It |
| --- | --- | --- | --- |
| 1 | **Behavior = Motivation × Ability × Prompt; celebrate right away** | [BJ Fogg, Tiny Habits](https://www.ted.com/ideas/how-you-can-use-the-power-of-celebration-to-make-new-habits-stick/): a behavior happens only when all three are present at once. Fogg says celebrating right after the behavior is what wires a new habit in. | Her motivation is modest and steady, so don't spend effort raising it. Ability is already very high. The open questions are the prompt (walking out of the store) and the feeling in the 1 second after she speaks. |
| 2 | **Habits are context links learned through rewarded repetition** | [Wendy Wood](https://behavioralscientist.org/good-habits-bad-habits-a-conversation-with-wendy-wood/): about 43% of daily actions repeat in the same context while attention is elsewhere. The link forms when an action in a stable context is followed by a reward. | The target context is "card goes back in the wallet." Keep the cue tied to that moment (Apple Pay tap, Lock Screen glance) and keep a reward right after every capture. |
| 3 | **Built-in slack beats rigid goals** | [Sharif & Shu, emergency reserves](https://marketing.wharton.upenn.edu/wp-content/uploads/2016/10/Designing-More-Effective-Goals-by-Using-Emergency-Reserves-A-Field-Experiment.pdf): over 5 weeks, step goals with 2 emergency skip days produced up to 20% more steps. They also hit the goal on up to 40% more days. Users try to save the skips, which keeps effort up. | Give a clear goal ("note something every week") with 1 free pass a month. Passes are limited and refill monthly, so they stay worth saving. |
| 4 | **Broken streaks cause drop-off, and repair blunts it** | [Silverman & Barasch, JCR 2023](https://www.colorado.edu/business/faculty-research/2023/04/19/or-track-how-broken-streaks-affect-consumer-decisions): showing a broken streak lowers repeat behavior compared with an intact one. The drop is larger when people blame themselves and smaller when the streak can be repaired. | Never show a "broken" state. Let a late note repair the run, and use a pass automatically so a lapse never feels like her fault. |
| 5 | **Fresh starts and closeness to the goal raise effort** | [Dai, Milkman & Riis](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf): gym visits and goal commitments jump after temporal landmarks such as a new month. [Kivetz et al.](https://business.columbia.edu/insights/chazen-global-insights/goal-gradient-hypothesis-resurrected-purchase-acceleration): customers sped up purchases as their coffee card neared a free drink. | A monthly ring matches how Monarch already thinks (budgets by month). It gives a reset on the 1st and a visible "almost there" push near the end of the month. |
| 6 | **Use informational feedback, not controlling rewards; show the work** | [Deci, Koestner & Ryan meta-analysis](https://pubmed.ncbi.nlm.nih.gov/10589297/): across 128 studies, expected tangible rewards undercut intrinsic motivation. Positive feedback raised it. [Buell & Norton](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.1110.1376): people value a service more when they can see the effort behind it. | No points, prizes, or badges for their own sake. Reflect back the outcome she already cares about: no month-end questions. Make Spent It's matching work visible so the payoff feels earned. |

**App lessons.** Duolingo found learners on a 7-day streak were [2.4× more likely](https://blog.duolingo.com/improving-the-streak/) to come back the next day. Splitting "extend streak" from the larger daily goal produced a 3.3% lift in their test. That supports keeping the unit tiny. Apple Watch went 9 years before letting users [pause rings without losing award streaks](https://9to5mac.com/2024/12/31/watchos-11-fixes-easier-apple-watch-health-goals/). Forgiveness is now expected in a mature habit product, not a crutch.

### Top 3 traps

1. **The broken-streak cliff ("what-the-hell" effect).** A run that resets to 0 and says so is the most likely reason she quits after a hectic week. Counter: free passes, late repair, no "broken" language, and the best run always kept.
2. **Nagging pushes.** In survey data, [46% of respondents](https://www.phonearena.com/news/Did-you-know-over-50-of-app-users-find-Push-notifications-so-annoying_id78239) said 2–5 pushes a week would make them turn notifications off. Even [Duolingo requires](https://nl.linkedin.com/in/ervin-dobri) strong justification to add a notification. Counter: zero motivation pushes in v1. Widgets are the only ambient surface.
3. **Spouse scorecard and surveillance.** Any per-person comparison, "Robin missed 4," or shared leaderboard turns a helpful tool into a grade. Counter: her run exists only on her phone, the shared ring is never split by person, and only positive counts appear. Un-noted charges are never listed back to her as failures.

## Seven feature concepts

All seven run on data already on the phone: her voice notes and their statuses, plus household Monarch transactions. They use only standard iOS surfaces, and none needs a server. Concepts 1 and 2 are the recommended v1.0.2 build. The rest are options for later.

Every concept that counts anything uses the same **eligible purchase** rule. A purchase is eligible when it is a posted charge of $5 or more on a household card. Recurring charges, bills, transfers, and card payments are excluded. You share one card number, so no charge can be tied to one person. Counts about her use only her notes, which always come from her phone. Counts of charges are household totals. The v1.0.2 section below covers the edge cases.

### 1. Noted Weeks (weekly run with a pass)

- **How it works:** The run counts weeks in a row (Monday to Sunday) in which she noted at least one purchase. It goes up the moment she saves her first note of the week, so the reward is instant. Each month brings 1 pass, used automatically for a week with no notes. With no pass left, the run rests: a new run starts and her best run stays on display.
- **Why weekly, not per purchase:** With one shared card number, an un-noted charge could be anyone's. Counting only her notes means nothing you buy can ever cost her a pass. A week is long enough that no-spend days never matter.
- **Backed by:** Duolingo streak and Streak Freeze, Sharif & Shu emergency reserves, and Silverman & Barasch (blaming yourself makes a broken streak sting more).
- **Guilt-proofing:** The pass is used without asking, and the copy never says "lost" or "broken." Your run never appears on her phone.

### 2. Clear Month ring (household)

- **How it works:** One ring shows the share of this month's eligible household charges that have a note from either of you. Both phones show the same ring. The default target is 80%. When it passes 80%, the ring closes with one soft animation. It resets on the 1st, after a one-card recap.
- **Backed by:** Apple Watch Activity rings, the goal-gradient effect, the fresh-start effect, and SDT relatedness (a shared goal, not a contest).
- **Guilt-proofing:** The ring reads as "how clear is our month," a property of the household data. It is never split by person, the target is below 100%, and un-noted charges are never listed against anyone.

### 3. Mystery charges solved (invisible-wins feedback)

- **How it works:** A charge counts as solved when a note matches it and lands on a multi-category merchant, such as Target, Walmart, Costco, Amazon, or a pharmacy. Spent It keeps a running "mystery charges solved" count. Tapping it shows the work Spent It did: "Heard you, found the $49.82 charge 2 days later, set it to Kids: Clothing, added your note."
- **Backed by:** SDT informational feedback that ties to her own reason for using the app. Also the labor illusion: visible work makes the payoff feel real.
- **Guilt-proofing:** It counts only wins. It reflects the benefit she already named (no "what was that $64?" talks) rather than inventing a game.

### 4. Capture-moment celebration

- **How it works:** A success haptic plus a 1-line confirmation, such as "Noted · 12 in a row" on the Control Center/Lock Screen path. On the Siri path it becomes an optional 3-word spoken reply. The silent save is unchanged, and she can turn the confirmation off.
- **Backed by:** Fogg (celebration right after the behavior) and Wood (a reward right after the action builds the context link).
- **Guilt-proofing:** It only ever appears after something good. Open question: which App Intent contexts can play a haptic without bringing up UI? Test this on device.

### 5. Apple Pay tap cue (opt-in context prompt)

- **How it works:** An optional Shortcuts personal automation uses the Wallet **Transaction** trigger, which iOS has had since iOS 17. Set to Run Immediately, it starts the Spent It voice capture right after an Apple Pay tap, with merchant and amount already filled in from Wallet.
- **Backed by:** Fogg (the prompt) and Wood (cue tied to a stable context). The trigger [runs when a Wallet card is tapped](https://www.idropnews.com/ios-17/this-new-ios-17-shortcut-will-help-you-keep-track-of-your-spending/197589/) and passes along card, store, and amount.
- **Guilt-proofing:** She sets it up, so the cue is her choice (SDT autonomy). Caveat: developers report the trigger [often times out](https://developer.apple.com/forums/thread/765516) on iOS 18. Treat it as a bonus, never as the source of truth for the run. Physical card swipes won't trigger it.

### 6. Lock Screen widget as the only ambient surface

- **How it works:** A circular Lock Screen widget shows the Clear Month ring with the run number inside. A Home Screen widget adds the last match ("Target $49.82 ✓ matched"). Each unlock is a passive glance, with no push notifications.
- **Backed by:** Apple Activity widgets/complications. Also the notification-fatigue data above. The match line acts as a small surprise reward, the variable reward in Nir Eyal's Hooked, without any notification.
- **Guilt-proofing:** It's ambient and silent, and she can remove it. It never shows a count of items waiting for her.

### 7. Claim a charge (optional, later)

- **How it works:** Un-noted household charges more than 3 days old appear quietly in-app under "No note yet," never in a widget or a push notification. Either of you can tap one and speak a note. It counts toward whoever claimed it and lifts the shared ring.
- **Backed by:** Silverman & Barasch (a chance to repair blunts drop-off) and SDT autonomy (claiming is always optional).
- **Guilt-proofing:** A claim only adds, never subtracts. Risk: the list itself can read as a to-do pile. Cap it at the 5 most recent charges, and add it only if month-end mysteries stay high after v1.0.2.

## Build first: Noted Weeks + shared Clear Month (v1.0.2)

Build **Noted Weeks** and the shared **Clear Month** ring as one system. Show them on one widget and close each capture with a haptic, which folds in concepts 4 and 6. The run rewards her own captures. The ring gives you both a calm monthly frame that resets on the 1st. Both work with one shared card number: the run counts only her notes, and the ring counts household charges. The build needs four new pieces: an eligibility function, a weekly run/pass state machine, two WidgetKit widgets, and one recap card. All of it uses local data already on the phone.

### How the pieces fit

- **At capture:** the note saves silently, as today. A success haptic plays. If it's her first note this week, the run goes up by 1. The widgets reload.
- **When a charge posts:** if a note from either phone matches it, the ring advances and the widget shows "✓ matched." If no note matches, the charge just stays out of the ring's noted count, and nothing is shown against anyone.
- **Keeping both rings in sync:** each phone computes the ring from Monarch alone. A charge counts as noted when it carries a "Robin's note" or "Joe's note" tag. So both phones agree with no server.
- **Sunday night:** if she made no note that week, a pass is used automatically. With no pass left, the run rests and a new run starts, with her best run kept.
- **On the 1st:** a recap card appears the next time either of you opens the app. The ring resets and a fresh pass arrives.

### UI copy

| Moment | Surface | Copy |
| --- | --- | --- |
| Capture saved, first note of the week | Haptic + 1-line banner (optional) | Noted · 6 weeks running |
| Capture saved, later in the week | Haptic + 1-line banner (optional) | Noted |
| Capture saved, first ever | In-app, once | That's it. Spent It will find the charge and add your note. |
| Charge matched | Home Screen widget line | Target · $49.82 · matched ✓ |
| Run display | Lock Screen widget | Shared ring with her "6" inside |
| Ring closed (80%) | Widget + one-time in-app shimmer | December is clear. |
| Pass used automatically | In-app, next open, once | Quiet week, so we used your pass. Still 6 weeks running. |
| No pass left, run rests | In-app, next open, once | Fresh run started. Your best is still 11 weeks. |
| Month recap (1st) | In-app card, next open | November: 142 purchases explained, 31 mystery charges solved. The ring resets today. |
| Settings explainer | Settings | The ring counts household card purchases noted by either of you. Bills, subscriptions and transfers never count. Your weekly run counts only your notes and stays on your phone. |

Words to avoid anywhere: missed, broken, lost, failed, behind, overdue, Joe's, streak at risk.

### Edge cases

| Situation | Rule |
| --- | --- |
| Shared card number | The run uses only notes, which always come from one phone. The ring uses household totals. No charge is ever assigned to one spouse. The month recap shows household totals only, never a per-person split. |
| No-spend days, travel, sick week | A no-spend day never matters. A whole quiet week uses the monthly pass. |
| Forgot one purchase | Her run is unaffected. The ring is slightly lower, and either of you can still add a late note. |
| Charge posts 1–3 days after purchase | The run credits at capture. The ring credits at match. A purchase noted on Sunday counts for that week even if the charge posts Tuesday. |
| Pending charge changes amount (tips, gas pre-authorizations) | Evaluate only posted transactions. Match by merchant and date within a ±20% amount tolerance. |
| Note made but match fails | Still counts for her run. For the ring, treat it as noted after 7 days, and file it in Needs review without penalty. |
| Both of you note the same purchase | Match it once, and the charge counts once on the ring. Each note still counts toward its owner's own week. |
| Recurring bills, subscriptions, autopay, utilities, insurance, mortgage, transfers, card payments | Never eligible. Use Monarch's recurring flag and category groups, plus a per-merchant "never counts" toggle either of you can set with one tap. |
| A card only one of you uses | Still part of the household ring for v1.0.2. A personal coverage number for a single-owner card could come later. |
| Online orders (Amazon) | Eligible by default, since they are the classic mystery charge. Online merchants can be switched off in Settings. |
| Refunds and returns | Never eligible. A refund linked to a noted charge doesn't remove credit. |
| Under $5 (parking, vending) | Not eligible by default. The threshold is adjustable. |
| Monarch sync outage or app bug | The ring shows its last good state with a small "as of" date. The run depends only on local notes, so an outage never costs her a pass. |
| Month with very few purchases | Hide the ring percentage below 5 eligible charges. Show "3 of 3 noted" instead. |

### How we'll know in 30 days

Take the baseline from November 2026 data, then compare it with the first 30 days after ship. Coverage can't be split by person on a shared card. So her personal measures come from her notes, and household coverage tracks the shared goal. Add a hidden local stats screen, or a debug export, so you can read these numbers without asking her.

| Measure | Baseline (Nov) | Success after 30 days |
| --- | --- | --- |
| Household coverage: share of eligible charges with a note from either of you | Compute from November data | +15 points, or ≥ 80% |
| Her notes per week | Compute | Up, and weeks 3–4 at least 90% of weeks 1–2 (rules out a novelty spike) |
| Weeks with at least one note from her | Compute (out of 4) | 4 of 4, a pass included |
| Her same-day captures (note date = date of the matched charge) | Compute | Up; shows the habit lives at checkout, not as evening catch-up |
| Month-end "what was this charge?" questions Joe asks | Joe tallies at the November close | Down by half |
| Pass used | n/a | 0–1 times. Using it every month suggests even weekly is too strict. |
| Widget still on her Lock Screen | n/a | Yes at day 30 (check it, or ask) |
| Her two-question check-in at day 30 | n/a | "Does any of it feel like nagging or being graded?" gets a no. "Is there anything you'd miss if it went away?" names something. |

**Kill switch:** if she mentions guilt or grading even once, hide the run number and keep only the shared ring. Watch whether her weekly notes hold.

## Sources

- [BJ Fogg on celebration and the Tiny Habits model (TED Ideas)](https://www.ted.com/ideas/how-you-can-use-the-power-of-celebration-to-make-new-habits-stick/)
- [Fogg on B=MAP (Stanford GSB)](https://www.gsb.stanford.edu/insights/building-habits-key-lasting-behavior-change)
- [Wendy Wood interview (Behavioral Scientist)](https://behavioralscientist.org/good-habits-bad-habits-a-conversation-with-wendy-wood/)
- [Sharif & Shu, emergency reserves field experiment (Wharton PDF)](https://marketing.wharton.upenn.edu/wp-content/uploads/2016/10/Designing-More-Effective-Goals-by-Using-Emergency-Reserves-A-Field-Experiment.pdf)
- [Silverman & Barasch, On or Off Track (CU Boulder summary)](https://www.colorado.edu/business/faculty-research/2023/04/19/or-track-how-broken-streaks-affect-consumer-decisions) and [INSEAD Knowledge write-up](https://knowledge.insead.edu/marketing/consumer-streaks-are-motivating-key-keeping-them-alive)
- [Dai, Milkman & Riis, The Fresh Start Effect (PDF)](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf)
- [Kivetz, Urminsky & Zheng, goal-gradient summary (Columbia)](https://business.columbia.edu/insights/chazen-global-insights/goal-gradient-hypothesis-resurrected-purchase-acceleration)
- [Deci, Koestner & Ryan 1999 meta-analysis (PubMed)](https://pubmed.ncbi.nlm.nih.gov/10589297/)
- [Buell & Norton, The Labor Illusion (Management Science)](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.1110.1376)
- [Duolingo: Improving the streak](https://blog.duolingo.com/improving-the-streak/) and [How the streak builds habit](https://blog.duolingo.com/how-duolingo-streak-builds-habit)
- [watchOS 11 paused rings and per-day goals (9to5Mac)](https://9to5mac.com/2024/12/31/watchos-11-fixes-easier-apple-watch-health-goals/)
- [Push notification annoyance threshold survey (PhoneArena)](https://www.phonearena.com/news/Did-you-know-over-50-of-app-users-find-Push-notifications-so-annoying_id78239)
- [Shortcuts Transaction trigger (iDrop News)](https://www.idropnews.com/ios-17/this-new-ios-17-shortcut-will-help-you-keep-track-of-your-spending/197589/) and [Transaction trigger timeouts (Apple Developer Forums)](https://developer.apple.com/forums/thread/765516)

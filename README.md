# Spent It (purchase notes for Monarch)

Instructions for Claude Code. Work through the steps in order. Stop and ask me before moving past any step that fails.

Files in this folder:
- `PROMPT.md`: the full build spec, release priorities and working method.
- `DECISIONS.md`: the design decisions from the Dec 5 review.
- `voice-mode/claude-code/`: the hook script, settings and CLAUDE.md snippet for Step 1.
- `voice-mode/antigravity/`: the voice-mode skill and rule, for use in Antigravity instead.

## Step 1: Voice mode (hands-free setup)
Set up voice mode so I can work by voice from the garage. Default is OFF every session.

1. Copy `voice-mode/claude-code/speak.py` to `~/.claude/hooks/speak.py` and make it executable. It is a Stop hook that:
   - exits immediately unless `~/.claude/voice-mode-on` exists;
   - reads the hook's stdin JSON, opens `transcript_path` (JSONL), and finds the last assistant message's text;
   - speaks the line starting "Spoken:" if present, otherwise the first ~40 words with code blocks and markdown symbols stripped;
   - kills any running `say` process, then starts `say` in the background.
2. Merge `voice-mode/claude-code/settings-hooks.json` into `~/.claude/settings.json` (keep any existing hooks):
   - a Stop hook running `~/.claude/hooks/speak.py`;
   - a SessionStart hook running `rm -f ~/.claude/voice-mode-on`.
3. Append `voice-mode/claude-code/CLAUDE-voice.md` to `~/.claude/CLAUDE.md`.
4. Add permission rules so the toggle commands and the hook run without prompting me.
5. Test it: turn voice mode on, reply with a Spoken line, confirm with me that I heard it, then turn it off.

## Step 2: Skills
Install Matt Pocock's agent skills from https://github.com/mattpocock/skills into this project's `.claude/skills` folder (clone the repo and copy the skill folders, or use `npx skills add mattpocock/skills` if that targets Claude Code). At minimum: grill-me, the PRD skill and tdd. List the skills you can now see.

## Step 3: Project setup
- Initialise a Git repo with a sensible .gitignore for Expo / React Native and Swift.
- Create `docs/` for decisions.md and prd.md.

## Step 4: Build
Read `PROMPT.md`. It is the full spec and the working method. The "Release priorities" section overrides the spec's scope: build v1 only. Follow the "How we work" section: grill me first with grill-me, then write the PRD, then build every slice test-first with the tdd skill, starting with v1 step 1 (prove the Monarch API).

## Prep I am doing in parallel
- Inviting Robin to Monarch as a household member.
- Checking whether Robin's iPhone supports Apple Intelligence.
- Creating a Firebase project for the Gemini fallback.
- Drafting the base category guide.
- Picking a Monarch transaction that is safe to use for write tests.
- Turning on Apple Intelligence on my M3 MacBook so the simulator can test the on-device parser.
- Checking whether my Monarch account uses an authenticator app for MFA (needed for in-app login) or email codes.
- App name is "Spent It" (chosen). Test that Siri recognises the phrase reliably.

## Testing notes
- Simulator: test the Apple Foundation Models path (uses the Mac's Apple Intelligence). Trigger the App Intent from the Shortcuts app.
- Firebase App Check: App Attest only works on a real iPhone. In simulator and debug builds, use the App Check debug provider. On first launch the app prints a debug token in the Xcode console; I add it in the Firebase console under App Check > Manage debug tokens. Release builds use App Attest.
- Real iPhone: test the Firebase/Gemini path and real Siri use.

## iPhone Setup: Lock Screen & Siri Shortcut ("Log a Purchase")

Open **Spent It** once after installing from TestFlight so iOS registers its App Shortcuts and widgets.

### 1. Create the 2-Step "Log Purchase" Shortcut
1. Open the Apple **Shortcuts** app and tap **`+`** (top right).
2. Tap the title at the top → **Rename** → name it **`Log Purchase`**.
3. Tap **Add Action** → search for **`Dictate Text`** and add it.
4. Search for **`Spent It`** → add **`Log a Purchase`**.
5. Tap the **Purchase Note** parameter on **Log a Purchase** and set it to **`Dictated Text`**.
6. *(Optional)* Tap the `>` arrow on **Log a Purchase** and toggle **Show When Run** OFF for a silent save with haptic feedback only.
7. Tap **Done**.

### 2. Add "Log Purchase" to the Lock Screen

#### Option A: Lock Screen Widget Strip (keeps both Flashlight & Camera)
1. Wake your iPhone, **long-press the Lock Screen**, tap **Customize** → **Lock Screen**.
2. Tap the widget box directly below the clock to open *Add Widgets*.
3. Scroll to Apple's **Shortcuts** app *(not Spent It)* and tap the circular **Shortcut** widget to place it in the strip.
4. Tap the **`✕`** on the bottom *Add Widgets* drawer to dismiss the drawer *(stay in Customize mode)*.
5. **Important:** Tap directly on the newly added Shortcut circle in the widget strip — iOS defaults it to your first shortcut until you change it. In the popup, tap **Shortcut** and select **`Log Purchase`**.
6. *(Optional)* Tap the widget strip again, scroll to **Spent It**, and add the circular **Clear Month Ring** widget right beside it.
7. Tap **Done** (top right).

#### Option B: Replace a Bottom Lock Screen Corner Button (iOS 18+)
Apple allows 2 bottom corner buttons (Flashlight and Camera). Since swiping left on the Lock Screen still opens Camera, replacing the Camera button works well:
1. Long-press the Lock Screen → **Customize** → **Lock Screen**.
2. Tap **`−`** on the **Camera** (or **Flashlight**) button at the bottom.
3. Tap the empty **`+`** slot → search **Shortcuts** → tap **Run Shortcut**.
4. Tap **Choose** on the slot and select **`Log Purchase`**, then tap **Done**.

#### Option C: Control Center or Back Tap
- **Control Center:** Swipe down from top-right → tap **`+`** → **Add a Control** → **Shortcuts → Run Shortcut** → choose **`Log Purchase`**.
- **Back Tap:** **Settings → Accessibility → Touch → Back Tap → Double Tap** (or Triple Tap) → choose **`Log Purchase`**.

### 3. Hands-Free Siri Phrases
From a locked or unlocked iPhone, say any of:
- *"Hey Siri, log it in Spent It"*
- *"Hey Siri, log a purchase in Spent It"*
- *"Hey Siri, record a purchase in Spent It"*
- *"Hey Siri, add a note in Spent It"*

When Siri asks *"What did you buy?"*, speak naturally (e.g., *"Target 42 dollars kids shoes"* or *"Chipotle 16 dollars, put in miscellaneous business travel food"*). Spent It saves silently without Face ID, plays a success haptic, and updates the Lock Screen and Home Screen widgets immediately.

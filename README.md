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

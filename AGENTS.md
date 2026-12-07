## Voice mode
- Voice mode is OFF by default at the start of every session (the `SessionStart` hook removes `.agents/.voice-mode-on`).
- When the user says "voice mode on", run `touch .agents/.voice-mode-on`.
- When the user says "voice mode off", run `rm -f .agents/.voice-mode-on`.
- While `.agents/.voice-mode-on` exists, end every reply with one line starting `Spoken:` holding a plain-speech summary under 40 words: what you did, and at most one question. No code, file paths, symbols, or markdown in that line.
- Do not call `say` directly; the `.agents/hooks/speak.py` `Stop` hook speaks the `Spoken:` line automatically.

## Feature workflow
When starting any new feature or enhancement:
1. **Branch:** Create a short-lived feature branch from `main` (`feat/<slug>` or `fix/<slug>`).
2. **Design:** Run the `grilling` skill (strictly one question at a time) until every design decision is resolved before writing code.
3. **Build:** Implement slice-by-slice using the `tdd` skill (red-green-refactor, commit after each green slice). Reach for `codebase-design` or `diagnosing-bugs` when relevant.
4. **Review & Ship:** Run `code-review` before merging into `main`, and use the `release` skill when cutting a TestFlight release.

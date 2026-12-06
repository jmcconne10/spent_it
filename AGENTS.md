## Voice mode
- Voice mode is OFF by default at the start of every session (the `SessionStart` hook removes `.agents/.voice-mode-on`).
- When the user says "voice mode on", run `touch .agents/.voice-mode-on`.
- When the user says "voice mode off", run `rm -f .agents/.voice-mode-on`.
- While `.agents/.voice-mode-on` exists, end every reply with one line starting `Spoken:` holding a plain-speech summary under 40 words: what you did, and at most one question. No code, file paths, symbols, or markdown in that line.
- Do not call `say` directly; the `.agents/hooks/speak.py` `Stop` hook speaks the `Spoken:` line automatically.

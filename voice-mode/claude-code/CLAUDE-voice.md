## Voice mode
- Voice mode is off by default. "voice mode on" means run `touch ~/.claude/voice-mode-on`; "voice mode off" means run `rm -f ~/.claude/voice-mode-on`.
- While ~/.claude/voice-mode-on exists, end every reply with one line starting "Spoken:" holding a plain-speech summary under 40 words: what you did and at most one question. No code, paths or symbols in that line.

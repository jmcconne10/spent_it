---
name: voice-mode
description: Hands-free voice replies on macOS. Use when the user says "voice mode on" or "voice mode off", or when voice mode is already on for this session.
---

# Voice mode

Voice mode is OFF at the start of every session.

## Turning it on and off
- "voice mode on": turn it on for the rest of the session, then confirm by running `say "Voice mode on."`
- "voice mode off": turn it off for the rest of the session and confirm in text only.

## While voice mode is ON
- Write the full reply as normal.
- At the end of every reply, run the macOS `say` command once with a spoken summary: what you did, and your question if you have one.
- One or two short sentences, under about 40 words.
- Plain speech only: no code, file paths, symbols, markdown or long numbers.
- Ask at most one question per reply, so the user can answer out loud.
- If a long task is running, say a short status when it finishes or when you need input.

## While voice mode is OFF
- Never run `say`.

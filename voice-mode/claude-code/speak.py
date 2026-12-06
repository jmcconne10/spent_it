#!/usr/bin/env python3
"""Claude Code Stop hook: speaks a short summary of the last reply while voice mode is on."""
import json, os, re, subprocess, sys

FLAG = os.path.expanduser("~/.claude/voice-mode-on")
if not os.path.exists(FLAG):
    sys.exit(0)

data = json.load(sys.stdin)
last = ""
with open(data["transcript_path"]) as f:
    for line in f:
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if entry.get("type") != "assistant":
            continue
        content = entry.get("message", {}).get("content", [])
        texts = [c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text"]
        if any(texts):
            last = "\n".join(texts)

m = re.search(r"^Spoken:\s*(.+)$", last, re.MULTILINE)
if m:
    speech = m.group(1)
else:
    text = re.sub(r"```.*?```", " ", last, flags=re.DOTALL)
    text = re.sub(r"[`*#>|_\[\]]", " ", text)
    speech = " ".join(text.split()[:40])

if speech:
    subprocess.run(["pkill", "-x", "say"])
    subprocess.Popen(["say", speech])

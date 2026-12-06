#!/usr/bin/env python3
"""Antigravity Stop hook: speaks a short summary of the last reply while voice mode is on."""
import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

FLAG = Path(__file__).resolve().parent.parent / ".voice-mode-on"


def allow_stop() -> None:
    print(json.dumps({"decision": "allow"}))


def extract_speech(text: str) -> str:
    match = re.search(r"^\s*\*{0,2}Spoken:\*{0,2}\s*(.+)$", text, re.MULTILINE)
    if match:
        speech = match.group(1).strip()
        speech = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", speech)
        speech = re.sub(r"[`*_]", "", speech)
        return " ".join(speech.split())

    cleaned = re.sub(r"```.*?```", " ", text, flags=re.DOTALL)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"[`*#>|_\[\]]", " ", cleaned)
    return " ".join(cleaned.split()[:40])


def read_last_reply(transcript_path: str) -> str:
    path = Path(transcript_path)
    full_path = path.with_name("transcript_full.jsonl")
    if full_path.is_file():
        path = full_path

    if not path.is_file():
        return ""

    last = ""
    with path.open(encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if entry.get("type") != "PLANNER_RESPONSE":
                continue
            content = entry.get("content")
            if isinstance(content, str) and content.strip():
                last = content
    return last


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print extracted speech to stderr instead of invoking macOS say.",
    )
    args = parser.parse_args()

    if not args.dry_run and not FLAG.exists():
        allow_stop()
        return 0

    try:
        data = json.load(sys.stdin)
    except ValueError:
        allow_stop()
        return 0

    if data.get("terminationReason") == "USER_CANCELED":
        allow_stop()
        return 0

    transcript_path = data.get("transcriptPath") or data.get("transcript_path") or ""
    last_reply = read_last_reply(transcript_path) if transcript_path else ""
    speech = extract_speech(last_reply) if last_reply else ""

    if speech:
        if args.dry_run:
            print(f"[dry-run] {speech}", file=sys.stderr)
        else:
            subprocess.run(
                ["pkill", "-x", "say"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            subprocess.Popen(
                ["say", speech],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )

    allow_stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

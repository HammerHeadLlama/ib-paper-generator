#!/usr/bin/env python3
"""Record each question paper's time allowance (minutes) in the bank.

    python3 tools/add_durations.py <subject-id>

Reads the cover page of every question paper listed in papers/<subject-id>.json (see link_papers.py),
finds the printed duration ("1 hour 15 minutes"), and writes it as `mins` on that file's entry in
data/<subject-id>.json. It also notes whether the cover lets candidates choose questions: `choice` (true
when it does) and `pick` (how many questions to answer, when the cover says simply "Answer one question").
Covers that are scans are read with tesseract when it is installed.
Only these numbers are stored; no paper content is copied.
"""
import json, re, shutil, subprocess, sys, tempfile
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
PAT = re.compile(r"(\d)\s*hours?(?:\s*(?:and\s*)?(\d{1,2})\s*minutes?)?|(\d{2,3})\s*minutes", re.I)
ALLOWED = {45, 60, 75, 90, 105, 120, 135, 150, 165, 180}


def minutes(text):
    for m in PAT.finditer(text):
        v = int(m.group(1)) * 60 + int(m.group(2) or 0) if m.group(1) else int(m.group(3))
        if v in ALLOWED:
            return v
    return None


NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5}
CHOICE = re.compile(r"answer (?:one|two|three|four|five|any|either)\b|and one question from|of the options|in one section", re.I)
PICK = re.compile(r"answer (one|two|three|four|five) questions?\b(?! (?:from|in)\b)", re.I)


def rubric(text):
    """(choice, pick) from the cover's instructions."""
    t = " ".join(text.split())
    if not CHOICE.search(t):
        return False, None
    picks = {NUM[m.lower()] for m in PICK.findall(t)}
    complex_ = re.search(r"and one question from|of the options|in one section", t, re.I)
    return True, (picks.pop() if len(picks) == 1 and not complex_ else None)


def ocr(page):
    if not shutil.which("tesseract"):
        return ""
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "cover.png"
        page.get_pixmap(dpi=150).save(png)
        r = subprocess.run(["tesseract", str(png), "-", "--psm", "6"], capture_output=True, text=True)
        return r.stdout


def main():
    sid = sys.argv[1]
    bank_path = ROOT / "data" / f"{sid}.json"
    bank = json.loads(bank_path.read_text())
    manifest = json.loads((ROOT / "papers" / f"{sid}.json").read_text())
    found = by_ocr = choices = 0
    missing = []
    for fi in sorted({it["qf"] for it in bank["items"]}):
        rel = manifest["files"].get(str(fi))
        if not rel:
            continue
        doc = pymupdf.open(ROOT / manifest["base"] / rel)
        pages = list(doc)[:2]
        text = "\n".join(p.get_text() for p in pages)
        v = minutes(text)
        if v is None:  # a scanned cover
            text = "\n".join(ocr(p) for p in pages)
            v = minutes(text)
            by_ocr += v is not None
        entry = bank["files"][fi]
        for k in ("mins", "choice", "pick"):
            entry.pop(k, None)
        if v is None:
            missing.append(entry["path"])
        else:
            entry["mins"] = v
            found += 1
        choice, pick = rubric(text)
        if choice:
            entry["choice"] = True
            choices += 1
            if pick:
                entry["pick"] = pick
    bank_path.write_text(json.dumps(bank, separators=(",", ":"), ensure_ascii=False))
    print(f"{sid}: duration found for {found} question papers ({by_ocr} by OCR), not found for {len(missing)}; {choices} papers let candidates choose questions")
    for p in missing:
        print("  no duration:", p)


if __name__ == "__main__":
    main()

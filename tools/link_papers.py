#!/usr/bin/env python3
"""Make a subject's past papers load by themselves, with no folder to choose.

Usage: python3 tools/link_papers.py <subject-id> <folder of that subject's past papers> [--copy]

Matches the PDFs in the folder to the question bank by size and SHA-256 (so renamed or
reorganised folders work), then writes papers/<subject-id>.json and makes papers/<subject-id>
point at the folder (a symlink, or a copy of just the matched files with --copy).
The page reads papers/<subject-id>.json on start. If it is there, the papers load from
papers/<subject-id>/ and the "choose folder" step disappears.

papers/ is in .gitignore: IB past papers are copyright of the IB, so they must not be
committed to a public repository. Only serve them somewhere you are allowed to.
"""
import hashlib, json, os, shutil, sys
from pathlib import Path

def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    copy = "--copy" in sys.argv
    if len(args) != 2:
        sys.exit(__doc__)
    sid, folder = args[0], Path(args[1]).expanduser().resolve()
    root = Path(__file__).resolve().parent.parent
    subjects = json.loads((root / "data" / "subjects.json").read_text())
    subj = next((s for s in subjects if s["id"] == sid), None)
    if not subj:
        sys.exit(f"Unknown subject {sid}. Known: {', '.join(s['id'] for s in subjects)}")
    if not folder.is_dir():
        sys.exit(f"Not a folder: {folder}")
    bank = json.loads((root / subj["bank"]).read_text())
    by_size = {}
    for i, f in enumerate(bank["files"]):
        by_size.setdefault(f["size"], []).append(i)
    found = {}
    for p in sorted(folder.rglob("*")):
        if p.suffix.lower() != ".pdf" or not p.is_file():
            continue
        cands = [i for i in by_size.get(p.stat().st_size, []) if i not in found]
        if not cands:
            continue
        h = sha256(p)
        for i in cands:
            if bank["files"][i]["sha256"] == h:
                found[i] = p
                break
    out = root / "papers"
    out.mkdir(exist_ok=True)
    dest = out / sid
    if dest.is_symlink():
        dest.unlink()
    files = {}
    if copy:
        for i, p in found.items():
            rel = bank["files"][i]["path"]
            (dest / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, dest / rel)
            files[str(i)] = rel
    else:
        if dest.exists():
            sys.exit(f"{dest} already exists and is not a symlink. Remove it or use --copy.")
        os.symlink(folder, dest, target_is_directory=True)
        files = {str(i): p.relative_to(folder).as_posix() for i, p in found.items()}
    (out / f"{sid}.json").write_text(json.dumps({"format": 1, "subject": sid, "base": f"papers/{sid}/", "files": files}))
    missing = [bank["files"][i]["path"] for i in range(len(bank["files"])) if i not in found]
    print(f"{sid}: matched {len(found)} of {len(bank['files'])} files -> papers/{sid}.json")
    for m in missing[:20]:
        print("  missing:", m)
    if len(missing) > 20:
        print(f"  ... and {len(missing) - 20} more")

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Which code files mention these names? Run BEFORE moving, deleting or renaming anything.

Reports, for each candidate name, the code files whose text contains it, with the matching
line, so a false positive (a short name colliding inside a longer identifier) is visible
immediately. A hit is a hint, not a reference: read the line and confirm it is a real path use.

Usage
-----
  python refcheck.py --root <project> --scan app desktop tools --name _scan_edu.py \
      --name "release dir" --name graph_dump.json
  python refcheck.py --root <project> --scan app --names-file candidates.txt --max-hits 5

Defaults are deliberately bounded: heavy/runtime directories are skipped, only text
source/doc extensions are read, files over --max-bytes are ignored, and each name prints at
most --max-hits files. Exit code is always 0 — this is a probe, not a gate.
"""

from __future__ import annotations

import argparse
import os
import re
import sys

DEFAULT_SKIP = {
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv", "env",
    "dist", "build", ".next", ".cache", ".mypy_cache", ".pytest_cache", ".ruff_cache",
    "site-packages", "models", "engine", "data", "logs", "trash", "_internal", "hermes",
    "vendor", "third_party", "ms-playwright", "ComfyUI_windows_portable",
}

DEFAULT_EXTS = {
    ".py", ".pyi", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".html", ".htm",
    ".json", ".bat", ".cmd", ".ps1", ".psm1", ".vbs", ".sh", ".bash", ".md", ".txt",
    ".ini", ".cfg", ".toml", ".yaml", ".yml", ".css", ".rs", ".go", ".java", ".rb", "",
}


def parse_args(argv):
    p = argparse.ArgumentParser(description="Find code that mentions given names.")
    p.add_argument("--root", required=True, help="project root")
    p.add_argument("--scan", nargs="+", required=True,
                   help="directories (relative to --root) or files to search")
    p.add_argument("--name", action="append", default=[],
                   help="candidate name to look for (repeatable)")
    p.add_argument("--names-file", help="file with one candidate name per line")
    p.add_argument("--max-hits", type=int, default=8, help="files printed per name")
    p.add_argument("--max-bytes", type=int, default=3_000_000,
                   help="skip text files larger than this")
    p.add_argument("--skip", default="", help="extra comma-separated directory names to skip")
    p.add_argument("--literal", action="store_true",
                   help="plain substring match instead of case-insensitive regex")
    return p.parse_args(argv)


def load_names(args):
    names = list(args.name)
    if args.names_file:
        with open(args.names_file, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line and not line.startswith("#"):
                    names.append(line)
    return names


def iter_targets(root, scan_paths, skip_dirs, exts, max_bytes):
    for rel in scan_paths:
        base = os.path.join(root, rel)
        if os.path.isfile(base):
            yield base
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [d for d in dirnames if d not in skip_dirs]
            for name in filenames:
                if os.path.splitext(name)[1].lower() not in exts:
                    continue
                path = os.path.join(dirpath, name)
                try:
                    if os.path.getsize(path) > max_bytes:
                        continue
                except OSError:
                    continue
                yield path


def main(argv=None):
    args = parse_args(argv if argv is not None else sys.argv[1:])
    names = load_names(args)
    if not names:
        print("nothing to check: pass --name or --names-file", file=sys.stderr)
        return 0

    skip_dirs = set(DEFAULT_SKIP)
    skip_dirs.update(x for x in args.skip.split(",") if x)
    patterns = {
        n: (re.compile(re.escape(n)) if args.literal else re.compile(re.escape(n), re.IGNORECASE))
        for n in names
    }
    hits = {n: [] for n in names}
    scanned = 0

    for path in iter_targets(args.root, args.scan, skip_dirs, DEFAULT_EXTS, args.max_bytes):
        try:
            with open(path, encoding="utf-8", errors="ignore") as fh:
                lines = fh.read().splitlines()
        except OSError:
            continue
        scanned += 1
        rel = os.path.relpath(path, args.root)
        for n, rx in patterns.items():
            if len(hits[n]) >= args.max_hits:
                continue
            for i, line in enumerate(lines, 1):
                if rx.search(line):
                    hits[n].append(f"{rel}:{i}: {line.strip()[:160]}")
                    break

    print(f"scanned {scanned} text files {args.scan}")
    for n in names:
        got = hits[n]
        verdict = "NO HITS - no code path mentions it" if not got else "hits below - read the line"
        print(f"\n### {n}  ({len(got)} file(s), cap {args.max_hits}): {verdict}")
        for h in got:
            print("    " + h)
    print("\nreminder: a hit only counts if the line is a real path use; a substring inside a")
    print("longer identifier (page.html inside variables_page.html) is not a reference.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

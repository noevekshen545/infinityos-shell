# Tidying a project the user still runs

Use when the user says "наведи порядок", "clean up the project", "move the backups/temp/test files
into trash", "collect the project docs into one folder", or asks to keep only the files that actually
work. The deliverable is a project whose root contains only launch/update entrypoints, a trash folder
that can still give everything back, and a documents folder the user can read.

Two hard rules govern everything below: **nothing is deleted, only moved**, and **no candidate is
moved until you have shown that no code reads it**.

Commands are shown as shell/Python for clarity; in Hermes prefer the native tools where they exist
(`search_files` for listings and content search instead of `ls`/`grep`/`find`, `read_file` for single
files, `patch` for edits) and use `terminal` only for what they cannot express.

## 0. Ground rules

- Never edit the app's own source during cleanup. Audit and cleanup produce files (trash batch,
  documents folder, ignore file) — not code changes.
- The app is usually running. Keep it healthy through every step (`curl` the port at the end) and
  never move a path the running server reads — check references first, not afterwards.
- Inventory and verification output goes to a scratch file, then `read_file` it: on hosts where
  `terminal` truncates long output to a line or two, an inline listing is unusable. Independent
  probes join with `;`, never `&&`.
- A single-file rule of thumb: if a directory looks like a runtime output or cache the code creates
  on demand (`_shots/`, `.calibry_cache/`, an empty `apps/`), leave it — it is not debris even when
  it looks like debris.

## 1. Inventory the level you are cleaning

Enumerate the target directory (root, or one package) and sort every entry, without counting file
contents of heavy directories — a walk into `models/`, `engine/`, `_internal/`, `node_modules/` or a
virtualenv costs minutes and answers nothing:

```python
# scratch: invent.py  — root inventory, heavy dirs counted as "many"
import os
ROOT = r"<project>"
HEAVY = {"models", "engine", "python", "_internal", "hermes", "data", "logs",
         "node_modules", "ms-playwright", "ComfyUI_windows_portable", "trash"}
def count(d):
    return sum(len(f) for _, _, f in os.walk(d))
for e in sorted(os.listdir(ROOT)):
    p = os.path.join(ROOT, e)
    kind = "dir " if os.path.isdir(p) else "file"
    n = "-" if kind == "dir " and e in HEAVY else (f"{count(p):,}" if kind == "dir " else os.path.getsize(p))
    print(f"{kind} {n:>12}  {e}")
```

Then classify into three buckets and keep the third visible:

1. **keep-list** — what launches and updates the app (`.bat`, `.vbs`, `.ps1`, `.exe`, `.lnk`, `.ico`,
   ignore file, the project's own new documents folder);
2. **junk by name** — one-off AI/QA artifacts and snapshots. Pattern that covers nearly all of it:
   `^(_qa_|_patch|_audit|_journal|_disc_smoke|_make_|_cdp_|_px\.|_check_|_scan_|_test_|_t_|_verify_)`
   plus `*.out`, `r.out`, draft `page.html`, `graph_dump.json`-style dumps, `_backups*/`, `_backup_*`,
   an unpacked release/update directory;
3. **unknown** — printed and reported, never silently moved.

Root-level test scripts written by an assistant are recognisable by the leading underscore and the
verb (`_scan_*`, `_verify_*`, `_t_*`). They are the highest-value, lowest-risk thing to clear.

## 2. Reference check before any move

Run `scripts/refcheck.py` (bundled with this skill) over the code trees:

```bash
python scripts/refcheck.py --root <project> --scan app desktop tools defaultapps modules \
    --name graph_dump.json --name _scan_edu.py --name "hermes update"
```

Rules for reading the result:

- **Zero hits in code = safe to move.** Hits in the assistant's own history/notes files
  (`agentai_workspace_*.json`, your own description documents) do not count — those are transcripts,
  not code paths.
- **A hit is a hint, not a link.** Re-read the hit lines with context before deciding:

```python
import re
for rel in ["app/mesh_sync.py", "app/genlab/packs.py"]:
    for i, line in enumerate(open(rel, encoding="utf-8", errors="ignore"), 1):
        if re.search(r"_backups", line):
            print(f"{rel}:{i}: {line.strip()[:150]}")
```

  Outcome in practice: `backups` appears only as a path constant *inside* `data/`
  (`data/recovery_backups`, `data/mesh_sync_backups`) plus a rollback folder the extension system
  creates itself — so the root-level `_backups/` and `backups/` are dead and the code regenerates its
  own. Say that in the report; the distinction is the whole value.
- **Word collisions are the norm for short names**: `r.out` matches inside `player.out`, `page.html`
  inside `variables_page.html`, `design-system` inside an unrelated skill description. Confirm a path
  with a directory separator or a file extension at the end of the token.
- Directory names referenced *as a directory* (`app/server/books.py` mentioning `.calibry_cache`) mean
  the code creates and fills it — moving its contents is safe, moving the mechanism is not.

## 3. Move, with a manifest and an undo

```python
import os, json, shutil, datetime
ROOT, DATE = r"<project>", "<YYYY-MM-DD>"
TRASH = os.path.join(ROOT, "trash", f"cleanup-{DATE}")
CATEGORIES = {"ai-test-files": junk_by_pattern, "old-backups": backup_dirs,
              "unpacked-release": ["release update dir"], "other": ["design-system"]}
manifest = []
def do_move(src, rel, cat):
    os.makedirs(os.path.join(TRASH, cat), exist_ok=True)
    dst = os.path.join(TRASH, cat, os.path.basename(rel.rstrip("\\/")))
    shutil.move(src, dst)
    manifest.append({"cat": cat, "rel": rel, "dst": os.path.relpath(dst, TRASH)})
```

What lands in the batch, always together:

- `МАНИФЕСТ.json` — the list above, so any single item can be hand-restored later;
- `ВЕРНУТЬ.py` — ten lines: read the manifest, `shutil.move` each item back to `ROOT/rel`, skip items
  that already exist, print what it did;
- `ЧИТАЙ-МЕНЯ.txt` — plain language: what each category holds and why it is safe, how many files and
  how much space left the root, the one-command restore, and "emptying this is safe once the app has
  been used normally for a while".

Do not run the moves one tool call at a time. One script that moves everything, records the manifest,
prints the per-item result and the failure list — then report from that output.

Move whole directories with `shutil.move` inside the same volume (an instant rename) instead of
copy-then-delete: an unpacked release directory of 18 000 files costs no time this way.

## 4. Documents folder

Gather the project's own `.md` into one root-level folder, then write a generated structure document
into it:

- **Move only the project's docs**: status/report/journal/roadmap files, an assistant-written
  technical description, the audit document. Report which ones moved.
- **Leave in place** docs the code serves or that sit beside their subject (`app/DOCUMENTATION.md`,
  `app/MEDIA_MODULE.md`, package READMEs) and say so.
- **Exclude vendored and agent-internal docs** with an explicit skip set — `models/`, `defaultapps/`,
  `_internal/`, `hermes/`, an embedded agent's `backend/` (its skills, library READMEs, locales).
  Without the skip set a "all project .md" listing returns ~1500 rows of third-party documentation;
  count them and mention them in one line instead.
- **The structure document** (`СТРУКТУРА.md`-style) earns its place: top-level tree with per-directory
  file counts and a one-line purpose each, key root files, app/ subdirectory breakdown, LOC per main
  package (computed, not quoted from old docs), the docs left in place, and a closing section saying
  where the debris went and how to undo. Numbers measured at write time, with the date.

## 5. Make it stick, then verify

- Extend the ignore file in the same session: `trash/`, the trash-batch name pattern, screenshot/output
  directories, `_t_*`-style scratch patterns. A cleanup that is not ignored is undone by the next
  `git add -A`.
- Verify with facts: root entry count before vs after, per-category file counts inside the batch,
  total size moved, and a health check of the running app (`curl` the port). Report `exit 0` as
  "the script finished", never as "the app is fine".
- Re-list the root when done. Long-lived processes (the app itself, a scheduled agent) keep writing
  scratch files into the working directory: files with the same junk pattern appearing *after* the
  cleanup are a finding to hand the user with the pattern name — do not chase them silently, and move
  them once more if they belong in the batch.
- Close with the next step the cleanup unblocked, normally `git init` plus a first snapshot, now that
  the ignore file can keep 100k+ runtime files out of the history.

---
name: codebase-inspection
description: "Describe/inspect a codebase: LOC, shape, endpoints."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [LOC, Code Analysis, pygount, Codebase, Metrics, Repository]
    related_skills: [github]
prerequisites:
  commands: [pygount]
---

# Codebase Inspection with pygount

Analyze repositories for lines of code, language breakdown, file counts, and code-vs-comment ratios using `pygount`.

## When to Use

- User asks for LOC (lines of code) count
- User wants a language breakdown of a repo
- User asks about codebase size or composition
- User wants code-vs-comment ratios
- General "how big is this repo" questions
- User asks you to describe, assess or judge an application from its source tree (what it does, how big, how solid) — see "Fast Shape Inventory" and "Reporting the Result" below
- User asks what should be improved, whether the project is "in good shape", or for an audit / fix list — follow `references/legacy-app-audit.md` end to end
- User asks you to tidy up the project — "наведи порядок", move backups / temp / AI test files into a trash folder, or collect the project's documents into one folder — follow `references/safe-cleanup-and-move.md` end to end

## Prerequisites

```bash
pip install --break-system-packages pygount 2>/dev/null || pip install pygount
```

## 1. Basic Summary (Most Common)

Get a full language breakdown with file counts, code lines, and comment lines:

```bash
cd /path/to/repo
pygount --format=summary \
  --folders-to-skip=".git,node_modules,venv,.venv,__pycache__,.cache,dist,build,.next,.tox,.eggs,*.egg-info" \
  .
```

**IMPORTANT:** Always use `--folders-to-skip` to exclude dependency/build directories, otherwise pygount will crawl them and take a very long time or hang.

## 2. Common Folder Exclusions

Adjust based on the project type:

```bash
# Python projects
--folders-to-skip=".git,venv,.venv,__pycache__,.cache,dist,build,.tox,.eggs,.mypy_cache"

# JavaScript/TypeScript projects
--folders-to-skip=".git,node_modules,dist,build,.next,.cache,.turbo,coverage"

# General catch-all
--folders-to-skip=".git,node_modules,venv,.venv,__pycache__,.cache,dist,build,.next,.tox,vendor,third_party"
```

## 3. Filter by Specific Language

```bash
# Only count Python files
pygount --suffix=py --format=summary .

# Only count Python and YAML
pygount --suffix=py,yaml,yml --format=summary .
```

## 4. Detailed File-by-File Output

```bash
# Default format shows per-file breakdown
pygount --folders-to-skip=".git,node_modules,venv" .

# Sort by code lines (pipe through sort)
pygount --folders-to-skip=".git,node_modules,venv" . | sort -t$'\t' -k1 -nr | head -20
```

## 5. Output Formats

```bash
# Summary table (default recommendation)
pygount --format=summary .

# JSON output for programmatic use
pygount --format=json .

# Pipe-friendly: Language, file count, code, docs, empty, string
pygount --format=summary . 2>/dev/null
```

## 6. Interpreting Results

The summary table columns:
- **Language** — detected programming language
- **Files** — number of files of that language
- **Code** — lines of actual code (executable/declarative)
- **Comment** — lines that are comments or documentation
- **%** — percentage of total

Special pseudo-languages:
- `__empty__` — empty files
- `__binary__` — binary files (images, compiled, etc.)
- `__generated__` — auto-generated files (detected heuristically)
- `__duplicate__` — files with identical content
- `__unknown__` — unrecognized file types

## Fast Shape Inventory (no pygount)

When the question is about an app's *shape* — entrypoints, route handlers, page count, module roles — pygount's language totals are the wrong tool, and on a tree with multi-GB asset dirs a full scan is slow. `ls`/`wc -l`/`grep` answer it in one pass and never crawl the heavy dirs:

```bash
cd /path/to/repo
find app -maxdepth 1 -name "*.py" | wc -l                       # modules in a package
find app -maxdepth 1 -name "*.py" -exec cat {} + | wc -l       # LOC in that package
ls app/routes/*.py | wc -l ; cat app/routes/*.py | wc -l        # one layer down
cat app/main.py | wc -l                                          # monolith size
ls app/templates/*.html | wc -l ; ls app/static/js/*.js | wc -l  # page and frontend count
grep -cE "^\s*@(app|router)\.(get|post|put|delete|patch|websocket)" app/routes/*.py  # endpoint surface
ls -la app                                                       # entrypoint, config, flag files
```

Route-decorator count is the fastest honest measure of a web app's surface; LOC-per-package plus file counts give module roles without reading code. `--bounded` always: `-maxdepth`, a `-name` filter, or `ls` — never an unbounded traversal.

## Reporting the Result

- **Pick the register before writing a single number.** "Tell me what this app is / what it gives me" wants human language: what a person can actually do with it, how it behaves, is it powerful — no file names, sizes, line counts or endpoint counts. Metrics and structure belong in an audit, a fix list, or an explicit technical ask. Answering a description question with an inventory gets you corrected ("мне не техническое, а человеческое"), and the inventory has to be written twice.
- Separate **measured** from **documented**: say which numbers you computed yourself (and how) and which come from the project's own status/journal files. Never present a doc claim as a measured fact.
- Answer the actual question with a verdict: one or two sentences taking a position ("powerful in capability, weak in maintainability"), then the evidence. A feature list with no judgement is not an answer.
- Keep **capability** and **maintainability** apart: after the feature inventory, give an explicit weaknesses paragraph (monoliths, no VCS, no tests, debris files, opt-in/disabled modules) instead of praising only.
- Name the concrete largest offenders with sizes — a weakness claim without file/size evidence reads as opinion.
- Confirm the app is actually running before judging it: `curl -s -m 5 -o /dev/null -w "%{http_code}\n" http://127.0.0.1:<port>/`.

## Decluttering a live project: move, never delete

Tidying a project the user actively runs is a *reversible-move* job, not a delete job. Full recipe and script shapes: `references/safe-cleanup-and-move.md`; the reference checker is runnable as `scripts/refcheck.py`.

1. **Inventory the target level before moving anything** — enumerate the directory's files and subdirectories, sort every entry into keep-list / junk-by-name / unknown, and print the unknown list instead of guessing. Everything not in the keep-list is either moved or explicitly reported as "left alone".
2. **Reference-check every candidate first.** Scan the code trees for the name (`scripts/refcheck.py`, or a scratch `.py` when you need custom output). A name match is a *hint*, not a reference: read the matching lines and confirm a real path use — a `backups` word inside a `data/*_backups` constant, or `page.html` inside `variables_page.html`, is a false positive. Grep the *usage* lines with context for directory names, because the same word is usually a different path.
3. **Move into `<project>/trash/<batch-name>/<category>/`** — flat files from a previous cleanup session tell you the user's own convention; match it. Category subfolders named in the user's language (`файлы-тестов-ии`, `бэкапы-старые`, `обновление-…`) beat one undifferentiated heap.
4. **Leave an undo path in every trash batch**: a JSON manifest (per item: category, original relative path, path inside trash), a restore script that reads that manifest and moves everything back in one command, and a plain-language read-me saying what moved, why, how much space it freed and when the trash may be emptied. `rm` is never the answer; the user empties the trash themselves once the app still works.
5. **Documents: gather the project's own `.md` into one folder at the root, but not every `.md`.** Leave in place any doc the code serves or that sits beside what it describes; exclude vendored and agent-internal docs (a library README inside `models/`, an agent's bundled `skills/`) with an explicit skip list — enumerate without one and the "all the project's docs" list comes back as ~1500 library files. Then write one generated structure document in that folder: top-level tree with per-directory file counts and a one-line purpose, the key root files, the LOC per main package, and the list of docs left in place.
6. **Update the ignore file to match the new layout** the same session (add `trash/`, the trash-batch patterns, screenshot/output dirs) so the next `git add -A` cannot pick the debris back up.
7. **Verify after the moves**: entry count at the target level before and after, per-category counts inside the trash batch, and the app's own health check (`curl` the port) — not just "the script exited 0".
8. **Re-enumerate the target level when you finish.** A running app or a scheduled agent recreates scratch files in the working directory while you work; report reappearing artifacts as a finding with a name pattern, do not silently chase them.

Report in the user's language, plain prose: what moved (counts, sizes), what you deliberately left and why, anything that reappeared, the restore command, and the next step the cleanup unblocked (usually "now `git init`"). A cleanup report is not a metrics table.

## Pitfalls

9. **A file is safe to move only when no code path uses it — and "no grep hit" proves nothing until you read the hit lines.** Substring matching collides constantly on short names (`r.out` inside `player.out`, `.calibry_cache` inside a longer constant). Confirm the hit is a path, then check whether the code creates that directory anyway (a cache or output dir regenerates, so moving its contents is safe).
10. **Never present an untested classification as complete.** Print the entries you did not classify and say you left them; a silent "everything done" report on a tree you only pattern-matched is the failure the user will catch.

1. **Never run a recursive `du -sh`/`find` from the repo root when the tree holds model, asset or dependency directories** — `du -sh models engine venv node_modules` on a repo with multi-GB weights blows the tool timeout and you lose the entire batch's output. Bound every traversal (`-maxdepth`, `-name`) or `ls` the directory and report sizes only for what matters.
2. **Join independent probes with `;`, not `&&`** — a probe that legitimately exits non-zero (`ls` on a glob with no match, `find` with no hits, `grep -c` returning 0) short-circuits everything after it and the rest of the diagnostic batch silently never runs.
3. **In repos without version control, count backup copies and one-off script debris separately** — `*_backup*.py`, `_qa_*.js`, `*_patch_stage*.py` and multi-MB dumps sit beside the real code and inflate every total; report core LOC apart from debris or the numbers mislead.
4. **Read the project's own status/journal docs before deducing state from code** — a project log or `STATUS_*.md` states current state, known damage and which subsystems are flag-disabled far faster than reading modules; it also tells you which files are legacy.
5. **Always exclude .git, node_modules, venv** — without `--folders-to-skip`, pygount will crawl everything and may take minutes or hang on large dependency trees.
6. **Exclude minified bundles from any frontend grep** — `--exclude='*.min.js'` (plus `--include='*.js'`). One vendored `*.min.js` (plotly-class chart/3D bundle) matches tens of thousands of times, floods the result and hides the real hits.
7. **Aggregate with a script, not a shell pipeline** — a `grep | sort | uniq -c` over hundreds of files returns a truncated one-line blob. Write the aggregator to a scratch `.py`, run it with `python`, and have it print only the top-N grouped rows; the same applies to counting occurrences across thousands of files.
8. **Group noisy events by their subsystem tag, not their raw text** — log through one tag per subsystem (`[STT]`, `[WX/CUR]`, `Feed fetch`) and count per tag. Raw-string grouping reports one recurring bug as dozens of "unique errors" and buries the real ranking.
2. **Markdown shows 0 code lines** — pygount classifies all Markdown content as comments, not code. This is expected behavior.
3. **JSON files show low code counts** — pygount may count JSON lines conservatively. For accurate JSON line counts, use `wc -l` directly.
4. **Large monorepos** — for very large repos, consider using `--suffix` to target specific languages rather than scanning everything.

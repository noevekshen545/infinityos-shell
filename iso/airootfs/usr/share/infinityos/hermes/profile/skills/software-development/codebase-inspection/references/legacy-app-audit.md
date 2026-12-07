# Auditing a large legacy app into a prioritized fix list

Use when the user asks "what should I improve", "is it hard to build this alone", or wants an
audit / cleanup document. The deliverable is a file the user acts on directly: every item carries
its evidence (file, size, count, or log line) plus the concrete action, ordered by priority.

Opinions are cheap; the whole value is that each claim is measured. Collect first, write once.

Commands below are shown as shell for brevity; in Hermes prefer the native tools where they exist
(`search_files` target='files' for listings, content search instead of `grep`, `read_file` for single
files) and fall back to `terminal` for what they cannot express.

## 0. Ground rules

- Read the project's own state docs first (`README`, `STATUS_*.md`, `*_REPORT.md`, journals,
  a project-infinity-style overview). They name current state, known damage and flag-disabled
  modules, and mark which files are legacy. Cheaper than deducing all of it from code.
- Confirm the app actually runs before judging it: `curl -s -m 5 -o /dev/null -w "%{http_code}\n" http://127.0.0.1:<port>/`.
- Never touch the app's source while auditing. The audit writes exactly one document, and it goes
  where the project's other docs live (repo root), in the name the user gave it.
- Bound every traversal (`-maxdepth`, `-name`, `ls`). Never `du -sh`/`find` from the root of a tree
  holding models, `node_modules` or weights — it blows the timeout and you lose the whole batch.
- Join independent probes with `;`, never `&&` — a probe that legitimately exits non-zero kills the rest.

## 1. Compliance and repeatability

```bash
test -d .git && echo GIT || echo NO-GIT
ls requirements*.txt pyproject.toml Pipfile setup.py environment.yml 2>/dev/null
find . -maxdepth 3 -name 'requirements*.txt' -o -maxdepth 3 -name 'pyproject.toml' 2>/dev/null
```

- A `pyproject.toml` may belong to a compiled side-crate, not the app: if it names a `[tool.maturin]`
  section or a `*_rs` package, it is not a dependency manifest. Say so instead of reporting
  "dependencies are pinned".
- No VCS + no lockfile is the top finding of almost every solo project: without VCS, every later
  cleanup step (deleting debris, splitting monoliths) is irreversible, so it goes first in the plan.
- Count tests against the surface to state the ratio, not a vibe:
  `find . -name 'test_*.py' -not -path '*/node_modules/*' | wc -l` versus the route-handler count.

## 2. Debris census

```bash
ls _qa_* _patch* _backup* *.out.txt *.err 2>/dev/null | wc -l
ls -d _backups* 2>/dev/null
```

Count root-level one-off scripts, patch/QA artifacts, backup directories and dumps separately from
core code, and report the biggest single offenders by size (`ls -la`, then the top few). Debris next
to real code inflates every other number and is the cheapest thing to fix — but only after VCS exists.

## 3. Structure: biggest files, dead assets, silent failures

```bash
find app -type f \( -name '*.py' -o -name '*.js' -o -name '*.html' \) -size +50k -exec ls -la {} \; | sort -k5 -nr | head -25
grep -rn 'except:' app --include='*.py' | wc -l
grep -rnE 'except[^:]*:\s*pass' app --include='*.py' | wc -l
grep -rcE 'TODO|FIXME|XXX|HACK' app --include='*.py' | sort -t: -k2 -nr | head
```

- **Dead assets**: for each frontend file outside `static/`, grep its basename across templates and
  static; zero hits means it is unreferenced (candidate leftover). Do the same for large modules
  (`server_backup.py`-style snapshots, `*_20260824_*.py` dumps with a `__pycache__` `.pyc` next to
  them — a compiled artifact proves the file was once imported, which is worth reporting).
- **Silent failures**: bare `except:` and `except: pass` counts are the honest maintainability signal;
  the fix is to narrow the exception and log at DEBUG.
- **Vendored libraries** sitting inside the app's own module folder (MB-sized `three-vrm*.js`-class
  bundles) belong in a vendor path — report them as a structure issue, not as app code.

## 4. Route collisions (web apps)

Parse decorators and the router prefix per file rather than trusting the raw endpoint count: a path
and method declared in two files is a real bug — the later `include_router` wins silently.

```python
# scratch: routes_audit.py
import re, pathlib
seen, dups = {}, []
for f in pathlib.Path('app/routes').glob('*.py'):
    src = f.read_text(errors='ignore')
    m = re.search(r'APIRouter\(\s*prefix\s*=\s*["\']([^"\']*)', src)
    prefix = m.group(1) if m else ''
    for meth, path in re.findall(r'@router\.(get|post|put|delete|patch)\(\s*["\']([^"\']*)', src):
        key = (meth.upper(), (prefix + path).rstrip('/') or '/')
        if key in seen:
            dups.append((key, seen[key], f.name))
        seen[key] = f.name
for d in dups:
    print(d)
```

Also flag repeated helper names inside one file by name only, stated as "needs manual scoping check" —
nested functions legitimately repeat names, so do not present that count as confirmed dead code.

## 5. Log-driven findings (the part users feel)

Aggregate one run over the app's log files with a script, never a shell pipeline:

- bucket lines containing `ERROR` / `WARNING` / `Traceback` by their subsystem tag and count per tag
  (raw strings report one recurring bug as dozens of distinct errors);
- take the top-N tags as findings, in the form: symptom, exact log line, subsystem, what to change;
- separately bucket slow-request lines (request durations >= 1 s) and rank by worst single duration —
  name the endpoint and the number ("`GET /api/desktop/commands` — 25 000 ms");
- for each error worth reporting, name the mechanism, not just the symptom: a missing model file that
  the loader keeps auto-downloading, a schema column added without a migration, a cache-less fetch that
  logs every failed retry, a sandbox iframe without `allow-scripts`;
- note the log size and absence of rotation as its own finding.

Do not treat "external service unreachable" as user error — the finding is that the app has no cache,
no backoff, and no honest status indicator, so an offline moment turns into an error wall.

## 6. Writing the document

Structure that gets acted on:

1. One-paragraph method note: what was inspected (paths, counts, log period) so the numbers are checkable.
2. Priority table first: `# | what | why urgent | effort`. Nothing else above it.
3. Then one section per theme, each item as **fact** (with evidence) + **what to do** (concrete steps):
   VCS, dependencies, live log errors, performance, debris/structure, code quality, architecture and
   reliability, user-visible product gaps.
4. A safe execution order as its own section: VCS first, then move (not delete) debris, then pin
   dependencies, then a handful of smoke tests, then log errors one per commit, and only then split
   monoliths one file at a time. State the check after every step (port responds, no new tracebacks,
   the touched page opens by hand).
5. Final **"what I did not check"** section — UI by hand, networking features, backups, anything
   inferred rather than measured. This user asks for verified claims and reads that section.

Keep the priority honest: "missing VCS" and "the 25-second endpoint" outrank "split a 350 KB module",
even though the second is the more interesting work.

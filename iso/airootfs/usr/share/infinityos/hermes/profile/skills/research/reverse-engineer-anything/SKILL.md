---
name: reverse-engineer-anything
description: Use to RE shipped binaries, apps, firmware from evidence.
---

# REA — Reverse Engineer Anything (5 skills, local)

Full clone: `E:/compilinfinity/dist/InfinitySearch/agent/rea` (upstream: https://github.com/morluto/rea).

REA reverse-engineers shipped artifacts (native binaries, Electron/JS apps, packages, firmware, browser targets) using runtime evidence, not just source. Do NOT load all skills; use this as an on-demand index. Skill copies live in `agent/rea/.agents/skills/<name>/SKILL.md` — read the matching one and follow it.

## When to use
A claim depends on a shipped binary/package, decompilation, runtime evidence, or version comparison of a distributed app. NOT for ordinary analysis of a complete source repository.

Inventory:
- reverse-engineer-anything — main skill: explain features, compare versions, decompile, guide reconstruction from a shipped artifact. Skip REA for ordinary source-repo architecture analysis.
- rea-tool-design — design/change REA investigation tools, CLI/MCP contracts, Evidence semantics.
- rea-analysis-optimization — optimize REA providers/workflows for context, latency, CPU, memory.
- rea-ci-tests-audit — audit REA's own CI/test suites (false passes, fixture drift).
- rea-changelog-update — REA release changelogs from pinned git history.

Caveats: REA itself is a Node/TypeScript CLI (`src/`, `install.sh`, package.json) — its provider/CLI commands need `npm install` in the repo, and external fetches (npm) often fail from this Windows machine; check availability before promising REA runtime commands, otherwise work from the SKILL.md methodology and docs/ only. Never modify files under `agent/rea` unless the user asks to work on REA itself.

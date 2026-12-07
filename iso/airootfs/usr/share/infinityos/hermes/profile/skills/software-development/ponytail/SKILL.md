---
name: ponytail
description: Use when user says 'ponytail' or wants minimal-code review.
---

# Ponytail (6 skills, local)

Full clone: `E:/compilinfinity/dist/InfinitySearch/agent/ponytail` (upstream: https://github.com/DietrichGebert/ponytail, MIT).

A "lazy senior dev" suite: the smallest change that fully solves the task. Do NOT load all skills; use this as an on-demand index.

## When to use
User says "ponytail", "be lazy", "simplest solution", "yagni", complains about over-engineering/bloat, or asks for a code review / repo audit / shortcut-debt ledger.

Skill inventory (canonical copies live in `agent/ponytail/skills/<name>/SKILL.md`; the `.openclaw/skills/` tree is a duplicate — ignore it):
- ponytail — main mode: minimal-solution coding + short human-readable replies. Levels lite/full/ultra/off. Trigger: "ponytail", "be lazy", "simplest solution", "yagni", complaints about over-engineering.
- ponytail-review — quality review of a change (logic, safety, load, tests, necessity); reads connected code, not only the diff.
- ponytail-audit — one-shot whole-repo audit: bugs, security, perf, untested risky code, delete/merge/split advice. Changes nothing.
- ponytail-debt — ledger of `shortcut:` / `ponytail:` comments. Read-only report.
- ponytail-gain — display measured savings from the benchmark. Read-only.
- ponytail-help — quick reference of levels/commands. Read-only.

How to use: read the matching `agent/ponytail/skills/<name>/SKILL.md` and follow it. Rules: never modify files under `agent/ponytail` (read-only library); write outputs to the working directory. The repo also ships hooks/commands for other CLIs — ignore those, only SKILL.md matters here.

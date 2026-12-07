---
name: claude-skills-library
description: Use when a task may match a claude-skills library skill.
---

# Claude Skills Library (362 skills, local)

Covers specialized skills for engineering, engineering-team, product, marketing, finance, research, research-ops, project-management, compliance/RA-QM, C-level advisory, business ops, commercial, productivity, markdown-html, agent-launcher.

A full clone of https://github.com/alirezarezvani/claude-skills lives at:
`E:/compilinfinity/dist/InfinitySearch/agent/claude-skills`

Do NOT load all skills. Use this as an on-demand index:

1. When a task plausibly matches a specialized skill, search the index:
   `search_files(pattern="<keyword>", path="E:/compilinfinity/dist/InfinitySearch/agent/claude-skills/.hermes/skills/claude-skills/skills-index.json")`
   The JSON maps domain -> [{name, description}]. Domain counts: engineering 90, engineering-team 53, marketing-skill 49, c-level-advisor 46, ra-qm-team 19, product-team 17, productivity 12, research 10, project-management 9, commercial 8, business-operations 7, marketing 7, agent-launcher 6, business-growth 5, finance 5, research-ops 5, compliance-os 9, markdown-html 5.
2. Once a skill name is chosen, find its real SKILL.md — paths vary per domain, so locate it by name:
   terminal: `find E:/compilinfinity/dist/InfinitySearch/agent/claude-skills -path "*/<skill-name>/SKILL.md"`
   (the `.hermes/skills/claude-skills/<domain>/<name>` entries are symlink stubs; on Windows they are text files containing the relative target path — `cat` one to resolve it quickly.)
3. Read that SKILL.md and follow it. Its scripts/ and references/ sit beside it and run locally (most tools are stdlib-only Python).

Rules: never modify files under agent/claude-skills (read-only library); write any output artifacts to the working directory instead.
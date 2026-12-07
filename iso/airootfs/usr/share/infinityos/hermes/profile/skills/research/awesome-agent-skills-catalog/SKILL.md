---
name: awesome-agent-skills-catalog
description: Find skills in the VoltAgent curated catalog (1000+).
---

# Awesome Agent Skills catalog (index-only)

Repo: `E:/compilinfinity/dist/InfinitySearch/agent/awesome-agent-skills` — a curated LINK list (README.md, 1885 lines, ~274 external GitHub repos: Claude/Anthropic, Vercel, Cloudflare, Stripe, Supabase, Microsoft, Google, Sentry, Expo, OpenAI, community). The skills themselves are NOT vendored here.

## How to use
1. Search the catalog by topic/vendor/tool:
   `search_files(pattern="<keyword>", path="E:/compilinfinity/dist/InfinitySearch/agent/awesome-agent-skills/README.md")`
2. Each entry gives a skill name + link (officialskills.sh or github.com). Follow the github link to find the skill's SKILL.md path in its source repo.
3. To actually install one: shallow-clone its source repo into `E:/compilinfinity/dist/InfinitySearch/agent/` (network here is flaky — prefer `git clone --depth 1` in a background terminal with retries, or codeload ZIP + `unzip -t` integrity check), then copy the skill folder (without .git) into `E:/compilinfinity/dist/InfinitySearch/app/hermes_module/.hermes-portable/skills/<name>/`. skills_list picks it up without restart.

## Notes
- Do not clone all 274 repos; install on demand.
- Catalog is a link list only — no local skills-index.json (unlike claude-skills-library).

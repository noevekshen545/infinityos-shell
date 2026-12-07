---
name: replica-skill
description: Use when cloning or rebuilding an existing app end-to-end.
---

# Replica (11 skills, local)

Full clone: `E:/compilinfinity/dist/InfinitySearch/agent/replica-skill` (upstream: https://github.com/Jakeschincariol/replica-skill).

A pipeline for building a clone of an existing app. Do NOT load all skills; use this as an on-demand index. Each skill is a top-level folder: read `agent/replica-skill/<name>/SKILL.md` and follow it.

## When to use
User wants to clone/rebuild an existing app ("make my version of X", "plan the clone", "recon this app", parity check of a clone, launch/pricing for a clone).

Pipeline order and triggers:
- replica-recon — reverse-engineer any app into a recon map (screens, flows, components, data model, feature matrix). Start here.
- replica-architect — stack/schema/API plan from the recon map.
- replica-design — rebuild the design system (colors, type, spacing, components).
- replica-build — rebuild screens from the map, core flow as a vertical slice first.
- replica-backend — auth, migrations, payments (Stripe), email, jobs.
- replica-test — click-through QA of every flow, Playwright-based test plan.
- replica-diff — parity score vs the original, missing-features list.
- replica-brand — naming/rebrand with trademark/domain/handle checks.
- replica-launch — landing page, pricing vs original, launch copy.
- replica-deploy — ship live with a preflight gate (tests green, parity, rebrand sweep).
- replica-entrepreneur — market/user-research of the app being cloned (reviews on App Store, G2, Reddit...).

Rules: skills pass state through files like `replica/recon.md` and `replica/features.csv` in the working directory — keep them there, never under `agent/replica-skill` (read-only library). `tests/` in the repo is the author's suite, not for normal use.

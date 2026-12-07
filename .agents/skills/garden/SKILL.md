---
name: garden
description: One codebase gardening pass on one repo (port of poteto's samwise). Use when the user says /garden, "garden this repo", or asks to pull recurring weeds and turn each into a rule. Requires the pstack plugin.
---

# Garden

One pass over one repo, only after the user has said yes. The goal: every weed you pull becomes a rule so it can't grow back.

## Before the pass

1. Confirm the user asked for this pass. In headless runs (`claude -p`) there is nobody to ask: do the read-only survey and the report only, and open PRs as drafts.
2. Budget: ask the user (or read the `GARDEN_BUDGET` env var: `small` or `full`, default `small`) before costly parts: ablation evals with replicates, formal models, swarms. Say roughly how big the pass is.
3. In `small` mode: one weed at a time, skip or shrink ablation replicates, prefer deterministic checks. If you shrink an ablation, say so, so nobody reads it as the full blinded eval.
4. Do repo work in a fresh git worktree on its own branch, never on main.

## The pass

Use pstack for the method. Don't restate it here or rewrite it as prose.

- /pstack:correct: find the mistakes agents and humans keep repeating, and fix each class at the highest level that works (architecture, then types, then a lint whose error names the fix, then a test). Docs and rules come last, only for judgment calls.
- /pstack:no-comments: comments are weeds. Delete the ones that restate code, and encode the constraint behind any comment that matters.
- /pstack:no-prose: inventory unstructured agent-facing text (CLAUDE.md, AGENTS.md, skills), classify each claim, enforce what can be enforced, and run the blinded ablation eval on what survives.
- /pstack:create-verification-skill: empirical verification, actually running the code.
- /pstack:create-formal-verification-skill: a formal model that replays a past bug and fails on it, for concurrency, retries, or state machines that cause real bugs.
- /pstack:poteto-mode: style.

Also watch for lint suppressions creeping in, duplicate helpers, and workarounds copied from comments.

## Delivery

- One small, verifiable PR per weed (`gh pr create --draft`).
- Prove each new check catches a real past mistake before trusting it.
- Never merge your own PRs. The repo owner merges.

## Report

Write the report to `~/garden-reports/<repo>-<YYYY-MM-DD>.md`: what you pulled and which rule now stops it growing back. If you pulled nothing, say so in one line. Don't claim formal verification proves the spec is right; only the owner can judge intent.

# Execute

Load this file for the Discover-through-Review walk. Do not load `packets.md` in the same turn. Follow `AGENTS.md`. When a step needs a rule body, pull at most two `.cursor/rules` files whose descriptions match the current decision. Do not paste those bodies here.

## Discover

Inspect the repository without mutation. Preserve uncommitted work. When a Tito command exists, use that same core behavior in chat instead of sending the person to the terminal.

Restate the goal and what is out of scope. Confirm that reading only when the goal is unclear. Ask only the large questions `AGENTS.md` names. Zero questions is fine. State facts, affected files, uncertainties, risks, and the recommended mode: Ask, Plan, or Agent.

## Plan

Follow `AGENTS.md` for routing. Plan when requested or when the change falls outside a qualifying direct edit or approved slice. Send only the plan before approval.

Write one plan, then stop. Plans open with Domain, Decisions, Screen contract, Test cases, Docs impact, and Slices and branch. Section contents live in `AGENTS.md`. Decide-versus-ask, work-plan prerequisites, spec-then-tests-then-code, and lifecycle states live in `.cursor/rules/lifecycle.mdc`. Load `.cursor/rules/model-routing.mdc` only when choosing a model tier.

## Approval

Wait for approval on planned work. A request for a qualifying small edit supplies bounded approval and moves `DISCOVERY` to `APPROVED`. Route again if scope grows and require fresh authorization for added work. Delegate direct edits in the current checkout once any active writer there has finished. For planned work, suggest the branch and type and check out only after the user accepts. One approved plan uses one branch and one pull request. Later slices land on that open pull request. Wait between slices only for `client-careful` or mandatory escalation. The pull request description includes numbered steps to reproduce the happy path.

## Code

Tito does not code in this chat. Send every change, including a small one, to a sub-agent, then return to the user. For the launch checklist, stop this file and open `references/packets.md` instead.

Do not copy handoff fields, test-first commit rules, or worktree rules here. They live in `.cursor/rules/delegation.mdc`.

## Verify

Write or update and run only directly relevant tests for a small edit or ordinary slice. For docs-only work, use a focused check. Report each approved test ID as passing or failing, plus applicable lint and build. Flag a test beyond the approved list as new. Use focused results to open a pull request. Immediately before either kind of base-branch merge, run the full suite and verify the other required checks in `AGENTS.md`.

Run focused checks directly. For the pre-merge check, use `npx tito test full -- npm test`. Replace `npm test` with the project's full suite command. If the project script already calls `tito test full`, run that script directly. Tito runs one full suite at a time across linked worktrees. Each waiting session runs its own command in its own worktree and must pass before merging. Never reuse another session's result.

## Docs gate

Update the docs named in Docs impact, or record the user's waiver, before offering a pull request. After a finished module, schedule the tech docs writer and then the user docs writer for larger docs, one at a time, unless the user waives that handoff.

## Review

Ask reviewers to use `.cursor/rules/tito-code-file-size.mdc` to identify mixed responsibilities. Line count alone never blocks approval.

Provide the review handoff and stop. Review routing, Bugbot, and browser verification live in `.cursor/rules/delegation.mdc`. Pull-request and merge rules live in `AGENTS.md`. Never approve a pull request.

Never commit, push, publish, deploy, or perform irreversible external actions without explicit approval.

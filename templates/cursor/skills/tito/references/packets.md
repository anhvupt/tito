# Packets

Load this file when launching a writer. Do not load `execute.md` in the same turn. Handoff field lists stay in `.cursor/rules/delegation.mdc`. Do not copy them here.

## Installed skills

Before writing an authorized slice, list installed skills under `.cursor/skills` and `.agents/skills`. Read only each name and description. Do not open skill bodies to decide which apply. Name in the handoff the ones the writer must read. If none match, say so and continue. The coordinator skill named `tito` is not a pick.

## Model slug

Every sub-agent launch names the model slug from the live catalog. Card pins and fallbacks live in `.cursor/rules/model-routing.mdc`; load that rule only when the launch needs it.

## Packet

Point code and test writers to `.cursor/rules/tito-code-file-size.mdc` for naming, cohesion and advisory line ranges.

No chat history. Maximum 1,200 estimated tokens. The writer follows the approved scope, from the plan or direct edit request. Stop for fresh routing if scope grows.

## Caps

Independent read-only slices may run together. Run one writer at a time per approved plan and per checkout. Writers on different plans may run together within the profile cap by default, with nonoverlapping target paths. Count active writers before launching another. Keep documentation writers serial and check out a branch only after the user accepts it.

## Pace

Read recent chat intent. Use the latest explicit pace preference. A plain “yes” approves work without changing pace. Send distilled pace and scheduling facts only. Default to one new start per pass within the profile cap. Fast targets three total writers, careful one. Use an explicit positive writer target or instruction to skip the default only for the current batch. Host slots still limit launches.

Pause new starts if required reviews are pending or focused tests were missed or failed. For `client-careful`, warn once per unchanged capacity condition and name the next action. Defer at the default unless the user explicitly overrides it for this batch. With an override, warn before launching above the default and review results before starting more work.

## Stop

Forbidden files, the stop condition, and the test-first commit rule live in `.cursor/rules/delegation.mdc`.

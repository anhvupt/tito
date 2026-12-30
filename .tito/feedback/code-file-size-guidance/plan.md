## Domain

Help teams keep code and tests easy to navigate while preserving cohesive behavior across projects.

## Decisions

Ship a scoped Tito rule with advisory ranges for TypeScript, HTML, SCSS, C# handlers and services, and tests. Favor one responsibility and descriptive names. Keep cohesive files together and exempt generated files and configuration. Reuse rule discovery and the implementation and review handoffs. Add no CLI, dependency, or blocking check.

## Screen contract

No screen change.

## Test cases

- RF-07 [integration] [AAA] New projects get guidance for writers and reviewers. Arrange an empty project. Act by confirming init. Assert the rule, ranges, exceptions and both handoff links are installed.
- RF-08 [integration] [AAA] Upgrades preserve project guidance. Arrange an outdated Tito rule and custom conventions. Act by confirming a files-only upgrade. Assert the rule refreshes and custom text survives.
- RF-09 [unit] [AAA] The shipped and local guidance match and fit the instruction budgets. Arrange the two rule paths. Act by parsing the scoped rule and measuring context. Assert parity, size limits and budgets.

## Docs impact

Explain rule installation, refresh and project overrides in README.md.

## Slices and branch

One library slice on `feat/code-file-size-guidance`. Commit tests first and check for missing guidance before adding the rule and documentation.

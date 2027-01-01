# Tito

**Quiet orchestration. Trusted continuity.**

Tito is a chat-first engineering coordinator for solo builders. You talk to one
coordinator. Tito confirms the goal, plans when needed, and delegates the
authorized work to a sub-agent.

The spec records the decisions and the conventions behind them, the test cases
you review before they are written, and the docs that must change. Tito is
local-first and Git-friendly. It coordinates your documentation, rules, and
specialists, and it updates the docs named in the plan before a pull request.

## What Tito helps with

- **One place to ask:** use ordinary Cursor chat or `/tito` instead of manually
  coordinating several agents.
- **Routing:** Tito recommends Ask for read-only work, Agent for a qualifying
  small edit or an approved slice, and Plan for other changes or on request.
- **Plans that make decisions:** Tito confirms the goal and what is out of
  scope, then asks only the questions that are large; zero is fine.
  `client-careful` still asks for medium decisions. `solo-balanced` and
  `solo-fast` decide small and medium choices and report them on a `Decided:`
  line. One obvious reading continues after a one-line confirmation. Tito asks
  before locking a large decision or a product-vision change. The plan
  records that decision and includes signatures, schemas, pseudocode, or
  guidance code when that makes implementation clearer. Decisions name the
  convention they follow. Test cases carry a layer tag: `[unit]`,
  `[integration]`, or `[e2e]`. The plan also lists its docs impact.
- **A light joke, sometimes:** after `Hola, Tito here!`, Tito may add one short
  joke. It does not replace the answer, and it stays out of the CLI.
- **Smaller reviews:** work is split into bounded slices with acceptance
  criteria, tests, forbidden changes, risks, and a stop condition.
- **Safer changes:** Tito preserves uncommitted work, refuses silent overwrites,
  and requires approval before commits, pushes, deployments, publication, or
  irreversible external actions.
- **Project-aware adoption:** Tito is intended to discover and preserve existing
  rules, skills, BMad workflows, and project-owned specialists rather than
  replacing them.
- **Controlled model use:** Tito recommends the least expensive capable tier,
  and each launch names the selected model. Explore, docs, and ordinary work
  use the cheap host family (Grok on Cursor, Sonnet on Claude). Core work uses
  the stronger coding family. Architecture, security, and ERP work stay on the
  reasoning family. If a requested model is unavailable, Tito asks instead of
  substituting one silently.

## Specialists

You call Tito. Tito selects only the specialists the task needs. A specialist's
mode decides whether it may change anything:

| Specialist | Read-only mode | Mutating mode |
| --- | --- | --- |
| Explorer | Scout the repository | — |
| Product analyst | Clarify requirements | — |
| Architect | Decide the technical approach | — |
| ERP specialist | Advise or review domain rules | — |
| QA reviewer | Review correctness | — |
| Security reviewer | Review security-sensitive changes | — |
| Frontend engineer | Design | Implement files |
| Backend engineer | — | Implement files |
| DevOps engineer | Plan | Change infrastructure, with approval |
| Tech docs writer | — | Update technical documentation |
| User docs writer | — | Update user documentation |
| Cleanup specialist | — | Remove leftover files |
| Local startup | — | Start missing local processes; ask before pending migrations. It confirms the branch, pulls with fast-forward only, and asks before touching a dirty tree or a pull that cannot fast-forward. |

Several independent read-only specialists may work together, including while a
writer is active. Each approved plan allows one active writer at a time on that
plan's branch and lands on one pull request. When no writer blocks progress,
Tito lists the approved slices whose prerequisites are met as writer candidates.
With `client-careful`, each slice must reach `APPROVED_FOR_COMMIT` before the
next writer starts. A dependent slice also waits for `APPROVED_FOR_COMMIT` when
its prerequisite requires independent review. Ordinary dependencies in
`solo-balanced` and `solo-fast` may proceed at `READY_FOR_REVIEW`.

The default writer caps across plans are 3 for `client-careful`, 6 for
`solo-balanced`, and 12 for `solo-fast`. Delegation counts existing writers on
other plans toward the cap. Tito does not code in the chat. Every change,
including a small one, goes to a sub-agent, and Tito returns to the user.
Before writing an approved slice, Tito lists installed skills, reads only each name and description, and names in the handoff the ones the writer must read.
Documentation writers stay one at a time. Docs named in the plan are updated,
or you waive them, before Tito offers a pull request.
After a module is finished, Tito still schedules the tech docs writer and then
the user docs writer, one at a time, before calling that module done. Skip
that handoff only when you explicitly waive it for that module. Each specialist carries triggers,
knowledge references, handoffs, and a stop condition. The detailed prompt stays
lean and loads knowledge only when that mode needs it.

Stack knowledge points to the stack owner's official resource for the project's version and is never copied in.

`tito init` writes Cursor agent files such as `.cursor/agents/tito-frontend.md` from the roster above, and `tito upgrade` refreshes them.

## Chat first, CLI when useful

Chat is the primary mental model. Every operation is implemented once in the
core and exposed through both chat and the CLI:

- `/tito` is the open-ended coordinator.
- `/tito-inspect` and `tito inspect` produce the same repository report.
- `/tito-apply` and `tito apply --dry-run` produce the same adoption plan.
- `/tito-local-startup` brings this repo's local stack up.

Tito-coordinated chat responses begin with `Hola, Tito here!` so you can see
that the coordinator is active. The greeting is not added to CLI or
machine-readable output.

## Install in a project

```sh
npm install -D @anhvupt/tito
npx tito init --profile client-careful
npx tito init --profile client-careful --confirm
```

The first `init` prints the plan and writes nothing. In a terminal, omitting
`--profile` asks you to choose `client-careful`, `solo-balanced`, or
`solo-fast`. A script or piped command must still pass `--profile`.
`--confirm` creates the missing `tito.yaml`, specialist agents, and `/tito`
skills. It also installs Tito's scoped rules under `.cursor/rules/`
including pull-request, screen-language, vietnamese-copy, init-upgrade-admin,
commit-branch, and `tito-code-file-size.mdc` for implementation and review. If
`AGENTS.md` already exists, Tito appends its bootstrap and leaves
the existing guidance in place. It refuses to overwrite a Tito file that is
already there. In a terminal, `tito init --confirm` then asks for the git base
(`dev`, `develop`, `main`, or `master`), screen language (`vi` or `en`),
tenancy (`single` or `multi`), optional comma-separated surface ids, and
whether to auto-create a pull request after implementation, and whether to
auto-merge a slice pull request after checks pass. The auto-create question is
`Auto-create a pull request after implementation? [Y/n]`. Enter, `y`, or `yes`
stores yes. `n` or `no` stores no. The auto-merge question is
`Auto-merge a slice pull request after checks pass? [y/N]`. Enter, `n`, or
`no` stores no. `y` or `yes` stores yes. Empty surface ids omit `product.surfaces`.
A non-interactive init with `--profile` does not ask; it stores
`git.autoPullRequest: true` and `git.autoMerge: false` and does not invent the other product fields.
Preview without `--confirm` does not ask and does not write. An existing
`tito.yaml` is left unchanged. Storing those answers does not open or merge a pull request.
Errors on a terminal are red, and `NO_COLOR` turns that off.
Open a new Cursor chat, then start with `/tito`.

Upgrade an existing project after installing a newer Tito:

```sh
npx tito upgrade
npx tito upgrade --confirm
```

`--confirm` installs the latest `@anhvupt/tito` and refreshes Tito-owned
agents, skills, and scoped rules. Consumer rules, agents, and other project
skills stay untouched.

Both `init` and `upgrade` ship [file size guidance](templates/cursor/rules/tito-code-file-size.mdc)
for TypeScript, HTML, SCSS, C# handlers and services, and tests. The ranges
prompt a review of responsibilities. Line count alone never blocks a change.
For Angular, keep global routes in `app.routes.ts` and lazy-load substantial
route groups from each feature's own routes file with `loadChildren`.
Keep project overrides in a separate rule or outside the Tito bootstrap in
`AGENTS.md` because upgrades replace the shipped rule.

In `AGENTS.md`, it refreshes a bootstrap bounded
by one unindented `<!-- tito:bootstrap start -->` line and one unindented
`<!-- tito:bootstrap end -->` line in that order. Text outside those markers
stays byte for byte. If there are
no markers and no Tito bootstrap heading, Tito appends its bootstrap after the
existing text if no code fence is left open at the end. An unbounded Tito bootstrap
heading or ambiguous markers, including markers inside a fenced code block, are
conflicts. An existing upgrade
target that Tito cannot read as a regular UTF-8 file is also a conflict.
The preview reports each conflict. A confirmed upgrade with any
conflict exits unsuccessfully before asking for settings, installing the package,
or writing project files.

In a terminal, `tito upgrade --confirm` asks only for settings missing from
`tito.yaml`, including git base, screen language, tenancy, surfaces, auto-create
pull request, and auto-merge. Enter on the auto-create question stores yes.
Enter on the auto-merge question stores no. Tito preserves YAML comments, the
profile, existing settings, and pinned models. It fills missing model roles
with defaults. Non-interactive upgrades and projects without `tito.yaml` skip
the settings questions.

`tito init` and `tito upgrade` install Tito's shell and MCP guard hooks in `.cursor/hooks.json`. A missing file is created with both Tito entries. A valid file gets each missing `tito hook` entry appended; other keys stay. An existing Tito entry is left unchanged. Cloud agents do not run beforeMCPExecution. Remove a guard by deleting Tito's entry, or the file if it only has those entries. Invalid JSON is a conflict. Both confirmed operations refuse and write nothing when the hooks file conflicts.

Tito is installed in each project. It is not a required global command.
An opt-in local admin index (`tito admin add|list|remove|refresh`) can register
repos under `~/.config/tito/admin/` and store recent commit subjects, dates, and
touched paths — never diffs. A project `tito.yaml` still overrides any personal
default. The safety floor cannot be weakened.

## Workflow validation

An explicit request for a change can authorize direct Agent routing when Tito
assesses it as small, local, reversible, and low-risk. Delegate that edit in the
current checkout. Plan other changes unless the user already approved the
implementation slice. Follow requests for a plan. Route expanded scope again
and get fresh authorization for the added work.
Read-only review stays in Ask and keeps any risk and review requirements.

Core helpers validate the plan, progress, and delegation data supplied by their
caller. `evaluateWorkPlan` checks dependencies and review thresholds, enforces
one active writer per plan, and returns ready read-only slices and approved
writer candidates. `validateDelegation` checks specialist modes and applies the
writer cap to the requested activations plus any existing writer count supplied
by the caller. Tito has no persistent writer registry.

The Cursor guidance tells the coordinator when to choose a candidate, launch
work across plans, and ask for approval. The coordinator tracks active writers
and follows the approval rules in `AGENTS.md`. `scheduleWriterBatch` proposes
starts and validates each delegation against the effective limit for that batch.

### Scheduling independent writers

Tito chooses the pace from recent user intent. The latest explicit preference
wins. A plain “yes” approves work without changing the pace. The coordinator
passes the resulting pace signal, approved and ready candidates, active writer
scopes, free host slots, review and focused-test status, and prior warning keys.
Use stable plan and checkout IDs and consistent repository-relative paths across
checkouts. Chat history stays out of scheduling state and handoffs.

Fast targets three total writers, including already active writers. Careful
targets one. Without a pace preference, start at most one new writer per pass
within the profile default. An explicit positive writer target or instruction to
skip the default can exceed the profile default
for this batch, including under `client-careful`. Host capacity still limits new
starts. A later pace choice replaces the previous one without changing the
profile or configuration.

Start only authorized, ready, independent work, using separate plans and
checkouts with nonoverlapping target paths. Use one documentation writer at a
time. Pending required reviews and missed or failed focused tests pause new
starts until addressed, even with a pace override. Under `client-careful`,
defer at the default and suggest waiting or requesting a batch override. Warn
before launching above the default with an override and review the results
before starting more work. Report each unchanged condition once.

## Current commands

```sh
node dist/cli.js --help
node dist/cli.js --version
node dist/cli.js inspect
node dist/cli.js inspect --root .
node dist/cli.js apply --dry-run --profile solo-balanced
node dist/cli.js init --profile solo-balanced
node dist/cli.js upgrade
node dist/cli.js upgrade --confirm
node dist/cli.js admin add
node dist/cli.js admin list
node dist/cli.js admin refresh
node dist/cli.js admin remove --root /path/to/repo
node dist/cli.js admin retro --week 2026-W40
node dist/cli.js test full -- node --test test/
node dist/cli.js guard test-first --base "$slice_base" --test test/example.test.mjs
node dist/cli.js hook before-shell
node dist/cli.js hook before-mcp
node dist/cli.js worktree tidy
node dist/cli.js worktree tidy --confirm
```

`inspect` reads `tito.yaml` when it exists and checks whether `AGENTS.md` is
present. It does not write to the directory.

`apply --dry-run` prints the proposed `tito.yaml` and `AGENTS.md` actions. It
does not write. `apply` without `--dry-run` is refused.

`init` prints the same kind of plan for `tito.yaml`, `AGENTS.md`, and the
specialist agent files. It writes those files only with `--confirm`, and it
refuses when an existing file would be overwritten. In chat, `/tito-init` runs
this same command.

`upgrade` previews changes to Tito-owned files and reports conflicts. With a
conflict-free plan, `--confirm` refreshes those files and installs the latest
`@anhvupt/tito` in consumer projects.

`admin` is opt-in. `add` registers the current repo (or `--root`), `list` prints
registered paths, `remove` drops one path, and `refresh` writes local branch plus
the last 50 commit subjects, dates, and file paths (secrets like `.env` skipped;
no diffs) for chat and CLI to share.

`worktree tidy` (chat: `/tito-worktree-tidy`) reports each linked worktree as protected, merged-clean, dirty, unmerged, behind, fresh, or missing. It removes a merged clean worktree and its local branch only with `--confirm`, after rechecking that the worktree and branch still qualify. Local Git ancestry can establish that a branch is merged. A squash-merged branch requires a merged pull request from the same repository with the exact branch name, current tip, and selected base, and a merge commit reachable from that local base. Tito keeps the worktree and branch when this evidence is missing or cannot be verified. It does not delete remote branches or rebase.

`retro` builds that week's report from local git and saves `retros/<week>.json`
and `retros/<week>.md` under the admin root. Review-fix counts, docs-blank, and
merge duration say unavailable until GitHub data is added.

Before starting each slice, record its starting commit with
`slice_base=$(git rev-parse HEAD)` and include that SHA in the handoff. Run
`guard test-first --base "$slice_base" --test <file>` when the slice is complete,
before the next slice starts. Repeat `--test` for each approved test path. The
first commit must change at least one of those paths and may change only those
paths. Later commits must leave those paths and all `test/**`, `*.test.*`, and
`*.spec.*` files untouched. A guard failure names the file, if any, and the
commit. Run the approved tests separately to verify that they fail before
implementation.

`hook before-shell` is machine-only (no chat skill). It reads Cursor
beforeShellExecution JSON on stdin and writes `{permission: allow|ask|deny}` to
stdout, then exits 0. Invalid input fails open with allow. It asks before
base-branch pushes and merges, force-pushes, `gh pr merge`, and `npm publish`.
It denies `gh pr review --approve`. `hook before-mcp` uses the same merge policy
for `merge_pull_request` in beforeMCPExecution. Cloud agents do not run that
hook. The hook commands can read `git.autoMerge` and the profile from `tito.yaml`.
They ask before a pull request merge even with `git.autoMerge: true` because
they receive no trusted risk assessment or check results. Fields supplied in
hook stdin cannot grant merge permission or supply that evidence.

## How work moves

The normal careful path is:

`DISCOVERY → PLANNED → APPROVED → IMPLEMENTING → READY_FOR_REVIEW → APPROVED_FOR_COMMIT → DONE`

Work follows clarify, then domain, then the spec doc, then failing tests, then code. Discover clarifies. The plan opens with Domain. In Code, the agent writes the spec doc named in Docs impact first, then the approved tests, confirms they fail, then implements until they pass.

Six working principles guide that path: research, then judge; fixed floor, flexible tools; adopt before building; business before tech; clarify, domain, document, test, then code; and it depends, so show it.

A qualifying small edit request supplies bounded approval for the
`DISCOVERY` → `APPROVED` transition. Review feedback can return an in-scope
slice to implementation.
Other lifecycle skips are rejected.

For a small edit or an ordinary implementation slice, write or update and run
only directly relevant tests. The implementation handoff lists their paths.
Passing focused tests count toward slice completion and opening the pull
request. Run the full suite only immediately before merging a pull request
into a base branch, for either a user-requested merge or auto-merge.

### Running the full suite across worktrees

In a project that uses Tito, run focused checks directly while preparing a
pull request. Immediately before merging, run the project's full suite through
Tito from the worktree you plan to merge.

```sh
npx tito test full -- npm test
```

Replace `npm test` after `--` with your project's command and arguments.
The command runs in the current directory and keeps its output and exit code.
In Tito's own repository, `npm test` already builds the CLI and wraps the suite.
For other projects, `tito init` installs these instructions and `tito upgrade`
refreshes them. Both leave your test scripts unchanged.

Tito uses Git's common directory to run one full suite at a time across
linked worktrees on the same machine. If a suite is running, the next session
waits automatically, then runs its own command. Each branch must pass its
own tests. Ctrl+C stops a waiting session without cancelling the active suite.
After an interrupted run, Tito checks for surviving processes before reclaiming
an abandoned lock.

Only commands using the wrapper participate. Separate clones and CI machines
run independently. A nested wrapper in the same worktree reuses the active
lock. Starting a nested suite in another linked worktree fails to avoid a
deadlock. Start that run from a separate session instead.

## Git flow

Tito suggests the branch before checkout, for example `Suggested branch: feat/short-slug from develop`. You accept it or name another base or type. The base is `dev`, `develop`, `main`, or `master`. `dev` and `develop` are interchangeable. `main` and `master` are interchangeable. The type is `feat`, `fix`, `hot-fix`, `chores`, `refactor`, or `debug`.

`tito.yaml` may set the default base:

```yaml
schemaVersion: 1
profile: client-careful
git:
  defaultBase: develop
  autoPullRequest: true
  autoMerge: false
```

`git.autoPullRequest` is an optional boolean. Missing it is valid. A non-boolean value is rejected. Storing it does not open a pull request.

`git.autoMerge` is an optional boolean. Missing it is valid and means off. A non-boolean value is rejected. `true` is the user's standing merge call for `solo-balanced` and `solo-fast` when Tito has verified that the slice needs no mandatory escalation. A merge still requires all pre-merge checks, including a passing full test suite. Storing the setting does not merge a pull request.

`product.screenLanguage` is optional and accepts only `vi` or `en`. A missing product block is valid. A missing `screenLanguage` is valid. Unknown product fields are rejected. `product.tenancy` is optional (`single` or `multi`). `product.surfaces` is an optional list of `{ id }` entries. Missing `tenancy` and missing `surfaces` stay valid.

```yaml
product:
  screenLanguage: vi
  tenancy: single
  surfaces:
    - id: admin
```

Optional `models` maps pipeline roles to Cursor model slugs. Each Tito specialist card compiles to one role: explorer, planner, advisor, implementer, reviewer, or finisher. Missing keys fall back to the defaults below. Empty or unknown keys are rejected. `tito init` writes the full block; `tito upgrade` adds missing roles without changing values you already set, and rewrites Tito-owned specialist cards so pinned slugs stay current.

```yaml
models:
  explorer: cursor-grok-4.6-medium-fast
  planner: grok-4.7-high
  advisor: claude-opus-5-5-medium
  implementer: cursor-grok-4.6-high
  reviewer: grok-4.7-high
  finisher: composer-2.5
```

- Code stays English.
- In a Vietnamese app (`screenLanguage: vi`), routes and slugs are Vietnamese first. The public path is native Vietnamese, for example `/tien-ich/ca-phe`. Do not invent that Vietnamese by translating an English slug word for word. If the product is bilingual, the English route comes second.
- An English app (`screenLanguage: en`) keeps English routes and slugs.
- In a Vietnamese app (`screenLanguage: vi`), every string a person reads is Vietnamese: tables, labels, buttons, headings, and messages. Write native Vietnamese first. Do not invent it by translating English word for word. English may exist as a second field only when the product is bilingual, and it comes after the Vietnamese.
- An English app (`screenLanguage: en`) stays English on screen.
- When `screenLanguage` is missing and the screen language is unclear, Tito asks once. One obvious reading continues without a question.
- Globalized apps store timestamps in UTC and show them in the user's timezone. There is no switch to turn that off.

A commit subject is `<type>: <sentence>`. The type is the same token as the branch type: `feat`, `fix`, `hot-fix`, `chores`, `refactor`, or `debug`. Examples: `feat: add commit message rule`, `fix: reject a duplicate surface id`, `chores: record the commit prefix rule`, and `hot-fix: stop a bad release build`. The words after the colon are one finished sentence of at most 70 words. The type is not counted in those 70 words. The body is a separate description. When you review a plan, Tito saves that plan and your edit as separate files under `.tito/feedback/<slug>/`. `review.md` starts with front matter `outcome: accepted | edited | expanded`. Tito indexes only the plan name. The plan body stays in Cursor's plan file. After an approved slice is coded, every review fix goes into one plan named `review/<slug>` on the same branch. Tito asks before opening a pull request only after that plan is coded, or when you accept the code with no changes. The pull request description has Problem, What changed, Review fixes, and Checks within 2 to 50 lines, plus a required fifth section, `## Reproduce the happy path`, of numbered steps. One approved plan uses one branch and one pull request. The pull request opens after slice 1. Later slices land on that open pull request. The user is told it is ready after the last slice, when the description matches the finished behavior. Wait between slices only for `client-careful` or mandatory escalation. When the user comments on an open pull request, Tito updates that pull request's description in the same turn and keeps the happy path. Review fixes lists every comment, including the earlier ones. A thread reply does not replace that update. Init creates `.github/pull_request_template.md` from Tito's template when it is missing. Upgrade replaces that file with Tito's template. Tito never approves a pull request. Tito merges a slice pull request into a base branch only via `gh pr merge --squash`, on your merge call or `git.autoMerge: true`. Immediately before either merge, the finisher verifies the full test suite, test-first guard, lint, build, and docs. Pull request approval is optional. When auto-merge is on, Tito still waits when the profile is `client-careful` or the slice touches mandatory escalation (authentication, payments, secrets, migrations, production data, infrastructure). Finishing a slice leaves the branch as it is. After a pull request is merged, Tito runs `tito worktree tidy` report-only and asks before the next slice. Tito switches back to the base branch only when you say so clearly. Tito pushes directly to the base branch only when you clearly instruct that push.

## Cost

Command prompt budgets estimate the always-on context plus the invoked skill.
The budget checks use one estimated token per four characters, rounded up for
each file. The default command budget is 2,500 estimated tokens. The two
Vietnamese copy skills have separate ceilings. Actual token usage is measured
by the opt-in `npm run eval:usage` script.

## Development

Requirements:

- Node.js 20 or newer
- npm

```sh
npm install
npm run build
node --test test/work-plan.test.mjs
```

Use the test files directly relevant to your change. Run `npm test` only
immediately before a pull request merge into a base branch.

`npm run eval:usage` spends Cursor tokens. It needs `CURSOR_API_KEY` and Node.js 22.13 or newer. It is not part of `npm test`. Pass `--record` to write `evals/usage-baseline.json`.

## Acknowledgement

Tito is respectfully inspired by Francesc “Tito” Vilanova: quiet leadership,
continuity, trust, and understanding of the complete system. Tito is not
affiliated with FC Barcelona.

## License

Apache-2.0

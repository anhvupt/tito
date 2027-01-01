# Tito

Tito coordinates coding agents in Cursor for solo developers. Planned changes
follow a **spec-first, test-first** workflow. You review the user outcome,
trade-offs, screen behavior, and test cases before anyone writes code. The
writer then records the spec and demonstrates the bug or missing behavior
with a failing test.

[Set up Tito](#set-up-one-project) · [Try a prompt](#what-to-ask-in-cursor) · [Upgrade](#upgrade-an-existing-project)

## From a feature request to a test

> Plan a way to share a filtered search by copying the URL.

Your teammate opens a link to open issues and sees closed issues instead.
Their saved filter won. Should following your link change what they see
tomorrow?

Tito traces where the app reads and saves filters. The plan starts with
the teammate's workflow and makes the decision concrete enough to review.

- **Domain** — Teammates need to see the same issues when discussing a bug.
- **Decision** — Give the URL priority for this visit. Saving the shared filter
  would make the search easy to resume, but it would overwrite a personal default.
- **Screen contract** — On the English search page, `/search?status=open`
  selects “Open”. The existing “Closed” default still applies at `/search`.

> **SEARCH-01 [integration]** Opening a shared search preserves the recipient's preferences.
>
> - **Arrange** Save “Closed” as the recipient's default status.
> - **Act** Open `/search?status=open`, then visit `/search` without a filter.
> - **Assert** The shared link shows open issues. The second visit shows closed issues.

The second visit catches a tempting shortcut. Writing “Open” to the saved
preferences would pass the first assertion and break the second.

The plan also names the docs to update, the implementation steps, and the
branch. After approval, the writer records the spec, runs SEARCH-01 and
checks that it fails for the expected reason. The smallest fix here is to
change how the page picks its initial filter and leave the save path alone.
The writer reruns SEARCH-01 and the relevant search tests.

### Verify the test came first

A slice is one reviewable step in the plan. The writer drafts the spec first
and keeps it out of the first commit, which contains only approved tests.
Tito needs explicit permission to commit.

Capture the starting point before the slice begins. Run the guard after the
test and implementation commits, using your project's test path.

```sh
# Before the slice
slice_base=$(git rev-parse HEAD)

# After the commits
npx tito guard test-first --base "$slice_base" --test test/shared-search.test.mjs
```

The guard checks the order of changes in Git history.
Repeat `--test` for each approved path. Later commits must leave tests untouched,
so dropping the second assertion to get a green build would fail the guard.
Only running the test before and after the fix shows that it failed and then passed.

## Engineering values and conventions

**Start with the outcome.** Teammates should be able to discuss the same
issues without losing their saved filters. State both goals in the plan so
reviewers can spot a shortcut that satisfies only one of them.

**Research before choosing a tool.** For shared search, Tito checks the
router maintainer's query parameter docs against the version and patterns
in your repo. If the existing router handles the job, reuse it. A proposal
for a custom parser should explain where maintained options fall short and
what the extra code will cost to maintain.

**Keep related behavior together.** If the search component handles routing,
preference writes, and rendering, extract a pure function such as
`resolveInitialStatus(urlStatus, savedStatus)`. The name tells reviewers
when the priority rule applies. You can test it without mounting the page.

The [file size guidance](templates/cursor/rules/tito-code-file-size.mdc)
prompts a review of responsibilities above 500 lines of TypeScript. Line
count alone never blocks a change. The rule also covers HTML, SCSS, C#
handlers and services, and tests. In Angular, keep global routes in
`app.routes.ts` and use `loadChildren` to lazy-load large route groups from
each feature's routes file.

## Set up one project

From your project root, use Node.js 20 or newer and npm. Install Tito as a
development dependency, then preview the setup.

```sh
npm install -D @anhvupt/tito
npx tito init --profile solo-balanced
```

The npm install updates your dependencies. **The `init` preview writes nothing.**
Review the proposed files, then apply the setup with the same profile.

```sh
npx tito init --profile solo-balanced --confirm
```

In a terminal, Tito asks about your base branch, screen language, tenancy,
optional product surfaces, and pull request settings. You can omit `--profile`
to choose interactively. Scripts must pass it. For a new configuration, the
defaults enable automatic pull request creation and leave auto-merge off.
Setup itself opens no pull request.

Tito creates a missing `tito.yaml`, adds instructions to `AGENTS.md`, and
installs Cursor agents, skills, rules, and shell and MCP hooks under `.cursor/`.
It creates a pull request template if missing, keeps existing project guidance,
and stops on conflicts. Review the changes with `git status` and `git diff`.

### Try a read-only task first

Open a **new Cursor chat** in the project and send this prompt.

> /tito How do I run this project locally? Find the startup command, required
> configuration, and one test I can run. Show where you found each answer.
> Don't start anything or change files.

Look for `Hola, Tito here!` at the start of the reply. Continue in ordinary
chat or invoke `/tito` explicitly. When you're ready to start local services,
use `/tito-local-startup`. It checks the branch and asks before touching a
dirty checkout or running pending migrations.

## What to ask in Cursor

| When you need to… | Try asking | What you get |
| --- | --- | --- |
| Find your way around a project | “Trace the search box from the page to the database. Where are the filters applied?” | A read-only walkthrough of the files and calls involved. |
| Fix a small mistake | “Correct the broken setup link in README.md and check the target.” | A documentation writer makes the local edit and checks the link. |
| Decide how a feature should work | “Plan a way to share a filtered search by copying the URL.” | A proposed behavior, trade-offs, test cases, and a list of affected files and docs to review before coding. |
| Check a change before shipping | “Review this branch for cases where reopening a shared search loses a filter.” | A read-only review focused on regressions and missing tests. |

## Choose how much to review

Tito uses **Ask** for read-only questions. An explicit request for a small,
local, reversible, low-risk edit can go directly to a writer in **Agent**.
For larger changes or whenever you request **Plan**, Tito waits for approval
before implementation. If the scope grows, Tito checks the added work with you.

Set the profile in `tito.yaml` to choose when to pause.

| Profile | When you review |
| --- | --- |
| `client-careful` | You weigh in on medium decisions and approve each step after independent review. |
| `solo-balanced` | You review at feature boundaries. Specialists independently review sensitive areas such as data and architecture. |
| `solo-fast` | You review at milestones. Writers can review their own routine changes. |

Every profile asks before major decisions and sensitive work such as
authentication, payments, secrets, or production data changes. Tito preserves
uncommitted work and needs explicit permission to commit, push, publish, or
deploy. Read-only specialists can investigate together. Only one writer works
on a given plan or checkout at a time.

## Project settings

For example, to review each pull request before opening it, set
`git.autoPullRequest` to `false` in your project's `tito.yaml`.

```yaml
schemaVersion: 1
profile: solo-balanced
git:
  defaultBase: develop
  autoPullRequest: false
  autoMerge: false
product:
  screenLanguage: en
  tenancy: single
```

Use `vi` for Vietnamese screen text and routes or `en` for English. Code stays
in English. Globalized apps store timestamps in UTC and display them in the
user's time zone. Tenancy can be `single` or `multi`. The optional `models` section
pins Cursor models by role. Tito asks if a requested model is unavailable.

### Branches and pull requests

Tito suggests a branch and waits for you to accept it before checkout.
The commit type matches the branch type. On `feat/share-filtered-search`,
a subject could be `feat: honor shared filters without changing saved preferences.`
Use one complete sentence of at most 70 words after the type.

One approved plan uses one branch and one pull request. Later steps update the same
pull request, including review fixes, checks, and numbered steps to reproduce
the happy path. Tito updates the agreed docs before offering the pull request
unless you waive them.

Tito never approves a pull request. It squash-merges on your request.
Setting `git.autoMerge: true` gives standing permission for eligible work under
`solo-balanced` or `solo-fast`. Careful mode and sensitive changes still wait
for you. Every merge requires the test-first check, lint, build, docs review,
and a passing full suite. Cursor hooks may still prompt for merge permission.
Cloud agents skip the MCP hook.

### Run tests across linked worktrees

Run focused checks directly while working. Immediately before merging, run the
full suite from the worktree you're merging. Substitute your project's test
command after `--`.

```sh
npx tito test full -- npm test
```

If another linked worktree is running a wrapped suite on the same machine,
Tito waits, then runs your suite and returns its exit code. Ctrl+C cancels a
waiting session without interrupting the active run. Separate clones and
unwrapped commands run independently.

## Upgrade an existing project

Preview the changes and resolve any conflicts first.

```sh
npx tito upgrade
```

**A confirmed upgrade installs the latest package and replaces
`.github/pull_request_template.md`.** Save any custom template content you
want to keep before running it.

```sh
npx tito upgrade --confirm
```

Tito refreshes its agents, skills, rules, and marked section in `AGENTS.md`.
It preserves text outside that section, project-owned Cursor files, existing
settings, YAML comments, and pinned models. It adds missing model roles and
hook entries. In a terminal, it asks about missing settings in an existing
`tito.yaml`. Conflicts such as ambiguous bootstrap markers or invalid
`.cursor/hooks.json` stop the upgrade before installation or file changes.

Both `init` and `upgrade` install the [file size rule](#engineering-values-and-conventions).
Upgrades replace it, so keep project overrides in a separate rule or outside
the Tito bootstrap in `AGENTS.md`.

## Other useful commands

| From the project root | What it does |
| --- | --- |
| `npx tito inspect` | Checks `tito.yaml` and reports whether `AGENTS.md` exists. Also available as `/tito-inspect`. |
| `npx tito apply --dry-run --profile solo-balanced` | Previews configuration and instruction changes. Like `/tito-apply`, this is preview only. |
| `npx tito worktree tidy` | Reports which linked worktrees are safe to remove. In chat, use `/tito-worktree-tidy`. |
| `npx tito admin add` | Registers this repository in the optional local index under `~/.config/tito/admin/`. |
| `npx tito admin refresh` | Records local branches and recent commit subjects, dates, and paths. Diffs stay out of the index. |
| `npx tito admin retro --week 2026-W40` | Saves a weekly Git report in Markdown and JSON under the admin directory. |

**Cleanup deletes local work.** Adding `--confirm` to `worktree tidy` removes
eligible clean, merged worktrees and their local branches after rechecking
them. Tito keeps branches when it cannot verify the merge. Remote branches
stay untouched.

## Development

To work on Tito itself, use Node.js 20 or newer and npm in this repository.

```sh
npm install
npm run build
node --test test/work-plan.test.mjs
```

Choose the test file relevant to your change. Immediately before merging,
run `npm test` here. It already builds the CLI and wraps the full suite.

### Check the cost of agent instructions

Run `node --test test/budgets.test.mjs` to check instruction budgets locally.
These tests estimate one token per four characters. They can catch a growing
prompt without making a Cursor request.

For actual token counts, the optional [usage evaluation](scripts/usage-scenarios.mjs)
runs three prompts. `ordinary` asks for a repository summary, `plan` asks for
an onboarding plan, and `tito` asks the coordinator whether to start with
`inspect` or a plan.

**Both runs spend Cursor tokens** and require `CURSOR_API_KEY` and Node.js
22.13 or newer. Run `npm run eval:usage -- --record` to create or replace
`evals/usage-baseline.json`. After changing instructions, run
`npm run eval:usage`. The check fails if any scenario uses more than 25%
above its baseline.

The examples below call the built CLI directly. Run commands individually.
The `--confirm` examples apply changes.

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

See [Verify the test came first](#verify-the-test-came-first) for the guard setup.
The two `hook` commands read Cursor events as JSON on standard input.

## Acknowledgement

Francesc “Tito” Vilanova inspired Tito's emphasis on quiet leadership,
continuity, trust, and understanding the whole system. Tito is unaffiliated
with FC Barcelona.

## License

[Apache-2.0](LICENSE)

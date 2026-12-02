# One plan response

Approved. Branch `feat/one-plan-response` from `origin/main`. Type `feat`.

## Domain

The user reads one plan and answers once. That answer starts implementation. Today the plan stops, and a later reply prints the test cases again and stops a second time.

## Decisions

The plan message contains, in this order: Domain, Decisions, Screen contract, Test cases, Docs impact, and Slices and branch.

Screen contract is present on every plan. When a person-facing screen changes, it names the screen, the language (`vi` or `en`), the route when one changes, and each string a person reads. When nothing on a screen changes, the section is one line: `No screen change.`

The test cases in that message are the approved cases. After the user approves the message, implementation starts. Do not send a second message that only repeats the test cases and stops. Agent mode still does not approve the plan.

`renderImplementationPlan` in `src/core/plan.ts` gains `screenContract: readonly string[]` and prints `## Screen contract` between Decisions and Test cases. An empty list renders `- No screen change.` A non-empty list renders those bullets and does not contain `No screen change.`

Every existing `renderImplementationPlan({...})` call must pass `screenContract`.

## Screen contract

No screen change.

## Test cases

PLAN-1 [unit] The bootstrap lists the six sections in order and treats approval of that message as the start of implementation.
Arrange: read `titoBootstrapBlock()`.
Act: record the index of Domain, Decisions, Screen contract, Test cases, Docs impact, and Slices and branch.
Assert: each index is present and increasing, the block contains `No screen change.`, and it tells Tito to start implementation after approval of that message. Keep the existing checks that `one-sentence description` appears before `Arrange / Act / Assert`, and that the block stays at or under 1,500 tokens.

PLAN-2 [unit] A rendered plan places Screen contract between Decisions and Test cases. An empty screen list is the one-line contract.
Arrange: an implementation plan whose `screenContract` is empty and whose other sections have one line each.
Act: call `renderImplementationPlan`.
Assert: the Screen contract heading is after Decisions and before Test cases, and its body is `No screen change.`

Edge: a screen contract with one route and one label renders those two bullets and does not contain `No screen change.`

Update `test/init.test.mjs` and `test/upgrade.test.mjs` so they no longer require the phrase `show the test cases`. They require the new approval sentence instead. `Agent mode does not approve it` stays.

## Bootstrap text

In `AGENTS.md` and `templates/cursor/AGENTS.md`, replace:

`Before any source edit, show the test cases (ID, layer, one-sentence description, Arrange / Act / Assert) and stop. Edit only after that plan is approved. Agent mode does not approve it.`

with:

`The plan message contains the test cases (ID, layer, one-sentence description, Arrange / Act / Assert). After the user approves that message, start implementation. Do not send a second message that only repeats the test cases and stops. Agent mode does not approve the plan.`

Replace the `Plans open with` bullet so the order is Domain, Decisions, Screen contract, Test cases, Docs impact, and Slices and branch. Say that Screen contract names the screen, the language, the route when it changes, and each string a person reads, and that a plan with no screen change says `No screen change.` Keep the AAA, one-sentence, and edge-case sentences.

Keep the repo bootstrap HTML comments. Both files stay at or under 1,500 tokens (`Math.ceil(length / 4)`). The repo `AGENTS.md` must not contain `A pull request description has four parts`.

In both lifecycle rule files, change `PLANNED` has five plan sections to six, and keep each rule body at or under 1,600 characters. The two lifecycle files stay identical.

In both Tito `SKILL.md` files and both `execute.md` files, name Screen contract in the plan-section order, between Decisions and Test cases. The skill sentence that lists the section names must include Screen contract in that same sentence. The two skill files stay identical. The two execute files stay identical and each stays at or under 6,000 characters.

## Docs

README.md only if it lists the plan section order and would contradict the new order. Leave unrelated paragraphs.

## Stop

`npm test` and `npm run build` pass. Do not commit, push, or open a pull request.

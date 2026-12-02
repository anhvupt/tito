import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseConfig } from "../dist/core/config.js";
import { PlanError, planAdoption, titoBootstrapBlock } from "../dist/core/plan.js";

const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

function report(titoYaml, agentsMd) {
  return { root: "/repo", titoYaml, agentsMd };
}

test("adoption plan creates missing files and refuses overwrites", () => {
  const created = planAdoption(report({ status: "absent" }, "absent"), "solo-balanced");
  assert.equal(created.files[0].action, "create");
  assert.equal(created.files[1].action, "create");
  assert.deepEqual(parseConfig(created.files[0].body), {
    schemaVersion: 1,
    profile: "solo-balanced",
  });
  assert.match(created.files[1].body, /^# Tito bootstrap/);

  const existing = planAdoption(
    report({ status: "invalid", issues: [] }, "present"),
    "client-careful",
  );
  assert.deepEqual(
    existing.files.map((file) => file.action),
    ["conflict", "keep"],
  );
  const valid = planAdoption(
    report({ status: "valid", config: { schemaVersion: 1, profile: "solo-fast" } }, "absent"),
    "solo-fast",
  );
  assert.deepEqual(
    valid.files.map((file) => file.action),
    ["conflict", "create"],
  );

  assert.throws(
    () => planAdoption(report({ status: "absent" }, "absent"), "nope"),
    (error) => error instanceof PlanError && error.code === "unknown-profile",
  );
  assert.throws(
    () => planAdoption(report({ status: "absent" }, "absent"), "small-team"),
    (error) => error instanceof PlanError && error.code === "unsupported-profile",
  );
});

test("apply --dry-run prints the plan and does not write", () => {
  const root = mkdtempSync(join(tmpdir(), "tito-plan-"));
  const before = readdirSync(root).sort();
  const run = (args) =>
    spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });

  const planned = run(["apply", "--dry-run", "--profile", "solo-balanced", "--root", root]);
  assert.equal(planned.status, 0);
  assert.equal(planned.stderr, "");
  assert.match(planned.stdout, new RegExp(`root: ${root}`));
  assert.match(planned.stdout, /tito\.yaml: create/);
  assert.match(planned.stdout, /AGENTS\.md: create/);
  assert.deepEqual(readdirSync(root).sort(), before);

  writeFileSync(join(root, "tito.yaml"), "schemaVersion: 1\nprofile: nope\n");
  writeFileSync(join(root, "AGENTS.md"), "keep me\n");
  const occupied = readdirSync(root).sort();
  const refused = run(["apply", "--dry-run", "--profile", "solo-fast", "--root", root]);
  assert.equal(refused.status, 0);
  assert.match(refused.stdout, /tito\.yaml: conflict/);
  assert.match(refused.stdout, /AGENTS\.md: keep/);
  assert.equal(refused.stdout.includes("keep me"), false);
  assert.deepEqual(readdirSync(root).sort(), occupied);

  const writeAttempt = run(["apply", "--profile", "solo-balanced", "--root", root]);
  assert.equal(writeAttempt.status, 1);
  assert.match(writeAttempt.stderr, /Re-run with --dry-run/);
  assert.deepEqual(readdirSync(root).sort(), occupied);
  rmSync(root, { recursive: true, force: true });
});

test("[unit] PLAN-1 bootstrap lists the six sections and starts implementation after approval", () => {
  const block = titoBootstrapBlock();
  assert.match(block, /official sources/);
  assert.match(block, /judge/);
  assert.match(block, /Domain/);
  const sections = [
    "Domain",
    "Decisions",
    "Screen contract",
    "Test cases",
    "Docs impact",
    "Slices and branch",
  ];
  const indexes = sections.map((name) => block.indexOf(name));
  for (let i = 0; i < indexes.length; i += 1) {
    assert.ok(indexes[i] >= 0, sections[i]);
    if (i > 0) assert.ok(indexes[i] > indexes[i - 1], sections[i]);
  }
  assert.match(block, /No screen change\./);
  assert.match(block, /After the user approves that message, start implementation/);
  const descriptionAt = block.indexOf("one-sentence description");
  const arrangeAt = block.indexOf("Arrange / Act / Assert");
  assert.ok(
    descriptionAt >= 0 && arrangeAt > descriptionAt,
    'live bootstrap does not contain "one-sentence description" before Arrange / Act / Assert',
  );
  assert.match(
    block,
    /Each behavior case has one sentence before Arrange naming the behavior\./,
  );
  assert.ok(Math.ceil(block.length / 4) <= 1500);
});

test("[unit] PLAN-2 a rendered plan places Screen contract between Decisions and Test cases", async () => {
  const { renderImplementationPlan } = await import("../dist/core/plan.js");
  const rendered = renderImplementationPlan({
    domain: "One domain line.",
    decisions: ["One decision line."],
    screenContract: [],
    testCases: ["One test line."],
    docsImpact: ["One docs line."],
    slicesAndBranch: ["One slice line."],
    testFirst: [],
  });
  const decisionsAt = rendered.indexOf("## Decisions");
  const screenAt = rendered.indexOf("## Screen contract");
  const testCasesAt = rendered.indexOf("## Test cases");
  assert.ok(decisionsAt >= 0, "Decisions heading");
  assert.ok(screenAt > decisionsAt, "Screen contract heading after Decisions");
  assert.ok(testCasesAt > screenAt, "Test cases heading after Screen contract");
  assert.match(rendered, /## Screen contract\n- No screen change\./);
});

test("[unit] PLAN-2 edge a non-empty screen contract renders those bullets", async () => {
  const { renderImplementationPlan } = await import("../dist/core/plan.js");
  const rendered = renderImplementationPlan({
    domain: "One domain line.",
    decisions: ["One decision line."],
    screenContract: ["/settings", "Save"],
    testCases: ["One test line."],
    docsImpact: ["One docs line."],
    slicesAndBranch: ["One slice line."],
    testFirst: [],
  });
  assert.match(rendered, /## Screen contract\n- \/settings\n- Save/);
  assert.equal(rendered.includes("No screen change."), false);
});

test("[unit] an implementation plan renders the Test-first commit section", async () => {
  const { renderImplementationPlan } = await import("../dist/core/plan.js");
  const rendered = renderImplementationPlan({
    domain: "Business impact: a slice stops when the first commit is not tests.",
    decisions: ["Commit 1 changes only the listed test files."],
    screenContract: [],
    testCases: ["Arrange a first commit touching a file outside the test list."],
    docsImpact: ["The git and pull request section of TITO-INITIAL-BRIEF.md."],
    slicesAndBranch: ["feat/test-first-guard from main."],
    testFirst: [
      { file: "test/test-first.test.mjs", expectedFailure: "the guard is missing" },
      { file: "test/git-flow.test.mjs", expectedFailure: "the finisher is missing" },
    ],
  });
  assert.match(rendered, /## Test-first commit/);
  assert.match(rendered, /test\/test-first\.test\.mjs/);
  assert.match(rendered, /the guard is missing/);
  assert.match(rendered, /test\/git-flow\.test\.mjs/);
  assert.match(rendered, /the finisher is missing/);
});

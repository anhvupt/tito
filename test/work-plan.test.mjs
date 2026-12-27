import assert from "node:assert/strict";
import test from "node:test";
import {
  WorkPlanError,
  evaluateWorkPlan,
  validateWorkPlan,
} from "../dist/core/work-plan.js";

const read = (id, dependsOn = [], specialist = "explorer") => ({
  id,
  title: id,
  kind: "read-only",
  specialist,
  dependsOn,
});
const write = (id, dependsOn = [], reviewRequirement = "self") => ({
  id,
  title: id,
  kind: "implementation",
  specialist: "backend-engineer",
  reviewRequirement,
  dependsOn,
});
const review = (id, reviews, dependsOn = [reviews]) => ({
  id,
  title: id,
  kind: "review",
  specialist: "qa-reviewer",
  reviews,
  dependsOn,
});
const plan = (slices, profile = "solo-balanced") => ({ profile, slices });
const progress = (overrides = {}) => ({
  activeReadOnlySliceIds: [],
  completedSliceIds: [],
  implementationStates: {},
  ...overrides,
});

function rejects(candidate, code, candidateProgress) {
  assert.throws(
    () =>
      candidateProgress === undefined
        ? validateWorkPlan(candidate)
        : evaluateWorkPlan(candidate, candidateProgress),
    (error) => {
      assert.ok(error instanceof WorkPlanError);
      assert.equal(error.code, code);
      return true;
    },
  );
}

test("validates and freezes a fan-out and fan-in work plan", () => {
  const validated = validateWorkPlan(
    plan([
      read("requirements"),
      read("architecture"),
      write("backend", ["requirements", "architecture"], "independent"),
      review("backend-review", "backend"),
      write("frontend", ["backend", "backend-review"]),
    ]),
  );
  assert.equal(Object.isFrozen(validated), true);
  assert.equal(Object.isFrozen(validated.slices), true);
  assert.equal(Object.isFrozen(validated.slices[2].dependsOn), true);
  assert.deepEqual(validated.slices.map(({ id }) => id), [
    "requirements",
    "architecture",
    "backend",
    "backend-review",
    "frontend",
  ]);
});

test("rejects every structural and capability error", () => {
  const cases = [
    ["invalid-plan", null],
    ["invalid-plan", { profile: "solo-balanced", slices: [{ id: "a" }] }],
    ["invalid-profile", plan([], "unknown")],
    ["invalid-id", plan([read(" ")])],
    ["duplicate-id", plan([read("same"), read("same")])],
    ["duplicate-prerequisite", plan([read("a"), read("b", ["a", "a"])])],
    ["missing-prerequisite", plan([read("a", ["missing"])])],
    ["self-prerequisite", plan([read("a", ["a"])])],
    ["cycle", plan([read("a", ["b"]), read("b", ["a"])])],
    ["invalid-slice-kind", plan([{ ...read("a"), kind: "unknown" }])],
    ["invalid-specialist", plan([read("a", [], "backend-engineer")])],
    ["invalid-specialist", plan([{ ...write("a"), specialist: "toString" }])],
    ["invalid-review-requirement", plan([{ ...write("a"), reviewRequirement: "none" }])],
    ["invalid-review-target", plan([read("a"), review("review", "a")])],
    ["missing-independent-review", plan([write("a", [], "independent")])],
    ["missing-independent-review", plan([write("a")], "client-careful")],
  ];
  for (const [code, candidate] of cases) rejects(candidate, code);
});

test("[unit] WP-02 independent readers are ready together while a writer is active", () => {
  const candidate = plan([read("requirements"), read("architecture"), write("backend")]);
  const readiness = evaluateWorkPlan(
    candidate,
    progress({ implementationStates: { backend: "IMPLEMENTING" } }),
  );
  assert.deepEqual(readiness.readyReadOnly.map(({ id }) => id), [
    "requirements",
    "architecture",
  ]);
});

test("[unit] WP-03 a running writer blocks new writers and an idle plan lists all eligible candidates", () => {
  const candidate = plan([write("backend"), write("frontend"), write("ops")]);
  const idle = evaluateWorkPlan(
    candidate,
    progress({ implementationStates: { backend: "APPROVED", frontend: "APPROVED" } }),
  );
  assert.deepEqual(idle.readyWriterCandidates.map(({ id }) => id), ["backend", "frontend"]);
  assert.deepEqual(idle.blocked, [{ sliceId: "ops", reasons: ["awaiting-approval"] }]);

  const active = evaluateWorkPlan(
    candidate,
    progress({ implementationStates: { backend: "IMPLEMENTING", frontend: "APPROVED" } }),
  );
  assert.deepEqual(active.readyWriterCandidates, []);
  assert.deepEqual(active.blocked.find(({ sliceId }) => sliceId === "frontend")?.reasons, [
    "writer-active:backend",
  ]);
});

test("[unit] WP-05 applies review and profile-specific prerequisite thresholds", () => {
  const balanced = plan([
    write("backend"),
    review("backend-review", "backend"),
    write("frontend", ["backend"]),
  ]);
  const atReview = progress({
    implementationStates: {
      backend: "READY_FOR_REVIEW",
      frontend: "APPROVED",
    },
  });
  assert.deepEqual(
    evaluateWorkPlan(balanced, atReview).readyReadOnly.map(({ id }) => id),
    ["backend-review"],
  );
  assert.deepEqual(
    evaluateWorkPlan(balanced, atReview).readyWriterCandidates.map(({ id }) => id),
    ["frontend"],
  );
  const careful = plan([
    write("backend", [], "independent"),
    review("backend-review", "backend"),
    write("frontend", ["backend"], "independent"),
    review("frontend-review", "frontend"),
  ], "client-careful");
  const carefulReadiness = evaluateWorkPlan(careful, atReview);
  assert.deepEqual(carefulReadiness.readyWriterCandidates, []);
  assert.ok(
    carefulReadiness.blocked
      .find(({ sliceId }) => sliceId === "frontend")
      ?.reasons.includes("unreviewed-slice:backend"),
  );

  const independent = plan([
    write("backend", [], "independent"),
    review("backend-review", "backend"),
    write("frontend", ["backend"]),
  ], "solo-fast");
  assert.deepEqual(evaluateWorkPlan(independent, atReview).readyWriterCandidates, []);
  assert.deepEqual(
    evaluateWorkPlan(
      independent,
      progress({
        completedSliceIds: ["backend-review"],
        implementationStates: {
          backend: "APPROVED_FOR_COMMIT",
          frontend: "APPROVED",
        },
      }),
    ).readyWriterCandidates.map(({ id }) => id),
    ["frontend"],
  );
});

test("[unit] TF-05 / TS-01 slice handoff names focused tests, the baseline, and existing bounds", async () => {
  const { buildSliceHandoff } = await import("../dist/core/work-plan.js");
  assert.equal(typeof buildSliceHandoff, "function");
  const history = "CHAT-HISTORY-SECRET the user asked about yesterday";
  const sliceBase = "e9d30cd486776f02283e28c071e87820fd3b2d0a";
  const text = buildSliceHandoff({
    specPath: ".tito/feedback/lean-pipeline/edit.md",
    sliceBase,
    targetFiles: ["AGENTS.md", "src/core/init.ts", "src/core/upgrade.ts"],
    testFiles: ["test/init.test.mjs", "test/upgrade.test.mjs"],
    forbiddenFiles: ["templates/", "src/core/models.ts"],
    stopCondition: "both commits made and focused tests pass",
    skillNames: ["tito-init"],
    chatHistory: history,
  });
  assert.ok(text.includes(`--base ${sliceBase}`));
  assert.match(text, /\.tito\/feedback\/lean-pipeline\/edit\.md/);
  assert.match(text, /Targets:[\s\S]*AGENTS\.md/);
  assert.match(text, /src\/core\/init\.ts/);
  assert.match(text, /src\/core\/upgrade\.ts/);
  assert.match(text, /Skills: [\s\S]*tito-init/);
  assert.match(text, /Forbidden:[\s\S]*templates\/[\s\S]*src\/core\/models\.ts/);
  assert.match(text, /Stop: both commits made and focused tests pass/);
  assert.match(text, /Write or update and run only directly relevant tests for this slice\./);
  assert.match(text, /Focused tests:\ntest\/init\.test\.mjs\ntest\/upgrade\.test\.mjs\n/);
  assert.doesNotMatch(text, /npm test/);
  assert.match(
    text,
    /Test-first: Commit 1 changes test files only and they fail\. Later commits touch no test file\./,
  );
  assert.equal(text.includes(history), false);
  assert.equal(text.includes("CHAT-HISTORY-SECRET"), false);
  assert.ok(Math.ceil(text.length / 4) <= 1200);
  const emptySkills = {
    specPath: "docs/spec.md",
    targetFiles: ["src/core/init.ts"],
    testFiles: ["test/init.test.mjs"],
    forbiddenFiles: ["AGENTS.md"],
    stopCondition: "stop when tests pass",
    skillNames: [],
    chatHistory: history,
  };
  const empty = buildSliceHandoff({ ...emptySkills, sliceBase });
  assert.match(empty, /Skills: none match/);
  assert.match(empty, /Forbidden:[\s\S]*AGENTS\.md/);
  assert.match(empty, /Stop: stop when tests pass/);
  assert.match(
    empty,
    /Test-first: Commit 1 changes test files only and they fail\. Later commits touch no test file\./,
  );
  assert.equal(empty.includes("CHAT-HISTORY-SECRET"), false);
  assert.ok(Math.ceil(empty.length / 4) <= 1200);
});

test("[unit] WP-01 rejects two active writers in any profile", () => {
  const writers = [write("a", [], "independent"), write("b", [], "independent")];
  const reviews = writers.map((slice) => review(`${slice.id}-review`, slice.id));
  const active = progress({ implementationStates: { a: "IMPLEMENTING", b: "IMPLEMENTING" } });
  for (const profile of ["client-careful", "solo-balanced", "solo-fast"]) {
    rejects(plan([...writers, ...reviews], profile), "multiple-active-writers", active);
  }
});

test("rejects inconsistent progress", () => {
  const candidate = plan([read("analysis"), write("a"), write("b")]);
  rejects(candidate, "invalid-progress", null);
  rejects(
    candidate,
    "invalid-progress",
    progress({ activeReadOnlySliceIds: ["missing"] }),
  );
  rejects(
    plan([write("a"), review("review", "a")]),
    "invalid-progress",
    progress({
      activeReadOnlySliceIds: ["review"],
      implementationStates: { a: "APPROVED" },
    }),
  );
  rejects(
    plan([write("a"), review("review", "a")]),
    "invalid-progress",
    progress({
      completedSliceIds: ["review"],
      implementationStates: { a: "APPROVED" },
    }),
  );
  rejects(
    plan([read("analysis"), write("a", ["analysis"])]),
    "invalid-progress",
    progress({ implementationStates: { a: "IMPLEMENTING" } }),
  );
  rejects(
    plan([write("a", [], "independent"), review("a-review", "a")]),
    "invalid-progress",
    progress({ implementationStates: { a: "APPROVED_FOR_COMMIT" } }),
  );
});

test("[unit] WP-05 client-careful rejects stacked progress until the prior writer is approved for commit", () => {
  const candidate = plan([
    write("a", [], "independent"),
    review("a-review", "a"),
    write("b", [], "independent"),
    review("b-review", "b"),
  ], "client-careful");
  for (const state of ["IMPLEMENTING", "READY_FOR_REVIEW"]) {
    rejects(
      candidate,
      "invalid-progress",
      progress({ implementationStates: { a: "READY_FOR_REVIEW", b: state } }),
    );
  }
  const approved = evaluateWorkPlan(
    candidate,
    progress({
      completedSliceIds: ["a-review"],
      implementationStates: { a: "APPROVED_FOR_COMMIT", b: "IMPLEMENTING" },
    }),
  );
  assert.deepEqual(approved.blocked, [{
    sliceId: "b-review",
    reasons: ["waiting-for:b:READY_FOR_REVIEW"],
  }]);
});

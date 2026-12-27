import assert from "node:assert/strict";
import test from "node:test";
import { scheduleWriterBatch } from "../dist/core/pace.js";

const target = (writers) => ({ kind: "target", writers });

function writer(id, overrides = {}) {
  return {
    planId: `plan-${id}`,
    checkoutId: `checkout-${id}`,
    paths: [`src/${id}.ts`],
    specialistId: "backend-engineer",
    sliceId: id,
    modeId: "implement",
    authorized: true,
    ready: true,
    ...overrides,
  };
}

function schedule(overrides) {
  return scheduleWriterBatch({
    profile: "client-careful",
    pace: { kind: "default" },
    availableHostSlots: 5,
    active: [],
    candidates: [writer("a"), writer("b"), writer("c"), writer("d"), writer("e")],
    requiredReviewsPending: false,
    focusedTests: "clear",
    ...overrides,
  });
}

const ids = (result) => result.starts.map(({ sliceId }) => sliceId);

test("[unit] PC-01 fast counts active writers and explicit overrides honor host capacity", () => {
  const active = [writer("x"), writer("y"), writer("z")];
  assert.deepEqual(ids(schedule({ pace: { kind: "fast" }, active: active.slice(0, 2) })), ["a"]);
  assert.deepEqual(ids(schedule({ pace: { kind: "fast" }, active })), []);
  assert.deepEqual(ids(schedule({ pace: target(4), active })), ["a"]);
  assert.deepEqual(ids(schedule({ pace: target(4), active, availableHostSlots: 0 })), []);
  assert.deepEqual(ids(schedule({ pace: { kind: "skip-default" }, active, availableHostSlots: 2 })), ["a", "b"]);
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => schedule({ pace: target(value) }), RangeError);
  }
});

test("[unit] PC-02 careful limits the total to one and an override never carries to a later batch", () => {
  assert.deepEqual(ids(schedule({ pace: target(4) })), ["a", "b", "c", "d"]);
  assert.deepEqual(ids(schedule({ pace: { kind: "careful" }, active: [writer("x")] })), []);
  assert.deepEqual(ids(schedule({ pace: { kind: "careful" } })), ["a"]);
  assert.deepEqual(ids(schedule({ active: [writer("x"), writer("y"), writer("z")] })), []);
  assert.deepEqual(ids(schedule({ profile: "solo-fast", active: [writer("x")] })), ["a"]);
});

test("[unit] PC-03 client-careful warns once for an unchanged above-default proposal", () => {
  const batch = { pace: target(4), active: [writer("x"), writer("y"), writer("z")] };
  const first = schedule(batch);
  assert.deepEqual(ids(first), ["a"]);
  assert.equal(first.warnings.length, 1);
  assert.match(first.warnings[0].nextAction, /review/i);
  const repeated = schedule({ ...batch, previousConditions: first.conditions });
  assert.deepEqual(ids(repeated), ["a"]);
  assert.deepEqual(repeated.warnings, []);
  const cleared = schedule({ previousConditions: repeated.conditions });
  assert.deepEqual(cleared.conditions, []);
  assert.equal(schedule({ ...batch, previousConditions: cleared.conditions }).warnings.length, 1);
});

test("[unit] PC-03 default and fast defer without an override at the client-careful cap", () => {
  const active = [writer("x"), writer("y"), writer("z")];
  for (const kind of ["default", "fast"]) {
    const batch = { active, pace: { kind } };
    const first = schedule(batch);
    assert.deepEqual(ids(first), []);
    assert.equal(first.warnings.length, 1);
    assert.match(first.warnings[0].nextAction, /wait for an active writer/i);
    assert.deepEqual(schedule({ ...batch, previousConditions: first.conditions }).warnings, []);
    assert.deepEqual(schedule({ ...batch, candidates: [writer("x")] }).warnings, []);
  }
});

test("[unit] PC-03 reaching the client-careful cap warns only for eligible overflow", () => {
  const candidates = [writer("a"), writer("b"), writer("c"), writer("d")];
  const active = [writer("x"), writer("y")];
  for (const [batch, expected] of [
    [{ candidates, pace: { kind: "fast" } }, ["a", "b", "c"]],
    [{ active, candidates, pace: { kind: "fast" } }, ["a"]],
    [{ active, candidates, pace: { kind: "default" } }, ["a"]],
  ]) {
    const result = schedule(batch);
    assert.deepEqual(ids(result), expected);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0].nextAction, /wait for an active writer/i);
    assert.deepEqual(schedule({ ...batch, previousConditions: result.conditions }).warnings, []);
  }
  const readOnly = writer("design", { specialistId: "frontend-engineer", modeId: "design" });
  const conflicting = writer("a-conflict", { paths: ["src/a.ts"] });
  for (const overflow of [[], [readOnly], [conflicting]]) {
    const result = schedule({ active, candidates: [writer("a"), ...overflow], pace: { kind: "fast" } });
    assert.deepEqual(ids(result), ["a"]);
    assert.deepEqual(result.warnings, []);
  }
  assert.deepEqual(schedule({ active: [...active, writer("a")], candidates: [readOnly] }).warnings, []);
});

test("[unit] PC-03 pending reviews and missed or failed focused tests pause starts even under overrides", () => {
  for (const [gate, action] of [
    [{ requiredReviewsPending: true }, /complete.*review/i],
    [{ focusedTests: "missed" }, /run.*focused tests/i],
    [{ focusedTests: "failed" }, /fix.*focused tests/i],
  ]) {
    for (const pace of [target(4), { kind: "skip-default" }]) {
      const batch = { ...gate, pace };
      const result = schedule(batch);
      assert.deepEqual(ids(result), []);
      assert.match(result.warnings[0].nextAction, action);
      assert.deepEqual(schedule({ ...batch, previousConditions: result.conditions }).warnings, []);
    }
  }
});

test("[unit] PC-04 selects only isolated, ready, authorized writers and serializes documentation", () => {
  const active = [writer("active"), writer("docs", { specialistId: "tech-docs-writer", modeId: "update" })];
  const candidates = [
    writer("same-plan", { planId: "plan-active" }),
    writer("same-checkout", { checkoutId: "checkout-active" }),
    writer("same-path", { paths: ["./src/active.ts"] }),
    writer("parent-path", { paths: ["src/"] }),
    writer("unapproved", { authorized: false }),
    writer("unready", { ready: false }),
    writer("ambiguous-ready", { ready: "yes" }),
    writer("ambiguous-approval", { authorized: "yes" }),
    writer("docs-2", { specialistId: "user-docs-writer", modeId: "update" }),
    writer("a", { paths: ["src/ui"] }),
    writer("a-child", { paths: ["src/ui/screen.ts"] }),
    writer("b"),
  ];
  const chatHistory = "RAW-CHAT-SENTINEL";
  const result = schedule({ active, candidates, pace: target(5), chatHistory });
  assert.deepEqual(ids(result), ["a", "b"]);
  assert.deepEqual(result.starts[0], { planId: "plan-a", sliceId: "a" });
  assert.equal(JSON.stringify(result).includes(chatHistory), false);
});

test("[unit] PC-04 case and Unicode path aliases conflict across checkouts", () => {
  const result = schedule({
    active: [writer("active", { paths: ["src/Café.ts"] })],
    candidates: [writer("alias", { paths: ["SRC/CAFE\u0301.ts"] }), writer("safe")],
    pace: { kind: "fast" },
  });
  assert.deepEqual(ids(result), ["safe"]);
});

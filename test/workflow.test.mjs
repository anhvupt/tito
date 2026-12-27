import assert from "node:assert/strict";
import test from "node:test";
import {
  LifecycleTransitionError,
  transitionLifecycle,
} from "../dist/core/lifecycle.js";
import { recommendMode } from "../dist/core/routing.js";

const none = { approvedSmallSlice: false, inScopeReviewRevision: false };
const small = { approvedSmallSlice: true, inScopeReviewRevision: false };
const revision = { approvedSmallSlice: false, inScopeReviewRevision: true };

function rejects(from, to, authorization, code) {
  assert.throws(
    () => transitionLifecycle(from, to, authorization),
    (error) => {
      assert.ok(error instanceof LifecycleTransitionError);
      assert.equal(error.code, code);
      return true;
    },
  );
}

test("lifecycle allows the brief path and rejects skips", () => {
  const linear = [
    ["DISCOVERY", "PLANNED"],
    ["PLANNED", "APPROVED"],
    ["APPROVED", "IMPLEMENTING"],
    ["IMPLEMENTING", "READY_FOR_REVIEW"],
    ["READY_FOR_REVIEW", "APPROVED_FOR_COMMIT"],
    ["APPROVED_FOR_COMMIT", "DONE"],
  ];
  for (const [from, to] of linear) {
    assert.equal(transitionLifecycle(from, to, none), to);
  }
  assert.equal(transitionLifecycle("DISCOVERY", "APPROVED", small), "APPROVED");
  assert.equal(
    transitionLifecycle("READY_FOR_REVIEW", "IMPLEMENTING", revision),
    "IMPLEMENTING",
  );
  rejects("DISCOVERY", "APPROVED", none, "missing-authorization");
  rejects("READY_FOR_REVIEW", "IMPLEMENTING", none, "missing-authorization");
  rejects("DISCOVERY", "IMPLEMENTING", small, "illegal-transition");
  rejects("PLANNED", "DONE", none, "illegal-transition");
  rejects("DONE", "DISCOVERY", none, "illegal-transition");
  rejects("DISCOVERY", "DISCOVERY", none, "illegal-transition");
  rejects("PLAN_BUILD_CLICKED", "APPROVED", small, "invalid-state");
  rejects("DISCOVERY", "AGENT_MODE", none, "invalid-state");
});

const facts = {
  intent: "read-only",
  ambiguous: false,
  multiModule: false,
  architectureChange: false,
  migration: false,
  securitySensitive: false,
  accountingInvariant: false,
  requiresSlicing: false,
  escalationTopics: [],
  approvedImplementationSlice: false,
};

function route(overrides) {
  return recommendMode({ ...facts, ...overrides });
}

test("[unit] RT-01 a positively assessed small local edit routes directly to Agent", () => {
  // Arrange
  const request = { intent: "change", smallLocalReversible: true };

  // Act
  const result = route(request);

  // Assert
  assert.deepEqual(result, {
    mode: "Agent",
    reasonCodes: ["small-local-reversible-change"],
    carefulHandling: false,
    independentReview: false,
  });
  assert.equal(transitionLifecycle("DISCOVERY", "APPROVED", small), "APPROVED");
});

test("[unit] RT-02 changes default to Plan and planning facts block the direct path", () => {
  // Arrange
  const change = { intent: "change" };
  const direct = { ...change, smallLocalReversible: true };

  // Act / Assert
  assert.deepEqual(route(change), {
    mode: "Plan",
    reasonCodes: ["change-needs-approval"],
    carefulHandling: false,
    independentReview: false,
  });
  const planningFacts = [
    "ambiguous", "multiModule", "architectureChange", "requiresSlicing",
    "newCommand", "newWriteBehavior", "publicContract", "newDependency", "planRequested",
  ];
  for (const key of planningFacts) {
    const result = route({ ...direct, [key]: true });
    assert.equal(result.mode, "Plan", key);
    assert.deepEqual(result.reasonCodes, ["planning-required"], key);
    assert.equal(result.independentReview, key === "architectureChange", key);
    assert.equal(result.carefulHandling, false, key);
  }
  const criticalFacts = ["migration", "securitySensitive", "accountingInvariant", "highRisk"];
  for (const key of criticalFacts) {
    const result = route({ ...direct, [key]: true });
    assert.equal(result.mode, "Plan", key);
    assert.deepEqual(result.reasonCodes, ["critical-work"], key);
    assert.equal(result.carefulHandling, true, key);
    assert.equal(result.independentReview, true, key);
  }
  assert.deepEqual(route({ ...direct, escalationTopics: ["secrets"] }), {
    mode: "Plan",
    reasonCodes: ["mandatory-escalation"],
    carefulHandling: true,
    independentReview: true,
  });
});

test("[unit] RT-02 approved slices stay in Agent unless the user asks for a plan", () => {
  // Arrange
  const approved = {
    intent: "change",
    requiresSlicing: true,
    securitySensitive: true,
    escalationTopics: ["payments"],
    approvedImplementationSlice: true,
  };

  // Act / Assert
  assert.deepEqual(route(approved), {
    mode: "Agent",
    reasonCodes: [
      "approved-implementation-slice",
      "mandatory-escalation",
      "critical-work",
      "planning-required",
    ],
    carefulHandling: true,
    independentReview: true,
  });
  assert.equal(route({ ...approved, planRequested: true }).mode, "Plan");
});

test("[unit] RT-03 read-only work stays in Ask and preserves risk and review flags", () => {
  // Arrange
  const review = {
    approvedImplementationSlice: true,
    smallLocalReversible: true,
    architectureChange: true,
    securitySensitive: true,
    escalationTopics: ["secrets"],
  };

  // Act / Assert
  assert.deepEqual(route({}), {
    mode: "Ask",
    reasonCodes: ["read-only-discovery"],
    carefulHandling: false,
    independentReview: false,
  });
  const result = route(review);
  assert.equal(result.mode, "Ask");
  assert.equal(result.carefulHandling, true);
  assert.equal(result.independentReview, true);
  assert.ok(result.reasonCodes.includes("read-only-discovery"));
  assert.ok(result.reasonCodes.includes("mandatory-escalation"));
  assert.equal(route({ planRequested: true }).mode, "Ask");
});

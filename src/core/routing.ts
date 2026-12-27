import type { EscalationTopic } from "./profiles.js";

export const CURSOR_MODES = Object.freeze(["Ask", "Plan", "Agent"] as const);

export type CursorMode = (typeof CURSOR_MODES)[number];

export type TaskFacts = {
  readonly intent: "read-only" | "change";
  readonly ambiguous: boolean;
  readonly multiModule: boolean;
  readonly architectureChange: boolean;
  readonly migration: boolean;
  readonly securitySensitive: boolean;
  readonly accountingInvariant: boolean;
  readonly requiresSlicing: boolean;
  readonly escalationTopics: readonly EscalationTopic[];
  readonly approvedImplementationSlice: boolean;
  readonly smallLocalReversible?: boolean;
  readonly planRequested?: boolean;
  readonly newCommand?: boolean;
  readonly newWriteBehavior?: boolean;
  readonly publicContract?: boolean;
  readonly newDependency?: boolean;
  readonly highRisk?: boolean;
};

export type RoutingReasonCode =
  | "approved-implementation-slice"
  | "small-local-reversible-change"
  | "mandatory-escalation"
  | "critical-work"
  | "planning-required"
  | "read-only-discovery"
  | "change-needs-approval";

export type ModeRecommendation = {
  readonly mode: CursorMode;
  readonly reasonCodes: readonly RoutingReasonCode[];
  readonly carefulHandling: boolean;
  readonly independentReview: boolean;
};

export function recommendMode(facts: TaskFacts): ModeRecommendation {
  const escalation = facts.escalationTopics.length > 0;
  const criticalWork =
    facts.migration || facts.securitySensitive || facts.accountingInvariant || facts.highRisk === true;
  const planning =
    facts.ambiguous ||
    facts.multiModule ||
    facts.architectureChange ||
    facts.requiresSlicing ||
    facts.planRequested === true ||
    facts.newCommand === true ||
    facts.newWriteBehavior === true ||
    facts.publicContract === true ||
    facts.newDependency === true;
  const carefulHandling = escalation || criticalWork;
  const independentReview = carefulHandling || facts.architectureChange;
  const reasonCodes: RoutingReasonCode[] = [];

  const approved = facts.intent === "change" && facts.approvedImplementationSlice;
  if (approved) reasonCodes.push("approved-implementation-slice");
  if (escalation) reasonCodes.push("mandatory-escalation");
  if (criticalWork) reasonCodes.push("critical-work");
  if (planning) reasonCodes.push("planning-required");

  if (facts.intent === "read-only") {
    return {
      mode: "Ask",
      reasonCodes: ["read-only-discovery", ...reasonCodes],
      carefulHandling,
      independentReview,
    };
  }
  if (approved && !facts.planRequested) {
    return { mode: "Agent", reasonCodes, carefulHandling, independentReview };
  }
  if (reasonCodes.length === 0 && facts.smallLocalReversible === true) {
    return {
      mode: "Agent",
      reasonCodes: ["small-local-reversible-change"],
      carefulHandling,
      independentReview,
    };
  }
  return {
    mode: "Plan",
    reasonCodes: reasonCodes.length > 0 ? reasonCodes : ["change-needs-approval"],
    carefulHandling,
    independentReview,
  };
}

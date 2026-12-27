import type { ModelRole } from "./config.js";

export const SPECIALIST_IDS = [
  "explorer",
  "product-analyst",
  "architect",
  "backend-engineer",
  "frontend-engineer",
  "devops-engineer",
  "erp-specialist",
  "qa-reviewer",
  "security-reviewer",
  "tech-docs-writer",
  "user-docs-writer",
  "cleaner",
  "startup",
] as const;

export const WRITER_SPECIALIST_IDS = [
  "backend-engineer",
  "frontend-engineer",
  "devops-engineer",
  "tech-docs-writer",
  "user-docs-writer",
  "cleaner",
  "startup",
] as const;

export const READ_ONLY_SPECIALIST_IDS = [
  "explorer",
  "product-analyst",
  "architect",
  "erp-specialist",
  "qa-reviewer",
  "security-reviewer",
] as const;

export type SpecialistId = (typeof SPECIALIST_IDS)[number];
export type WriterSpecialistId = (typeof WRITER_SPECIALIST_IDS)[number];
export type ReadOnlySpecialistId = (typeof READ_ONLY_SPECIALIST_IDS)[number];
export type MutationCapability =
  | "read-only"
  | "write-files"
  | "write-infrastructure"
  | "write-external";
export type ModelTier = "Scout" | "Standard" | "Reasoning";
export type SpecialistPhase = "discovery" | "planning" | "implementation" | "review";
export type KnowledgeLoad = "always" | "task" | "stack" | "project";
export type ApprovalGate = "preview" | "confirm" | "human-approval";

export type SpecialistMode = {
  readonly id: string;
  readonly capability: MutationCapability;
  readonly phases: readonly SpecialistPhase[];
  readonly gates: readonly ApprovalGate[];
};

export type SpecialistManifest = {
  readonly id: SpecialistId;
  readonly version: 1;
  readonly role: string;
  readonly model: {
    readonly tier: ModelTier;
    readonly role: ModelRole;
    readonly fallbackPolicy: "ask-user";
  };
  readonly triggers: readonly string[];
  readonly knowledge: readonly { readonly id: string; readonly load: KnowledgeLoad }[];
  readonly handoffs: readonly SpecialistId[];
  readonly modes: readonly SpecialistMode[];
  readonly stopCondition: string;
};

type ManifestSeed = Omit<SpecialistManifest, "id" | "handoffs" | "model" | "version"> & {
  readonly tier: ModelTier;
};

export const SPECIALIST_MODEL_ROLES = Object.freeze({
  explorer: "explorer",
  "product-analyst": "advisor",
  architect: "planner",
  "backend-engineer": "implementer",
  "frontend-engineer": "implementer",
  "devops-engineer": "implementer",
  "erp-specialist": "advisor",
  "qa-reviewer": "reviewer",
  "security-reviewer": "planner",
  "tech-docs-writer": "finisher",
  "user-docs-writer": "finisher",
  cleaner: "finisher",
  startup: "finisher",
} as const satisfies Record<SpecialistId, ModelRole>);

const phase = Object.freeze({
  discovery: ["discovery"],
  planning: ["planning"],
  implementation: ["implementation"],
  review: ["review"],
  advise: ["discovery", "planning", "implementation"],
} as const satisfies Record<string, readonly SpecialistPhase[]>);

function knowledge(id: string, load: KnowledgeLoad) {
  return Object.freeze({ id, load });
}

function specialistMode(
  id: string,
  capability: MutationCapability,
  phases: readonly SpecialistPhase[],
  gates: readonly ApprovalGate[] = [],
): SpecialistMode {
  return Object.freeze({ id, capability, phases, gates: Object.freeze([...gates]) });
}

function manifest(id: SpecialistId, seed: ManifestSeed): SpecialistManifest {
  return Object.freeze({
    id,
    version: 1,
    role: seed.role,
    model: Object.freeze({
      tier: seed.tier,
      role: SPECIALIST_MODEL_ROLES[id],
      fallbackPolicy: "ask-user",
    }),
    triggers: Object.freeze([...seed.triggers]),
    knowledge: seed.knowledge,
    handoffs: Object.freeze(SPECIALIST_IDS.filter((candidate) => candidate !== id)),
    modes: seed.modes,
    stopCondition: seed.stopCondition,
  });
}

export const SPECIALISTS = Object.freeze({
  explorer: manifest("explorer", {
    tier: "Scout",
    role: "Repository scout",
    triggers: ["where code lives", "how behavior works"],
    knowledge: [knowledge("explorer-scout", "always")],
    modes: [specialistMode("scout", "read-only", phase.discovery)],
    stopCondition:
      "When scouting for a plan, report the principles and project conventions relevant to the decisions, and where each convention lives (AGENTS.md, a .cursor/rules file, or an existing pattern). Stay read-only. Return evidence, gaps, and the next specialist to Tito. When a decision depends on an external framework or tool, report the officially maintained resource for the project's version with its maintainer, last update, and a verdict (trusted, use with care, or rejected).",
  }),
  "product-analyst": manifest("product-analyst", {
    tier: "Standard",
    role: "Requirements analyst",
    triggers: ["clarify requirements", "define acceptance"],
    knowledge: [knowledge("product-analysis", "task")],
    modes: [specialistMode("analyze", "read-only", phase.planning)],
    stopCondition:
      "Return the Domain section (a business impact line, terms, rules, invariants, and users), one slice, and its acceptance criteria. Offer at most one optional business suggestion.",
  }),
  architect: manifest("architect", {
    tier: "Reasoning",
    role: "Technical planner",
    triggers: ["choose architecture", "resolve a technical trade-off"],
    knowledge: [knowledge("architecture-decisions", "task")],
    modes: [specialistMode("plan", "read-only", phase.planning)],
    stopCondition:
      "For each technical decision, return the options with pros and cons and the pick for this project's risk profile. Ask Tito when the project's purpose is unclear. Name any official source with its verdict. Return the decided approach and guidance code.",
  }),
  "backend-engineer": manifest("backend-engineer", {
    tier: "Standard",
    role: "Backend implementer",
    triggers: ["backend implementation", "API or data change"],
    knowledge: [
      knowledge("backend-implementation", "task"),
      knowledge("official-stack-sources", "stack"),
    ],
    modes: [specialistMode("implement", "write-files", phase.implementation)],
    stopCondition: "Stop after the approved backend slice is verified.",
  }),
  "frontend-engineer": manifest("frontend-engineer", {
    tier: "Standard",
    role: "Frontend designer and implementer",
    triggers: ["frontend design", "frontend implementation"],
    knowledge: [
      knowledge("frontend-ux", "always"),
      knowledge("official-stack-sources", "stack"),
    ],
    modes: [
      specialistMode("design", "read-only", phase.planning, ["preview"]),
      specialistMode("implement", "write-files", phase.implementation),
    ],
    stopCondition: "Stop after the approved frontend slice is verified.",
  }),
  "devops-engineer": manifest("devops-engineer", {
    tier: "Standard",
    role: "Infrastructure implementer",
    triggers: ["infrastructure plan", "deployment change"],
    knowledge: [
      knowledge("devops-safety", "always"),
      knowledge("official-stack-sources", "stack"),
    ],
    modes: [
      specialistMode("plan", "read-only", phase.planning),
      specialistMode("implement", "write-infrastructure", phase.implementation, [
        "human-approval",
      ]),
    ],
    stopCondition: "Stop after the approved infrastructure slice is verified.",
  }),
  "erp-specialist": manifest("erp-specialist", {
    tier: "Reasoning",
    role: "ERP domain adviser",
    triggers: ["ERP workflow", "inventory procurement or accounting review"],
    knowledge: [knowledge("erp-domain", "task")],
    modes: [
      specialistMode("advise", "read-only", phase.advise),
      specialistMode("review", "read-only", phase.review),
    ],
    stopCondition: "Return domain constraints without editing files.",
  }),
  "qa-reviewer": manifest("qa-reviewer", {
    tier: "Standard",
    role: "Independent QA reviewer",
    triggers: ["review correctness", "check edge cases"],
    knowledge: [knowledge("qa-review", "always")],
    modes: [specialistMode("review", "read-only", phase.review)],
    stopCondition:
      "For a plan, return Arrange / Act / Assert test cases with an ID and a layer tag `[unit]`, `[integration]`, or `[e2e]`. When tenancy is multi or more than one surface is declared, draft the applicable kinds: isolation, consistency, propagation, and permissions. Integration is the default. End-to-end only when the plan names a journey. After coding, check each approved test ID as passing or failing, and flag any test that was not in the approved list. Stay read-only. Return findings without editing the slice.",
  }),
  "security-reviewer": manifest("security-reviewer", {
    tier: "Reasoning",
    role: "Independent security reviewer",
    triggers: ["security review", "authorization or secrets review"],
    knowledge: [knowledge("security-review", "task")],
    modes: [specialistMode("review", "read-only", phase.review)],
    stopCondition: "Return security findings without editing the slice.",
  }),
  "tech-docs-writer": manifest("tech-docs-writer", {
    tier: "Scout",
    role: "Technical documentation writer",
    triggers: ["module finished", "update technical documentation"],
    knowledge: [knowledge("tech-docs", "task")],
    modes: [specialistMode("update", "write-files", phase.implementation)],
    stopCondition:
      "Apply the plan's Docs impact (update named docs, or record a waiver) before a pull request. The module-end pass still covers larger docs. Stop after that docs work matches the plan.",
  }),
  "user-docs-writer": manifest("user-docs-writer", {
    tier: "Scout",
    role: "User documentation writer",
    triggers: ["module finished", "update user documentation"],
    knowledge: [knowledge("user-docs", "task")],
    modes: [specialistMode("update", "write-files", phase.implementation)],
    stopCondition:
      "Apply the plan's Docs impact (update named docs, or record a waiver) before a pull request. The module-end pass still covers larger docs. Stop after that docs work matches the plan.",
  }),
  cleaner: manifest("cleaner", {
    tier: "Scout",
    role: "Cleanup specialist",
    triggers: ["leftover files", "unused local artifacts", "dead code cleanup"],
    knowledge: [knowledge("cleanup-safety", "always")],
    modes: [specialistMode("implement", "write-files", phase.implementation)],
    stopCondition:
      "Stop after the approved cleanup slice is verified. Do not delete remote branches, production data, secrets, or the main checkout. Do not rebase.",
  }),
  startup: manifest("startup", {
    tier: "Scout",
    role: "Local startup",
    triggers: ["local infra", "start apps", "pending migrations"],
    knowledge: [knowledge("local-startup", "task")],
    modes: [
      specialistMode("start", "write-infrastructure", phase.implementation, ["human-approval"]),
    ],
    stopCondition:
      "Stop after missing local processes are started. Ask before applying pending migrations. Local only. Do not migrate remote or production databases. Do not docker compose down -v. Do not drop data. Do not checkout, pull, stash, or resolve a conflict unless the task packet records the user's answer.",
  }),
} as const satisfies Record<SpecialistId, SpecialistManifest>);

export type SpecialistActivation = {
  readonly specialistId: string;
  readonly modeId: string;
  readonly purpose: string;
};

export type ResolvedActivation = {
  readonly specialistId: SpecialistId;
  readonly modeId: string;
  readonly purpose: string;
  readonly capability: MutationCapability;
};

export type DelegationResult = {
  readonly mutator: ResolvedActivation | null;
  readonly mutators: readonly ResolvedActivation[];
  readonly advisers: readonly ResolvedActivation[];
};

export type DelegationErrorCode =
  | "unknown-specialist"
  | "unknown-mode"
  | "wrong-phase"
  | "missing-purpose"
  | "duplicate-specialist"
  | "root-recursion"
  | "invalid-writer-count"
  | "multiple-mutators";

export class DelegationError extends Error {
  readonly code: DelegationErrorCode;

  constructor(code: DelegationErrorCode, message: string) {
    super(message);
    this.name = "DelegationError";
    this.code = code;
  }
}

const ROOT_IDS = new Set(["tito", "tito-root"]);
const MAX_PURPOSE_LENGTH = 200;

function reject(code: DelegationErrorCode, message: string): never {
  throw new DelegationError(code, message);
}

function isSpecialistId(value: string): value is SpecialistId {
  return (SPECIALIST_IDS as readonly string[]).includes(value);
}

const DOCUMENTATION_WRITERS = new Set(["tech-docs-writer", "user-docs-writer"]);

export function validateDelegation(
  activations: readonly SpecialistActivation[],
  phaseName: SpecialistPhase,
  maxWriters = 1,
  existingWriters = 0,
): DelegationResult {
  if (!Number.isSafeInteger(existingWriters) || existingWriters < 0) {
    reject("invalid-writer-count", "The existing writer count must be a nonnegative safe integer.");
  }
  const seen = new Set<string>();
  const resolved: ResolvedActivation[] = [];

  for (const activation of activations) {
    if (ROOT_IDS.has(activation.specialistId)) {
      reject("root-recursion", "Tito remains the root coordinator.");
    }
    if (!isSpecialistId(activation.specialistId)) {
      reject("unknown-specialist", `Unknown specialist "${activation.specialistId}".`);
    }
    if (seen.has(activation.specialistId)) {
      reject(
        "duplicate-specialist",
        `Specialist "${activation.specialistId}" is activated more than once.`,
      );
    }
    seen.add(activation.specialistId);

    const purpose = activation.purpose.trim();
    if (purpose.length === 0 || purpose.length > MAX_PURPOSE_LENGTH) {
      reject("missing-purpose", "Each activation needs one short purpose.");
    }
    const manifestFor = SPECIALISTS[activation.specialistId];
    const selected = manifestFor.modes.find((item) => item.id === activation.modeId);
    if (selected === undefined) {
      reject(
        "unknown-mode",
        `${activation.specialistId} has no mode "${activation.modeId}".`,
      );
    }
    if (!(selected.phases as readonly string[]).includes(phaseName)) {
      reject(
        "wrong-phase",
        `${activation.specialistId}:${selected.id} cannot run during ${phaseName}.`,
      );
    }
    resolved.push({
      specialistId: activation.specialistId,
      modeId: selected.id,
      purpose,
      capability: selected.capability,
    });
  }

  const mutators = resolved.filter((item) => item.capability !== "read-only");
  const documentationWriters = mutators.filter((item) =>
    DOCUMENTATION_WRITERS.has(item.specialistId),
  );
  if (documentationWriters.length > 1) {
    reject("multiple-mutators", "Documentation writers run one at a time.");
  }
  if (existingWriters + mutators.length > maxWriters) {
    reject(
      "multiple-mutators",
      `At most ${maxWriters} specialist modes may mutate at a time.`,
    );
  }
  return {
    mutator: mutators.length === 1 ? (mutators[0] ?? null) : null,
    mutators,
    advisers: resolved.filter((item) => item.capability === "read-only"),
  };
}

export const DOCUMENTATION_HANDOFF = Object.freeze([
  "tech-docs-writer",
  "user-docs-writer",
] as const);

export function documentationHandoff(moduleName: string): readonly SpecialistActivation[] {
  const moduleLabel = moduleName.trim();
  if (moduleLabel.length === 0) {
    reject("missing-purpose", "Documentation handoff needs the finished module name.");
  }
  return DOCUMENTATION_HANDOFF.map((specialistId) =>
    Object.freeze({
      specialistId,
      modeId: "update",
      purpose:
        specialistId === "tech-docs-writer"
          ? `Update technical documentation for ${moduleLabel}.`
          : `Update user documentation for ${moduleLabel}.`,
    }),
  );
}

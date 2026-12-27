import { posix } from "node:path";
import { RISK_PROFILES, type ActiveRiskProfileId } from "./profiles.js";
import {
  DOCUMENTATION_HANDOFF,
  SPECIALISTS,
  validateDelegation,
  type SpecialistMode,
  type WriterSpecialistId,
} from "./specialists.js";

export type WriterPace =
  | { readonly kind: "default" | "fast" | "careful" | "skip-default" }
  | { readonly kind: "target"; readonly writers: number };

type WriterScope = {
  readonly planId: string;
  readonly checkoutId: string;
  readonly paths: readonly string[];
  readonly specialistId: WriterSpecialistId;
};

type WriterCandidate = WriterScope & {
  readonly sliceId: string;
  readonly modeId: string;
  readonly authorized: boolean;
  readonly ready: boolean;
};

export type WriterBatchInput = {
  readonly profile: ActiveRiskProfileId;
  readonly pace: WriterPace;
  readonly availableHostSlots: number;
  readonly active: readonly WriterScope[];
  readonly candidates: readonly WriterCandidate[];
  readonly requiredReviewsPending: boolean;
  readonly focusedTests: "clear" | "missed" | "failed";
  readonly previousConditions?: readonly string[];
};

type PaceWarning = {
  readonly condition: string;
  readonly nextAction: string;
};

export type WriterBatch = {
  readonly starts: readonly Pick<WriterCandidate, "planId" | "sliceId">[];
  readonly conditions: readonly string[];
  readonly warnings: readonly PaceWarning[];
};

function writerLimit(pace: WriterPace, profileDefault: number, hostLimit: number): number {
  switch (pace.kind) {
    case "default":
      return Math.min(profileDefault, hostLimit);
    case "fast":
      return Math.min(3, profileDefault, hostLimit);
    case "careful":
      return Math.min(1, hostLimit);
    case "skip-default":
      return hostLimit;
    case "target":
      if (!Number.isSafeInteger(pace.writers) || pace.writers <= 0) {
        throw new RangeError("The requested writer target must be a positive safe integer.");
      }
      return Math.min(pace.writers, hostLimit);
    default:
      throw new TypeError("Unknown pace signal.");
  }
}

function normalizeScope(writer: WriterScope): WriterScope {
  if (writer.planId.trim() === "" || writer.checkoutId.trim() === "" || writer.paths.length === 0) {
    throw new TypeError("Each writer needs a plan, checkout, and at least one target path.");
  }
  const paths = writer.paths.map((path) => {
    const portable = path.replaceAll("\\", "/");
    const normalized = posix.normalize(portable).replace(/\/$/, "");
    if (path === "" || /^(?:\/|[a-z]:)/i.test(portable) || normalized === ".." ||
        normalized.startsWith("../")) {
      throw new TypeError("Writer target paths must be relative to the repository.");
    }
    return normalized.toLowerCase().normalize("NFC");
  });
  const { planId, checkoutId, specialistId } = writer;
  return { planId, checkoutId, paths, specialistId };
}

function writesDocs(writer: WriterScope): boolean {
  return DOCUMENTATION_HANDOFF.some((id) => id === writer.specialistId);
}

function conflicts(first: WriterScope, second: WriterScope): boolean {
  return first.planId === second.planId ||
    first.checkoutId === second.checkoutId ||
    (writesDocs(first) && writesDocs(second)) ||
    first.paths.some((left) => second.paths.some((right) =>
      left === "." || right === "." || left === right ||
      left.startsWith(`${right}/`) || right.startsWith(`${left}/`),
    ));
}

export function scheduleWriterBatch(input: WriterBatchInput): WriterBatch {
  if (!Number.isSafeInteger(input.availableHostSlots) || input.availableHostSlots < 0) {
    throw new RangeError("Available host slots must be a nonnegative safe integer.");
  }
  const profileDefault = RISK_PROFILES[input.profile].maxWriters;
  const hostLimit = Math.min(Number.MAX_SAFE_INTEGER, input.active.length + input.availableHostSlots);
  const limit = writerLimit(input.pace, profileDefault, hostLimit);
  const conditions: PaceWarning[] = [];
  if (input.focusedTests === "failed") {
    conditions.push({ condition: "focused-tests-failed", nextAction: "Fix and rerun the failed focused tests before starting another writer." });
  }
  if (input.focusedTests === "missed") {
    conditions.push({ condition: "focused-tests-missed", nextAction: "Run the missed focused tests before starting another writer." });
  }
  if (input.requiredReviewsPending) {
    conditions.push({ condition: "review-pending", nextAction: "Complete the required reviews before starting another writer." });
  }

  const starts: WriterBatch["starts"][number][] = [];
  if (conditions.length === 0) {
    const active = input.active.map(normalizeScope);
    for (const candidate of input.candidates) {
      const atClientDefault = input.profile === "client-careful" && active.length >= profileDefault &&
        (input.pace.kind === "default" || input.pace.kind === "fast");
      const passComplete = input.pace.kind === "default" && starts.length > 0;
      if (!atClientDefault && (active.length >= limit || passComplete)) break;
      if (candidate.authorized !== true || candidate.ready !== true) continue;
      const modes: readonly SpecialistMode[] | undefined = SPECIALISTS[candidate.specialistId]?.modes;
      const mode = modes?.find(({ id }) => id === candidate.modeId);
      if (!mode || mode.capability === "read-only" || !mode.phases.includes("implementation")) continue;
      const scope = normalizeScope(candidate);
      if (active.some((writer) => conflicts(scope, writer))) continue;
      if (atClientDefault) {
        conditions.push({
          condition: "client-careful-at-default",
          nextAction: `Wait for an active writer to finish or request a batch override. The profile default is ${profileDefault}.`,
        });
        break;
      }
      const activation = {
        specialistId: candidate.specialistId,
        modeId: candidate.modeId,
        purpose: "Implement the authorized slice",
      };
      const { mutator } = validateDelegation([activation], "implementation", limit, active.length);
      if (mutator === null) continue;
      starts.push({ planId: candidate.planId, sliceId: candidate.sliceId });
      active.push(scope);
    }
    if (input.profile === "client-careful" && starts.length > 0 && active.length > profileDefault) {
      conditions.push({
        condition: `above-default:${active.length}`,
        nextAction: `${active.length} writers exceeds the default of ${profileDefault}. Use the batch override and review the results before starting more work.`,
      });
    }
  }

  return {
    starts,
    conditions: conditions.map(({ condition }) => condition),
    warnings: conditions.filter(({ condition }) => !input.previousConditions?.includes(condition)),
  };
}

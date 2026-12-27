import { recommendModel } from "./models.js";

export const BRANCH_TYPES = [
  "feat",
  "fix",
  "hot-fix",
  "chores",
  "refactor",
  "debug",
] as const;

export const BRANCH_BASES = ["dev", "develop", "main", "master"] as const;

export type BranchType = (typeof BRANCH_TYPES)[number];
export type BranchBase = (typeof BRANCH_BASES)[number];
export type TaskKind =
  | "feature"
  | "bug"
  | "production-emergency"
  | "tooling"
  | "refactor"
  | "investigation";

export type BranchSuggestion = {
  readonly type: BranchType;
  readonly base: BranchBase;
  readonly name: string;
  readonly reason: string;
  readonly line: string;
};

const TYPE_BY_KIND: Record<TaskKind, BranchType> = {
  feature: "feat",
  bug: "fix",
  "production-emergency": "hot-fix",
  tooling: "chores",
  refactor: "refactor",
  investigation: "debug",
};

export function branchSlug(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug.length > 0 ? slug : "change";
}

function isBranchBase(value: string): value is BranchBase {
  return (BRANCH_BASES as readonly string[]).includes(value);
}

function firstExisting(
  names: readonly BranchBase[],
  existing: ReadonlySet<string>,
  fallback: BranchBase,
): BranchBase {
  return names.find((name) => existing.has(name)) ?? fallback;
}

export function suggestBranch(input: {
  taskKind: TaskKind;
  slug: string;
  existingBases: readonly BranchBase[];
  currentBranch: string;
  continuesFromCurrent: boolean;
  defaultBase?: BranchBase;
}): BranchSuggestion {
  const type = TYPE_BY_KIND[input.taskKind];
  const existing = new Set(input.existingBases);
  const current = input.currentBranch;
  let base: BranchBase;
  let reason: string;
  if (type === "hot-fix") {
    base =
      input.defaultBase === "main" || input.defaultBase === "master"
        ? input.defaultBase
        : firstExisting(["main", "master"], existing, "main");
    reason = `A production emergency starts from ${base}.`;
  } else if (input.continuesFromCurrent && isBranchBase(current)) {
    base = current;
    reason = `The work continues from ${current}.`;
  } else if (input.defaultBase) {
    base = input.defaultBase;
    reason = `The project default base is ${input.defaultBase}.`;
  } else {
    base = firstExisting(BRANCH_BASES, existing, "main");
    reason =
      base === "dev" || base === "develop"
        ? `Feature work starts from ${base}.`
        : "This repository has no dev or develop branch.";
  }
  const name = `${type}/${branchSlug(input.slug)}`;
  return {
    type,
    base,
    name,
    reason,
    line: `Suggested branch: ${name} from ${base}`,
  };
}

export function checkoutCommands(base: BranchBase, branch: string): readonly string[] {
  return [`git checkout ${base}`, `git checkout -b ${branch}`];
}

export type PlanIndexEntry = {
  readonly name: string;
  readonly cursorPlanPath: string;
  readonly branch: string;
};

export function prunePlanIndex(
  entries: readonly PlanIndexEntry[],
  planExists: (path: string) => boolean,
): PlanIndexEntry[] {
  return entries.filter((entry) => planExists(entry.cursorPlanPath));
}

export function linearReference(input: {
  linearConnected: boolean;
  userAskedToCreate: boolean;
  issueId?: string;
}): { readonly issueId: string | null; readonly createIssue: boolean } {
  if (input.issueId && input.issueId.trim().length > 0) {
    return { issueId: input.issueId.trim(), createIssue: false };
  }
  return {
    issueId: null,
    createIssue: input.userAskedToCreate,
  };
}

export type PullRequestDescriptionInput = {
  readonly problem: string;
  readonly done: readonly string[];
  readonly reviewFixes: readonly string[];
  readonly checks: readonly string[];
  readonly happyPath: readonly string[];
};

export const PULL_REQUEST_TEMPLATE_PATH = ".github/pull_request_template.md";

const PULL_REQUEST_HEADINGS = {
  problem: "## Problem",
  done: "## What changed",
  review: "## Review fixes",
  checks: "## Checks",
  happyPath: "## Reproduce the happy path",
} as const;

const MAX_PULL_REQUEST_LINES = 50;

export function pullRequestTemplate(): string {
  return [
    PULL_REQUEST_HEADINGS.problem,
    "",
    PULL_REQUEST_HEADINGS.done,
    "",
    "-",
    "",
    PULL_REQUEST_HEADINGS.review,
    "",
    "-",
    "",
    PULL_REQUEST_HEADINGS.checks,
    "",
    "- Lint:",
    "- Code quality:",
    "- Conventions:",
    "- Tests:",
    "- Build:",
    "- Docs:",
    "",
    PULL_REQUEST_HEADINGS.happyPath,
    "",
    "1.",
    "",
  ].join("\n");
}

function bullet(item: string): string | null {
  const text = item.trim();
  if (text.length === 0 || text.includes("\n")) return null;
  return `- ${text}`;
}

function bullets(items: readonly string[]): string[] | null {
  const lines: string[] = [];
  for (const item of items) {
    const line = bullet(item);
    if (line === null) return null;
    lines.push(line);
  }
  return lines;
}

function happyPathLines(steps: readonly string[] | undefined): string[] | null {
  if (steps === undefined || steps.length < 2) return null;
  const lines: string[] = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (step === undefined || step.includes("\n")) return null;
    const text = step.trim();
    if (text.length === 0) return null;
    lines.push(`${index + 1}. ${text}`);
  }
  return lines;
}

export function pullRequestDescription(input: PullRequestDescriptionInput): string | null {
  const problem = input.problem.trim();
  if (problem.length === 0 || problem.includes("\n")) return null;
  const done = bullets(input.done);
  const checks = bullets(input.checks);
  if (done === null || checks === null || done.length === 0 || checks.length === 0) return null;
  const review = bullets(input.reviewFixes.length > 0 ? input.reviewFixes : ["No review fixes."]);
  if (review === null) return null;
  const lines = [
    PULL_REQUEST_HEADINGS.problem,
    problem,
    "",
    PULL_REQUEST_HEADINGS.done,
    ...done,
    "",
    PULL_REQUEST_HEADINGS.review,
    ...review,
    "",
    PULL_REQUEST_HEADINGS.checks,
    ...checks,
  ];
  if (lines.length < 2 || lines.length > MAX_PULL_REQUEST_LINES) return null;
  const steps = happyPathLines(input.happyPath);
  if (steps === null) return null;
  return [...lines, "", PULL_REQUEST_HEADINGS.happyPath, ...steps].join("\n");
}

export type MergeContext = {
  readonly autoMerge?: boolean;
  readonly profile?: string;
  readonly touchesEscalation?: boolean;
  readonly checks?: Partial<SliceChecks>;
};

export function mergeDecision(
  input: MergeContext & { readonly userAskedToMerge: boolean },
): { readonly allowed: boolean; readonly reason: string } {
  const manual = input.userAskedToMerge === true;
  const automatic =
    input.autoMerge === true &&
    (input.profile === "solo-balanced" || input.profile === "solo-fast") &&
    input.touchesEscalation === false;
  if (!manual && !automatic) {
    return { allowed: false, reason: "Wait for the user to call for the merge." };
  }
  if (
    input.checks?.testScope !== "full" ||
    !SLICE_CHECKS.every((check) => input.checks?.[check] === true)
  ) {
    return {
      allowed: false,
      reason: "Merging requires a passing full test suite, test-first guard, lint, build, and docs checks.",
    };
  }
  return {
    allowed: true,
    reason: manual ? "The user called for the merge." : "git.autoMerge is the standing merge call.",
  };
}

export function canApprovePullRequest(): false {
  return false;
}

const PROTECTED_PUSH_BRANCHES = new Set<string>(["main", "master", "dev", "develop"]);

export type SliceRole = "implementer" | "sandbox" | "finisher";

export type SliceCheckName = "guard" | "lint" | "tests" | "build" | "docs";

export type SliceChecks = {
  readonly guard: boolean;
  readonly lint: boolean;
  readonly tests: boolean;
  readonly testScope?: "focused" | "full";
  readonly build: boolean;
  readonly docs: boolean;
};

export type OpenPullRequestRequest = {
  readonly head: string;
  readonly base: string;
  readonly title: string;
  readonly body: string;
  readonly readyForReview: true;
};

export type PullRequestAdapter = {
  push(branch: string): void;
  openPullRequest(request: OpenPullRequestRequest): { readonly url: string };
};

export type FinishSliceInput = {
  readonly role: SliceRole;
  readonly autoPullRequest?: boolean;
  readonly branch: string;
  readonly base: string;
  readonly checks: SliceChecks;
  readonly description: PullRequestDescriptionInput;
  readonly catalog: readonly string[];
  readonly adapter: PullRequestAdapter;
};

export type FinishSliceResult =
  | {
      readonly status: "opened";
      readonly model: string;
      readonly url: string;
      readonly pushed: true;
      readonly readyForReview: true;
    }
  | {
      readonly status: "ask";
      readonly reason: string;
      readonly pushed: false;
    }
  | {
      readonly status: "refused";
      readonly reason: string;
      readonly pushed: false;
    }
  | {
      readonly status: "failed";
      readonly reason: string;
      readonly pushed: false;
      readonly check?: SliceCheckName;
    };

const SLICE_CHECKS: readonly SliceCheckName[] = ["guard", "lint", "tests", "build", "docs"];

export function finishSlice(input: FinishSliceInput): FinishSliceResult {
  if (input.role !== "finisher") {
    return {
      status: "refused",
      pushed: false,
      reason: `The ${input.role} may not open a pull request.`,
    };
  }
  if (PROTECTED_PUSH_BRANCHES.has(input.branch)) {
    return {
      status: "refused",
      pushed: false,
      reason: `Refusing to push ${input.branch}.`,
    };
  }
  if (input.autoPullRequest !== true) {
    return {
      status: "ask",
      pushed: false,
      reason: "Tito asks before opening a pull request.",
    };
  }
  for (const check of SLICE_CHECKS) {
    if (input.checks[check] !== true) {
      return {
        status: "failed",
        pushed: false,
        check,
        reason: `The ${check} check failed. Nothing was pushed.`,
      };
    }
  }
  const recommendation = recommendModel({
    host: "cursor",
    role: "finisher",
    catalog: input.catalog,
  });
  if (recommendation.status !== "selected") {
    return {
      status: "ask",
      pushed: false,
      reason: recommendation.reason,
    };
  }
  const body = pullRequestDescription(input.description);
  if (body === null) {
    return {
      status: "failed",
      pushed: false,
      reason: "The pull request description is not a valid four-part description.",
    };
  }
  input.adapter.push(input.branch);
  const opened = input.adapter.openPullRequest({
    head: input.branch,
    base: input.base,
    title: input.description.problem.trim(),
    body,
    readyForReview: true,
  });
  return {
    status: "opened",
    model: recommendation.model,
    url: opened.url,
    pushed: true,
    readyForReview: true,
  };
}

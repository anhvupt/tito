import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ConfigValidationError, parseConfig } from "./config.js";
import { BRANCH_BASES, type BranchBase } from "./git-flow.js";

export type WorktreeStatus =
  | "merged-clean"
  | "dirty"
  | "unmerged"
  | "behind"
  | "fresh"
  | "missing"
  | "protected";

export type WorktreeRow = {
  readonly path: string;
  readonly branch: string | null;
  readonly status: WorktreeStatus;
  readonly behind: number;
  readonly removable: boolean;
  readonly squashMerged: boolean;
};

export type TidyReport = {
  readonly root: string;
  readonly base: BranchBase;
  readonly rows: readonly WorktreeRow[];
  readonly removed: readonly string[];
  readonly deletedBranches: readonly string[];
  readonly pruned: boolean;
};

export type GhMergedLookup = (branch: string) => readonly unknown[];

export type WorktreeErrorCode = "git" | "config" | "not-a-directory";

export class WorktreeError extends Error {
  readonly code: WorktreeErrorCode;

  constructor(code: WorktreeErrorCode, message: string) {
    super(message);
    this.name = "WorktreeError";
    this.code = code;
  }
}

type GitResult = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

type PorcelainEntry = {
  readonly path: string;
  readonly branch: string | null;
  readonly head: string | null;
  readonly prunable: boolean;
};

const BASE_BRANCHES = new Set<string>(BRANCH_BASES);

function errno(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return null;
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isMainCheckout(path: string): boolean {
  try {
    return statSync(join(path, ".git")).isDirectory();
  } catch {
    return false;
  }
}

function spawnGit(cwd: string, args: readonly string[], input?: string): GitResult {
  const result = spawnSync("git", [...args], { cwd, encoding: "utf8", input });
  if (result.error) throw new WorktreeError("git", result.error.message);
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function gitOk(cwd: string, args: readonly string[]): string {
  const result = spawnGit(cwd, args);
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "git command failed").trim();
    throw new WorktreeError("git", detail);
  }
  return result.stdout;
}

function parseCount(stdout: string): number {
  const count = Number(stdout.trim());
  if (!Number.isInteger(count) || count < 0) {
    throw new WorktreeError("git", `Unexpected rev-list count: ${stdout.trim()}`);
  }
  return count;
}

function revCount(cwd: string, range: string): number {
  return parseCount(gitOk(cwd, ["rev-list", "--count", range]));
}

function listWorktrees(root: string): PorcelainEntry[] {
  const text = gitOk(root, ["worktree", "list", "--porcelain", "-z"]);
  const entries: PorcelainEntry[] = [];
  let path: string | null = null;
  let branch: string | null = null;
  let head: string | null = null;
  let prunable = false;

  const flush = (): void => {
    if (path === null) return;
    entries.push({ path, branch, head, prunable });
    path = null;
    branch = null;
    head = null;
    prunable = false;
  };

  for (const field of text.split("\0")) {
    if (field.startsWith("worktree ")) {
      flush();
      path = field.slice("worktree ".length);
    } else if (field.startsWith("branch refs/heads/")) {
      branch = field.slice("branch refs/heads/".length);
    } else if (field.startsWith("HEAD ")) {
      head = field.slice("HEAD ".length);
    } else if (field === "prunable" || field.startsWith("prunable ")) {
      prunable = true;
    } else if (field.length === 0) {
      flush();
    }
  }
  flush();
  return entries;
}

function branchRef(branch: string): string {
  return `refs/heads/${branch}`;
}

function readDefaultBase(root: string): BranchBase | undefined {
  const path = join(root, "tito.yaml");
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (errno(error) === "ENOENT") return undefined;
    throw new WorktreeError("config", `Cannot read ${path}.`);
  }
  try {
    return parseConfig(text).git?.defaultBase;
  } catch (error) {
    if (error instanceof ConfigValidationError) throw new WorktreeError("config", error.message);
    throw error;
  }
}

function resolveBase(root: string): BranchBase {
  const configured = readDefaultBase(root);
  if (configured !== undefined) return configured;
  const existing = new Set<string>();
  for (const name of BRANCH_BASES) {
    if (spawnGit(root, ["rev-parse", "--verify", "--quiet", branchRef(name)]).status === 0) {
      existing.add(name);
    }
  }
  return BRANCH_BASES.find((name) => existing.has(name)) ?? "main";
}

function unpushedCount(worktreePath: string): number | null {
  const result = spawnGit(worktreePath, ["rev-list", "--count", "@{upstream}..HEAD"]);
  if (result.status !== 0) return null;
  return parseCount(result.stdout);
}

function repositoryForBase(root: string, base: string): string | null {
  const remote = spawnGit(root, ["config", "--get", `branch.${base}.remote`]).stdout.trim();
  const result = spawnGit(root, ["remote", "get-url", "--", remote || "origin"]);
  if (result.status !== 0) return null;
  const remoteUrl = result.stdout.trim();
  const scp = /^(?:[^@/:]+@)?([\w.-]+):([^/].*)$/.exec(remoteUrl);
  try {
    const url = new URL(scp ? `ssh://${scp[1]}/${scp[2]}` : remoteUrl);
    if (!["https:", "http:", "ssh:", "git:"].includes(url.protocol)) return null;
    if (url.port && (url.protocol === "https:" || url.protocol === "http:")) return null;
    const name = /^\/([\w-]+\/[\w.-]+)\/?$/.exec(url.pathname)?.[1];
    return name && url.hostname ? `${url.hostname}/${name.replace(/\.git$/, "")}` : null;
  } catch {
    return null;
  }
}

function defaultGhMerged(root: string, base: string): GhMergedLookup {
  return (branch) => {
    const repository = repositoryForBase(root, base);
    if (repository === null) return [];
    const result = spawnSync(
      "gh",
      [
        "pr", "list", "--repo", repository, "--state", "merged", "--head", branch,
        "--base", base, "--json", "headRefName,headRefOid,baseRefName,isCrossRepository,mergeCommit",
      ],
      { cwd: root, encoding: "utf8", timeout: 15000 },
    );
    if (result.error || result.status !== 0) return [];
    try {
      const parsed: unknown = JSON.parse(result.stdout);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
}

function isAncestor(root: string, commit: string, baseTip: string): boolean {
  return spawnGit(root, ["merge-base", "--is-ancestor", commit, baseTip]).status === 0;
}

function matchingMergeCommit(value: unknown, branch: string, tip: string, base: string): string | null {
  if (typeof value !== "object" || value === null) return null;
  const pr = value as Record<string, unknown>;
  if (pr.isCrossRepository !== false || pr.headRefName !== branch ||
      pr.headRefOid !== tip || pr.baseRefName !== base) return null;
  const merge = pr.mergeCommit;
  if (typeof merge !== "object" || merge === null || !("oid" in merge)) return null;
  const { oid } = merge;
  return typeof oid === "string" && oid.length === tip.length && /^[0-9a-f]+$/.test(oid) ? oid : null;
}

function branchMoved(root: string, branch: string): boolean {
  return spawnGit(root, ["rev-parse", "--verify", "--quiet", `${branchRef(branch)}@{1}`]).status === 0;
}

function row(input: {
  path: string;
  branch: string | null;
  status: WorktreeStatus;
  behind: number;
  removable: boolean;
  squashMerged: boolean;
}): WorktreeRow {
  return input;
}

function classifyEntry(input: {
  root: string;
  base: string;
  baseTip: string;
  entry: PorcelainEntry;
  ghMerged: GhMergedLookup;
}): WorktreeRow {
  const { root, base, baseTip, entry } = input;
  const { branch, head } = entry;
  const missing = entry.prunable || !isDirectory(entry.path);
  const behind = branch !== null && head !== null && !/^0+$/.test(head)
    ? revCount(root, `${head}..${baseTip}`)
    : 0;
  const baseFields = {
    path: entry.path,
    branch: entry.branch,
    behind,
    squashMerged: false,
  };
  if (missing) return row({ ...baseFields, status: "missing", removable: false });
  if (isMainCheckout(entry.path) || branch === null || head === null || BASE_BRANCHES.has(branch)) {
    return row({ ...baseFields, status: "protected", removable: false });
  }
  if (gitOk(entry.path, ["status", "--porcelain", "--untracked-files=all"]).trim().length > 0) {
    return row({ ...baseFields, status: "dirty", removable: false });
  }
  const unpushed = unpushedCount(entry.path);
  if (unpushed !== null && unpushed > 0) {
    return row({ ...baseFields, status: "unmerged", removable: false });
  }
  if (isAncestor(root, head, baseTip)) {
    if (behind > 0 || branchMoved(root, branch)) {
      return row({ ...baseFields, status: "merged-clean", removable: true });
    }
    return row({ ...baseFields, status: "fresh", removable: false });
  }
  for (const pullRequest of input.ghMerged(branch)) {
    const merge = matchingMergeCommit(pullRequest, branch, head, base);
    if (merge !== null && isAncestor(root, merge, baseTip)) {
      return row({ ...baseFields, status: "merged-clean", removable: true, squashMerged: true });
    }
  }
  if (behind > 0) return row({ ...baseFields, status: "behind", removable: false });
  return row({ ...baseFields, status: "unmerged", removable: false });
}

function hasExpectedWorktree(root: string, entry: PorcelainEntry, baseRef: string, baseTip: string): boolean {
  const currentBaseTip = spawnGit(root, ["rev-parse", "--verify", "--quiet", baseRef]).stdout.trim();
  return currentBaseTip === baseTip && listWorktrees(root).some((current) =>
    current.path === entry.path && current.branch === entry.branch && current.head === entry.head && !current.prunable,
  );
}

function deleteLocalBranch(root: string, branch: string, tip: string, base: string, baseTip: string): boolean {
  if (listWorktrees(root).some((entry) => entry.branch === branch)) return false;
  const ref = branchRef(branch);
  const baseRef = branchRef(base);
  const deleted = spawnGit(root, ["update-ref", "--no-deref", "--stdin"],
    `verify ${baseRef} ${baseTip}\ndelete ${ref} ${tip}\n`);
  if (deleted.status === 0) {
    if (spawnGit(root, ["show-ref", "--verify", "--quiet", ref]).status === 1) {
      // Like branch deletion, clear the exact branch section. A section is optional.
      spawnGit(root, ["config", "--local", "--remove-section", `branch.${branch}`]);
    }
    return true;
  }
  const currentTip = spawnGit(root, ["rev-parse", "--verify", "--quiet", ref]).stdout.trim();
  const currentBaseTip = spawnGit(root, ["rev-parse", "--verify", "--quiet", baseRef]).stdout.trim();
  if (currentTip !== tip || currentBaseTip !== baseTip) return false;
  const detail = (deleted.stderr || deleted.stdout || "git update-ref failed").trim();
  throw new WorktreeError("git", detail);
}

export function tidyWorktrees(input: {
  readonly root: string;
  readonly confirm?: boolean;
  readonly ghMerged?: GhMergedLookup;
}): TidyReport {
  const root = resolve(input.root);
  if (!isDirectory(root)) throw new WorktreeError("not-a-directory", `${root} is not a directory.`);
  const base = resolveBase(root);
  const baseRef = branchRef(base);
  const baseTip = gitOk(root, ["rev-parse", "--verify", baseRef]).trim();
  const lookup = input.ghMerged ?? defaultGhMerged(root, base);
  const pullRequests = new Map<string, readonly unknown[]>();
  const ghMerged: GhMergedLookup = (branch) => {
    const cached = pullRequests.get(branch);
    if (cached) return cached;
    const result = lookup(branch);
    pullRequests.set(branch, result);
    return result;
  };
  const entries = listWorktrees(root);
  const rows = entries.map((entry) => classifyEntry({ root, base, baseTip, entry, ghMerged }));
  const removed: string[] = [];
  const deletedBranches: string[] = [];
  let pruned = false;
  if (input.confirm === true) {
    for (const [index, entry] of entries.entries()) {
      const item = rows[index];
      const { path, branch, head } = entry;
      if (!item?.removable || branch === null || head === null) continue;
      const checked = hasExpectedWorktree(root, entry, baseRef, baseTip)
        ? classifyEntry({ root, base, baseTip, entry, ghMerged })
        : { ...item, status: "unmerged" as const, removable: false, squashMerged: false };
      rows[index] = checked;
      if (!checked.removable) continue;
      if (!hasExpectedWorktree(root, entry, baseRef, baseTip)) {
        rows[index] = { ...checked, status: "unmerged", removable: false, squashMerged: false };
        continue;
      }
      gitOk(root, ["worktree", "remove", "--", path]);
      removed.push(path);
      if (deleteLocalBranch(root, branch, head, base, baseTip)) deletedBranches.push(branch);
    }
    if (rows.some((item) => item.status === "missing")) {
      gitOk(root, ["worktree", "prune"]);
      pruned = true;
    }
  }
  return { root, base, rows, removed, deletedBranches, pruned };
}

export function formatTidyReport(report: TidyReport): string {
  const lines = [`base: ${report.base}`];
  for (const item of report.rows) {
    lines.push(
      `worktree: ${item.path}`,
      `branch: ${item.branch ?? "detached"}`,
      `status: ${item.status}`,
      `behind: ${item.behind}`,
      `removable: ${item.removable ? "yes" : "no"}`,
    );
  }
  for (const path of report.removed) lines.push(`removed: ${path}`);
  for (const branch of report.deletedBranches) lines.push(`deleted-branch: ${branch}`);
  if (report.pruned) lines.push("pruned: yes");
  return `${lines.join("\n")}\n`;
}

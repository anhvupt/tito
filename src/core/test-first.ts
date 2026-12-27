import { spawnSync } from "node:child_process";

export type TestFirstGuardReport =
  | { readonly ok: true; readonly retry: false }
  | {
      readonly ok: false;
      readonly retry: false;
      readonly file: string;
      readonly commit: string;
      readonly message: string;
    };

export class TestFirstError extends Error {
  readonly code = "git" as const;

  constructor(message: string) {
    super(message);
    this.name = "TestFirstError";
  }
}

function git(root: string, args: readonly string[]): string {
  const result = spawnSync("git", [...args], { cwd: root, encoding: "utf8" });
  if (result.error) throw new TestFirstError(result.error.message);
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "git command failed").trim();
    throw new TestFirstError(detail);
  }
  return result.stdout ?? "";
}

function normalizeListedPath(file: string): string {
  const path = process.platform === "win32" ? file.replaceAll("\\", "/") : file;
  return path.replace(/^\.\//, "");
}

function hasMarker(base: string, marker: string): boolean {
  const index = base.indexOf(marker);
  return index >= 0 && index + marker.length < base.length;
}

function isTestFile(path: string): boolean {
  if (path === "test" || path.startsWith("test/")) return true;
  const base = path.slice(path.lastIndexOf("/") + 1);
  return hasMarker(base, ".test.") || hasMarker(base, ".spec.");
}

function changedFiles(root: string, sha: string): string[] {
  const output = git(root, [
    "diff-tree",
    "--no-commit-id",
    "--name-only",
    "--no-renames",
    "-z",
    "-r",
    "-m",
    "--root",
    sha,
  ]);
  return [...new Set(output.split("\0").filter((file) => file.length > 0))];
}

function fail(file: string, commit: string, message: string): TestFirstGuardReport {
  return { ok: false, retry: false, file, commit, message };
}

export function guardTestFirst(input: {
  readonly root: string;
  readonly base: string;
  readonly testFiles: readonly string[];
}): TestFirstGuardReport {
  const listed = new Set(input.testFiles.map(normalizeListedPath));
  const commits = git(input.root, ["rev-list", "--reverse", `${input.base}..HEAD`])
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const first = commits[0];
  if (first === undefined) {
    return fail("(none)", input.base, "The slice branch has no commits after its base.");
  }
  const firstFiles = changedFiles(input.root, first);
  if (firstFiles.length === 0) {
    return fail("(none)", first, "Commit 1 must change at least one listed test file.");
  }
  for (const file of firstFiles) {
    if (!listed.has(file)) {
      return fail(
        file,
        first,
        `Commit 1 changes ${file}, which is outside the listed test files.`,
      );
    }
  }
  for (let index = 1; index < commits.length; index += 1) {
    const sha = commits[index];
    if (sha === undefined) continue;
    for (const file of changedFiles(input.root, sha)) {
      if (!listed.has(file) && !isTestFile(file)) continue;
      return fail(file, sha, `Commit ${index + 1} changes test file ${file}.`);
    }
  }
  return { ok: true, retry: false };
}

function escapeReportField(value: string): string {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (character) => {
    switch (character) {
      case "\n":
        return "\\n";
      case "\r":
        return "\\r";
      case "\t":
        return "\\t";
      default:
        return `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`;
    }
  });
}

export function formatTestFirstReport(report: TestFirstGuardReport): string {
  if (report.ok) return "ok: true\nretry: false\n";
  return [
    "ok: false",
    "retry: false",
    `file: ${escapeReportField(report.file)}`,
    `commit: ${escapeReportField(report.commit)}`,
    `message: ${escapeReportField(report.message)}`,
    "",
  ].join("\n");
}

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return (result.stdout ?? "").trim();
}

function initRepo() {
  const root = mkdtempSync(join(tmpdir(), "tito-test-first-"));
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.email", "tito@example.com"]);
  git(root, ["config", "user.name", "Tito"]);
  writeFileSync(join(root, "README.md"), "base\n");
  git(root, ["add", "README.md"]);
  git(root, ["commit", "-m", "base"]);
  git(root, ["checkout", "-b", "feat/slice"]);
  return root;
}

function write(root, path, body) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, body);
}

function commit(root, paths, message) {
  git(root, ["add", ...paths]);
  git(root, ["commit", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
}

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
}

test("[unit] guard fails when commit 1 touches a file outside the test list", async () => {
  const root = initRepo();
  try {
    write(root, "test/guard.test.mjs", "test\n");
    write(root, "src/app.ts", "app\n");
    const first = commit(root, ["test/guard.test.mjs", "src/app.ts"], "commit 1");
    const { guardTestFirst } = await import("../dist/core/test-first.js");
    const report = guardTestFirst({
      root,
      base: "main",
      testFiles: ["test/guard.test.mjs"],
    });
    assert.equal(report.ok, false);
    assert.equal(report.retry, false);
    assert.equal(report.file, "src/app.ts");
    assert.equal(report.commit, first);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[unit] TF-04 guard fails when commit 1 changes a test file that is not listed", async () => {
  const root = initRepo();
  try {
    write(root, "test/guard.test.mjs", "listed\n");
    write(root, "test/other.test.mjs", "unlisted\n");
    const first = commit(
      root,
      ["test/guard.test.mjs", "test/other.test.mjs"],
      "commit 1",
    );
    const { guardTestFirst } = await import("../dist/core/test-first.js");
    const report = guardTestFirst({
      root,
      base: "main",
      testFiles: ["test/guard.test.mjs"],
    });
    assert.equal(report.ok, false);
    assert.equal(report.retry, false);
    assert.equal(report.file, "test/other.test.mjs");
    assert.equal(report.commit, first);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[unit] TF-02 guard fails when a later commit edits a test file", async () => {
  const { guardTestFirst } = await import("../dist/core/test-first.js");
  for (const file of ["test/guard.test.mjs", "src/widget.test.ts", "src/widget.spec.ts"]) {
    const root = initRepo();
    try {
      write(root, "test/guard.test.mjs", "one\n");
      const first = commit(root, ["test/guard.test.mjs"], "commit 1");
      write(root, file, "two\n");
      write(root, "src/ok.ts", "ok\n");
      const second = commit(root, [file, "src/ok.ts"], "commit 2");
      const report = guardTestFirst({
        root,
        base: "main",
        testFiles: ["test/guard.test.mjs"],
      });
      assert.equal(report.ok, false, file);
      assert.equal(report.retry, false, file);
      assert.equal(report.file, file, file);
      assert.equal(report.commit, second, file);
      assert.notEqual(report.commit, first, file);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("[integration] TF-02 a later commit cannot edit a declared custom test path", () => {
  const root = initRepo();
  try {
    const file = "checks/regression.mjs";
    write(root, file, "one\n");
    commit(root, [file], "commit 1");
    write(root, file, "two\n");
    const second = commit(root, [file], "commit 2");
    const run = runCli(["guard", "test-first", "--base", "main", "--root", root, "--test", file]);
    assert.equal(run.status, 1);
    assert.equal(run.stderr, "");
    assert.equal(run.stdout, [
      "ok: false",
      "retry: false",
      `file: ${file}`,
      `commit: ${second}`,
      `message: Commit 2 changes test file ${file}.`,
      "",
    ].join("\n"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[integration] TF-02 renaming a declared custom test path counts as a test edit", () => {
  const root = initRepo();
  try {
    const file = "checks/regression.mjs";
    git(root, ["config", "diff.renames", "true"]);
    write(root, file, "one\n");
    commit(root, [file], "commit 1");
    git(root, ["mv", file, "checks/renamed.mjs"]);
    git(root, ["commit", "-m", "commit 2"]);
    const second = git(root, ["rev-parse", "HEAD"]);
    const run = runCli(["guard", "test-first", "--base", "main", "--root", root, "--test", file]);
    assert.equal(run.status, 1);
    assert.equal(run.stderr, "");
    assert.equal(run.stdout, [
      "ok: false",
      "retry: false",
      `file: ${file}`,
      `commit: ${second}`,
      `message: Commit 2 changes test file ${file}.`,
      "",
    ].join("\n"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[integration] TF-04 the guard escapes control characters in CLI report fields", {
  skip: process.platform === "win32",
}, () => {
  const root = initRepo();
  try {
    const file = "checks/line\r\nbreak.mjs";
    write(root, file, "one\n");
    const first = commit(root, [file], "commit 1");
    const run = runCli([
      "guard", "test-first", "--base", "main", "--root", root, "--test", "test/approved.test.mjs",
    ]);
    assert.equal(run.status, 1);
    assert.equal(run.stderr, "");
    const escaped = "checks/line\\r\\nbreak.mjs";
    assert.equal(run.stdout, [
      "ok: false",
      "retry: false",
      `file: ${escaped}`,
      `commit: ${first}`,
      `message: Commit 1 changes ${escaped}, which is outside the listed test files.`,
      "",
    ].join("\n"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[integration] TF-03 the first commit must change an approved test path", () => {
  const root = initRepo();
  try {
    git(root, ["commit", "--allow-empty", "-m", "empty commit 1"]);
    const first = git(root, ["rev-parse", "HEAD"]);
    write(root, "src/ok.ts", "ok\n");
    commit(root, ["src/ok.ts"], "commit 2");
    const run = runCli([
      "guard", "test-first", "--base", "main", "--root", root, "--test", "test/guard.test.mjs",
    ]);
    assert.equal(run.status, 1);
    assert.equal(run.stderr, "");
    assert.equal(run.stdout, [
      "ok: false",
      "retry: false",
      "file: (none)",
      `commit: ${first}`,
      "message: Commit 1 must change at least one listed test file.",
      "",
    ].join("\n"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[unit] guard passes when later commits leave test files untouched", async () => {
  const root = initRepo();
  try {
    write(root, "test/guard.test.mjs", "one\n");
    write(root, "test/git-flow.test.mjs", "flow\n");
    commit(root, ["test/guard.test.mjs", "test/git-flow.test.mjs"], "commit 1");
    write(root, "src/core/test-first.ts", "export {}\n");
    commit(root, ["src/core/test-first.ts"], "commit 2");
    write(root, "README.md", "docs\n");
    commit(root, ["README.md"], "commit 3");
    const { guardTestFirst } = await import("../dist/core/test-first.js");
    const report = guardTestFirst({
      root,
      base: "main",
      testFiles: ["test/guard.test.mjs", "test/git-flow.test.mjs"],
    });
    assert.equal(report.ok, true);
    assert.equal(report.retry, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[integration] tito guard test-first names the offending file and commit", () => {
  const root = initRepo();
  try {
    write(root, "test/guard.test.mjs", "test\n");
    write(root, "src/app.ts", "app\n");
    const first = commit(root, ["test/guard.test.mjs", "src/app.ts"], "commit 1");
    const run = runCli([
      "guard",
      "test-first",
      "--base",
      "main",
      "--root",
      root,
      "--test",
      "test/guard.test.mjs",
    ]);
    assert.equal(run.status, 1);
    assert.equal(
      run.stdout,
      [
        "ok: false",
        "retry: false",
        "file: src/app.ts",
        `commit: ${first}`,
        "message: Commit 1 changes src/app.ts, which is outside the listed test files.",
        "",
      ].join("\n"),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[integration] TF-01 guards consecutive slices on one branch using each slice's baseline", () => {
  const root = initRepo();
  try {
    let base = git(root, ["rev-parse", "HEAD"]);
    for (const [testPath, source] of [
      ["test/first.test.mjs", "src/first.ts"],
      ["checks/kiểm thử.mjs", "src/second.ts"],
    ]) {
      write(root, testPath, "test\n");
      commit(root, [testPath], "test commit");
      write(root, source, "ok\n");
      const sliceEnd = commit(root, [source], "code commit");
      const run = runCli([
        "guard", "test-first", "--base", base, "--root", root, "--test", testPath,
      ]);
      assert.equal(run.status, 0, run.stdout);
      assert.equal(run.stderr, "");
      assert.equal(run.stdout, "ok: true\nretry: false\n");
      base = sliceEnd;
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[integration] help lists tito guard test-first", () => {
  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /tito guard test-first/);
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, `${args.join(" ")}\n${result.stderr}`);
  return result.stdout;
}

function runCli(repo, args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${join(dirname(repo), "bin")}${delimiter}${process.env.PATH}`,
      GH_REPO: "github.com/unrelated/other-repo",
    },
  });
}

function initRepo(dir) {
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), `#!/bin/sh
if [ "$1" = "--version" ]; then
  test -f ../gh-result
  exit $?
fi
test "$1" = "pr" && test "$2" = "list" || exit 1
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--repo" ]; then
    test "$2" = "github.com/tito/test" || exit 1
    pinned=yes
  fi
  shift
done
if [ -f ../gh-once ]; then
  mv ../gh-once ../gh-ran
  sh ../gh-ran >/dev/null || exit 1
fi
if [ "$pinned" != "yes" ] && [ -f ../gh-unrelated ]; then
  cat ../gh-unrelated
else
  cat ../gh-result
fi
`, { mode: 0o755 });
  const repo = join(dir, "repo");
  git(dir, ["init", "-b", "main", repo]);
  git(repo, ["config", "user.email", "tito@example.com"]);
  git(repo, ["config", "user.name", "Tito"]);
  writeFileSync(join(repo, "readme.txt"), "one\n");
  git(repo, ["add", "readme.txt"]);
  git(repo, ["commit", "-m", "one"]);
  return repo;
}

function addWorktree(repo, dir, branch, folder) {
  const wt = join(dir, folder);
  git(repo, ["branch", branch]);
  git(repo, ["worktree", "add", wt, branch]);
  return wt;
}

function addSquashMerge(dir) {
  const repo = initRepo(dir);
  const branch = "feat/squash";
  const wt = addWorktree(repo, dir, branch, "wt-squash");
  git(repo, ["remote", "add", "origin", "https://github.com/tito/test.git"]);
  writeFileSync(join(wt, "feature.txt"), "feature\n");
  git(wt, ["add", "feature.txt"]);
  git(wt, ["commit", "-m", "Add feature"]);
  git(repo, ["merge", "--squash", branch]);
  git(repo, ["commit", "-m", "Squash feature"]);
  const evidence = {
    number: 1,
    headRefName: branch,
    headRefOid: git(wt, ["rev-parse", "HEAD"]).trim(),
    baseRefName: "main",
    isCrossRepository: false,
    mergeCommit: { oid: git(repo, ["rev-parse", "HEAD"]).trim() },
  };
  return { repo, branch, wt, evidence };
}

function retainOnConfirm({ repo, branch, wt }) {
  const tip = git(repo, ["rev-parse", `refs/heads/${branch}`]);
  const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
  assert.equal(confirmed.status, 0, confirmed.stderr);
  assert.doesNotMatch(confirmed.stdout, /removed:|deleted-branch:/);
  assert.equal(existsSync(wt), true);
  assert.equal(git(repo, ["rev-parse", `refs/heads/${branch}`]), tip);
}

test("a merged clean worktree is reported removable and removed only on confirm", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const origin = join(dir, "origin.git");
    const repo = initRepo(dir);
    git(dir, ["init", "--bare", origin]);
    git(repo, ["remote", "add", "origin", origin]);
    git(repo, ["push", "-u", "origin", "main"]);
    const wt = addWorktree(repo, dir, "feat/clean", "wt-clean");
    writeFileSync(join(wt, "feature.txt"), "work\n");
    git(wt, ["add", "feature.txt"]);
    git(wt, ["commit", "-m", "Add feature"]);
    git(wt, ["push", "-u", "origin", "feat/clean"]);
    git(repo, ["merge", "--ff-only", "feat/clean"]);
    git(repo, ["push", "origin", "main"]);

    const report = runCli(repo, ["worktree", "tidy", "--root", repo]);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /branch: feat\/clean/);
    assert.match(report.stdout, /status: merged-clean/);
    assert.match(report.stdout, /removable: yes/);
    assert.equal(report.stdout.includes("removed:"), false);
    assert.equal(existsSync(wt), true);
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/feat/clean"]), /refs\/heads\/feat\/clean/);
    assert.match(
      git(origin, ["show-ref", "--verify", "refs/heads/feat/clean"]),
      /refs\/heads\/feat\/clean/,
    );

    const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.match(confirmed.stdout, /removed: /);
    assert.match(confirmed.stdout, /deleted-branch: feat\/clean/);
    assert.equal(existsSync(wt), false);
    assert.equal(existsSync(join(repo, ".git")), true);
    const local = spawnSync("git", ["show-ref", "--verify", "refs/heads/feat/clean"], {
      cwd: repo,
      encoding: "utf8",
    });
    assert.notEqual(local.status, 0);
    assert.match(
      git(origin, ["show-ref", "--verify", "refs/heads/feat/clean"]),
      /refs\/heads\/feat\/clean/,
    );
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/main"]), /refs\/heads\/main/);
    assert.match(git(origin, ["show-ref", "--verify", "refs/heads/main"]), /refs\/heads\/main/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a merged worktree with uncommitted files is kept and reported dirty", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const repo = initRepo(dir);
    const wt = addWorktree(repo, dir, "feat/dirty", "wt-dirty");
    writeFileSync(join(wt, "feature.txt"), "work\n");
    git(wt, ["add", "feature.txt"]);
    git(wt, ["commit", "-m", "Add feature"]);
    git(repo, ["merge", "--ff-only", "feat/dirty"]);
    writeFileSync(join(wt, "scratch.txt"), "dirty\n");

    const result = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /branch: feat\/dirty/);
    assert.match(result.stdout, /status: dirty/);
    assert.equal(result.stdout.includes("removed:"), false);
    assert.equal(existsSync(join(wt, "scratch.txt")), true);
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/feat/dirty"]), /refs\/heads\/feat\/dirty/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a worktree with commits not in main is kept", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const repo = initRepo(dir);
    const wt = addWorktree(repo, dir, "feat/open", "wt-open");
    writeFileSync(join(wt, "open.txt"), "open\n");
    git(wt, ["add", "open.txt"]);
    git(wt, ["commit", "-m", "Open work"]);

    const result = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /branch: feat\/open/);
    assert.match(result.stdout, /status: unmerged/);
    assert.equal(result.stdout.includes("removed:"), false);
    assert.equal(existsSync(wt), true);
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/feat/open"]), /refs\/heads\/feat\/open/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WT-01 keeps a reused branch when the historical pull request has a different tip", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const fixture = addSquashMerge(dir);
    const { repo, wt, evidence } = fixture;
    git(wt, ["reset", "--hard", "refs/heads/main"]);
    git(wt, ["commit", "--allow-empty", "-m", "New local work"]);
    writeFileSync(join(dir, "gh-result"), JSON.stringify([evidence]));

    retainOnConfirm(fixture);
    assert.match(git(repo, ["log", "-1", "--format=%s", "refs/heads/feat/squash"]), /New local work/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WT-02 removes a squash merge with the exact tip, repository, and local base evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const { repo, branch, wt, evidence } = addSquashMerge(dir);
    git(repo, ["config", `branch.${branch}.pushRemote`, "old-fork"]);
    git(repo, ["config", `branch.${branch}.other.pushRemote`, "keep"]);
    writeFileSync(join(dir, "gh-result"), JSON.stringify([evidence]));
    writeFileSync(join(dir, "gh-unrelated"), "[]");

    const report = runCli(repo, ["worktree", "tidy", "--root", repo]);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /status: merged-clean/);
    assert.doesNotMatch(report.stdout, /removed:/);
    assert.equal(existsSync(wt), true);

    const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.match(confirmed.stdout, /deleted-branch: feat\/squash/);
    assert.equal(existsSync(wt), false);
    assert.equal(git(repo, ["branch", "--list", branch]), "");
    const config = git(repo, ["config", "--local", "--get-regexp", "^branch\\."]);
    assert.doesNotMatch(config, /^branch\.feat\/squash\.pushremote /m);
    assert.match(config, /^branch\.feat\/squash\.other\.pushremote keep$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const [label, fields] of [
  ["wrong base branch", { baseRefName: "develop" }],
  ["fork", { isCrossRepository: true }],
  ["wrong head branch", { headRefName: "feat/other" }],
]) {
  test(`WT-03 keeps a squash candidate with pull request evidence from the ${label}`, () => {
    const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
    try {
      const fixture = addSquashMerge(dir);
      writeFileSync(join(dir, "gh-result"), JSON.stringify([{ ...fixture.evidence, ...fields }]));

      retainOnConfirm(fixture);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("WT-03 ignores matching pull request evidence from the repository override", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const fixture = addSquashMerge(dir);
    writeFileSync(join(dir, "gh-result"), "[]");
    writeFileSync(join(dir, "gh-unrelated"), JSON.stringify([fixture.evidence]));

    retainOnConfirm(fixture);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WT-03 retains a worktree when the remote has a non-default HTTPS port", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const fixture = addSquashMerge(dir);
    git(fixture.repo, ["remote", "set-url", "origin", "https://github.com:8443/tito/test.git"]);
    writeFileSync(join(dir, "gh-result"), JSON.stringify([fixture.evidence]));

    retainOnConfirm(fixture);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WT-04 rechecks eligibility when the worktree advances during the lookup", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const { repo, branch, wt, evidence } = addSquashMerge(dir);
    writeFileSync(join(dir, "gh-result"), JSON.stringify([evidence]));
    writeFileSync(join(dir, "gh-once"), 'git -C ../wt-squash commit --allow-empty -m "New local work"\n');

    const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.doesNotMatch(confirmed.stdout, /removed:|deleted-branch:/);
    assert.equal(existsSync(wt), true);
    assert.match(git(repo, ["log", "-1", "--format=%s", `refs/heads/${branch}`]), /New local work/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WT-04 keeps a worktree that switches branches at the same commit during the lookup", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const { repo, branch, wt, evidence } = addSquashMerge(dir);
    writeFileSync(join(dir, "gh-result"), JSON.stringify([evidence]));
    writeFileSync(join(dir, "gh-once"), "git -C ../wt-squash switch -c feat/replacement\n");

    const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.doesNotMatch(confirmed.stdout, /removed:|deleted-branch:/);
    assert.equal(git(wt, ["branch", "--show-current"]).trim(), "feat/replacement");
    assert.equal(git(repo, ["rev-parse", `refs/heads/${branch}`]).trim(), evidence.headRefOid);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WT-04 checks the branch and HEAD after the final eligibility check", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const { repo, branch, wt, evidence } = addSquashMerge(dir);
    writeFileSync(join(dir, "gh-result"), JSON.stringify([evidence]));
    writeFileSync(join(dir, "bin", "git"), `#!/bin/sh
PATH=\${PATH#*:}
export PATH
if [ "$1" = "status" ] && [ "\${PWD##*/}" = "wt-squash" ]; then
  if [ -f ../status-checked ]; then
    git "$@" || exit 1
    git switch --detach >/dev/null 2>&1
    exit $?
  fi
  touch ../status-checked
fi
exec git "$@"
`, { mode: 0o755 });

    const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.doesNotMatch(confirmed.stdout, /removed:|deleted-branch:/);
    assert.equal(git(wt, ["branch", "--show-current"]).trim(), "");
    assert.equal(git(repo, ["rev-parse", `refs/heads/${branch}`]).trim(), evidence.headRefOid);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const [label, output] of [
  ["unavailable GitHub CLI", () => undefined],
  ["empty results", () => "[]"],
  ["malformed results", () => "{"],
  ["missing commit identity", (evidence) => JSON.stringify([{ ...evidence, mergeCommit: null }])],
  ["an unreachable merge commit", (evidence) =>
    JSON.stringify([{ ...evidence, mergeCommit: { oid: evidence.headRefOid } }])],
]) {
  test(`WT-05 keeps a patch-equivalent branch with ${label}`, () => {
    const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
    try {
      const fixture = addSquashMerge(dir);
      const response = output(fixture.evidence);
      if (response !== undefined) writeFileSync(join(dir, "gh-result"), response);

      retainOnConfirm(fixture);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("a worktree whose folder was deleted is pruned on confirm", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const repo = initRepo(dir);
    const wt = addWorktree(repo, dir, "feat/gone", "wt-gone");
    rmSync(wt, { recursive: true, force: true });

    const result = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /branch: feat\/gone/);
    assert.match(result.stdout, /status: missing/);
    assert.match(result.stdout, /pruned: yes/);
    assert.equal(git(repo, ["worktree", "list", "--porcelain"]).includes(wt), false);
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/main"]), /refs\/heads\/main/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a worktree behind main reports the behind count and is not rebased", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const repo = initRepo(dir);
    const wt = addWorktree(repo, dir, "feat/behind", "wt-behind");
    const headBefore = git(wt, ["rev-parse", "HEAD"]).trim();
    writeFileSync(join(repo, "two.txt"), "two\n");
    git(repo, ["add", "two.txt"]);
    git(repo, ["commit", "-m", "two"]);
    writeFileSync(join(repo, "three.txt"), "three\n");
    git(repo, ["add", "three.txt"]);
    git(repo, ["commit", "-m", "three"]);

    const result = runCli(repo, ["worktree", "tidy", "--root", repo]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /branch: feat\/behind/);
    assert.match(result.stdout, /behind: 2/);
    assert.equal(result.stdout.includes("rebase"), false);
    assert.equal(git(wt, ["rev-parse", "HEAD"]).trim(), headBefore);
    assert.equal(existsSync(wt), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a merged clean worktree three commits behind main stays removable", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const origin = join(dir, "origin.git");
    const repo = initRepo(dir);
    git(dir, ["init", "--bare", origin]);
    git(repo, ["remote", "add", "origin", origin]);
    git(repo, ["push", "-u", "origin", "main"]);
    const wt = addWorktree(repo, dir, "feat/behind-merged", "wt-behind-merged");
    writeFileSync(join(wt, "feature.txt"), "work\n");
    git(wt, ["add", "feature.txt"]);
    git(wt, ["commit", "-m", "Add feature"]);
    git(wt, ["push", "-u", "origin", "feat/behind-merged"]);
    git(repo, ["merge", "--ff-only", "feat/behind-merged"]);
    for (const name of ["two.txt", "three.txt", "four.txt"]) {
      writeFileSync(join(repo, name), `${name}\n`);
      git(repo, ["add", name]);
      git(repo, ["commit", "-m", name]);
    }

    const report = runCli(repo, ["worktree", "tidy", "--root", repo]);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /branch: feat\/behind-merged/);
    assert.match(report.stdout, /status: merged-clean/);
    assert.match(report.stdout, /behind: 3/);
    assert.match(report.stdout, /removable: yes/);
    assert.equal(report.stdout.includes("removed:"), false);
    assert.equal(existsSync(wt), true);
    assert.match(
      git(repo, ["show-ref", "--verify", "refs/heads/feat/behind-merged"]),
      /refs\/heads\/feat\/behind-merged/,
    );

    const confirmed = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.match(confirmed.stdout, /status: merged-clean/);
    assert.match(confirmed.stdout, /behind: 3/);
    assert.match(confirmed.stdout, /removed: /);
    assert.match(confirmed.stdout, /deleted-branch: feat\/behind-merged/);
    assert.equal(existsSync(wt), false);
    assert.equal(existsSync(join(repo, ".git")), true);
    const local = spawnSync("git", ["show-ref", "--verify", "refs/heads/feat/behind-merged"], {
      cwd: repo,
      encoding: "utf8",
    });
    assert.notEqual(local.status, 0);
    assert.match(
      git(origin, ["show-ref", "--verify", "refs/heads/feat/behind-merged"]),
      /refs\/heads\/feat\/behind-merged/,
    );
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/main"]), /refs\/heads\/main/);
    assert.match(git(origin, ["show-ref", "--verify", "refs/heads/main"]), /refs\/heads\/main/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a worktree whose branch tip equals the base is fresh and kept", () => {
  const dir = mkdtempSync(join(tmpdir(), "tito-worktree-"));
  try {
    const repo = initRepo(dir);
    const wt = addWorktree(repo, dir, "feat/fresh", "wt-fresh");

    const result = runCli(repo, ["worktree", "tidy", "--confirm", "--root", repo]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /branch: feat\/fresh/);
    assert.match(result.stdout, /status: fresh/);
    assert.match(result.stdout, /removable: no/);
    assert.equal(result.stdout.includes("removed:"), false);
    assert.equal(existsSync(wt), true);
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/feat/fresh"]), /refs\/heads\/feat\/fresh/);
    assert.match(git(repo, ["show-ref", "--verify", "refs/heads/main"]), /refs\/heads\/main/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

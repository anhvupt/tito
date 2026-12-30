import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { decideShell } from "../dist/core/hooks.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const usage = "tito test full -- <command> [args...]";
const prefix = ["test", "full", "--"];

function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), "tito-suite-cli-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd });
  return cwd;
}

function run(cwd, args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8", timeout: 15000 });
}

test("T08 global and subcommand help explain the full suite boundary", (t) => {
  const cwd = repository(t);
  for (const args of [["--help"], ["test", "-h"], ["test", "full", "--help"]]) {
    const result = run(cwd, args);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(usage));
    assert.equal(result.stderr, "");
  }
});

test("T08 only arguments before the separator belong to Tito", (t) => {
  const cwd = repository(t);
  const args = ["--help", "-h", "--version", "--", "", "two words", "$HOME", "&&"];
  const child = "console.log(JSON.stringify(process.argv.slice(1))); console.error('detail'); process.exitCode = 32";
  const result = run(cwd, [...prefix, process.execPath, "-e", child, "--", ...args]);
  assert.equal(result.status, 32, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), args);
  assert.match(result.stderr, /detail/);
  assert.ok(result.stderr.includes("Full test suite failed."));
});

test("T08 missing command, missing separator and unknown wrapper arguments show usage", (t) => {
  const cwd = repository(t);
  for (const args of [prefix, [...prefix, ""], ["test", "full", "npm", "test"],
    ["test", "other", "--", "npm"], ["test", "full", "--extra", "--", "npm"]]) {
    const result = run(cwd, args);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(usage));
    assert.doesNotMatch(result.stderr, /Running full test suite/);
  }
});

test("T08 command startup failure reports a concise error", (t) => {
  const result = run(repository(t), [...prefix, "tito-no-such-command-452ab"]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /tito-no-such-command-452ab/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test("T08 wrapping npm test reuses the same ticket and runs the project script once", (t) => {
  const cwd = repository(t);
  const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(scripts.test, "npm run build && node dist/cli.js test full -- node --test test/");
  const fixture = { scripts: { test: scripts.test, build: "node -e \"process.exit(0)\"" } };
  writeFileSync(join(cwd, "package.json"), JSON.stringify(fixture));
  symlinkSync(dirname(cli), join(cwd, "dist"), "junction");
  mkdirSync(join(cwd, "test"));
  writeFileSync(join(cwd, "test", "tiny.test.cjs"), `
    require("node:fs").appendFileSync("ran", "once\\n");
  `);
  const result = run(cwd, [...prefix, "npm", "test"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(cwd, "ran"), "utf8"), "once\n");
  assert.equal(result.stderr.split("Running full test suite...").length, 2);
  assert.ok(result.stderr.includes("Full test suite passed."));
});

test("T08 a nested request for another worktree fails without waiting on itself", (t) => {
  const cwd = repository(t);
  const git = (...args) => execFileSync("git", args, { cwd });
  git("-c", "user.name=Tito", "-c", "user.email=tito@example.com", "-c", "commit.gpgsign=false",
    "commit", "--allow-empty", "-q", "-m", "base");
  git("worktree", "add", "-q", "-b", "other", "other");
  const script = `process.chdir("other");
    process.exitCode = require("node:child_process").spawnSync(process.execPath,
      process.argv.slice(1), { stdio: "inherit" }).status;`;
  const nested = run(cwd, [...prefix, process.execPath, "-e", script, cli, ...prefix, process.execPath, "-v"]);
  assert.equal(nested.status, 1, nested.stderr);
  assert.match(nested.stderr, /Cannot run a nested full test suite in another worktree/);
  assert.doesNotMatch(nested.stderr, /\n\s+at /);
});

test("T08 wrapped commands keep shell hook decisions, including nested wrappers", () => {
  for (const wrapper of ["tito", "npx tito", "node dist/cli.js", "node ./dist/cli.js",
    "tito test full -- npx tito test full -- node dist/cli.js"]) {
    for (const command of ["git push origin main", "gh pr review 12 --approve", "gh pr merge 12",
      "npm publish", "npm test", 'echo "git push origin main"']) {
      assert.deepEqual(decideShell(`${wrapper} test full -- ${command}`, "feat/test"),
        decideShell(command, "feat/test"), `${wrapper} forwarded ${command}`);
    }
  }
});

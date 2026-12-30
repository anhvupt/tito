import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const moduleUrl = new URL("../dist/core/full-suite.js", import.meta.url);
const wrapper = `
  import { runFullSuite } from "${moduleUrl.href}";
  process.exitCode = await runFullSuite(process.argv.slice(1));
`;
const waiting = "Waiting for another full test suite to finish...";
const fixture = `
  const fs = require("node:fs");
  const [marker, code, ...args] = process.argv.slice(1);
  fs.writeFileSync(marker + ".tmp", JSON.stringify({ pid: process.pid, cwd: process.cwd(), args }));
  fs.renameSync(marker + ".tmp", marker);
  const interval = setInterval(() => {
    if (fs.existsSync(marker + ".release")) {
      clearInterval(interval);
      process.exit(Number(code));
    }
  }, 10);
  setTimeout(() => process.exit(99), 20000).unref();
`;

function repository(parent, name) {
  const repo = join(parent, name);
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  return repo;
}

function setup(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tito-suite-")));
  const runs = [];
  t.after(async () => {
    for (const run of runs) run.release();
    for (const run of runs) {
      if (run.child.exitCode === null && run.child.signalCode === null) run.child.kill("SIGTERM");
    }
    await until(() => runs.every((run) => run.closed), () => "fixture cleanup timed out");
    rmSync(dir, { recursive: true, force: true });
  });
  const repo = repository(dir, "main repo");
  function linked() {
    const other = join(dir, "linked");
    const git = (...args) => execFileSync("git", args, { cwd: repo });
    git("-c", "user.name=Tito", "-c", "user.email=tito@example.com", "-c", "commit.gpgsign=false",
      "commit", "-q", "--allow-empty", "-m", "base");
    git("worktree", "add", "-q", "-b", "feature", other);
    return other;
  }
  function start(cwd, { code = 0, args = [], focused = false } = {}) {
    const marker = join(dir, `run-${runs.length}`);
    const command = ["-e", fixture, marker, String(code), ...args];
    const argv = focused ? command : ["--input-type=module", "-e", wrapper, "--", process.execPath, ...command];
    const child = spawn(process.execPath, argv, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    const run = {
      child,
      output: "",
      closed: false,
      started: () => existsSync(marker),
      release: () => writeFileSync(marker + ".release", ""),
      entered: async () => {
        await check(run.started);
        return JSON.parse(readFileSync(marker, "utf8"));
      },
      queued: async () => {
        await check(() => run.output.includes(waiting));
        assert.equal(run.started(), false);
      },
      finish: async (expected = 0) => {
        run.release();
        await check(() => run.closed);
        assert.equal(child.exitCode, expected, run.output);
      },
    };
    function check(condition) {
      return until(() => {
        if (condition()) return true;
        assert.equal(run.closed, false, run.output);
        return false;
      }, () => `Timed out for ${marker}: ${run.output}`);
    }
    child.stdout.on("data", (chunk) => { run.output += chunk; });
    child.stderr.on("data", (chunk) => { run.output += chunk; });
    child.on("close", () => { run.closed = true; });
    runs.push(run);
    return run;
  }
  return { dir, repo, linked, start };
}

async function until(condition, message) {
  const deadline = Date.now() + 10000;
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(message());
    await delay(10);
  }
}

test("T01 linked worktrees serialize full suites", async (t) => {
  const { repo, linked, start } = setup(t);
  const first = start(repo);
  await first.entered();
  const next = start(linked());
  await next.queued();
  await first.finish();
  await next.entered();
  await next.finish();
  assert.ok(next.output.includes("Running full test suite..."));
  assert.ok(next.output.includes("Full test suite passed."));
});

test("T02 a focused command can finish while a full suite holds the lock", async (t) => {
  const { repo, start } = setup(t);
  const full = start(repo);
  await full.entered();
  const focused = start(repo, { focused: true });
  await focused.entered();
  await focused.finish();
  assert.equal(full.closed, false);
  await full.finish();
});

test("T03 unrelated repositories run full suites concurrently", async (t) => {
  const { dir, repo, start } = setup(t);
  const first = start(repo);
  await first.entered();
  const other = start(repository(dir, "other"));
  await other.entered();
  await other.finish();
  assert.equal(first.closed, false);
  await first.finish();
});

test("T04 failure preserves status and releases the next suite", async (t) => {
  const { repo, start } = setup(t);
  const first = start(repo, { code: 37 });
  await first.entered();
  const next = start(repo);
  await next.queued();
  await first.finish(37);
  assert.ok(first.output.includes("Full test suite failed."));
  await next.entered();
  await next.finish();
});

test("T05 orphaned commands stay protected and abandoned locks recover once they exit", async (t) => {
  const { repo, start } = setup(t);
  const first = start(repo);
  await first.entered();
  first.child.kill("SIGKILL");
  await until(() => first.child.signalCode === "SIGKILL", () => "wrapper did not exit");
  const next = start(repo);
  await next.queued();
  first.release();
  await next.entered();
  assert.ok(next.output.includes("Recovered an abandoned test lock."));
  await next.finish();
});

test("T06 multiple live waiters cannot preempt a live owner or one another", async (t) => {
  const { repo, start } = setup(t);
  const owner = start(repo);
  await owner.entered();
  const contenders = [start(repo), start(repo)];
  await Promise.all(contenders.map((run) => run.queued()));
  await owner.finish();
  await until(() => contenders.some((run) => run.started()), () => "neither contender entered");
  const winner = contenders.find((run) => run.started());
  const other = contenders.find((run) => run !== winner);
  assert.equal(other.started(), false);
  await winner.finish();
  await other.entered();
  await other.finish();
});

test("T07 each branch runs its own command in its own cwd with literal arguments", async (t) => {
  const { repo, linked, start } = setup(t);
  const worktree = linked();
  const first = start(repo, { args: ["main"] });
  assert.deepEqual((await first.entered()).args, ["main"]);
  const args = ["feature branch", "--report", "$HOME", "&&", ""];
  const next = start(worktree, { args });
  await next.queued();
  await first.finish();
  const result = await next.entered();
  assert.equal(result.cwd, worktree);
  assert.deepEqual(result.args, args);
  await next.finish();
});

test("T11 interrupting a waiter leaves the owner protected", async (t) => {
  const { repo, start } = setup(t);
  const owner = start(repo);
  await owner.entered();
  const waiter = start(repo);
  await waiter.queued();
  waiter.child.kill("SIGINT");
  await until(() => waiter.closed, () => "waiter did not exit");
  assert.notEqual(waiter.child.exitCode, 0);
  assert.equal(waiter.started(), false);
  const next = start(repo);
  await next.queued();
  await owner.finish();
  await next.entered();
  await next.finish();
});

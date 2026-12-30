import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { decideShell } from "../dist/core/hooks.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

test("T05 a surviving process group can still run its nested suite", {
  skip: process.platform === "win32",
}, (t) => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "tito-suite-group-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd });
  const worktree = join(cwd, ".git");
  const ticket = join(worktree, "tito-full-suite", `${process.pid}-${randomUUID()}`, "1");
  mkdirSync(ticket, { recursive: true });

  // The detached leader registers, starts one member, and exits normally.
  // Only after the leader is gone does that member invoke the nested CLI.
  const member = `
    const leader = Number(process.argv[1]);
    const deadline = Date.now() + 3000;
    function check() {
      try {
        process.kill(leader, 0);
        if (Date.now() >= deadline) throw new Error("Leader still alive");
        return setTimeout(check, 10);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
      process.kill(-leader, 0);
      const nested = require("node:child_process").spawnSync(process.execPath, [
        process.argv[2], "test", "full", "--", process.execPath, "-e", "console.log('nested')",
      ], { stdio: "inherit", timeout: 4000, killSignal: "SIGKILL" });
      if (nested.status !== 0) throw nested.error ?? new Error("Nested command failed");
    }
    check();
  `;
  const leader = `
    require("node:fs").mkdirSync(process.env.TITO_FULL_SUITE_TICKET + "/" + process.pid);
    require("node:child_process").spawn(process.execPath, [
      "-e", process.argv[1], String(process.pid), process.argv[2],
    ], { stdio: "inherit" }).unref();
  `;
  const result = spawnSync(process.execPath, ["-e", leader, member, cli], {
    cwd, detached: true, encoding: "utf8", timeout: 10000,
    env: { ...process.env, TITO_FULL_SUITE_WORKTREE: worktree, TITO_FULL_SUITE_TICKET: ticket },
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout.trim(), "nested");
});

test("T08 npx package names, versions and yes flags retain shell hook decisions", () => {
  for (const prefix of ["npx @anhvupt/tito", "npx -y @anhvupt/tito@0.5.1",
    "npx --yes @anhvupt/tito@latest", "npx --yes tito", "npx -y tito@latest",
    "tito test full -- npx -y @anhvupt/tito"]) {
    for (const command of ["gh pr review 1 --approve", "git push origin main", "npm publish", "npm test"]) {
      const wrapped = `${prefix} test full -- ${command}`;
      assert.deepEqual(decideShell(wrapped, "feat/review"), decideShell(command, "feat/review"), wrapped);
    }
  }
});

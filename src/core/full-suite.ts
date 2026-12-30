import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, realpathSync, rmdirSync } from "node:fs";
import { constants } from "node:os";
import { basename, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const groups = process.platform !== "win32";
const supervisor = fileURLToPath(new URL("./full-suite-command.js", import.meta.url));
const contender = /^[1-9]\d*-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const local = new Set<string>();

function directories(path: string): string[] {
  if (!lstatSync(path).isDirectory()) throw new Error(`Invalid full suite directory: ${path}`);
  return readdirSync(path);
}

function numbers(path: string): string[] {
  const names = directories(path);
  for (const name of names) {
    if (!/^[1-9]\d*$/.test(name) || !Number.isSafeInteger(Number(name)) ||
        !lstatSync(join(path, name)).isDirectory()) {
      throw new Error(`Invalid full suite lock entry: ${join(path, name)}`);
    }
  }
  return names;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // A permissions error is not evidence that an owner has exited.
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

// On POSIX a nested command can outlive its process group leader.
function suiteAlive(registration: string): boolean {
  const pid = Number(registration);
  return alive(groups ? -pid : pid);
}

// A supervisor must register inside the numbered directory before starting a
// command. If recovery wins that race, mkdir fails and no command can start.
function release(path: string): boolean {
  try {
    if (!lstatSync(dirname(path)).isDirectory()) throw new Error("Invalid full suite lock root.");
    for (const number of numbers(path)) {
      const ticket = join(path, number);
      for (const child of numbers(ticket)) {
        if (suiteAlive(child)) return false;
        rmdirSync(join(ticket, child));
      }
      rmdirSync(ticket);
    }
    rmdirSync(path);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTEMPTY") return false;
    throw error;
  }
}

function tickets(root: string): { name: string; number: number }[] {
  const entries = [];
  for (const name of directories(root)) {
    if (!contender.test(name)) continue;
    const path = join(root, name);
    const pid = Number(name.split("-")[0]);
    const active = pid === process.pid ? local.has(path) : alive(pid);
    if (!active && release(path)) {
      console.error("Recovered an abandoned test lock.");
      continue;
    }
    try {
      const [number] = numbers(path);
      entries.push({ name, number: Number(number ?? 0) });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return entries;
}

function inheritedTicket(root: string, worktree: string): boolean {
  const ticket = process.env.TITO_FULL_SUITE_TICKET;
  if (!ticket) return false;
  const path = dirname(ticket);
  if (dirname(path) !== root || !contender.test(basename(path))) return false;
  try {
    if (!numbers(path).includes(basename(ticket)) ||
        !numbers(ticket).some(suiteAlive)) return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  if (process.env.TITO_FULL_SUITE_WORKTREE !== worktree) {
    throw new Error("Cannot run a nested full test suite in another worktree.");
  }
  return true;
}

function signalCode(signal: NodeJS.Signals): number {
  return 128 + constants.signals[signal];
}

export async function execute(command: readonly string[], ticket?: string): Promise<number> {
  const [file, ...args] = command;
  if (!file) throw new Error("Expected a full test suite command.");
  const detached = groups && ticket !== undefined;
  const child = spawn(file, args, {
    stdio: "inherit",
    detached,
    env: ticket ? { ...process.env, TITO_FULL_SUITE_TICKET: ticket } : process.env,
  });
  if (!groups && !ticket && child.pid && process.env.TITO_FULL_SUITE_TICKET) {
    mkdirSync(join(process.env.TITO_FULL_SUITE_TICKET, String(child.pid)));
  }
  const forward = (signal: NodeJS.Signals) => {
    if (detached && child.pid) {
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    } else if (!groups) {
      // POSIX group members already received the wrapper's signal.
      child.kill(signal);
    }
  };
  for (const signal of signals) process.on(signal, forward);
  try {
    return await new Promise<number>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => resolve(code ?? (signal ? signalCode(signal) : 1)));
    });
  } finally {
    for (const signal of signals) process.off(signal, forward);
  }
}

export async function runFullSuite(command: readonly string[]): Promise<number> {
  const [common, gitDir] = execFileSync("git", [
    "rev-parse", "--path-format=absolute", "--git-common-dir", "--absolute-git-dir",
  ], { encoding: "utf8" }).trimEnd().split("\n");
  if (!common || !gitDir) throw new Error("Cannot locate the Git repository.");
  const root = join(realpathSync(common), "tito-full-suite");
  const worktree = realpathSync(gitDir);
  mkdirSync(root, { recursive: true });
  if (!lstatSync(root).isDirectory()) throw new Error("Invalid full suite lock root.");
  if (inheritedTicket(root, worktree)) return execute(command);

  // Lamport's bakery algorithm. An empty directory announces a contender
  // choosing its number. Ties use the unique name, which is never reused.
  const name = `${process.pid}-${randomUUID()}`;
  const path = join(root, name);
  mkdirSync(path);
  local.add(path);
  const stop = new AbortController();
  const interrupt = (signal: NodeJS.Signals) => stop.abort(signal);
  for (const signal of signals) process.on(signal, interrupt);
  try {
    const number = 1 + Math.max(0, ...tickets(root).map((other) => other.number));
    const ticket = join(path, String(number));
    mkdirSync(ticket);
    let waiting = false;
    while (tickets(root).some((other) =>
      other.number < number || (other.number === number && other.name < name)
    )) {
      if (!waiting) console.error("Waiting for another full test suite to finish...");
      waiting = true;
      try {
        await delay(100, undefined, { signal: stop.signal });
      } catch (error) {
        if (stop.signal.aborted) return signalCode(stop.signal.reason);
        throw error;
      }
    }
    for (const signal of signals) process.off(signal, interrupt);
    console.error("Running full test suite...");
    const code = await execute([process.execPath, supervisor, worktree, ...command], ticket);
    console.error(code === 0 ? "Full test suite passed." : "Full test suite failed.");
    return code;
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
    local.delete(path);
    release(path);
  }
}

#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  InspectionError,
  formatInspection,
  inspectRepository,
} from "./core/inspect.js";
import { PlanError, formatAdoptionPlan, planAdoption } from "./core/plan.js";
import { ConfigValidationError, parseConfig } from "./core/config.js";
import {
  INIT_SETTING_KEYS,
  InitError,
  applyInitialization,
  formatInitialization,
  planInitialization,
  promptForProfile,
  promptForSettings,
  type TitoSettings,
} from "./core/init.js";
import {
  UpgradeConflictError,
  applyUpgrade,
  assertUpgradeCanApply,
  formatUpgrade,
  missingSettings,
  planUpgrade,
  projectModels,
  titoOwnedFiles,
} from "./core/upgrade.js";
import {
  AdminError,
  addRepo,
  formatContexts,
  formatRepos,
  listRepos,
  refreshRepos,
  removeRepo,
  resolveAdminRoot,
} from "./core/admin.js";
import {
  RetroError,
  buildRetro,
  formatRetro,
  retroJson,
  saveRetro,
} from "./core/retro.js";
import { formatInitError } from "./core/terminal.js";
import { runFullSuite } from "./core/full-suite.js";
import {
  TestFirstError,
  formatTestFirstReport,
  guardTestFirst,
} from "./core/test-first.js";
import { WorktreeError, formatTidyReport, tidyWorktrees } from "./core/worktree.js";
import { decideMcp, decideShell } from "./core/hooks.js";
import type { MergeContext } from "./core/git-flow.js";

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

const help = `Tito — quiet orchestration for solo builders

Usage:
  tito [options]
  tito inspect [--root <path>]
  tito apply --dry-run --profile <id> [--root <path>]
  tito init [--profile <id>] [--root <path>] [--confirm]
  tito upgrade [--root <path>] [--confirm]
  tito admin add [--root <path>] [--admin-root <path>]
  tito admin list [--admin-root <path>]
  tito admin remove --root <path> [--admin-root <path>]
  tito admin refresh [--admin-root <path>]
  tito admin retro [--week <YYYY-Www>] [--timezone <IANA>] [--json] [--admin-root <path>]
  tito test full -- <command> [args...]
  tito guard test-first --base <ref> --test <file> [--root <path>]
  tito hook before-shell
  tito hook before-mcp
  tito worktree tidy [--confirm] [--root <path>]

Options:
  -h, --help     Show help
  -v, --version  Show version

Commands:
  inspect        Report tito.yaml and AGENTS.md. Reads only.
  apply          Dry-run an adoption plan. Writes are not available.
  init           Install Tito files and specialist agents. Confirm before writing.
  upgrade        Install the latest Tito and replace Tito-owned files only.
  admin          Opt-in local repo index: add, list, remove, refresh, retro.
  test           Run one full test suite at a time across Git worktrees.
  guard          Check that commit 1 changes only the listed test files.
  hook           Machine-only shell and MCP guards. Fail-open. No chat entry.
  worktree       Report stale worktrees. Confirm before removing merged clean ones.
`;

function fail(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function failInit(message: string): void {
  process.stderr.write(
    formatInitError(message, {
      tty: process.stderr.isTTY === true,
      noColor: process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== "",
    }),
  );
  process.exitCode = 1;
}

function runInspect(args: string[]): void {
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(help);
    return;
  }

  let root = process.cwd();
  try {
    const { values } = parseArgs({
      args,
      options: { root: { type: "string" } },
      strict: true,
      allowPositionals: false,
    });
    if (values.root !== undefined) root = values.root;
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid inspect arguments.");
    return;
  }

  try {
    process.stdout.write(formatInspection(inspectRepository(root)));
  } catch (error) {
    if (error instanceof InspectionError) {
      fail(`${error.code}: ${error.message}`);
      return;
    }
    throw error;
  }
}

function runApply(args: string[]): void {
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(help);
    return;
  }

  let root = process.cwd();
  let profile: string | undefined;
  let dryRun = false;
  try {
    const { values } = parseArgs({
      args,
      options: {
        "dry-run": { type: "boolean" },
        profile: { type: "string" },
        root: { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    });
    dryRun = values["dry-run"] === true;
    if (values.profile !== undefined) profile = values.profile;
    if (values.root !== undefined) root = values.root;
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid apply arguments.");
    return;
  }

  if (!dryRun) {
    fail("apply writes are not available. Re-run with --dry-run.");
    return;
  }
  if (profile === undefined) {
    fail("Missing required option --profile.");
    return;
  }

  try {
    const plan = planAdoption(inspectRepository(root), profile);
    process.stdout.write(formatAdoptionPlan(plan));
  } catch (error) {
    if (error instanceof InspectionError || error instanceof PlanError) {
      fail(`${error.code}: ${error.message}`);
      return;
    }
    throw error;
  }
}

async function runInit(args: string[]): Promise<void> {
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(help);
    return;
  }

  let root = process.cwd();
  let profile: string | undefined;
  let confirm = false;
  try {
    const { values } = parseArgs({
      args,
      options: {
        confirm: { type: "boolean" },
        profile: { type: "string" },
        root: { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    });
    confirm = values.confirm === true;
    if (values.profile !== undefined) profile = values.profile;
    if (values.root !== undefined) root = values.root;
  } catch (error) {
    failInit(error instanceof Error ? error.message : "Invalid init arguments.");
    return;
  }
  if (profile === undefined) {
    if (!input.isTTY) {
      failInit("Missing required option --profile.");
      return;
    }
    const prompts = createInterface({ input, output });
    try {
      profile = await promptForProfile((prompt) => prompts.question(prompt));
    } finally {
      prompts.close();
    }
  }

  try {
    const report = inspectRepository(root);
    const creatingYaml = report.titoYaml.status === "absent";
    let settings: TitoSettings | undefined;
    if (creatingYaml && !input.isTTY) settings = { autoPullRequest: true, autoMerge: false };
    let plan = planInitialization(report, profile, settings);
    if (!confirm) {
      process.stdout.write(formatInitialization(plan));
      return;
    }
    if (creatingYaml && input.isTTY) {
      const prompts = createInterface({ input, output });
      try {
        settings = await promptForSettings((prompt) => prompts.question(prompt), INIT_SETTING_KEYS);
      } finally {
        prompts.close();
      }
      plan = planInitialization(report, profile, settings);
    }
    applyInitialization(plan);
    process.stdout.write(formatInitialization(plan));
  } catch (error) {
    if (error instanceof InspectionError || error instanceof PlanError || error instanceof InitError) {
      failInit(`${error.code}: ${error.message}`);
      return;
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "EPERM"
    ) {
      failInit("filesystem: Tito could not create .cursor/agents.");
      return;
    }
    throw error;
  }
}

async function runUpgrade(args: string[]): Promise<void> {
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(help);
    return;
  }
  let root = process.cwd();
  let confirm = false;
  let filesOnly = false;
  try {
    const { values } = parseArgs({
      args,
      options: {
        confirm: { type: "boolean" },
        root: { type: "string" },
        "files-only": { type: "boolean" },
      },
      strict: true,
      allowPositionals: false,
    });
    confirm = values.confirm === true;
    filesOnly = values["files-only"] === true;
    if (values.root !== undefined) root = values.root;
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid upgrade arguments.");
    return;
  }

  let files = planUpgrade(root, titoOwnedFiles(projectModels(root)));
  if (!confirm) {
    process.stdout.write(formatUpgrade(root, files));
    return;
  }
  try {
    assertUpgradeCanApply(files);
    let settings: TitoSettings | undefined;
    if (!filesOnly && input.isTTY) {
      settings = await askMissingSettings(root);
      files = planUpgrade(root, titoOwnedFiles(projectModels(root)), settings);
      assertUpgradeCanApply(files);
    }
    if (!filesOnly && !isTitoSource(root)) {
      if (settings !== undefined) applyUpgrade(root, files.filter((file) => file.path === "tito.yaml"));
      const install = spawnSync(
        "npm",
        ["install", "-D", "@anhvupt/tito@latest"],
        { cwd: root, encoding: "utf8" },
      );
      if (install.status !== 0) {
        fail(install.stderr || "Could not install the latest Tito.");
        return;
      }
      const installed = join(root, "node_modules/@anhvupt/tito/dist/cli.js");
      const child = spawnSync(
        process.execPath,
        [installed, "upgrade", "--confirm", "--files-only", "--root", root],
        { encoding: "utf8" },
      );
      process.stdout.write(child.stdout ?? "");
      if (child.stderr) process.stderr.write(child.stderr);
      process.exitCode = child.status ?? 1;
      return;
    }
    applyUpgrade(root, files);
    process.stdout.write(formatUpgrade(root, files));
  } catch (error) {
    if (!(error instanceof UpgradeConflictError)) throw error;
    process.stdout.write(formatUpgrade(root, files));
    process.exitCode = 1;
  }
}

async function askMissingSettings(root: string): Promise<TitoSettings | undefined> {
  let text: string;
  try {
    text = readFileSync(join(root, "tito.yaml"), "utf8");
  } catch {
    return;
  }
  let missing: ReturnType<typeof missingSettings>;
  try {
    missing = missingSettings(parseConfig(text));
  } catch (error) {
    if (error instanceof ConfigValidationError) return;
    throw error;
  }
  if (missing.length === 0) return;
  const prompts = createInterface({ input, output });
  try {
    return await promptForSettings((prompt) => prompts.question(prompt), missing);
  } finally {
    prompts.close();
  }
}

function isTitoSource(root: string): boolean {
  try {
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      name?: string;
    };
    return manifest.name === "@anhvupt/tito";
  } catch {
    return false;
  }
}

function runAdmin(args: string[]): void {
  if (args.includes("-h") || args.includes("--help") || args.length === 0) {
    process.stdout.write(help);
    return;
  }

  const action = args[0];
  const rest = args.slice(1);
  if (action === "retro") {
    runRetro(rest);
    return;
  }
  if (
    action !== "add" &&
    action !== "list" &&
    action !== "remove" &&
    action !== "refresh"
  ) {
    fail(`Unknown admin action: ${action}`);
    return;
  }

  let root = process.cwd();
  let adminRoot = resolveAdminRoot();
  let rootProvided = false;
  try {
    const { values } = parseArgs({
      args: rest,
      options: {
        root: { type: "string" },
        "admin-root": { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    });
    if (values.root !== undefined) {
      root = values.root;
      rootProvided = true;
    }
    if (values["admin-root"] !== undefined) {
      adminRoot = resolveAdminRoot(values["admin-root"]);
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid admin arguments.");
    return;
  }

  try {
    if (action === "add") {
      const result = addRepo(adminRoot, root);
      process.stdout.write(
        result.created
          ? `added: ${result.repo.path}\n`
          : `kept: ${result.repo.path}\n`,
      );
      return;
    }
    if (action === "list") {
      process.stdout.write(formatRepos(listRepos(adminRoot)));
      return;
    }
    if (action === "remove") {
      if (!rootProvided) {
        fail("Missing required option --root.");
        return;
      }
      const removed = removeRepo(adminRoot, root);
      process.stdout.write(`removed: ${removed.path}\n`);
      return;
    }
    process.stdout.write(formatContexts(refreshRepos(adminRoot)));
  } catch (error) {
    if (error instanceof AdminError) {
      fail(`${error.code}: ${error.message}`);
      return;
    }
    throw error;
  }
}

function runRetro(args: string[]): void {
  let week: string | undefined;
  let timezone: string | undefined;
  let json = false;
  let adminRoot = resolveAdminRoot();
  try {
    const { values } = parseArgs({
      args,
      options: {
        week: { type: "string" },
        timezone: { type: "string" },
        json: { type: "boolean" },
        "admin-root": { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    });
    if (values.week !== undefined) week = values.week;
    if (values.timezone !== undefined) timezone = values.timezone;
    json = values.json === true;
    if (values["admin-root"] !== undefined) {
      adminRoot = resolveAdminRoot(values["admin-root"]);
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid admin arguments.");
    return;
  }

  try {
    const report = buildRetro({
      adminRoot,
      ...(week !== undefined ? { week } : {}),
      ...(timezone !== undefined ? { timezone } : {}),
    });
    saveRetro(adminRoot, report);
    process.stdout.write(json ? retroJson(report) : formatRetro(report));
  } catch (error) {
    if (error instanceof RetroError || error instanceof AdminError) {
      fail(`${error.code}: ${error.message}`);
      return;
    }
    throw error;
  }
}

function runGuard(args: string[]): void {
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(help);
    return;
  }
  const [subcommand, ...rest] = args;
  if (subcommand !== "test-first") {
    fail("Unknown guard. Use: tito guard test-first --base <ref> --test <file>");
    return;
  }

  let root = process.cwd();
  let base: string | undefined;
  let testFiles: string[] = [];
  try {
    const { values } = parseArgs({
      args: rest,
      options: {
        base: { type: "string" },
        root: { type: "string" },
        test: { type: "string", multiple: true },
      },
      strict: true,
      allowPositionals: false,
    });
    if (values.base !== undefined) base = values.base;
    if (values.root !== undefined) root = values.root;
    if (Array.isArray(values.test)) testFiles = values.test;
    else if (typeof values.test === "string") testFiles = [values.test];
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid guard arguments.");
    return;
  }
  if (base === undefined) {
    fail("Missing required option --base.");
    return;
  }
  if (testFiles.length === 0) {
    fail("Missing required option --test.");
    return;
  }

  try {
    const report = guardTestFirst({ root, base, testFiles });
    process.stdout.write(formatTestFirstReport(report));
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    if (error instanceof TestFirstError) {
      fail(`${error.code}: ${error.message}`);
      return;
    }
    throw error;
  }
}

function currentBranch(cwd: string): string | undefined {
  const result = spawnSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd,
    encoding: "utf8",
  });
  if (result.status !== 0) return undefined;
  const name = (result.stdout ?? "").trim();
  return name.length > 0 ? name : undefined;
}

function mergeSettingsFromCwd(cwd: string): Pick<MergeContext, "autoMerge" | "profile"> {
  try {
    const config = parseConfig(readFileSync(join(cwd, "tito.yaml"), "utf8"));
    return { autoMerge: config.git?.autoMerge === true, profile: config.profile };
  } catch {
    return {};
  }
}

function allowOpen(reason: string): void {
  process.stderr.write(`${reason}\n`);
  process.stdout.write('{"permission":"allow"}\n');
}

function runHook(args: string[]): void {
  if (args.includes("-h") || args.includes("--help") || args.length === 0) {
    process.stdout.write(help);
    return;
  }
  if (args[0] !== "before-shell" && args[0] !== "before-mcp") {
    fail("Unknown hook. Use: tito hook before-shell or tito hook before-mcp");
    return;
  }
  let raw: string;
  try {
    raw = readFileSync(0, "utf8");
  } catch (error) {
    allowOpen(error instanceof Error ? error.message : "Could not read stdin.");
    return;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    allowOpen("Empty hook input.");
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    allowOpen("Hook stdin is not JSON.");
    return;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    allowOpen("Hook stdin is not a JSON object.");
    return;
  }
  try {
    if (args[0] === "before-mcp") {
      const body = parsed as { tool_name?: unknown; tool_input?: unknown };
      const toolInput =
        typeof body.tool_input === "string"
          ? body.tool_input
          : body.tool_input === undefined
            ? ""
            : JSON.stringify(body.tool_input);
      const cwd = process.cwd();
      const verdict = decideMcp({
        toolName: typeof body.tool_name === "string" ? body.tool_name : "",
        toolInput,
        currentBranch: currentBranch(cwd) ?? "",
        ...mergeSettingsFromCwd(cwd),
      });
      process.stdout.write(`${JSON.stringify(verdict)}\n`);
      return;
    }
    const body = parsed as { command?: unknown; cwd?: unknown };
    if (typeof body.command !== "string") {
      allowOpen("Hook stdin is missing a command string.");
      return;
    }
    const cwd = typeof body.cwd === "string" && body.cwd.length > 0 ? body.cwd : process.cwd();
    const verdict = decideShell(body.command, currentBranch(cwd), mergeSettingsFromCwd(cwd));
    process.stdout.write(`${JSON.stringify(verdict)}\n`);
  } catch (error) {
    allowOpen(error instanceof Error ? error.message : "Hook decision failed.");
  }
}

function runWorktree(args: string[]): void {
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(help);
    return;
  }
  if (args[0] !== "tidy") {
    fail("Unknown worktree command. Use tito worktree tidy.");
    return;
  }

  let root = process.cwd();
  let confirm = false;
  try {
    const { values } = parseArgs({
      args: args.slice(1),
      options: {
        confirm: { type: "boolean" },
        root: { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    });
    confirm = values.confirm === true;
    if (values.root !== undefined) root = values.root;
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid worktree arguments.");
    return;
  }

  try {
    process.stdout.write(formatTidyReport(tidyWorktrees({ root, confirm })));
  } catch (error) {
    if (error instanceof WorktreeError) {
      fail(`${error.code}: ${error.message}`);
      return;
    }
    throw error;
  }
}

async function runTest(args: string[]): Promise<void> {
  const separator = args.indexOf("--");
  const options = separator < 0 ? args : args.slice(0, separator);
  if (options.includes("-h") || options.includes("--help")) {
    process.stdout.write(help);
    return;
  }
  if (args[0] !== "full" || separator !== 1 || !args[2]) {
    fail("Usage: tito test full -- <command> [args...]");
    return;
  }
  try {
    process.exitCode = await runFullSuite(args.slice(2));
  } catch (error) {
    fail(error instanceof Error ? error.message : "Full test suite failed.");
  }
}

async function run(args: string[]): Promise<void> {
  if (args[0] === "test") {
    return runTest(args.slice(1));
  }
  if (args[0] === "inspect") {
    runInspect(args.slice(1));
    return;
  }
  if (args[0] === "apply") {
    runApply(args.slice(1));
    return;
  }
  if (args[0] === "init") {
    return runInit(args.slice(1));
  }
  if (args[0] === "upgrade") {
    return runUpgrade(args.slice(1));
  }
  if (args[0] === "admin") {
    runAdmin(args.slice(1));
    return;
  }
  if (args[0] === "guard") {
    runGuard(args.slice(1));
    return;
  }
  if (args[0] === "hook") {
    runHook(args.slice(1));
    return;
  }
  if (args[0] === "worktree") {
    runWorktree(args.slice(1));
    return;
  }

  let helpRequested = false;
  let versionRequested = false;
  try {
    const { values } = parseArgs({
      args,
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
      strict: true,
      allowPositionals: false,
    });
    helpRequested = values.help === true;
    versionRequested = values.version === true;
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid arguments.");
    return;
  }

  if (helpRequested) {
    process.stdout.write(help);
    return;
  }
  if (versionRequested) {
    process.stdout.write(`${packageJson.version}\n`);
    return;
  }
  process.stdout.write(help);
}

run(process.argv.slice(2));

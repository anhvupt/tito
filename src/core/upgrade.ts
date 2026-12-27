import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseDocument } from "yaml";
import { compiledCursorAgents } from "./agents.js";
import {
  ConfigValidationError,
  DEFAULT_MODELS,
  MODEL_ROLES,
  parseConfig,
  type ModelsConfig,
  type TitoConfig,
} from "./config.js";
import { PULL_REQUEST_TEMPLATE_PATH, pullRequestTemplate } from "./git-flow.js";
import {
  CURSOR_HOOKS_PATH,
  planCursorHooks,
  shippedCursorRules,
  shippedSkills,
  type SettingKey,
  type TitoSettings,
} from "./init.js";
import {
  TITO_BOOTSTRAP_END,
  TITO_BOOTSTRAP_START,
  titoBootstrapBlock,
} from "./plan.js";

export type UpgradeFile = {
  readonly path: string;
  readonly action: "create" | "replace" | "keep" | "append" | "conflict";
  readonly body?: string;
};

export class UpgradeConflictError extends Error {
  constructor(paths: readonly string[]) {
    super(paths.map((path) => `${path}: conflict`).join("\n"));
    this.name = "UpgradeConflictError";
  }
}

const BOOTSTRAP_HEADING = /^[\uFEFF \t]*#[ \t]+Tito bootstrap(?:[ \t]+#+)?[ \t]*\r?$/m;
const UNREADABLE_TARGET = Symbol("unreadable upgrade target");

function readUpgradeTarget(root: string, path: string): string | null | typeof UNREADABLE_TARGET {
  const absolute = join(root, path);
  try {
    if (!lstatSync(absolute).isFile()) return UNREADABLE_TARGET;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ENOENT" ? null : UNREADABLE_TARGET;
  }
  try {
    const bytes = readFileSync(absolute);
    const text = bytes.toString("utf8");
    return Buffer.from(text, "utf8").equals(bytes) ? text : UNREADABLE_TARGET;
  } catch {
    return UNREADABLE_TARGET;
  }
}

function ownedText(current: string | null, next: string): "create" | "replace" | "keep" {
  if (current === null) return "create";
  return current === next ? "keep" : "replace";
}

function isMarkerLine(text: string, offset: number, marker: string): boolean {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  const lineEnd = text.indexOf("\n", offset);
  return /^\uFEFF?$/.test(text.slice(lineStart, offset)) &&
    text.slice(offset, lineEnd === -1 ? text.length : lineEnd).trimEnd() === marker;
}

function conflictsWithMarkdownFence(text: string, appending: boolean): boolean {
  let openFence: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (openFence && (line.includes(TITO_BOOTSTRAP_START) || line.includes(TITO_BOOTSTRAP_END))) return true;
    const delimiter = /^\uFEFF? {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (delimiter === undefined) continue;
    const info = line.trimStart().slice(delimiter.length);
    if (openFence === undefined) {
      if (delimiter.startsWith("~") || !info.includes("`")) openFence = delimiter;
    } else if (delimiter.startsWith(openFence) && info.trim() === "") {
      openFence = undefined;
    }
  }
  return appending && openFence !== undefined;
}

export function refreshAgentsBootstrap(current: string): string | null {
  const markers = [...current.matchAll(/<!--[ \t]*tito:bootstrap/g)];
  if (conflictsWithMarkdownFence(current, markers.length === 0)) return null;
  const block = titoBootstrapBlock();
  if (markers.length === 0) {
    if (BOOTSTRAP_HEADING.test(current)) return null;
    const separator = current.length === 0 || /(?:\r?\n){2}$/.test(current)
      ? ""
      : current.endsWith("\n") ? "\n" : "\n\n";
    return `${current}${separator}${block}`;
  }
  const [start, end] = markers.map((match) => match.index);
  if (markers.length !== 2 || start === undefined || end === undefined ||
      !isMarkerLine(current, start, TITO_BOOTSTRAP_START) ||
      !isMarkerLine(current, end, TITO_BOOTSTRAP_END)) {
    return null;
  }
  const before = current.slice(0, start);
  const after = current.slice(end + TITO_BOOTSTRAP_END.length);
  if (BOOTSTRAP_HEADING.test(before) || BOOTSTRAP_HEADING.test(after)) return null;
  return `${before}${block.trimEnd()}${after}`;
}

function planAgentsBootstrap(root: string): UpgradeFile {
  const path = "AGENTS.md";
  const current = readUpgradeTarget(root, path);
  if (current === UNREADABLE_TARGET) return { path, action: "conflict" };
  if (current === null) return { path, action: "create", body: titoBootstrapBlock() };
  const next = refreshAgentsBootstrap(current);
  if (next === null) return { path, action: "conflict" };
  if (next === current) return { path, action: "keep" };
  return { path, action: "replace", body: next };
}

export function planUpgrade(
  root: string,
  ownedFiles: readonly { path: string; body: string }[],
  settings?: TitoSettings,
): UpgradeFile[] {
  const files: UpgradeFile[] = ownedFiles.map((file) => {
    const current = readUpgradeTarget(root, file.path);
    if (current === UNREADABLE_TARGET) return { path: file.path, action: "conflict" };
    const action = ownedText(current, file.body);
    return action === "keep"
      ? { path: file.path, action }
      : { path: file.path, action, body: file.body };
  });
  const yaml = readUpgradeTarget(root, "tito.yaml");
  if (yaml === UNREADABLE_TARGET) {
    files.push({ path: "tito.yaml", action: "conflict" });
  } else if (yaml !== null) {
    const withModels = addMissingModels(yaml);
    if (withModels !== null) {
      const next = settings === undefined ? withModels : mergeSettings(withModels, settings);
      files.push(next === yaml
        ? { path: "tito.yaml", action: "keep" }
        : { path: "tito.yaml", action: "replace", body: next });
    }
  }
  files.push(planAgentsBootstrap(root));
  if (readUpgradeTarget(root, CURSOR_HOOKS_PATH) === UNREADABLE_TARGET) {
    files.push({ path: CURSOR_HOOKS_PATH, action: "conflict" });
  } else {
    const hooks = planCursorHooks(root);
    files.push(
      hooks.action === "create" || hooks.action === "append"
        ? { path: hooks.path, action: hooks.action, body: hooks.body }
        : { path: hooks.path, action: hooks.action },
    );
  }
  return files;
}

function readConfigText(text: string): TitoConfig | null {
  try {
    return parseConfig(text);
  } catch (error) {
    if (error instanceof ConfigValidationError) return null;
    throw error;
  }
}

export function addMissingModels(yamlText: string): string | null {
  const config = readConfigText(yamlText);
  if (config === null) return null;
  if (MODEL_ROLES.every((role) => config.models?.[role] !== undefined)) return yamlText;
  return documentWithModelDefaults(yamlText, config).toString();
}

function documentWithModelDefaults(yamlText: string, config: TitoConfig): ReturnType<typeof parseDocument> {
  const document = parseDocument(yamlText, { version: "1.2" });
  for (const role of MODEL_ROLES) {
    if (config.models?.[role] === undefined) document.setIn(["models", role], DEFAULT_MODELS[role]);
  }
  return document;
}

export function projectModels(root: string): ModelsConfig | undefined {
  const text = readUpgradeTarget(root, "tito.yaml");
  return typeof text === "string" ? readConfigText(text)?.models : undefined;
}

export function titoOwnedFiles(models?: ModelsConfig): { path: string; body: string }[] {
  return [
    ...compiledCursorAgents(models),
    ...shippedSkills(),
    ...shippedCursorRules(),
    { path: PULL_REQUEST_TEMPLATE_PATH, body: pullRequestTemplate() },
  ];
}

export function formatUpgrade(root: string, files: readonly UpgradeFile[]): string {
  const lines = [`root: ${root}`, "consumer rules: untouched"];
  for (const file of files) {
    lines.push(`${file.path}: ${file.action}`);
  }
  return `${lines.join("\n")}\n`;
}

export function missingSettings(config: TitoConfig): SettingKey[] {
  const missing: SettingKey[] = [];
  if (config.git?.defaultBase === undefined) missing.push("defaultBase");
  if (config.product?.screenLanguage === undefined) missing.push("screenLanguage");
  if (config.product?.tenancy === undefined) missing.push("tenancy");
  if (config.product?.surfaces === undefined) missing.push("surfaces");
  if (config.git?.autoPullRequest === undefined) missing.push("autoPullRequest");
  if (config.git?.autoMerge === undefined) missing.push("autoMerge");
  return missing;
}

const SETTING_SECTIONS: Record<SettingKey, "git" | "product"> = {
  defaultBase: "git",
  autoPullRequest: "git",
  autoMerge: "git",
  screenLanguage: "product",
  tenancy: "product",
  surfaces: "product",
};

export function mergeSettings(yamlText: string, answers: TitoSettings): string {
  const config = parseConfig(yamlText);
  const supplied = missingSettings(config).filter((key) => {
    const answer = answers[key];
    return answer !== undefined && (!Array.isArray(answer) || answer.length > 0);
  });
  if (supplied.length === 0) return yamlText;
  const document = documentWithModelDefaults(yamlText, config);
  for (const key of supplied) document.setIn([SETTING_SECTIONS[key], key], answers[key]);
  return document.toString();
}

export function assertUpgradeCanApply(files: readonly UpgradeFile[]): void {
  const conflicts = files.filter((file) => file.action === "conflict").map((file) => file.path);
  if (conflicts.length > 0) throw new UpgradeConflictError(conflicts);
}

export function applyUpgrade(root: string, files: readonly UpgradeFile[]): void {
  assertUpgradeCanApply(files);
  for (const file of files) {
    if (file.action === "keep" || file.body === undefined) continue;
    const absolute = join(root, file.path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, file.body, "utf8");
  }
}

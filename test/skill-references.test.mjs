import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

const PRINCIPLE_HEADINGS = [
  "Research, then judge",
  "Fixed floor, flexible tools",
  "Adopt before building",
  "Business before tech",
  "Clarify, domain, document, test, then code",
  "It depends, so show it",
];

const FORBIDDEN = [
  "TITO-INITIAL-BRIEF",
  "screen-language",
  "screenLanguage",
  "commit-branch",
  "A commit subject is",
  ...PRINCIPLE_HEADINGS,
];

function read(rel) {
  return readFileSync(join(repoRoot, rel));
}

function readText(rel) {
  return readFileSync(join(repoRoot, rel), "utf8");
}

test("[unit] SK-1 both skill trees match, omit the brief, and stay within size caps", () => {
  // Arrange
  const stubCursor = read(".cursor/skills/tito/SKILL.md");
  const stubTemplate = read("templates/cursor/skills/tito/SKILL.md");
  const cursorRefs = join(repoRoot, ".cursor/skills/tito/references");
  const templateRefs = join(repoRoot, "templates/cursor/skills/tito/references");

  // Act
  const cursorNames = readdirSync(cursorRefs).sort();
  const templateNames = readdirSync(templateRefs).sort();
  const stub = stubCursor.toString("utf8");
  const execute = readText(".cursor/skills/tito/references/execute.md");
  const packets = readText(".cursor/skills/tito/references/packets.md");
  const larger = Math.max(execute.length, packets.length);
  const combinedTokens = Math.ceil((stub.length + larger) / 4);
  const surfaces = [
    stub,
    execute,
    packets,
    readText("templates/cursor/skills/tito/SKILL.md"),
    readText("templates/cursor/skills/tito/references/execute.md"),
    readText("templates/cursor/skills/tito/references/packets.md"),
  ];

  // Assert
  assert.deepEqual(stubCursor, stubTemplate);
  assert.deepEqual(cursorNames, templateNames);
  assert.deepEqual(cursorNames, ["execute.md", "packets.md"]);
  for (const name of cursorNames) {
    assert.deepEqual(read(join(".cursor/skills/tito/references", name)), read(join("templates/cursor/skills/tito/references", name)));
  }
  assert.ok(stub.length <= 4800, `stub ${stub.length}`);
  assert.ok(execute.length <= 6000, `execute ${execute.length}`);
  assert.ok(packets.length <= 6000, `packets ${packets.length}`);
  assert.ok(combinedTokens <= 3600, `combined ${combinedTokens}`);
  for (const text of surfaces) {
    for (const needle of FORBIDDEN) {
      assert.equal(text.includes(needle), false, needle);
    }
  }
});

test("[unit] SK-2 shippedSkills returns sorted tito references and SKILL.md only when references are absent", async () => {
  // Arrange
  const { shippedSkills } = await import("../dist/core/init.js");

  // Act
  const paths = shippedSkills().map((file) => file.path);
  const titoRefs = paths.filter((path) => path.startsWith(".cursor/skills/tito/references/"));
  const initPaths = paths.filter((path) => path.startsWith(".cursor/skills/tito-init/"));

  // Assert
  assert.equal(paths.includes(".cursor/skills/tito/SKILL.md"), true);
  assert.deepEqual(titoRefs, [
    ".cursor/skills/tito/references/execute.md",
    ".cursor/skills/tito/references/packets.md",
  ]);
  assert.deepEqual(initPaths, [".cursor/skills/tito-init/SKILL.md"]);
  assert.equal(
    paths.includes(".cursor/skills/vietnamese-landing-copy/scripts/validate_copy.py"),
    true,
  );
  assert.equal(paths.includes(".cursor/skills/viet-humanize/scripts/vi_scan.py"), true);
  assert.equal(
    paths.includes(".cursor/skills/vietnamese-landing-copy/assets/vi.json.template"),
    true,
  );
  assert.equal(paths.includes(".cursor/skills/viet-humanize/assets/social-preview.png"), false);
  assert.equal(paths.includes(".cursor/skills/viet-humanize/assets/banner.svg"), false);
});

test("[unit] SK-4 shippedSkills throws when a skill file is not UTF-8", async () => {
  // Arrange
  const { shippedSkills } = await import("../dist/core/init.js");
  const root = mkdtempSync(join(tmpdir(), "tito-skill-utf8-"));
  const skill = join(root, "sample");
  mkdirSync(skill);
  writeFileSync(join(skill, "SKILL.md"), "---\nname: sample\n---\n# Sample\n");
  writeFileSync(join(skill, "blob.bin"), Buffer.from([0xff, 0xfe, 0xfd]));

  try {
    // Act
    const run = () => shippedSkills(root);

    // Assert
    assert.throws(run, /Skill file is not valid UTF-8: \.cursor\/skills\/sample\/blob\.bin/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("[unit] DC-01 the README documents upgrade as a current command", () => {
  // Arrange
  const readme = readText("README.md");

  // Act
  const commands = readme.match(/^## Current commands\n\n```sh\n([\s\S]*?)```/m)?.[1] ?? "";

  // Assert
  assert.match(commands, /^node dist\/cli\.js upgrade$/m);
  assert.match(commands, /^node dist\/cli\.js upgrade --confirm$/m);
  assert.doesNotMatch(readme, /Tito 0\.1|upgrade command,[\s\S]*?remain on the roadmap/i);
});

test("[unit] DC-01 packet and lifecycle guidance allow concurrency while limiting each plan to one writer", () => {
  // Arrange
  const packetsPath = ".cursor/skills/tito/references/packets.md";
  const lifecyclePath = ".cursor/rules/lifecycle.mdc";

  // Act
  const packets = readText(packetsPath);
  const lifecycle = readText(lifecyclePath);

  // Assert
  assert.match(packets, /Independent read-only slices may run together/);
  assert.match(packets, /one writer at a time per approved plan/);
  assert.match(packets, /Writers on different plans may run together within the profile cap/);
  assert.match(lifecycle, /one active writer per plan/);
  assert.doesNotMatch(packets, /When two or more slices are independent, send those sub-agents together/);
});

test("[unit] PC-04 both risk rules describe approved writer batches and preserve the safety floor", () => {
  const live = readText(".cursor/rules/risk-and-escalation.mdc");
  const template = readText("templates/cursor/rules/risk-and-escalation.mdc");

  assert.equal(live, template);
  assert.doesNotMatch(live, /One code-writing agent at a time/);
  assert.match(live, /One writer per plan and checkout/);
  assert.match(live, /separate approved independent plans and nonoverlapping paths/);
  assert.match(live, /Profile caps are defaults.*explicitly exceed.*one batch/);
  assert.match(live, /Host capacity, reviews, tests, and permissions still apply/);
  assert.match(live, /Regardless of profile, escalate/);
});

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { execute } from "./full-suite.js";

// Registration is atomic with respect to recovery of a killed wrapper.
// The process group stays discoverable even if the supervisor itself dies.
const ticket = process.env.TITO_FULL_SUITE_TICKET;
const [worktree, ...command] = process.argv.slice(2);
if (!ticket || !worktree) throw new Error("Missing full suite ticket.");
mkdirSync(join(ticket, String(process.pid)));
process.env.TITO_FULL_SUITE_WORKTREE = worktree;
try {
  process.exitCode = await execute(command);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

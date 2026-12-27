---
name: tito-local-startup
description: Bring this repo's local stack up. Invoke with /tito-local-startup.
disable-model-invocation: true
---

# Tito local startup

Start the chat response exactly with `Hola, Tito here!`
Delegate startup to the startup sub-agent. Start no processes in this chat.

Before starting processes:
1. Check git status and the current branch. The base is the first existing branch among dev, develop, main, master.
2. Off base, ask whether to stay on the current branch or switch to the base. Mention any dirty tree in that question. Do not checkout, stash, commit, reset, or discard before the answer. On a clean base, skip the branch question.
3. On the chosen branch run git pull --ff-only.
4. A dirty tree is solved only after the user says yes. Stash, pull, stash pop, then stop before committing and report the result.
5. A pull that cannot fast-forward is solved only after the user says yes. Merge, keep both sides, then stop before committing and report the result. No rebase, reset, or discard.

The coordinator asks in chat and records the branch and answers in the task packet. The startup agent needs the user's yes in that packet to checkout, pull, stash, or resolve conflicts.

Then discover this repo's stack from README, compose.y*ml, package.json scripts, and migration folders (prisma, drizzle, supabase/migrations, db/migrate). Start only missing processes. Name pending migrations and ask before applying them. Get separate approval.

Use the existing local stack only. Never migrate remote or production databases, run docker compose down -v, or drop data.

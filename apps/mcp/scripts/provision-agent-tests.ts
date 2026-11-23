#!/usr/bin/env tsx
/**
 * Creates/updates the ElevenLabs agent tests defined in agent-tests.ts, and
 * optionally runs them.
 *
 * Same reasoning as provision-agent.ts: tests written by clicking around the
 * dashboard are not diffable, not reviewable, and get silently clobbered. These
 * live in the repo next to the prompt they guard.
 *
 *   provision:agent-tests            dry run — what would be created/updated
 *   provision:agent-tests -- --apply create/update in the workspace
 *   provision:agent-tests -- --run   run the suite against the agent
 */
import path from "node:path";
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { AGENT_TESTS } from "./agent-tests";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const DEFAULT_AGENT_ID = "agent_5701kyvdq8vdf37vsp3qk5brk9b7";

const argv = process.argv.slice(2);
const APPLY = argv.includes("--apply");
const RUN = argv.includes("--run");

/** --repeat=5 runs each test 5 times, so flaky is distinguishable from broken. */
const REPEAT = (() => {
  const arg = argv.find((a) => a.startsWith("--repeat"));
  if (!arg) return 1;
  const n = Number(arg.split("=")[1] ?? argv[argv.indexOf(arg) + 1]);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10) : 1;
})();

if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`
provision-agent-tests — manage the agent's ElevenLabs tests from version control

  --apply    Create or update tests in the workspace. Matched by name.
  --run      Run the suite against the agent and report pass/fail.
  --help     This message.

Environment:
  XI_API_KEY            (required)
  ELEVENLABS_AGENT_ID   Default ${DEFAULT_AGENT_ID}
`);
  process.exit(0);
}

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
};

function heading(t: string) {
  console.log(`\n${c.bold(c.cyan(t))}\n${c.dim("─".repeat(t.length))}`);
}

async function main() {
  const apiKey = process.env.XI_API_KEY;
  if (!apiKey) {
    console.error(c.red("FATAL: XI_API_KEY is not set. Put it in apps/mcp/.env (gitignored)."));
    process.exit(1);
  }
  const agentId = process.env.ELEVENLABS_AGENT_ID || DEFAULT_AGENT_ID;
  const client = new ElevenLabsClient({ apiKey });

  console.log(
    APPLY || RUN
      ? c.bold(c.yellow("\nLIVE — this will write to or run against the ElevenLabs workspace."))
      : c.bold(c.dim("\nDRY RUN — no changes. Use --apply to create, --run to execute.")),
  );

  // ── Reconcile ──────────────────────────────────────────────────────────
  heading("Tests");

  const existing = await client.conversationalAi.tests.list({ pageSize: 100 });
  const byName = new Map((existing.tests ?? []).map((t: any) => [t.name, t]));

  const testIds: Array<{ id: string; name: string }> = [];

  for (const def of AGENT_TESTS) {
    const found = byName.get(def.name);

    if (found) {
      console.log(`  ${c.dim("=")} ${def.name} ${c.dim(found.id)}`);
      if (APPLY) {
        await client.conversationalAi.tests.update(found.id, def.body as any);
      }
      testIds.push({ id: found.id, name: def.name });
    } else {
      console.log(`  ${c.green("+")} ${def.name} ${c.dim("(new)")}`);
      if (APPLY) {
        const created = await client.conversationalAi.tests.create(def.body);
        testIds.push({ id: created.id, name: def.name });
      }
    }
    console.log(c.dim(`      ${def.rationale}`));
  }

  if (!APPLY && !RUN) {
    console.log(c.dim("\nDry run complete. Re-run with --apply to create these tests.\n"));
    return;
  }

  if (!RUN) {
    console.log(c.green(`\nDone — ${AGENT_TESTS.length} test(s) reconciled.\n`));
    return;
  }

  // ── Run ────────────────────────────────────────────────────────────────
  heading("Run");

  if (testIds.length === 0) {
    console.error(c.red("  No test ids resolved. Run with --apply first."));
    process.exit(1);
  }

  console.log(c.dim(`  Running ${testIds.length} test(s) against ${agentId}...`));

  // An LLM-judged suite is not deterministic. A single green run proves very
  // little, and chasing individual red runs wastes time on noise. --repeat runs
  // each test N times so a test that passes 5/5 can be told apart from one that
  // passes 3/5 — the second is a real intermittent bug, and on a phone line an
  // intermittent bug is one that reaches customers.
  const invocation = await client.conversationalAi.agents.runTests(agentId, {
    tests: testIds.map((t) => ({ testId: t.id })),
    ...(REPEAT > 1 ? { repeatCount: REPEAT } : {}),
  });

  // runTests returns immediately with everything pending — the suite executes
  // asynchronously. Reporting that first response as a result would mark a
  // whole failing suite as "0 failed", which is precisely the kind of
  // green-but-meaningless output these tests exist to prevent.
  const POLL_INTERVAL_MS = 4000;
  const TIMEOUT_MS = 12 * 60 * 1000;
  const startedAt = Date.now();

  let run = invocation;
  process.stdout.write(c.dim("  waiting for results"));

  while (run.testRuns?.some((r) => r.status === "pending")) {
    if (Date.now() - startedAt > TIMEOUT_MS) {
      console.log(c.red("\n  Timed out waiting for the suite to finish."));
      break;
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    process.stdout.write(c.dim("."));
    run = await client.conversationalAi.tests.invocations.get(invocation.id);
  }
  console.log("");

  const results = run.testRuns ?? [];

  // With --repeat there are N runs per test. Group them, because "3 of 5" is
  // the number that matters and a flat list of runs hides it.
  if (REPEAT > 1) {
    const byTest = new Map<string, { name: string; passed: number; total: number; why: string[] }>();
    for (const r of results) {
      const name = r.testName ?? testIds.find((t) => t.id === r.testId)?.name ?? r.testId;
      const g = byTest.get(r.testId) ?? { name, passed: 0, total: 0, why: [] };
      g.total++;
      if (r.status === "passed") g.passed++;
      else {
        const why: any = r.conditionResult?.rationale;
        const msg = why?.summary ?? why?.messages?.[0];
        if (msg && !g.why.includes(msg)) g.why.push(msg);
      }
      byTest.set(r.testId, g);
    }

    let flaky = 0;
    let broken = 0;
    for (const g of byTest.values()) {
      if (g.passed === g.total) {
        console.log(`  ${c.green(`${g.passed}/${g.total}`)} ${g.name}`);
      } else if (g.passed === 0) {
        broken++;
        console.log(`  ${c.red(`${g.passed}/${g.total}`)} ${g.name} ${c.dim("(consistently failing)")}`);
        for (const w of g.why.slice(0, 2)) console.log(c.dim(`        ${w}`));
      } else {
        flaky++;
        console.log(`  ${c.yellow(`${g.passed}/${g.total}`)} ${g.name} ${c.dim("(INTERMITTENT)")}`);
        for (const w of g.why.slice(0, 2)) console.log(c.dim(`        ${w}`));
      }
    }

    console.log(
      broken === 0 && flaky === 0
        ? c.green(`\nAll ${byTest.size} test(s) passed ${REPEAT}/${REPEAT}.\n`)
        : c.red(`\n${broken} consistently failing, ${flaky} intermittent, of ${byTest.size}.\n`),
    );
    console.log(c.dim(`  Invocation ${run.id}\n`));
    process.exit(broken === 0 && flaky === 0 ? 0 : 1);
  }

  let failed = 0;
  let pending = 0;

  for (const r of results) {
    const name = r.testName ?? testIds.find((t) => t.id === r.testId)?.name ?? r.testId;

    if (r.status === "passed") {
      console.log(`  ${c.green("PASS")} ${name}`);
      continue;
    }

    // "pending" is not a pass. Reporting it as one would be the exact failure
    // this whole suite exists to catch.
    if (r.status === "pending") {
      pending++;
      console.log(`  ${c.yellow("PEND")} ${name} ${c.dim("(still running)")}`);
      continue;
    }

    failed++;
    console.log(`  ${c.red("FAIL")} ${name}`);

    const rationale: any = r.conditionResult?.rationale;
    if (rationale?.messages?.length) {
      for (const m of rationale.messages) console.log(c.dim(`         ${m}`));
    } else if (rationale?.summary) {
      console.log(c.dim(`         ${rationale.summary}`));
    }

    // The agent's actual words are usually more diagnostic than the verdict.
    const last = r.agentResponses?.[r.agentResponses.length - 1];
    if (last?.message) console.log(c.dim(`         agent said: "${last.message}"`));
  }

  console.log(
    failed === 0 && pending === 0
      ? c.green(`\nAll ${results.length} test(s) passed.\n`)
      : c.red(`\n${failed} failed, ${pending} pending, of ${results.length}.\n`),
  );
  console.log(c.dim(`  Invocation ${run.id}\n`));

  process.exit(failed === 0 && pending === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(c.red(`\nFATAL: ${err?.message ?? err}`));
  if (err?.body) console.error(c.dim(JSON.stringify(err.body, null, 2)));
  process.exit(1);
});

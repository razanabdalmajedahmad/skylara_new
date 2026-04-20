/**
 * seed-world.ts — Coherent-world orchestrator (Phase 1 + 2 + 3)
 *
 * One command to seed the full testable SkyLara world. Runs the existing
 * seeds in safe dependency order, adds the multi-DZ extension, events,
 * Copilot history, and weather/hold variants.
 *
 * Order matters:
 *   1. prisma/seed.ts                 — base (destructive; wipes + rebuilds)
 *   2. prisma/seedSupport.ts          — help articles, feature registry, tours
 *   3. prisma/seed-multi-dz.ts        — 4 additional DZs + test accounts
 *   4. prisma/seed-meteo-defaults.ts  — tier policies for new DZs
 *   5. prisma/seed-equipment-catalog.ts — brands / models / rules
 *   6. prisma/seed-policy-templates.ts  — platform + DZ policy drafts
 *   7. prisma/seed-rigs.ts              — rig component trees
 *   8. prisma/seed-manifest-print-profiles.ts — manifest print
 *   9. prisma/seed-rentals.ts           — rental listings (uses slug lookup)
 *  10. prisma/seed-boogies.ts          — events (P2)
 *  11. prisma/seed-assistant.ts        — Copilot history + recs (P3)
 *  12. prisma/weatherScenarios.ts      — hold variants (P3)
 *
 * Run:
 *   npm run db:seed:world
 *
 * Reruns are safe: extensions (steps 3–12) are idempotent by slug/email.
 * Step 1 (base seed) IS destructive — it wipes and rebuilds the core world
 * on every run. That is the existing behavior, preserved deliberately.
 */

import { spawnSync } from 'child_process';
import * as path from 'path';

const REPO_ROOT = path.resolve(__dirname, '..');

interface Step {
  name: string;
  file: string;
  /** true = ships with the project pre-existing; we just invoke it */
  preExisting: boolean;
  /** Skip if the file doesn't exist (for optional extensions) */
  optional?: boolean;
}

const STEPS: Step[] = [
  { name: 'Base world (destructive)', file: 'prisma/seed.ts', preExisting: true },
  { name: 'Help articles & features', file: 'prisma/seedSupport.ts', preExisting: true },
  { name: 'Multi-DZ extension', file: 'prisma/seed-multi-dz.ts', preExisting: false },
  { name: 'Meteo tier policies', file: 'prisma/seed-meteo-defaults.ts', preExisting: true, optional: true },
  { name: 'Equipment catalog', file: 'prisma/seed-equipment-catalog.ts', preExisting: true, optional: true },
  { name: 'Policy templates', file: 'prisma/seed-policy-templates.ts', preExisting: true, optional: true },
  { name: 'Rigs', file: 'prisma/seed-rigs.ts', preExisting: true, optional: true },
  { name: 'Manifest print profiles', file: 'prisma/seed-manifest-print-profiles.ts', preExisting: true, optional: true },
  { name: 'Rentals', file: 'prisma/seed-rentals.ts', preExisting: true, optional: true },
  { name: 'Boogies / events', file: 'prisma/seed-boogies.ts', preExisting: false, optional: true },
  { name: 'Assistant history', file: 'prisma/seed-assistant.ts', preExisting: false, optional: true },
  { name: 'Weather scenarios + holds', file: 'prisma/weatherScenarios.ts', preExisting: true, optional: true },
];

async function runStep(step: Step): Promise<{ ok: boolean; durationMs: number }> {
  const absPath = path.join(REPO_ROOT, step.file);
  const fs = require('fs');
  if (!fs.existsSync(absPath)) {
    if (step.optional) {
      console.log(`[seed-world] skip: ${step.name} — ${step.file} not present`);
      return { ok: true, durationMs: 0 };
    }
    throw new Error(`[seed-world] required file missing: ${step.file}`);
  }

  const t0 = Date.now();
  console.log(`\n[seed-world] ▶ ${step.name} (${step.file})`);

  // Forward stdout/stderr so the caller sees per-step logs live.
  // We invoke via `npx tsx` so TypeScript compile is on the fly.
  const result = spawnSync('npx', ['tsx', step.file], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: process.env,
  });

  const durationMs = Date.now() - t0;
  if (result.status !== 0) {
    console.error(`[seed-world] ✖ ${step.name} exited with code ${result.status} after ${durationMs}ms`);
    return { ok: false, durationMs };
  }
  console.log(`[seed-world] ✔ ${step.name} (${durationMs}ms)`);
  return { ok: true, durationMs };
}

async function main() {
  const startedAt = Date.now();
  console.log(`[seed-world] starting at ${new Date().toISOString()}`);

  const results: { step: string; ok: boolean; durationMs: number }[] = [];
  for (const step of STEPS) {
    const r = await runStep(step);
    results.push({ step: step.name, ok: r.ok, durationMs: r.durationMs });
    if (!r.ok && !step.optional) {
      console.error(`[seed-world] aborting: required step "${step.name}" failed`);
      printSummary(results, startedAt);
      process.exit(1);
    }
  }

  printSummary(results, startedAt);
}

function printSummary(results: { step: string; ok: boolean; durationMs: number }[], startedAt: number) {
  const totalMs = Date.now() - startedAt;
  console.log(`\n[seed-world] summary — ${results.length} steps, ${totalMs}ms total`);
  console.log('─'.repeat(60));
  for (const r of results) {
    const icon = r.ok ? '✔' : '✖';
    console.log(`${icon} ${r.step.padEnd(40)} ${r.durationMs}ms`);
  }
  console.log('─'.repeat(60));
  const failed = results.filter((r) => !r.ok);
  if (failed.length === 0) {
    console.log(`[seed-world] ✅ all steps succeeded`);
  } else {
    console.log(`[seed-world] ${failed.length} step(s) failed (${failed.map((f) => f.step).join(', ')})`);
  }
}

main().catch((err) => {
  console.error('[seed-world] FAILED', err);
  process.exit(1);
});

/**
 * seed-scenario-cli.ts — CLI runner for the opt-in scenario library.
 *
 * Wraps the existing DemoDataService.loadScenario() so the 7 scenario
 * packs under prisma/scenarios/ can be invoked from npm scripts / CI
 * without going through the Data Management admin UI.
 *
 * Usage:
 *   npx tsx prisma/seed-scenario-cli.ts list
 *   npx tsx prisma/seed-scenario-cli.ts <scenarioKey>
 *
 * Scenario keys (see apps/api/src/services/demoDataService.ts SCENARIO_REGISTRY):
 *   turbine-dz, tandem-dz, mixed-dz, boogie-week,
 *   training-camp, low-connectivity, multi-branch
 *
 * Notes:
 * - The scenario is loaded as an ADDITIONAL world alongside the main
 *   seeded world. It does NOT wipe existing data. Each call writes
 *   a fresh batchId (tagged for rollback via admin UI).
 * - The CLI resolves admin@skylara.dev as the actor userId for the
 *   DataOperation audit row. Run the base seed first if that user
 *   does not exist.
 * - Status and record counts are printed on completion.
 */

import { PrismaClient } from '@prisma/client';
import * as path from 'path';

const prisma = new PrismaClient();

async function resolveAdminUserId(): Promise<number> {
  const admin = await prisma.user.findUnique({ where: { email: 'admin@skylara.dev' } });
  if (!admin) {
    throw new Error(
      'admin@skylara.dev not found — run `npm run db:seed` first so the actor user exists.'
    );
  }
  return admin.id;
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];

  if (!cmd) {
    console.error('Usage: npx tsx prisma/seed-scenario-cli.ts <list|scenarioKey>');
    process.exit(2);
  }

  // Lazy-import DemoDataService to avoid pulling API deps at top-level until needed
  const apiRoot = path.resolve(__dirname, '..', 'apps', 'api', 'src', 'services');
  const { DemoDataService } = require(path.join(apiRoot, 'demoDataService'));
  const service = new DemoDataService(prisma);

  if (cmd === 'list') {
    const scenarios: Array<{ key: string; name: string; description: string; tags: string[] }> =
      service.listScenarios();
    console.log(`\nAvailable scenarios (${scenarios.length}):\n`);
    for (const s of scenarios) {
      console.log(`  ${s.key.padEnd(22)} ${s.name}`);
      console.log(`  ${' '.repeat(22)} ${s.description}`);
      console.log(`  ${' '.repeat(22)} tags: ${s.tags.join(', ')}\n`);
    }
    return;
  }

  // Otherwise, treat cmd as a scenario key
  const scenarioKey = cmd;
  const userId = await resolveAdminUserId();

  console.log(`[seed-scenario-cli] loading scenario "${scenarioKey}" as userId=${userId}`);
  const started = Date.now();

  try {
    const result = await service.loadScenario(scenarioKey, userId);
    const elapsed = Date.now() - started;
    console.log('\n[seed-scenario-cli] ✔ completed');
    console.log(`  status           : ${result.status}`);
    console.log(`  recordsAffected  : ${result.recordsAffected}`);
    console.log(`  modulesAffected  : ${result.modulesAffected?.join(', ') || '(none)'}`);
    console.log(`  operationId      : ${result.operationId}`);
    console.log(`  durationMs       : ${result.durationMs} (wall ${elapsed}ms)`);
    if (result.errors && result.errors.length > 0) {
      console.log(`  errors           :`);
      for (const e of result.errors) console.log(`    - ${e}`);
      process.exit(1);
    }
  } catch (err) {
    console.error('[seed-scenario-cli] ✖ failed', err);
    process.exit(1);
  }
}

main()
  .catch((err) => {
    console.error('[seed-scenario-cli] FAILED', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

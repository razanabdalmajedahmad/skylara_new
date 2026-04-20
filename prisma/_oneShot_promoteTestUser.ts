/**
 * One-shot debug script — promotes the test signup user to PLATFORM_ADMIN
 * and attaches them to the seeded "SkyHigh DZ — Perris" dropzone so they
 * can actually see other users / DZ-scoped data on the dashboard.
 *
 * Idempotent. Safe to re-run. Prints what it did.
 *
 * Usage:
 *   npx tsx prisma/_oneShot_promoteTestUser.ts test+phase5@example.com
 *   npx tsx prisma/_oneShot_promoteTestUser.ts <email>
 *
 * Refuses to run in production.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('🚫 _oneShot_promoteTestUser refuses to run in production');
    process.exit(1);
  }

  const targetEmail = process.argv[2] ?? 'test+phase5@example.com';
  console.log(`🔍 Target email: ${targetEmail}\n`);

  // ── A. Confirm the user exists ─────────────────────────────────────────
  console.log('A. Checking that the user exists...');
  const user = await prisma.user.findUnique({
    where: { email: targetEmail },
    include: {
      userRoles: {
        include: { role: { select: { name: true } }, dropzone: { select: { name: true } } },
      },
    },
  });
  if (!user) {
    console.error(`   ❌ No user with email "${targetEmail}". Did the signup actually run?`);
    process.exit(1);
  }
  console.log(`   ✅ Found user id=${user.id}, name="${user.firstName} ${user.lastName}", uuid=${user.uuid}`);
  console.log(`   Existing role assignments:`);
  if (user.userRoles.length === 0) {
    console.log(`     (none)`);
  } else {
    for (const ur of user.userRoles) {
      console.log(`     - role=${ur.role.name}, dz=${ur.dropzone?.name ?? 'none'}, id=${ur.id}`);
    }
  }
  console.log();

  // ── Resolve PLATFORM_ADMIN role + a dropzone ──────────────────────────
  console.log('B. Looking up PLATFORM_ADMIN role + a dropzone to attach...');
  const platformAdminRole = await prisma.role.findFirst({
    where: { name: 'PLATFORM_ADMIN' },
  });
  if (!platformAdminRole) {
    console.error('   ❌ No PLATFORM_ADMIN role in the database. Run `npm run db:seed` first.');
    process.exit(1);
  }
  console.log(`   ✅ PLATFORM_ADMIN role id=${platformAdminRole.id}`);

  const dropzone = await prisma.dropzone.findFirst({
    orderBy: { id: 'asc' },
    select: { id: true, name: true, organizationId: true },
  });
  if (!dropzone) {
    console.error('   ❌ No dropzones in the database. Run `npm run db:seed` first.');
    process.exit(1);
  }
  console.log(`   ✅ Will attach to dropzone id=${dropzone.id}, name="${dropzone.name}", orgId=${dropzone.organizationId ?? 'none'}\n`);

  // ── B. Promote to PLATFORM_ADMIN ──────────────────────────────────────
  console.log('B. Promoting to PLATFORM_ADMIN...');
  const existingAdminRole = await prisma.userRole.findFirst({
    where: {
      userId: user.id,
      roleId: platformAdminRole.id,
      dropzoneId: dropzone.id,
    },
  });
  if (existingAdminRole) {
    console.log(`   ✅ Already PLATFORM_ADMIN at this dropzone (userRole id=${existingAdminRole.id}). Skipping.`);
  } else {
    const newRole = await prisma.userRole.create({
      data: {
        userId: user.id,
        roleId: platformAdminRole.id,
        organizationId: dropzone.organizationId ?? null,
        dropzoneId: dropzone.id,
      },
    });
    console.log(`   ✅ Created PLATFORM_ADMIN userRole id=${newRole.id}`);
  }
  console.log();

  // ── C. Attach JUMPER role to the dropzone (if missing) ───────────────
  console.log('C. Attaching the existing JUMPER role to the dropzone...');
  const jumperRole = await prisma.role.findFirst({ where: { name: 'JUMPER' } });
  if (!jumperRole) {
    console.log('   ⚠ No JUMPER role found — skipping');
  } else {
    const jumperRow = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: jumperRole.id },
    });
    if (!jumperRow) {
      const created = await prisma.userRole.create({
        data: {
          userId: user.id,
          roleId: jumperRole.id,
          organizationId: dropzone.organizationId ?? null,
          dropzoneId: dropzone.id,
        },
      });
      console.log(`   ✅ Created JUMPER userRole id=${created.id}, attached to dropzone ${dropzone.id}`);
    } else if (jumperRow.dropzoneId === dropzone.id) {
      console.log(`   ✅ JUMPER row already attached to dropzone ${dropzone.id} (id=${jumperRow.id})`);
    } else {
      const updated = await prisma.userRole.update({
        where: { id: jumperRow.id },
        data: {
          dropzoneId: dropzone.id,
          organizationId: dropzone.organizationId ?? null,
        },
      });
      console.log(`   ✅ Attached JUMPER row id=${updated.id} to dropzone ${dropzone.id}`);
    }
  }
  console.log();

  // ── Final state ───────────────────────────────────────────────────────
  console.log('Final role state:');
  const finalUser = await prisma.user.findUnique({
    where: { id: user.id },
    include: {
      userRoles: {
        include: {
          role: { select: { name: true } },
          dropzone: { select: { name: true } },
          organization: { select: { name: true } },
        },
      },
    },
  });
  for (const ur of finalUser?.userRoles ?? []) {
    console.log(`  - role=${ur.role.name}, org=${ur.organization?.name ?? 'none'}, dz=${ur.dropzone?.name ?? 'none'}`);
  }
  console.log();
  console.log('🎯 Done. Log out and back in (or refresh) so the JWT picks up the new roles.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

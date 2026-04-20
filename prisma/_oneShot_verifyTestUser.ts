/**
 * One-shot debug script — marks the test user as email + phone verified
 * so subsequent /auth/login calls succeed.
 *
 * Idempotent. Safe to re-run. Refuses to run in production.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('🚫 _oneShot_verifyTestUser refuses to run in production');
    process.exit(1);
  }

  const email = process.argv[2] ?? 'test+phase5@example.com';
  const user = await prisma.user.update({
    where: { email },
    data: {
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
    },
    select: { id: true, email: true, emailVerifiedAt: true, phoneVerifiedAt: true },
  });
  console.log('✅ Verified:', user);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

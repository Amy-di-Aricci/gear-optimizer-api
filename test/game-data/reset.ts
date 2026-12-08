import type { PrismaClient } from '../../src/generated/prisma/client';

// Empties every game-data table, children first, so each test starts from a
// clean database whatever the previous test file left behind. data_version is
// kept: its single row is created by the migration.
export async function resetGameData(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction([
    prisma.item.deleteMany(),
    prisma.itemSource.deleteMany(),
    prisma.raidBoss.deleteMany(),
    prisma.seasonInstance.deleteMany(),
    prisma.season.deleteMany(),
    prisma.instance.deleteMany(),
    prisma.expansion.deleteMany(),
    prisma.spec.deleteMany(),
    prisma.characterClass.deleteMany(),
  ]);
}

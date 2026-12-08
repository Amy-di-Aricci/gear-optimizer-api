import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '../../src/generated/prisma/client';
import {
  legacyData,
  seedLegacyData,
  type LegacyData,
  type LegacyItem,
} from '../../scripts/seed/seed-legacy';
import { resetGameData } from './reset';

// The one-off legacy seed (scripts/seed/), run against the test database with
// the real exported data: counts, a full round trip of every item, and the
// refusals that keep it from damaging a database.

// The legacy shape without what the seed drops (miscType) or can't tell
// apart from a missing field (empty lists).
function normalize(item: LegacyItem & { miscType?: string }) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { miscType, mainStats, roles, ...rest } = item;
  return {
    ...rest,
    ...(mainStats?.length && { mainStats }),
    ...(roles?.length && { roles }),
  };
}

describe.skipIf(!process.env.DATABASE_URL)('legacy seed', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetGameData(prisma);
  });

  const version = async () =>
    (await prisma.dataVersion.findUniqueOrThrow({ where: { id: 1 } })).version;

  it('seeds every row and bumps data_version once', async () => {
    const before = await version();
    const counts = await seedLegacyData(prisma, legacyData);

    const expected = {
      classes: 13,
      specs: 40,
      expansions: 2,
      seasons: 3,
      instances: 40,
      raidBosses: 44,
      itemSources: 74,
      items: 910,
    };
    expect(counts).toEqual(expected);
    expect({
      classes: await prisma.characterClass.count(),
      specs: await prisma.spec.count(),
      expansions: await prisma.expansion.count(),
      seasons: await prisma.season.count(),
      instances: await prisma.instance.count(),
      raidBosses: await prisma.raidBoss.count(),
      itemSources: await prisma.itemSource.count(),
      items: await prisma.item.count(),
    }).toEqual(expected);
    expect(await version()).toBe(before + 1n);

    const current = await prisma.season.findMany({
      where: { isCurrent: true },
    });
    expect(current.map((s) => s.code)).toEqual(['MNS2']);
    const balance = await prisma.spec.findUniqueOrThrow({
      where: { blizzardSpecId: 102 },
      include: { characterClass: true },
    });
    expect(balance).toMatchObject({
      name: 'Balance',
      characterClass: { name: 'Druid', blizzardClassId: 11 },
    });
  });

  it('stores every item so it can be rebuilt in the legacy shape', async () => {
    await seedLegacyData(prisma, legacyData);
    const rows = await prisma.item.findMany({
      include: {
        source: {
          include: {
            instance: true,
            raidBoss: { include: { instance: true } },
          },
        },
      },
    });

    const rebuilt = new Map(
      rows.map((row) => {
        const { source } = row;
        const lootSource = source.raidBoss
          ? {
              raid: source.raidBoss.instance.code,
              bossName: source.raidBoss.code,
            }
          : source.instance!.code;
        const item = normalize({
          name: row.name,
          itemId: row.id,
          slot: row.slot,
          secondaryStats: row.secondaryStats,
          specialEffect: row.specialEffect,
          lootSource,
          imgId: row.imgId!,
          ...(row.armorType && { armorType: row.armorType }),
          ...(row.weaponType && { weaponType: row.weaponType }),
          ...(row.offhandType && { offhandType: row.offhandType }),
          mainStats: row.mainStats,
          roles: row.roles,
        });
        return [row.id, item];
      }),
    );

    for (const item of [...legacyData.items, ...legacyData.manualItems]) {
      expect(rebuilt.get(item.itemId), `item ${item.itemId}`).toEqual(
        normalize(item),
      );
    }
  });

  it('refuses a database that already has game data', async () => {
    await seedLegacyData(prisma, legacyData);
    const before = await version();

    await expect(seedLegacyData(prisma, legacyData)).rejects.toThrow(
      /already has game data/,
    );
    expect(await prisma.item.count()).toBe(910);
    expect(await version()).toBe(before);
  });

  it('writes nothing when one item is invalid', async () => {
    const [first, ...others] = legacyData.items;
    const broken: LegacyData = {
      ...legacyData,
      // A neck can't have a weapon type (item_type_columns_match_slot).
      items: [...others, { ...first, slot: 'NECK' }],
    };

    await expect(seedLegacyData(prisma, broken)).rejects.toThrow(
      `Seeding item ${first.itemId}`,
    );
    expect(await prisma.characterClass.count()).toBe(0);
    expect(await prisma.item.count()).toBe(0);
  });

  it('rejects duplicate item IDs and unknown loot sources before writing', async () => {
    const [first] = legacyData.items;
    await expect(
      seedLegacyData(prisma, { ...legacyData, manualItems: [first] }),
    ).rejects.toThrow(`Duplicate item IDs: ${first.itemId}`);

    await expect(
      seedLegacyData(prisma, {
        ...legacyData,
        items: [{ ...first, lootSource: 'NOWHERE' }],
        manualItems: [],
      }),
    ).rejects.toThrow('Unknown loot source on item');
    expect(await prisma.instance.count()).toBe(0);
  });
});

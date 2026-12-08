// One-off seed (phase 1): loads the legacy frontend game data, exported to
// scripts/seed/legacy-data/ by export-legacy-data.ts, into an EMPTY database.
//
//   npx prisma db seed          (or: npm run db:seed)
//
// It refuses to touch a database that already holds game data, so it can't
// overwrite anything on staging or production. To re-seed a local database,
// run `npx prisma migrate reset` first. Everything is written in one
// transaction: any error leaves the database as it was.
import { PrismaPg } from '@prisma/adapter-pg';
import {
  ArmorType,
  ImportedFrom,
  InstanceType,
  MainStat,
  OffhandType,
  PrismaClient,
  Role,
  SecondaryStat,
  WeaponType,
  ItemSlot,
} from '../../src/generated/prisma/client';
import { CLASSES, SPECS } from './blizzard-ids';
import legacyItems from './legacy-data/items.json';
import legacyManualItems from './legacy-data/manual-items.json';
import legacyReference from './legacy-data/reference.json';

// ───────────── Legacy shapes (as exported from the frontend) ─────────────

type LegacyLootSource = string | { raid: string; bossName: string };

export type LegacyItem = {
  itemId: number;
  name: string;
  imgId: string;
  slot: string;
  armorType?: string;
  weaponType?: string;
  offhandType?: string;
  mainStats?: string[];
  secondaryStats: string[];
  roles?: string[];
  specialEffect: string | null;
  lootSource: LegacyLootSource;
};

export type LegacyReference = {
  specs: Record<
    string,
    {
      characterClass: string;
      role: string;
      mainStat: string;
      weaponTypes: string[];
      offhandTypes?: string[];
    }
  >;
  seasons: Record<
    string,
    { expansion: string; seasonShortName: string; seasonTierName: string }
  >;
  seasonImages: Record<string, string>;
  seasonDungeons: Record<string, string[]>;
  seasonRaids: Record<string, string[]>;
  expansionNames: Record<string, string>;
  expansionImages: Record<string, string>;
  expansionSlimImages: Record<string, string>;
  dungeonNames: Record<string, string>;
  dungeonImages: Record<string, string>;
  raidNames: Record<string, string>;
  raidImages: Record<string, string>;
  raidBosses: Record<string, { bossName: string; raid: string }>;
  bossNames: Record<string, string>;
};

export type LegacyData = {
  reference: LegacyReference;
  items: LegacyItem[];
  manualItems: LegacyItem[];
};

// ───────────── Hand-written values the frontend doesn't have ─────────────

const EXPANSIONS: Record<string, { sortOrder: number; maxLevel: number }> = {
  TWW: { sortOrder: 1, maxLevel: 80 },
  MN: { sortOrder: 2, maxLevel: 90 },
};

// The frontend's DEFAULT_SEASON.
const CURRENT_SEASON = 'MNS2';

// ───────────── Mapping helpers ─────────────

// Turns a legacy string into a Prisma enum value, or fails naming the field.
function toEnum<T extends string>(
  values: Record<string, T>,
  value: string,
  what: string,
): T {
  if (!Object.values(values).includes(value as T)) {
    throw new Error(`Unknown ${what} "${value}"`);
  }
  return value as T;
}

function required<T>(map: Record<string, T>, key: string, what: string): T {
  if (!Object.hasOwn(map, key)) throw new Error(`No ${what} for "${key}"`);
  // eslint-disable-next-line security/detect-object-injection -- key checked with hasOwn above
  return map[key];
}

function get<T>(map: Map<string, T>, key: string, what: string): T {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Unknown ${what} "${key}"`);
  return value;
}

const emptyToNull = (value: string | undefined) => value || null;

// ───────────── Seed ─────────────

export type SeedCounts = {
  classes: number;
  specs: number;
  expansions: number;
  seasons: number;
  instances: number;
  raidBosses: number;
  itemSources: number;
  items: number;
};

export async function seedLegacyData(
  prisma: PrismaClient,
  data: LegacyData,
): Promise<SeedCounts> {
  // src/generated/prisma isn't committed. A client generated before the
  // item tables existed has no ImportedFrom enum.
  if (!ImportedFrom) {
    throw new Error(
      'The generated Prisma client is out of date. Run `npm run db:generate`, then seed again.',
    );
  }
  const ref = data.reference;
  const allItems = [
    ...data.items.map((item) => ({ item, from: ImportedFrom.PRE_RELEASE })),
    ...data.manualItems.map((item) => ({ item, from: ImportedFrom.MANUAL })),
  ];

  // The schema would reject a duplicate too, but this names every offender.
  const seen = new Set<number>();
  const duplicates = allItems
    .map(({ item }) => item.itemId)
    .filter((id) => seen.has(id) || !seen.add(id));
  if (duplicates.length > 0) {
    throw new Error(`Duplicate item IDs: ${duplicates.join(', ')}`);
  }

  return prisma.$transaction(
    async (tx) => {
      // Insert-only: never overwrite data that's already there.
      const existing =
        (await tx.characterClass.count()) +
        (await tx.expansion.count()) +
        (await tx.instance.count()) +
        (await tx.item.count());
      if (existing > 0) {
        throw new Error(
          'The database already has game data; the seed only fills an empty database. ' +
            'Locally, run `npx prisma migrate reset` first.',
        );
      }

      // Classes and specs.
      const classIds = new Map<string, number>();
      for (const [code, cls] of Object.entries(CLASSES)) {
        const row = await tx.characterClass.create({ data: cls });
        classIds.set(code, row.id);
      }
      for (const [code, spec] of Object.entries(ref.specs)) {
        const ids = required(SPECS, code, 'Blizzard spec ID');
        const classId = get(
          classIds,
          spec.characterClass,
          `class of spec ${code}`,
        );
        await tx.spec.create({
          data: {
            ...ids,
            classId,
            role: toEnum(Role, spec.role, `role of spec ${code}`),
            mainStat: toEnum(
              MainStat,
              spec.mainStat,
              `main stat of spec ${code}`,
            ),
            weaponTypes: spec.weaponTypes.map((t) =>
              toEnum(WeaponType, t, `weapon type of spec ${code}`),
            ),
            offhandTypes: (spec.offhandTypes ?? []).map((t) =>
              toEnum(OffhandType, t, `off-hand type of spec ${code}`),
            ),
          },
        });
      }
      // A hand-written spec the frontend doesn't have is a typo.
      const unused = Object.keys(SPECS).filter(
        (code) => !Object.hasOwn(ref.specs, code),
      );
      if (unused.length > 0) {
        throw new Error(`Blizzard IDs for unknown specs: ${unused.join(', ')}`);
      }

      // Expansions and seasons.
      const expansionIds = new Map<string, number>();
      for (const [code, name] of Object.entries(ref.expansionNames)) {
        const row = await tx.expansion.create({
          data: {
            code,
            name,
            imageKey: emptyToNull(
              required(ref.expansionImages, code, 'expansion image'),
            ),
            slimImageKey: emptyToNull(
              required(ref.expansionSlimImages, code, 'expansion slim image'),
            ),
            ...required(
              EXPANSIONS,
              code,
              'sort order and level cap for expansion',
            ),
          },
        });
        expansionIds.set(code, row.id);
      }
      if (!Object.hasOwn(ref.seasons, CURRENT_SEASON)) {
        throw new Error(
          `Current season ${CURRENT_SEASON} is not in the legacy data`,
        );
      }
      const seasonIds = new Map<string, number>();
      for (const [code, season] of Object.entries(ref.seasons)) {
        const row = await tx.season.create({
          data: {
            code,
            expansionId: get(
              expansionIds,
              season.expansion,
              `expansion of season ${code}`,
            ),
            shortName: season.seasonShortName,
            tierName: season.seasonTierName,
            imageKey: emptyToNull(
              required(ref.seasonImages, code, 'season image'),
            ),
            isCurrent: code === CURRENT_SEASON,
          },
        });
        seasonIds.set(code, row.id);
      }

      // Instances. Each dungeon and each raid boss gets its item_source row
      // in the same transaction (docs/data-model.md).
      const instanceIds = new Map<string, number>();
      const sourceIds = new Map<string, number>();
      for (const [code, name] of Object.entries(ref.dungeonNames)) {
        const row = await tx.instance.create({
          data: {
            code,
            type: InstanceType.DUNGEON,
            name,
            imageKey: emptyToNull(
              required(ref.dungeonImages, code, 'dungeon image'),
            ),
          },
        });
        instanceIds.set(code, row.id);
        const source = await tx.itemSource.create({
          data: {
            type: InstanceType.DUNGEON,
            instanceId: row.id,
            instanceType: InstanceType.DUNGEON,
          },
        });
        sourceIds.set(code, source.id);
      }
      for (const [code, name] of Object.entries(ref.raidNames)) {
        const row = await tx.instance.create({
          data: {
            code,
            type: InstanceType.RAID,
            name,
            imageKey: emptyToNull(required(ref.raidImages, code, 'raid image')),
          },
        });
        instanceIds.set(code, row.id);
      }

      // Raid bosses, numbered in the order the frontend lists them per raid.
      const bossCountPerRaid = new Map<string, number>();
      for (const [code, boss] of Object.entries(ref.raidBosses)) {
        const instanceId = get(instanceIds, boss.raid, `raid of boss ${code}`);
        const sortOrder = (bossCountPerRaid.get(boss.raid) ?? 0) + 1;
        bossCountPerRaid.set(boss.raid, sortOrder);
        const row = await tx.raidBoss.create({
          data: {
            code,
            instanceId,
            name: required(ref.bossNames, code, 'boss name'),
            sortOrder,
          },
        });
        const source = await tx.itemSource.create({
          data: { type: InstanceType.RAID, raidBossId: row.id },
        });
        sourceIds.set(`${boss.raid}/${code}`, source.id);
      }

      // Season rotations.
      const rotations = [ref.seasonDungeons, ref.seasonRaids].flatMap(
        (lookup) =>
          Object.entries(lookup).flatMap(([season, instances]) =>
            instances.map((instance) => ({ season, instance })),
          ),
      );
      await tx.seasonInstance.createMany({
        data: rotations.map(({ season, instance }) => ({
          seasonId: get(seasonIds, season, 'season in a rotation'),
          instanceId: get(
            instanceIds,
            instance,
            `instance in the ${season} rotation`,
          ),
        })),
      });

      // Items, one insert each, so a constraint error names the item.
      for (const { item, from } of allItems) {
        const where = `item ${item.itemId}`;
        const sourceKey =
          typeof item.lootSource === 'string'
            ? item.lootSource
            : `${item.lootSource.raid}/${item.lootSource.bossName}`;
        const sourceId = get(sourceIds, sourceKey, `loot source on ${where}`);
        try {
          await tx.item.create({
            data: {
              id: item.itemId,
              sourceId,
              name: item.name,
              imgId: item.imgId,
              slot: toEnum(ItemSlot, item.slot, `slot on ${where}`),
              armorType: item.armorType
                ? toEnum(ArmorType, item.armorType, `armor type on ${where}`)
                : null,
              weaponType: item.weaponType
                ? toEnum(WeaponType, item.weaponType, `weapon type on ${where}`)
                : null,
              offhandType: item.offhandType
                ? toEnum(
                    OffhandType,
                    item.offhandType,
                    `off-hand type on ${where}`,
                  )
                : null,
              mainStats: (item.mainStats ?? []).map((s) =>
                toEnum(MainStat, s, `main stat on ${where}`),
              ),
              secondaryStats: item.secondaryStats.map((s) =>
                toEnum(SecondaryStat, s, `secondary stat on ${where}`),
              ),
              roles: (item.roles ?? []).map((r) =>
                toEnum(Role, r, `role on ${where}`),
              ),
              specialEffect: item.specialEffect,
              importedFrom: from,
              sourcePayload: item,
            },
          });
        } catch (error) {
          throw new Error(`Seeding ${where} (${item.name}) failed`, {
            cause: error,
          });
        }
      }

      // Tell caches and the snapshot check that the data changed.
      await tx.dataVersion.update({
        where: { id: 1 },
        data: { version: { increment: 1 } },
      });

      return {
        classes: classIds.size,
        specs: Object.keys(ref.specs).length,
        expansions: expansionIds.size,
        seasons: seasonIds.size,
        instances: instanceIds.size,
        raidBosses: Object.keys(ref.raidBosses).length,
        itemSources: sourceIds.size,
        items: allItems.length,
      };
    },
    // About 1,100 sequential inserts: allow more than the default 5 s,
    // especially against a remote database.
    { timeout: 180_000, maxWait: 10_000 },
  );
}

export const legacyData: LegacyData = {
  reference: legacyReference,
  items: legacyItems,
  manualItems: legacyManualItems,
};

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  // Show where the data goes, without the password.
  const { hostname, pathname } = new URL(url);
  console.log(`Seeding ${pathname.slice(1)} on ${hostname}...`);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    const counts = await seedLegacyData(prisma, legacyData);
    console.table(counts);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

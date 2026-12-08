import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ArmorType,
  ImportedFrom,
  InstanceType,
  ItemSlot,
  MainStat,
  OffhandType,
  PrismaClient,
  Role,
  SecondaryStat,
  WeaponType,
} from '../../src/generated/prisma/client';
import type { Prisma } from '../../src/generated/prisma/client';
import { resetGameData } from './reset';

// Constraint tests for raid_boss, item_source and item
// (docs/data-model.md#game-data): each one writes a row the database must
// reject. Most rules here are hand-written CHECKs that Prisma's schema check
// can't see, so these tests are their only guard.
describe.skipIf(!process.env.DATABASE_URL)(
  'raid boss, item source and item constraints',
  () => {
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

    const createDungeon = (code = 'FLOOD') =>
      prisma.instance.create({
        data: { code, type: InstanceType.DUNGEON, name: code },
      });

    const createRaid = (code = 'KTX') =>
      prisma.instance.create({
        data: { code, type: InstanceType.RAID, name: code },
      });

    const createBoss = (instanceId: number, code = 'KITHIX') =>
      prisma.raidBoss.create({
        data: { instanceId, code, name: code, sortOrder: 1 },
      });

    async function createDungeonSource() {
      const dungeon = await createDungeon();
      return prisma.itemSource.create({
        data: {
          type: InstanceType.DUNGEON,
          instanceId: dungeon.id,
          instanceType: InstanceType.DUNGEON,
        },
      });
    }

    describe('raid_boss', () => {
      it('belongs to a raid', async () => {
        const raid = await createRaid();
        await expect(createBoss(raid.id)).resolves.toMatchObject({
          instanceType: InstanceType.RAID,
        });
      });

      it('rejects a dungeon as its instance', async () => {
        const dungeon = await createDungeon();
        await expect(createBoss(dungeon.id)).rejects.toMatchObject({
          code: 'P2003',
        });
      });

      it('rejects an instance type other than RAID', async () => {
        const dungeon = await createDungeon();
        await expect(
          prisma.raidBoss.create({
            data: {
              instanceId: dungeon.id,
              instanceType: InstanceType.DUNGEON,
              code: 'BOSS',
              name: 'Boss',
              sortOrder: 1,
            },
          }),
        ).rejects.toThrow(/raid_boss_in_raid/);
      });

      it('rejects a duplicate code', async () => {
        const raid = await createRaid();
        await createBoss(raid.id);
        await expect(createBoss(raid.id)).rejects.toMatchObject({
          code: 'P2002',
        });
      });

      it("blocks changing a raid's type while it has bosses", async () => {
        const raid = await createRaid();
        await createBoss(raid.id);
        await expect(
          prisma.instance.update({
            where: { id: raid.id },
            data: { type: InstanceType.DUNGEON },
          }),
        ).rejects.toThrow();
      });
    });

    describe('item_source', () => {
      it('stores a dungeon source and a raid boss source', async () => {
        await createDungeonSource();
        const boss = await createBoss((await createRaid()).id);
        await prisma.itemSource.create({
          data: { type: InstanceType.RAID, raidBossId: boss.id },
        });
        expect(await prisma.itemSource.count()).toBe(2);
      });

      it('rejects a dungeon source that points at a raid', async () => {
        const raid = await createRaid();
        await expect(
          prisma.itemSource.create({
            data: {
              type: InstanceType.DUNGEON,
              instanceId: raid.id,
              instanceType: InstanceType.DUNGEON,
            },
          }),
        ).rejects.toMatchObject({ code: 'P2003' });
      });

      it('rejects a dungeon source whose instance type is not DUNGEON', async () => {
        const raid = await createRaid();
        await expect(
          prisma.itemSource.create({
            data: {
              type: InstanceType.DUNGEON,
              instanceId: raid.id,
              instanceType: InstanceType.RAID,
            },
          }),
        ).rejects.toThrow(/item_source_dungeon_or_raid_boss/);
      });

      it('rejects a dungeon source without its instance type', async () => {
        const dungeon = await createDungeon();
        await expect(
          prisma.itemSource.create({
            data: { type: InstanceType.DUNGEON, instanceId: dungeon.id },
          }),
        ).rejects.toThrow(/item_source_dungeon_or_raid_boss/);
      });

      it('rejects a dungeon source that also names a raid boss', async () => {
        const dungeon = await createDungeon();
        const boss = await createBoss((await createRaid()).id);
        await expect(
          prisma.itemSource.create({
            data: {
              type: InstanceType.DUNGEON,
              instanceId: dungeon.id,
              instanceType: InstanceType.DUNGEON,
              raidBossId: boss.id,
            },
          }),
        ).rejects.toThrow(/item_source_dungeon_or_raid_boss/);
      });

      it('rejects a raid source without a boss', async () => {
        await expect(
          prisma.itemSource.create({ data: { type: InstanceType.RAID } }),
        ).rejects.toThrow(/item_source_dungeon_or_raid_boss/);
      });

      it('rejects a second source for the same dungeon', async () => {
        const source = await createDungeonSource();
        await expect(
          prisma.itemSource.create({
            data: {
              type: InstanceType.DUNGEON,
              instanceId: source.instanceId,
              instanceType: InstanceType.DUNGEON,
            },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('rejects a second source for the same boss', async () => {
        const boss = await createBoss((await createRaid()).id);
        await prisma.itemSource.create({
          data: { type: InstanceType.RAID, raidBossId: boss.id },
        });
        await expect(
          prisma.itemSource.create({
            data: { type: InstanceType.RAID, raidBossId: boss.id },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it("blocks changing a dungeon's type while it has a source", async () => {
        const source = await createDungeonSource();
        await expect(
          prisma.instance.update({
            where: { id: source.instanceId! },
            data: { type: InstanceType.RAID },
          }),
        ).rejects.toThrow();
      });

      it('refuses to delete a dungeon that is a source', async () => {
        const source = await createDungeonSource();
        await expect(
          prisma.instance.delete({ where: { id: source.instanceId! } }),
        ).rejects.toThrow();
      });
    });

    describe('item', () => {
      let sourceId: number;

      beforeEach(async () => {
        sourceId = (await createDungeonSource()).id;
      });

      // A valid item per slot group; the tests below break one rule at a time.
      const base = {
        name: 'Test item',
        mainStats: [MainStat.INT],
        secondaryStats: [SecondaryStat.CRIT, SecondaryStat.HASTE],
        roles: [] as Role[],
        importedFrom: ImportedFrom.PRE_RELEASE,
      };
      const valid: Record<
        string,
        Omit<Prisma.ItemUncheckedCreateInput, 'id' | 'sourceId'>
      > = {
        armor: { ...base, slot: ItemSlot.CHEST, armorType: ArmorType.CLOTH },
        'one-handed weapon': {
          ...base,
          slot: ItemSlot.MAINHAND,
          weaponType: WeaponType.DAGGER,
        },
        'two-handed weapon': {
          ...base,
          slot: ItemSlot.TWOHAND,
          weaponType: WeaponType.BOW,
        },
        'off-hand': {
          ...base,
          slot: ItemSlot.OFFHAND,
          offhandType: OffhandType.SHIELD,
        },
        trinket: {
          ...base,
          slot: ItemSlot.TRINKET,
          roles: [Role.HEALER, Role.DPS_RANGED],
        },
        neck: { ...base, slot: ItemSlot.NECK },
      };

      let nextId = 1;
      const create = (
        data: Omit<Prisma.ItemUncheckedCreateInput, 'id' | 'sourceId'>,
      ) => prisma.item.create({ data: { ...data, id: nextId++, sourceId } });

      it.each(Object.entries(valid))('stores a valid %s', async (_, data) => {
        await expect(create(data)).resolves.toMatchObject(data);
      });

      it.each([
        ['armor without an armor type', { ...valid.armor, armorType: null }],
        [
          'armor with a weapon type',
          { ...valid.armor, weaponType: WeaponType.DAGGER },
        ],
        [
          'a weapon without a weapon type',
          { ...valid['one-handed weapon'], weaponType: null },
        ],
        [
          'a weapon with an armor type',
          { ...valid['two-handed weapon'], armorType: ArmorType.MAIL },
        ],
        [
          'an off-hand without an off-hand type',
          { ...valid['off-hand'], offhandType: null },
        ],
        [
          'a neck with an armor type',
          { ...valid.neck, armorType: ArmorType.PLATE },
        ],
        [
          'a trinket with an off-hand type',
          { ...valid.trinket, offhandType: OffhandType.OFFHAND },
        ],
      ])('rejects %s', async (_, data) => {
        await expect(create(data)).rejects.toThrow(
          /item_type_columns_match_slot/,
        );
      });

      it.each([
        [
          'a two-handed weapon in the main hand',
          ItemSlot.MAINHAND,
          WeaponType.STAFF,
        ],
        ['a ranged weapon in the main hand', ItemSlot.MAINHAND, WeaponType.GUN],
        [
          'a one-handed weapon in the two-hand slot',
          ItemSlot.TWOHAND,
          WeaponType.SWORD1H,
        ],
        ['a wand in the two-hand slot', ItemSlot.TWOHAND, WeaponType.WAND],
      ])('rejects %s', async (_, slot, weaponType) => {
        await expect(create({ ...base, slot, weaponType })).rejects.toThrow(
          /item_weapon_type_matches_slot/,
        );
      });

      it('rejects a trinket without roles', async () => {
        await expect(create({ ...valid.trinket, roles: [] })).rejects.toThrow(
          /item_roles_only_on_trinkets/,
        );
      });

      it('rejects roles on an item that is not a trinket', async () => {
        await expect(
          create({ ...valid.neck, roles: [Role.TANK] }),
        ).rejects.toThrow(/item_roles_only_on_trinkets/);
      });

      it('rejects a source that does not exist', async () => {
        await expect(
          prisma.item.create({
            data: { ...valid.neck, id: 9_999, sourceId: 999_999 },
          }),
        ).rejects.toMatchObject({ code: 'P2003' });
      });

      it('refuses to delete a source that still has items', async () => {
        await create(valid.neck);
        await expect(
          prisma.itemSource.delete({ where: { id: sourceId } }),
        ).rejects.toThrow();
      });

      // The client's types block NULL lists, so this goes through SQL to check
      // the database itself. Values are bound parameters.
      it.each(['main_stats', 'secondary_stats', 'roles'])(
        'rejects a NULL %s list',
        async (column) => {
          const value = (name: string, fallback: string) =>
            column === name ? null : fallback;
          await expect(prisma.$executeRaw`
        INSERT INTO item (id, source_id, name, slot, main_stats, secondary_stats, roles, imported_from)
        VALUES (${nextId++}, ${sourceId}, 'Raw', 'NECK',
                ${value('main_stats', '{INT}')}::main_stat[],
                ${value('secondary_stats', '{CRIT}')}::secondary_stat[],
                ${value('roles', '{}')}::role[], 'MANUAL')`).rejects.toThrow();
        },
      );
    });
  },
);

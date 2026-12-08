import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MainStat,
  OffhandType,
  PrismaClient,
  Role,
  WeaponType,
} from '../../src/generated/prisma/client';

// Constraint tests for character_class and spec (docs/data-model.md#game-data):
// each one writes a row the database must reject. Talks to Prisma directly,
// without booting Nest, because only the schema is under test.
describe.skipIf(!process.env.DATABASE_URL)(
  'character_class and spec constraints',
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
      await prisma.spec.deleteMany();
      await prisma.characterClass.deleteMany();
    });

    const druid = { name: 'Druid', blizzardClassId: 11 };
    const balance = {
      blizzardSpecId: 102,
      name: 'Balance',
      role: Role.DPS_RANGED,
      mainStat: MainStat.INT,
      weaponTypes: [WeaponType.STAFF, WeaponType.MACE1H],
      offhandTypes: [OffhandType.OFFHAND],
    };

    it('stores a valid class with a spec', async () => {
      const created = await prisma.characterClass.create({
        data: { ...druid, specs: { create: [balance] } },
        include: { specs: true },
      });
      expect(created.specs).toHaveLength(1);
      expect(created.specs[0]).toMatchObject(balance);
    });

    describe('character_class', () => {
      it('rejects a duplicate name', async () => {
        await prisma.characterClass.create({ data: druid });
        await expect(
          prisma.characterClass.create({
            data: { name: 'Druid', blizzardClassId: 99 },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('rejects a duplicate Blizzard class ID', async () => {
        await prisma.characterClass.create({ data: druid });
        await expect(
          prisma.characterClass.create({
            data: { name: 'Not a druid', blizzardClassId: 11 },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('refuses to delete a class that still has specs', async () => {
        const { id } = await prisma.characterClass.create({
          data: { ...druid, specs: { create: [balance] } },
        });
        await expect(
          prisma.characterClass.delete({ where: { id } }),
        ).rejects.toThrow();
        expect(await prisma.spec.count()).toBe(1);
      });
    });

    describe('spec', () => {
      it('rejects a duplicate Blizzard spec ID', async () => {
        const { id: classId } = await prisma.characterClass.create({
          data: druid,
        });
        await prisma.spec.create({ data: { ...balance, classId } });
        await expect(
          prisma.spec.create({ data: { ...balance, classId, name: 'Feral' } }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('rejects the same name twice within a class', async () => {
        const { id: classId } = await prisma.characterClass.create({
          data: druid,
        });
        await prisma.spec.create({ data: { ...balance, classId } });
        await expect(
          prisma.spec.create({
            data: { ...balance, classId, blizzardSpecId: 103 },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('allows the same name in different classes', async () => {
        const paladin = await prisma.characterClass.create({
          data: { name: 'Paladin', blizzardClassId: 2 },
        });
        const priest = await prisma.characterClass.create({
          data: { name: 'Priest', blizzardClassId: 5 },
        });
        const holy = { ...balance, name: 'Holy', role: Role.HEALER };
        await prisma.spec.create({
          data: { ...holy, classId: paladin.id, blizzardSpecId: 65 },
        });
        await prisma.spec.create({
          data: { ...holy, classId: priest.id, blizzardSpecId: 257 },
        });
        expect(await prisma.spec.count()).toBe(2);
      });

      it('rejects a class that does not exist', async () => {
        await expect(
          prisma.spec.create({ data: { ...balance, classId: 999_999 } }),
        ).rejects.toMatchObject({ code: 'P2003' });
      });

      // The generated client's types already block the next cases, so they go
      // through SQL to check the database itself. Values are bound parameters.
      async function insertSpec(
        column: string,
        value: string | null,
      ): Promise<unknown> {
        const { id: classId } = await prisma.characterClass.create({
          data: druid,
        });
        const role = column === 'role' ? value : 'TANK';
        const weaponTypes = column === 'weapon_types' ? value : '{STAFF}';
        const offhandTypes = column === 'offhand_types' ? value : '{}';
        return prisma.$executeRaw`
        INSERT INTO spec (blizzard_spec_id, class_id, name, role, main_stat, weapon_types, offhand_types)
        VALUES (104, ${classId}, 'Guardian', ${role}::role, 'AGI',
                ${weaponTypes}::weapon_type[], ${offhandTypes}::offhand_type[])`;
      }

      it('accepts a valid row written with SQL', async () => {
        await expect(insertSpec('role', 'TANK')).resolves.toBe(1);
      });

      it('rejects a role outside the enum', async () => {
        await expect(insertSpec('role', 'DPS')).rejects.toThrow();
      });

      it('rejects a weapon type outside the enum', async () => {
        await expect(
          insertSpec('weapon_types', '{STAFF,SPOON}'),
        ).rejects.toThrow();
      });

      it('rejects a NULL weapon type list', async () => {
        await expect(insertSpec('weapon_types', null)).rejects.toThrow();
      });

      it('rejects a NULL off-hand type list', async () => {
        await expect(insertSpec('offhand_types', null)).rejects.toThrow();
      });
    });
  },
);

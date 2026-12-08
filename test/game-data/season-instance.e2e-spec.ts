import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  InstanceType,
  PrismaClient,
  SeasonStatus,
} from '../../src/generated/prisma/client';

// Constraint tests for expansion, season, instance, season_instance and
// data_version (docs/data-model.md#game-data): each one writes a row the
// database must reject. The CHECKs and the partial index are hand-written in
// the migration, so these tests are the only thing guarding them.
describe.skipIf(!process.env.DATABASE_URL)(
  'season and instance constraints',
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
      await prisma.seasonInstance.deleteMany();
      await prisma.season.deleteMany();
      await prisma.instance.deleteMany();
      await prisma.expansion.deleteMany();
    });

    const midnight = {
      code: 'MN',
      name: 'Midnight',
      sortOrder: 12,
      maxLevel: 90,
    };
    const flood = {
      code: 'FLOOD',
      type: InstanceType.DUNGEON,
      name: 'Operation: Floodgate',
    };

    async function createSeason(data: {
      code: string;
      isCurrent?: boolean;
      status?: SeasonStatus;
      startsAt?: Date;
      endsAt?: Date;
    }) {
      const expansion = await prisma.expansion.upsert({
        where: { code: midnight.code },
        create: midnight,
        update: {},
      });
      return prisma.season.create({
        data: { shortName: data.code, expansionId: expansion.id, ...data },
      });
    }

    it('stores a season with its instance rotation', async () => {
      const season = await createSeason({ code: 'MNS1', isCurrent: true });
      const instance = await prisma.instance.create({ data: flood });
      await prisma.seasonInstance.create({
        data: { seasonId: season.id, instanceId: instance.id },
      });

      const loaded = await prisma.season.findUniqueOrThrow({
        where: { code: 'MNS1' },
        include: { instances: { include: { instance: true } } },
      });
      expect(loaded.status).toBe(SeasonStatus.ACTIVE);
      expect(loaded.instances.map((link) => link.instance.code)).toEqual([
        'FLOOD',
      ]);
    });

    describe('expansion', () => {
      it('rejects a duplicate code', async () => {
        await prisma.expansion.create({ data: midnight });
        await expect(
          prisma.expansion.create({ data: { ...midnight, name: 'Other' } }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('refuses to delete an expansion that still has seasons', async () => {
        await createSeason({ code: 'MNS1' });
        await expect(
          prisma.expansion.delete({ where: { code: 'MN' } }),
        ).rejects.toThrow();
      });
    });

    describe('season', () => {
      it('rejects a duplicate code', async () => {
        await createSeason({ code: 'MNS1' });
        await expect(createSeason({ code: 'MNS1' })).rejects.toMatchObject({
          code: 'P2002',
        });
      });

      it('rejects an expansion that does not exist', async () => {
        await expect(
          prisma.season.create({
            data: { code: 'MNS1', shortName: 'S1', expansionId: 999_999 },
          }),
        ).rejects.toMatchObject({ code: 'P2003' });
      });

      it('allows any number of seasons that are not current', async () => {
        await createSeason({ code: 'MNS1' });
        await createSeason({ code: 'MNS2' });
        await createSeason({ code: 'MNS3', isCurrent: true });
        expect(await prisma.season.count()).toBe(3);
      });

      it('rejects a second current season', async () => {
        await createSeason({ code: 'MNS1', isCurrent: true });
        await expect(
          createSeason({ code: 'MNS2', isCurrent: true }),
        ).rejects.toThrow();
      });

      it('switches the current season inside one transaction', async () => {
        await createSeason({ code: 'MNS1', isCurrent: true });
        await createSeason({ code: 'MNS2' });
        // Unset the old one first: the index is checked after each statement.
        await prisma.$transaction([
          prisma.season.update({
            where: { code: 'MNS1' },
            data: { isCurrent: false },
          }),
          prisma.season.update({
            where: { code: 'MNS2' },
            data: { isCurrent: true },
          }),
        ]);
        const current = await prisma.season.findMany({
          where: { isCurrent: true },
        });
        expect(current.map((s) => s.code)).toEqual(['MNS2']);
      });

      it('rejects a current season that is frozen', async () => {
        await expect(
          createSeason({
            code: 'MNS1',
            isCurrent: true,
            status: SeasonStatus.FROZEN,
          }),
        ).rejects.toThrow(/season_current_not_frozen/);
      });

      it('allows a frozen season that is not current', async () => {
        await expect(
          createSeason({ code: 'MNS1', status: SeasonStatus.FROZEN }),
        ).resolves.toMatchObject({ status: SeasonStatus.FROZEN });
      });

      it('rejects an end date that is not after the start date', async () => {
        const day = new Date('2026-03-03T00:00:00Z');
        await expect(
          createSeason({ code: 'MNS1', startsAt: day, endsAt: day }),
        ).rejects.toThrow(/season_ends_after_start/);
      });

      it('allows open-ended seasons', async () => {
        await createSeason({
          code: 'MNS1',
          startsAt: new Date('2026-03-03T00:00:00Z'),
        });
        await createSeason({ code: 'MNS2' });
        expect(await prisma.season.count()).toBe(2);
      });
    });

    describe('instance', () => {
      it('rejects a duplicate code', async () => {
        await prisma.instance.create({ data: flood });
        await expect(
          prisma.instance.create({ data: { ...flood, name: 'Other' } }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });

      it('rejects a duplicate Blizzard journal ID but allows several without one', async () => {
        await prisma.instance.create({
          data: { ...flood, blizzardJournalId: 1298 },
        });
        await expect(
          prisma.instance.create({
            data: { ...flood, code: 'OTHER', blizzardJournalId: 1298 },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });

        await prisma.instance.create({ data: { ...flood, code: 'NOID1' } });
        await prisma.instance.create({ data: { ...flood, code: 'NOID2' } });
        expect(
          await prisma.instance.count({ where: { blizzardJournalId: null } }),
        ).toBe(2);
      });
    });

    describe('season_instance', () => {
      it('rejects the same instance twice in one season', async () => {
        const season = await createSeason({ code: 'MNS1' });
        const instance = await prisma.instance.create({ data: flood });
        const link = { seasonId: season.id, instanceId: instance.id };
        await prisma.seasonInstance.create({ data: link });
        await expect(
          prisma.seasonInstance.create({ data: link }),
        ).rejects.toMatchObject({
          code: 'P2002',
        });
      });

      it('lets an instance come back in a later season', async () => {
        const s1 = await createSeason({ code: 'MNS1' });
        const s2 = await createSeason({ code: 'MNS2' });
        const instance = await prisma.instance.create({ data: flood });
        await prisma.seasonInstance.createMany({
          data: [
            { seasonId: s1.id, instanceId: instance.id },
            { seasonId: s2.id, instanceId: instance.id },
          ],
        });
        expect(await prisma.seasonInstance.count()).toBe(2);
      });

      it('refuses to delete an instance that is still in a rotation', async () => {
        const season = await createSeason({ code: 'MNS1' });
        const instance = await prisma.instance.create({ data: flood });
        await prisma.seasonInstance.create({
          data: { seasonId: season.id, instanceId: instance.id },
        });
        await expect(
          prisma.instance.delete({ where: { id: instance.id } }),
        ).rejects.toThrow();
      });
    });

    describe('data_version', () => {
      it('is created by the migration as a single row', async () => {
        const rows = await prisma.dataVersion.findMany();
        expect(rows.map((row) => row.id)).toEqual([1]);
      });

      it('rejects a second row', async () => {
        await expect(
          prisma.dataVersion.create({ data: { id: 2 } }),
        ).rejects.toThrow(/data_version_single_row/);
      });
    });
  },
);

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.setup';
import {
  InstanceType,
  MainStat,
  OffhandType,
  Role,
  WeaponType,
} from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { resetGameData } from './reset';

// GET /api/meta, /api/expansions, /api/seasons, /api/seasons/:code and
// /api/specs against a small hand-written data set: response shapes, order,
// and that internal columns stay out of the responses.
describe.skipIf(!process.env.DATABASE_URL)('public reference data', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let dataVersion: number;

  const get = (path: string) => request(app.getHttpServer()).get(path);

  beforeAll(async () => {
    app = await createApp({ logger: false });
    await app.init();
    prisma = app.get(PrismaService);
    await resetGameData(prisma);

    // Expansions created out of sort order, to check the ordering.
    const midnight = await prisma.expansion.create({
      data: { code: 'MN', name: 'Midnight', sortOrder: 2, maxLevel: 90 },
    });
    const tww = await prisma.expansion.create({
      data: {
        code: 'TWW',
        name: 'The War Within',
        sortOrder: 1,
        maxLevel: 80,
        imageKey: 'tww',
        slimImageKey: 'tww-slim',
      },
    });
    await prisma.season.create({
      data: { code: 'MNS1', expansionId: midnight.id, shortName: 'Season 1' },
    });
    const current = await prisma.season.create({
      data: {
        code: 'MNS2',
        expansionId: midnight.id,
        shortName: 'Season 2',
        tierName: 'Tier 2',
        isCurrent: true,
        freezeAt: new Date('2027-06-01T00:00:00Z'),
      },
    });
    await prisma.season.create({
      data: {
        code: 'TWWS3',
        expansionId: tww.id,
        shortName: 'Season 3',
        startsAt: new Date('2025-08-12T00:00:00Z'),
      },
    });

    const raid = await prisma.instance.create({
      data: {
        code: 'KTX',
        type: InstanceType.RAID,
        name: 'Kithix Hive',
        blizzardJournalId: 1324,
      },
    });
    await prisma.raidBoss.createMany({
      data: [
        { instanceId: raid.id, code: 'SECOND', name: 'Second', sortOrder: 2 },
        { instanceId: raid.id, code: 'FIRST', name: 'First', sortOrder: 1 },
      ],
    });
    const flood = await prisma.instance.create({
      data: {
        code: 'FLOOD',
        type: InstanceType.DUNGEON,
        name: 'Operation: Floodgate',
        shortName: 'Floodgate',
        imageKey: 'flood',
      },
    });
    await prisma.instance.create({
      data: { code: 'OTHER', type: InstanceType.DUNGEON, name: 'Not in MNS2' },
    });
    await prisma.seasonInstance.createMany({
      data: [
        { seasonId: current.id, instanceId: raid.id },
        { seasonId: current.id, instanceId: flood.id },
      ],
    });

    // Classes and specs, also created out of order.
    await prisma.characterClass.create({
      data: {
        name: 'Druid',
        blizzardClassId: 11,
        specs: {
          create: [
            {
              blizzardSpecId: 105,
              name: 'Restoration',
              role: Role.HEALER,
              mainStat: MainStat.INT,
              weaponTypes: [WeaponType.STAFF],
              // Prisma would send NULL for a missing list; the column is NOT NULL.
              offhandTypes: [],
            },
            {
              blizzardSpecId: 102,
              name: 'Balance',
              role: Role.DPS_RANGED,
              mainStat: MainStat.INT,
              weaponTypes: [WeaponType.STAFF, WeaponType.MACE1H],
              offhandTypes: [OffhandType.OFFHAND],
            },
          ],
        },
      },
    });
    await prisma.characterClass.create({
      data: { name: 'Warrior', blizzardClassId: 1 },
    });

    dataVersion = Number(
      (await prisma.dataVersion.findUniqueOrThrow({ where: { id: 1 } }))
        .version,
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/meta returns the data version and the current season', async () => {
    const response = await get('/api/meta').expect(200);

    expect(response.body).toEqual({ dataVersion, currentSeason: 'MNS2' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('GET /api/expansions lists expansions by sort order', async () => {
    const response = await get('/api/expansions').expect(200);

    expect(response.body).toEqual([
      {
        code: 'TWW',
        name: 'The War Within',
        imageKey: 'tww',
        slimImageKey: 'tww-slim',
        maxLevel: 80,
      },
      {
        code: 'MN',
        name: 'Midnight',
        imageKey: null,
        slimImageKey: null,
        maxLevel: 90,
      },
    ]);
  });

  it('GET /api/seasons lists seasons by expansion, then code', async () => {
    const response = await get('/api/seasons').expect(200);
    const body = response.body as Array<Record<string, unknown>>;

    expect(body.map((s) => s.code)).toEqual(['TWWS3', 'MNS1', 'MNS2']);
    expect(body[0]).toEqual({
      code: 'TWWS3',
      expansion: 'TWW',
      shortName: 'Season 3',
      tierName: null,
      imageKey: null,
      startsAt: '2025-08-12T00:00:00.000Z',
      endsAt: null,
      isCurrent: false,
      status: 'ACTIVE',
    });
    // Editor-only scheduling stays out of public responses.
    expect(body[2]).not.toHaveProperty('freezeAt');
    expect(body[2]).not.toHaveProperty('id');
  });

  it('GET /api/seasons/:code returns the rotation, dungeons first', async () => {
    const response = await get('/api/seasons/MNS2').expect(200);

    expect(response.body).toMatchObject({
      code: 'MNS2',
      expansion: 'MN',
      tierName: 'Tier 2',
      isCurrent: true,
    });
    expect((response.body as { instances: unknown }).instances).toEqual([
      {
        code: 'FLOOD',
        type: 'DUNGEON',
        name: 'Operation: Floodgate',
        shortName: 'Floodgate',
        imageKey: 'flood',
        bosses: [],
      },
      {
        code: 'KTX',
        type: 'RAID',
        name: 'Kithix Hive',
        shortName: null,
        imageKey: null,
        bosses: [
          { code: 'FIRST', name: 'First' },
          { code: 'SECOND', name: 'Second' },
        ],
      },
    ]);
  });

  it('GET /api/seasons/:code returns 404 for an unknown season', async () => {
    const response = await get('/api/seasons/NOPE').expect(404);

    expect(response.body).toMatchObject({ statusCode: 404 });
  });

  it.each(['mns2', 'MNS2;DROP', 'A'.repeat(17), '%27%20OR%201%3D1'])(
    'GET /api/seasons/:code rejects the malformed code %s with 400',
    async (code) => {
      await get(`/api/seasons/${code}`).expect(400);
    },
  );

  it('GET /api/specs lists classes and their specs by Blizzard ID', async () => {
    const response = await get('/api/specs').expect(200);

    expect(response.body).toEqual([
      { blizzardClassId: 1, name: 'Warrior', specs: [] },
      {
        blizzardClassId: 11,
        name: 'Druid',
        specs: [
          {
            blizzardSpecId: 102,
            name: 'Balance',
            role: 'DPS_RANGED',
            mainStat: 'INT',
            weaponTypes: ['STAFF', 'MACE1H'],
            offhandTypes: ['OFFHAND'],
          },
          {
            blizzardSpecId: 105,
            name: 'Restoration',
            role: 'HEALER',
            mainStat: 'INT',
            weaponTypes: ['STAFF'],
            offhandTypes: [],
          },
        ],
      },
    ]);
  });
});

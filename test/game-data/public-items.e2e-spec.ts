import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  legacyData,
  seedLegacyData,
  type LegacyItem,
} from '../../scripts/seed/seed-legacy';
import { createApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import { resetGameData } from './reset';

// GET /api/seasons/:code/items against the full legacy seed: for every
// season, the response must equal the frontend's own gear-store.json items
// for that season's rotation. This is the guarantee that lets the frontend
// switch to the API with few changes.

// What the seed doesn't store (miscType) can't come back.
function normalize(item: LegacyItem & { miscType?: string }) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { miscType, ...rest } = item;
  return rest;
}

const sourceInstance = (item: LegacyItem) =>
  typeof item.lootSource === 'string' ? item.lootSource : item.lootSource.raid;

describe.skipIf(!process.env.DATABASE_URL)(
  'GET /api/seasons/:code/items',
  () => {
    let app: INestApplication<App>;

    const get = (path: string) => request(app.getHttpServer()).get(path);

    beforeAll(async () => {
      app = await createApp({ logger: false });
      await app.init();
      const prisma = app.get(PrismaService);
      await resetGameData(prisma);
      await seedLegacyData(prisma, legacyData);
    });

    afterAll(async () => {
      await app.close();
    });

    const ref = legacyData.reference;
    const allItems = [...legacyData.items, ...legacyData.manualItems];

    it.each(Object.keys(ref.seasons))(
      'returns exactly the legacy items of season %s',
      async (season) => {
        const rotation = new Set([
          ...(new Map(Object.entries(ref.seasonDungeons)).get(season) ?? []),
          ...(new Map(Object.entries(ref.seasonRaids)).get(season) ?? []),
        ]);
        const expected = allItems
          .filter((item) => rotation.has(sourceInstance(item)))
          .map(normalize)
          .sort((a, b) => a.itemId - b.itemId);

        const response = await get(`/api/seasons/${season}/items`).expect(200);

        expect(expected.length).toBeGreaterThan(0);
        expect(response.body).toEqual(expected);
        expect(response.headers['cache-control']).toBe('no-store');
      },
    );

    it('never returns internal columns', async () => {
      const response = await get('/api/seasons/MNS2/items').expect(200);
      const keys = new Set(
        (response.body as object[]).flatMap((item) => Object.keys(item)),
      );

      for (const internal of [
        'id',
        'sourceId',
        'sourcePayload',
        'importedFrom',
      ]) {
        expect(keys).not.toContain(internal);
      }
    });

    it('returns 404 for an unknown season and 400 for a malformed one', async () => {
      await get('/api/seasons/NOPE/items').expect(404);
      await get('/api/seasons/mns2/items').expect(400);
    });
  },
);

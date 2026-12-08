import { INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCESS_POLICY_KEY } from '../src/auth/access-policy.decorator';
import { createApp, GLOBAL_PREFIX } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetGameData } from './game-data/reset';

// Expected status per route and actor (docs/testing.md). Every route the app
// exposes must appear here, and must declare an access policy. More actors
// (user A, user B, editor, admin) join when auth lands in phase 3.
// Routes with parameters are called with the path in `sample`, which points
// at the fixture data created in beforeAll.
type Actor = 'anonymous';
type Expectation = Record<Actor, number> & { sample?: string };
const matrix: Record<string, Expectation> = {
  'GET /api/health': { anonymous: 200 },
  'GET /api/meta': { anonymous: 200 },
  'GET /api/expansions': { anonymous: 200 },
  'GET /api/seasons': { anonymous: 200 },
  'GET /api/seasons/:code': { anonymous: 200, sample: '/api/seasons/MXS1' },
  'GET /api/seasons/:code/items': {
    anonymous: 200,
    sample: '/api/seasons/MXS1/items',
  },
  'GET /api/specs': { anonymous: 200 },
};

interface Route {
  key: string;
  method: string;
  path: string;
  hasPolicy: boolean;
}

function discoverRoutes(app: INestApplication): Route[] {
  const routes: Route[] = [];
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as (new () => object) | null;
      if (!controller) continue;

      const prototype = controller.prototype as object;
      const controllerPath = String(
        Reflect.getMetadata(PATH_METADATA, controller) ?? '',
      );
      const classPolicy: unknown = Reflect.getMetadata(
        ACCESS_POLICY_KEY,
        controller,
      );

      for (const name of Object.getOwnPropertyNames(prototype)) {
        const handler: unknown = Object.getOwnPropertyDescriptor(
          prototype,
          name,
        )?.value;
        if (name === 'constructor' || typeof handler !== 'function') continue;

        const methodPath = Reflect.getMetadata(PATH_METADATA, handler) as
          string | undefined;
        if (methodPath === undefined) continue;

        const method =
          RequestMethod[
            Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod
          ];
        const path = `/${[GLOBAL_PREFIX, controllerPath, methodPath]
          .map((part) => part.replace(/^\/+|\/+$/g, ''))
          .filter(Boolean)
          .join('/')}`;
        routes.push({
          key: `${method} ${path}`,
          method,
          path,
          hasPolicy:
            Reflect.getMetadata(ACCESS_POLICY_KEY, handler) !== undefined ||
            classPolicy !== undefined,
        });
      }
    }
  }
  return routes;
}

describe('authorization matrix', () => {
  let app: INestApplication<App>;
  let routes: Route[];

  beforeAll(async () => {
    app = await createApp({ logger: false });
    await app.init();
    routes = discoverRoutes(app);

    // Minimal game data, so routes with a season code find one.
    if (process.env.DATABASE_URL) {
      const prisma = app.get(PrismaService);
      await resetGameData(prisma);
      await prisma.expansion.create({
        data: {
          code: 'MX',
          name: 'Matrix',
          sortOrder: 1,
          maxLevel: 90,
          seasons: { create: { code: 'MXS1', shortName: 'Season 1' } },
        },
      });
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds the app routes', () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it('every route declares an access policy', () => {
    const undeclared = routes.filter((r) => !r.hasPolicy).map((r) => r.key);
    expect(undeclared).toEqual([]);
  });

  it('every route has an entry in the matrix, and vice versa', () => {
    expect(routes.map((r) => r.key).sort()).toEqual(Object.keys(matrix).sort());
  });

  // Most routes read the database.
  it.skipIf(!process.env.DATABASE_URL)(
    'every route returns the expected status for each actor',
    async () => {
      for (const route of routes) {
        const expected = matrix[route.key];
        const response = await request(app.getHttpServer())[
          route.method.toLowerCase() as 'get'
        ](expected.sample ?? route.path);
        expect({
          route: route.key,
          actor: 'anonymous',
          status: response.status,
        }).toEqual({
          route: route.key,
          actor: 'anonymous',
          status: expected.anonymous,
        });
      }
    },
  );
});

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

export const GLOBAL_PREFIX = 'api';

// Shared by main.ts, the OpenAPI export and the e2e tests, so they all run
// the same app configuration.
export async function createApp(
  options: { logger?: false | ('error' | 'warn' | 'log')[] } = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    ...options,
  });
  app.setGlobalPrefix(GLOBAL_PREFIX);
  app.use(helmet());
  // No API response may be cached by browsers or CDNs (docs/api.md). Set for
  // every route here, so a new route can't forget it.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Global body limit (docs/security.md, A06). Import uploads get their own.
  app.useBodyParser('json', { limit: '100kb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
  return app;
}

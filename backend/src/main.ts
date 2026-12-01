import { setDefaultResultOrder } from 'dns';
setDefaultResultOrder('ipv4first');

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { mkdirSync } from 'fs';
import { AppModule } from './app.module';
import { ErrorLogFilter } from './common/error-log.filter';
import { PrismaService } from './prisma/prisma.service';
import { getPublicDir, getUploadDir } from './upload/upload-path';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://comiu.link',
  'https://www.comiu.link',
  'https://comiu.vercel.app',
];

const VERCEL_PREVIEW_ORIGIN_PATTERN =
  /^https:\/\/comiu(?:-[a-z0-9-]+)?-ktgw-s-projects\.vercel\.app$/;

async function bootstrap() {
  const billingKey = process.env.STRIPE_BILLING_SECRET_KEY ?? '';
  if (billingKey.startsWith('sk_test_') && process.env.NODE_ENV === 'production') {
    throw new Error(
      '[FATAL] STRIPE_BILLING_SECRET_KEY がテストキーです。本番環境では sk_live_ キーを設定してください。',
    );
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  const frontendUrl = (
    process.env.FRONTEND_URL ?? 'http://localhost:3000'
  ).trim();
  const extraOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    frontendUrl,
    ...extraOrigins,
  ]);
  app.enableCors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.has(origin) ||
        VERCEL_PREVIEW_ORIGIN_PATTERN.test(origin)
      ) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  });
  const prisma = app.get(PrismaService);
  app.useGlobalFilters(new ErrorLogFilter(prisma));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const publicDir = getPublicDir();
  const uploadDir = getUploadDir();
  if (join(publicDir, 'uploads') !== uploadDir) {
    throw new Error(
      'UPLOAD_DIR must be the uploads directory directly under PUBLIC_DIR',
    );
  }
  mkdirSync(uploadDir, { recursive: true });
  app.useStaticAssets(publicDir);
  await app.listen(process.env.PORT ?? 3001);
}
void bootstrap();

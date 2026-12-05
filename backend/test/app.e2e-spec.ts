// Use integration_test DB (same as integration.e2e-spec.ts) — saas_db requires
// a local 'saas' user that is not provisioned in the dev environment.
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/integration_test';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-me';
process.env.NODE_ENV = 'test';

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('AppModule (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('starts the application and returns 404 for an unknown route', () => {
    return request(app.getHttpServer()).get('/unknown-route').expect(404);
  });

  afterAll(async () => {
    await app.close();
  });
});

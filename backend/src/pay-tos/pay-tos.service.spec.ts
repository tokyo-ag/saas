import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PayTosService } from './pay-tos.service';
import { PrismaService } from '../prisma/prisma.service';

function makeMockPrisma() {
  const versions: any[] = [];
  const consents: any[] = [];
  let idSeq = 0;
  const nextId = () => `id-${++idSeq}`;

  const payTosVersion: any = {
    findFirst: jest.fn(async ({ where }: any) => {
      return versions.find((v) => {
        if (where.isCurrent !== undefined && v.isCurrent !== where.isCurrent) return false;
        if (where.status !== undefined && v.status !== where.status) return false;
        if (where.id !== undefined && v.id !== where.id) return false;
        if (where.OR) return where.OR.some((c: any) => (c.id && v.id === c.id) || (c.version && v.version === c.version));
        return true;
      }) ?? null;
    }),
    findUnique: jest.fn(async ({ where }: any) => {
      if (where.id) return versions.find((v) => v.id === where.id) ?? null;
      if (where.version) return versions.find((v) => v.version === where.version) ?? null;
      return null;
    }),
    findMany: jest.fn(async ({ where }: any = {}) => {
      return versions.filter((v) => {
        if (!where) return true;
        if (where.status && v.status !== where.status) return false;
        return true;
      });
    }),
    create: jest.fn(async ({ data }: any) => {
      const v = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
      versions.push(v);
      return v;
    }),
    update: jest.fn(async ({ where, data }: any) => {
      const idx = versions.findIndex((v) => v.id === where.id);
      if (idx < 0) throw new Error('not found');
      versions[idx] = { ...versions[idx], ...data, updatedAt: new Date() };
      return versions[idx];
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      let count = 0;
      versions.forEach((v, i) => {
        if (where.isCurrent !== undefined && v.isCurrent !== where.isCurrent) return;
        versions[i] = { ...v, ...data };
        count++;
      });
      return { count };
    }),
  };

  const payTosConsent: any = {
    findUnique: jest.fn(async ({ where }: any) => {
      return consents.find((c) =>
        c.tenantId === where.tenantId_tosVersionId?.tenantId &&
        c.tosVersionId === where.tenantId_tosVersionId?.tosVersionId
      ) ?? null;
    }),
    create: jest.fn(async ({ data }: any) => {
      const c = { id: nextId(), ...data, agreedAt: new Date() };
      consents.push(c);
      return c;
    }),
    findMany: jest.fn(async () => consents),
  };

  return {
    payTosVersion,
    payTosConsent,
    $transaction: jest.fn(async (fn: any) => fn({ payTosVersion, payTosConsent })),
    _versions: versions,
    _consents: consents,
  };
}

describe('PayTosService', () => {
  let service: PayTosService;
  let prisma: ReturnType<typeof makeMockPrisma>;

  beforeEach(async () => {
    prisma = makeMockPrisma();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PayTosService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get<PayTosService>(PayTosService);
  });

  // ─── バージョン作成 ──────────────────────────────────────────────────────────

  describe('createVersion', () => {
    it('DRAFTバージョンを作成できる', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: 'テスト規約' });
      expect(v.version).toBe('1.0');
      expect(v.status).toBe('DRAFT');
      expect(v.isCurrent).toBe(false);
      expect(v.contentHash).toHaveLength(64);
    });

    it('同一バージョン番号でConflictException', async () => {
      await service.createVersion({ version: '1.0', title: 'v1.0', content: 'コンテンツ' });
      await expect(service.createVersion({ version: '1.0', title: 'v1.0 again', content: 'xxx' }))
        .rejects.toThrow(ConflictException);
    });
  });

  // ─── 下書き更新・公開後変更禁止 ─────────────────────────────────────────────

  describe('updateDraftVersion', () => {
    it('DRAFT は更新できる', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: '旧' });
      const updated = await service.updateDraftVersion(v.id, { title: '更新タイトル', content: '新規約本文' });
      expect(updated.title).toBe('更新タイトル');
    });

    it('PUBLISHED は更新不可（ForbiddenException）', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: 'テスト' });
      await service.publishVersion(v.id);
      await expect(service.updateDraftVersion(v.id, { title: 'NG' }))
        .rejects.toThrow(ForbiddenException);
    });
  });

  // ─── 公開・現行切替 ──────────────────────────────────────────────────────────

  describe('publishVersion / setCurrentVersion', () => {
    it('DRAFTをPUBLISHEDにできる', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: 'x' });
      const pub = await service.publishVersion(v.id);
      expect(pub.status).toBe('PUBLISHED');
    });

    it('既存PUBLISHED → 再公開はConflictException', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: 'x' });
      await service.publishVersion(v.id);
      await expect(service.publishVersion(v.id)).rejects.toThrow(ConflictException);
    });

    it('setCurrentVersion: DRAFTはBadRequestException', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: 'x' });
      await expect(service.setCurrentVersion(v.id)).rejects.toThrow(BadRequestException);
    });

    it('setCurrentVersion: 旧isCurrent=true が false になる', async () => {
      const v1 = await service.createVersion({ version: '1.0', title: 'v1.0', content: 'x' });
      await service.publishVersion(v1.id);
      await service.setCurrentVersion(v1.id);

      const v2 = await service.createVersion({ version: '2.0', title: 'v2.0', content: 'y' });
      await service.publishVersion(v2.id);
      await service.setCurrentVersion(v2.id);

      const v1after = prisma._versions.find((v: any) => v.id === v1.id);
      const v2after = prisma._versions.find((v: any) => v.id === v2.id);
      expect(v1after.isCurrent).toBe(false);
      expect(v2after.isCurrent).toBe(true);
    });
  });

  // ─── 同意記録 ───────────────────────────────────────────────────────────────

  async function setupCurrentVersion() {
    const v = await service.createVersion({ version: '1.0', title: 'v1.0', content: '規約' });
    await service.publishVersion(v.id);
    await service.setCurrentVersion(v.id);
    return v;
  }

  describe('recordConsent', () => {
    it('全チェック済みで同意を記録できる', async () => {
      const v = await setupCurrentVersion();
      const result = await service.recordConsent('t1', 'a1', 'admin@test.com', {
        tosVersionId: v.id,
        consentTerms: true,
        consentExternal: true,
        consentRisk: true,
        consentFee: true,
      });
      expect(result.alreadyConsented).toBe(false);
      expect(result.consentId).toBeTruthy();
    });

    it('一部チェック未入力でBadRequestException', async () => {
      const v = await setupCurrentVersion();
      await expect(service.recordConsent('t1', 'a1', 'admin@test.com', {
        tosVersionId: v.id,
        consentTerms: true,
        consentExternal: false,
        consentRisk: true,
        consentFee: true,
      })).rejects.toThrow(BadRequestException);
    });

    it('全チェック未入力でBadRequestException', async () => {
      const v = await setupCurrentVersion();
      await expect(service.recordConsent('t1', 'a1', 'admin@test.com', {
        tosVersionId: v.id,
        consentTerms: false,
        consentExternal: false,
        consentRisk: false,
        consentFee: false,
      })).rejects.toThrow(BadRequestException);
    });

    it('旧バージョンへの同意はBadRequestException', async () => {
      const v1 = await service.createVersion({ version: '1.0', title: 'v1', content: 'x' });
      await service.publishVersion(v1.id);
      // v1をcurrentにした後v2に切り替え
      await service.setCurrentVersion(v1.id);
      const v2 = await service.createVersion({ version: '2.0', title: 'v2', content: 'y' });
      await service.publishVersion(v2.id);
      await service.setCurrentVersion(v2.id);

      await expect(service.recordConsent('t1', 'a1', 'admin@test.com', {
        tosVersionId: v1.id, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true,
      })).rejects.toThrow(BadRequestException);
    });

    it('同一テナント×同一バージョン: 冪等（既存レコード返却）', async () => {
      const v = await setupCurrentVersion();
      const dto = { tosVersionId: v.id, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true };
      const r1 = await service.recordConsent('t1', 'a1', 'admin@test.com', dto);
      const r2 = await service.recordConsent('t1', 'a1', 'admin@test.com', dto);
      expect(r1.consentId).toBe(r2.consentId);
      expect(r2.alreadyConsented).toBe(true);
    });

    it('未公開バージョンへの同意はBadRequestException', async () => {
      const v = await service.createVersion({ version: '1.0', title: 'v1', content: 'x' });
      await expect(service.recordConsent('t1', 'a1', 'e@e.com', {
        tosVersionId: v.id, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true,
      })).rejects.toThrow(BadRequestException);
    });
  });

  // ─── 同意状況確認 ───────────────────────────────────────────────────────────

  describe('getConsentStatus / hasConsentedToCurrent', () => {
    it('現行バージョンなし: hasConsented=false', async () => {
      const status = await service.getConsentStatus('t1');
      expect(status.hasConsented).toBe(false);
      expect(status.version).toBeNull();
    });

    it('現行バージョンあり・未同意: hasConsented=false', async () => {
      const v = await setupCurrentVersion();
      const status = await service.getConsentStatus('t1');
      expect(status.hasConsented).toBe(false);
      expect(status.version).toBe(v.version);
    });

    it('同意済み: hasConsented=true', async () => {
      const v = await setupCurrentVersion();
      await service.recordConsent('t1', 'a1', 'e@e.com', {
        tosVersionId: v.id, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true,
      });
      const status = await service.getConsentStatus('t1');
      expect(status.hasConsented).toBe(true);
      expect(status.agreedAt).not.toBeNull();
    });

    it('hasConsentedToCurrent: 現行バージョンなし→false', async () => {
      expect(await service.hasConsentedToCurrent('t1')).toBe(false);
    });

    it('hasConsentedToCurrent: 未同意→false', async () => {
      await setupCurrentVersion();
      expect(await service.hasConsentedToCurrent('t1')).toBe(false);
    });

    it('hasConsentedToCurrent: 同意済み→true', async () => {
      const v = await setupCurrentVersion();
      await service.recordConsent('t1', 'a1', 'e@e.com', {
        tosVersionId: v.id, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true,
      });
      expect(await service.hasConsentedToCurrent('t1')).toBe(true);
    });

    it('テナント分離: 別テナントの同意は影響しない', async () => {
      const v = await setupCurrentVersion();
      await service.recordConsent('t1', 'a1', 'e@e.com', {
        tosVersionId: v.id, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true,
      });
      expect(await service.hasConsentedToCurrent('t2')).toBe(false);
    });
  });
});

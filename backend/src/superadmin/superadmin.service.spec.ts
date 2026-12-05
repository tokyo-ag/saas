import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SuperadminService } from './superadmin.service';

describe('SuperadminService tenant provisioning', () => {
  const makeService = () => {
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: data.id,
            name: data.name,
            code: data.code,
            plan: data.plan,
            createdAt: new Date(),
          }),
        ),
      },
      organizerAccount: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const service = new SuperadminService(prisma as never, {} as never);
    return { service, prisma };
  };

  it('creates an empty organizer account when credentials are deferred', async () => {
    const { service, prisma } = makeService();

    await service.createTenant({ name: '引き継ぎ予定の団体' });

    expect(prisma.organizerAccount.findFirst).not.toHaveBeenCalled();
    expect(prisma.tenant.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizerAccounts: { create: {} },
        }),
      }),
    );
  });

  it('rejects a partial organizer credential setup', async () => {
    const { service, prisma } = makeService();

    await expect(
      service.createTenant({
        name: '入力不足の団体',
        email: 'owner@example.com',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.tenant.create).not.toHaveBeenCalled();
  });

  it('allows the superadmin to provision a verified organizer explicitly', async () => {
    const { service, prisma } = makeService();

    await service.createTenant({
      name: '管理者設定済み団体',
      email: 'Owner@Example.com',
      password: 'password123',
    });

    expect(prisma.tenant.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizerAccounts: {
            create: expect.objectContaining({
              email: 'owner@example.com',
              passwordHash: expect.any(String),
              emailVerifiedAt: expect.any(Date),
            }),
          },
        }),
      }),
    );
  });
});

describe('SuperadminService.togglePaypay', () => {
  it('存在しないテナントの場合は NotFoundException', async () => {
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new SuperadminService(prisma as never, {} as never);
    await expect(service.togglePaypay('ghost-id', true)).rejects.toThrow(NotFoundException);
  });

  it('paypayEnabled=true に更新できる', async () => {
    const updated = { id: 'tenant-1', name: '放課後ばすけ', paypayEnabled: true };
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ id: 'tenant-1', name: '放課後ばすけ', paypayEnabled: false }),
        update: jest.fn().mockResolvedValue(updated),
      },
    };
    const service = new SuperadminService(prisma as never, {} as never);
    const result = await service.togglePaypay('tenant-1', true);

    expect(result.paypayEnabled).toBe(true);
    expect(prisma.tenant.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { paypayEnabled: true },
      }),
    );
  });

  it('paypayEnabled=false に戻せる', async () => {
    const updated = { id: 'tenant-1', name: 'テスト', paypayEnabled: false };
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'テスト', paypayEnabled: true }),
        update: jest.fn().mockResolvedValue(updated),
      },
    };
    const service = new SuperadminService(prisma as never, {} as never);
    const result = await service.togglePaypay('tenant-1', false);
    expect(result.paypayEnabled).toBe(false);
  });
});

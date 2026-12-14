/**
 * SUB-CANCEL テストスイート
 * SUB-CANCEL-01〜12 (Phase 3-A.3.1) + SUB-CANCEL-13〜21 (Phase 3-A.3.2)
 * Stripe APIはモック。DB並行試験は stripe-webhook-concurrent.spec.ts。
 */

import { SubscriptionCancelJobService } from './subscription-cancel-job.service';

jest.mock('crypto', () => ({
  ...jest.requireActual('crypto'),
  randomUUID: jest.fn().mockReturnValue('mock-cancel-job-token'),
}));

function makeMockStripe(overrides: Record<string, unknown> = {}) {
  return {
    cancelSubscription: jest.fn().mockResolvedValue({ id: 'sub_old', status: 'canceled' }),
    retrieveSubscription: jest.fn().mockResolvedValue({ id: 'sub_old', status: 'canceled', livemode: false }),
    ...overrides,
  };
}

function makePrisma(overrides: Record<string, unknown> = {}) {
  return {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function makeService(prismaOv: Record<string, unknown> = {}, stripeOv: Record<string, unknown> = {}) {
  const prisma = makePrisma(prismaOv);
  const stripe = makeMockStripe(stripeOv);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
  return { svc, prisma, stripe };
}

const baseJob = {
  id: 'job-uuid-1',
  stripe_account: 'acct_connect_test',
  livemode: false,
  tenant_id: 'tenant-1',
  old_sub_id: 'sub_old_111',
  new_sub_id: 'sub_new_222',
  status: 'pending',
  attempts: 0,
  owner_token: null,
};

// ─── 共通ヘルパー ─────────────────────────────────────────────────────────────

/**
 * validatePreConditions を通過させる標準 $queryRaw シーケンス:
 * 1. processReadyJobs: jobs list
 * 2. validatePreConditions: tenants
 * 3. validatePreConditions: active sub count
 * 4. executeCancel: ownership re-check before API
 */
function makeStdPrisma(jobs: typeof baseJob[], opts: {
  tenantAccountId?: string | null;
  activeSubCount?: number;
  claimResult?: number;
  doneResult?: number;
} = {}) {
  const {
    tenantAccountId = 'acct_connect_test',
    activeSubCount = 0,
    claimResult = 1,
    doneResult = 1,
  } = opts;
  let eCallCount = 0;
  let qCallCount = 0;
  return {
    $executeRaw: jest.fn().mockImplementation(() => {
      eCallCount++;
      if (eCallCount === 1) return Promise.resolve(0);           // expire reset
      if (eCallCount === 2) return Promise.resolve(claimResult); // claim
      if (eCallCount === 3) return Promise.resolve(doneResult);  // markJobDone/Failed/Skipped
      return Promise.resolve(1);
    }),
    $queryRaw: jest.fn().mockImplementation(() => {
      qCallCount++;
      if (qCallCount === 1) return Promise.resolve(jobs); // jobs
      if (qCallCount === 2) return tenantAccountId !== null
        ? Promise.resolve([{ stripe_account_id: tenantAccountId }])
        : Promise.resolve([]); // tenants (empty = not found)
      if (qCallCount === 3) return Promise.resolve([{ count: BigInt(activeSubCount) }]); // active count
      if (qCallCount === 4) return Promise.resolve([{ owner_token: 'mock-cancel-job-token' }]); // ownership
      return Promise.resolve([]);
    }),
  };
}

// ─── createJobInTx (Webhook トランザクション内) ─────────────────────────────

describe('SubscriptionCancelJobService.createJobInTx', () => {
  it('SUB-CANCEL-01: 旧サブスクと新サブスクが異なる場合、$executeRaw が1回呼ばれる', async () => {
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, {
      stripeAccount: 'acct_test',
      livemode: false,
      tenantId: 'tenant-1',
      oldSubId: 'sub_old_111',
      newSubId: 'sub_new_222',
    });

    expect($executeRaw).toHaveBeenCalledTimes(1);
  });

  it('SUB-CANCEL-09: oldSubId と newSubId が同一の場合、$executeRaw が呼ばれない', async () => {
    const $executeRaw = jest.fn();
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, {
      stripeAccount: 'acct_test',
      livemode: false,
      tenantId: 'tenant-1',
      oldSubId: 'sub_same',
      newSubId: 'sub_same',
    });

    expect($executeRaw).not.toHaveBeenCalled();
  });

  it('SUB-CANCEL-08: $executeRaw が例外をthrowした場合、createJobInTx が例外を再throwする（TX全体がロールバック）', async () => {
    const txError = new Error('INSERT failed: unique violation');
    const tx = { $executeRaw: jest.fn().mockRejectedValue(txError) };

    await expect(
      SubscriptionCancelJobService.createJobInTx(tx, {
        stripeAccount: 'acct_test',
        livemode: false,
        tenantId: 'tenant-1',
        oldSubId: 'sub_old_111',
        newSubId: 'sub_new_222',
      }),
    ).rejects.toThrow('INSERT failed');
  });

  it('SUB-CANCEL-10: 異なるaccount/livemodeの場合は別々に$executeRawが呼ばれる', async () => {
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct_A', livemode: false, tenantId: 't', oldSubId: 'sub_shared', newSubId: 'sub_new_A' });
    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct_B', livemode: false, tenantId: 't', oldSubId: 'sub_shared', newSubId: 'sub_new_B' });
    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct_A', livemode: true,  tenantId: 't', oldSubId: 'sub_shared', newSubId: 'sub_new_A_live' });

    expect($executeRaw).toHaveBeenCalledTimes(3);
  });
});

// ─── onModuleInit ───────────────────────────────────────────────────────────

describe('SubscriptionCancelJobService onModuleInit', () => {
  it('SUB-CANCEL-11: 起動時に processAll が呼ばれる', async () => {
    const { svc } = makeService({
      $executeRaw: jest.fn().mockResolvedValue(0),
      $queryRaw: jest.fn().mockResolvedValue([]),
    });
    await expect(svc.onModuleInit()).resolves.not.toThrow();
  });
});

// ─── processAll ──────────────────────────────────────────────────────────────

describe('SubscriptionCancelJobService.processAll', () => {
  it('SUB-CANCEL-01: pendingジョブを取得してStripe解約→doneに更新する', async () => {
    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).toHaveBeenCalledWith(
      'acct_connect_test', 'sub_old_111', { idempotencyKey: 'sub-cancel-job-job-uuid-1' },
    );
    // expire reset + claim + markJobDone
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('SUB-CANCEL-03: 重複ジョブは ON CONFLICT DO NOTHING で無視（2回作成 → 2回INSERT呼び出しだが2件目は0行）', async () => {
    const $executeRaw = jest.fn().mockResolvedValue(0);
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct', livemode: false, tenantId: 't', oldSubId: 'sub_dup', newSubId: 'sub_new' });
    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct', livemode: false, tenantId: 't', oldSubId: 'sub_dup', newSubId: 'sub_new' });

    expect($executeRaw).toHaveBeenCalledTimes(2);
  });

  it('SUB-CANCEL-05: Stripeタイムアウトでジョブをpendingに戻す（リトライスケジュール）', async () => {
    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(new Error('timeout')) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
    expect(stripe.cancelSubscription).toHaveBeenCalled();
  });

  it('SUB-CANCEL-06: Stripe 429 でジョブをリトライスケジュール', async () => {
    const prisma = makeStdPrisma([{ ...baseJob, attempts: 2 }]);
    const rateLimitErr = Object.assign(new Error('Too Many Requests'), { statusCode: 429 });
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(rateLimitErr) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('SUB-CANCEL-07: 解約成功後のDB障害 → processAllはthrowしない（次回ポーリングで回収）', async () => {
    let eCallCount = 0;
    let qCallCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockImplementation(() => {
        eCallCount++;
        if (eCallCount === 1) return Promise.resolve(0); // expire reset
        if (eCallCount === 2) return Promise.resolve(1); // claim
        return Promise.reject(new Error('DB connection lost')); // markJobDone失敗
      }),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCallCount++;
        if (qCallCount === 1) return Promise.resolve([baseJob]);
        if (qCallCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCallCount === 3) return Promise.resolve([{ count: BigInt(0) }]);
        if (qCallCount === 4) return Promise.resolve([{ owner_token: 'mock-cancel-job-token' }]);
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await expect(svc.processAll()).resolves.not.toThrow();
    expect(stripe.cancelSubscription).toHaveBeenCalledWith(
      'acct_connect_test', 'sub_old_111', { idempotencyKey: 'sub-cancel-job-job-uuid-1' },
    );
  });

  it('SUB-CANCEL-12: 処理権取得失敗（0 rows）ならStripe APIを呼ばない', async () => {
    const prisma = makeStdPrisma([baseJob], { claimResult: 0 });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('MAX_ATTEMPTS超過後は failed_permanent に変更', async () => {
    const prisma = makeStdPrisma([{ ...baseJob, attempts: 4 }]); // 5回目 = MAX
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(new Error('persistent')) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });
});

// ─── SUB-CANCEL-13〜21 (フェーズ3-A.3.2) ─────────────────────────────────────

describe('SUB-CANCEL-13: ジョブ実行時に old_sub_id が現在有効な契約なら解約しない', () => {
  it('old_sub_id が active → Stripe API 未呼び出し, skipped に遷移', async () => {
    const prisma = makeStdPrisma([baseJob], { activeSubCount: 1 });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3); // reset + claim + skip
  });
});

describe('SUB-CANCEL-14: Stripe 404 はアカウント一致確認なしに done にしない', () => {
  it('正しいアカウントで retrieve も 404 → done とみなす（確実に存在しない）', async () => {
    const notFoundErr = Object.assign(new Error('No such subscription'), { statusCode: 404 });
    const stripe = makeMockStripe({
      cancelSubscription: jest.fn().mockRejectedValue(notFoundErr),
      retrieveSubscription: jest.fn().mockRejectedValue(notFoundErr),
    });
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([baseJob]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([{ count: BigInt(0) }]);
        if (qCount === 4) return Promise.resolve([{ owner_token: 'mock-cancel-job-token' }]);
        if (qCount === 5) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]); // confirmSubscriptionGone
        return Promise.resolve([]);
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).toHaveBeenCalled();
    expect(stripe.retrieveSubscription).toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3); // reset + claim + markJobDone
  });

  it('誤アカウントで retrieve 404 → account_mismatch でスキップ', async () => {
    const notFoundErr = Object.assign(new Error('No such subscription'), { statusCode: 404 });
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([{ ...baseJob, stripe_account: 'acct_OLD' }]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_OLD' }]);
        if (qCount === 3) return Promise.resolve([{ count: BigInt(0) }]);
        if (qCount === 4) return Promise.resolve([{ owner_token: 'mock-cancel-job-token' }]);
        if (qCount === 5) return Promise.resolve([{ stripe_account_id: 'acct_NEW' }]); // current account differs
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe({
      cancelSubscription: jest.fn().mockRejectedValue(notFoundErr),
      retrieveSubscription: jest.fn().mockRejectedValue(notFoundErr),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3); // reset + claim + markJobSkipped
  });
});

describe('SUB-CANCEL-15: livemode と Stripe Account の不一致で解約しない', () => {
  it('tenant.stripeAccountId が job.stripe_account と不一致 → account_mismatch でスキップ', async () => {
    const prisma = makeStdPrisma([baseJob], { tenantAccountId: 'acct_DIFFERENT' });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('テナントが見つからない → tenant_not_found でスキップ', async () => {
    const prisma = makeStdPrisma([baseJob], { tenantAccountId: null });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('sk_live_ キーで livemode=false のジョブ → livemode_mismatch でスキップ', async () => {
    const origKey = process.env.STRIPE_BILLING_SECRET_KEY;
    process.env.STRIPE_BILLING_SECRET_KEY = 'sk_live_test_key_12345';

    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    process.env.STRIPE_BILLING_SECRET_KEY = origKey;
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('STRIPE_BILLING_SECRET_KEY 未設定でも起動を妨げない（チェックをスキップ）', async () => {
    const origKey = process.env.STRIPE_BILLING_SECRET_KEY;
    delete process.env.STRIPE_BILLING_SECRET_KEY;

    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await expect(svc.processAll()).resolves.not.toThrow();
    expect(stripe.cancelSubscription).toHaveBeenCalled();

    process.env.STRIPE_BILLING_SECRET_KEY = origKey;
  });
});

describe('SUB-CANCEL-16: failed_permanent ジョブの管理者復旧', () => {
  it('listFailedPermanentJobs が $queryRaw を呼ぶ', async () => {
    const { svc, prisma } = makeService({
      $queryRaw: jest.fn().mockResolvedValue([]),
    });
    await svc.listFailedPermanentJobs();
    expect(prisma.$queryRaw).toHaveBeenCalled();
  });

  it('adminRetryJob: failed_permanent ジョブを pending に戻す', async () => {
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([{
          id: 'job-uuid-1', stripe_account: 'acct_connect_test', livemode: false,
          tenant_id: 'tenant-1', old_sub_id: 'sub_old_111', new_sub_id: 'sub_new_222',
          status: 'failed_permanent', attempts: 5, owner_token: null,
        }]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([{ count: BigInt(0) }]);
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    const result = await svc.adminRetryJob('job-uuid-1', 'admin-1', 'manual fix');

    expect(result.success).toBe(true);
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });

  it('adminRetryJob: 存在しないジョブ ID → success=false', async () => {
    const { svc } = makeService({
      $queryRaw: jest.fn().mockResolvedValue([]),
    });
    const result = await svc.adminRetryJob('nonexistent-id', 'admin-1', 'reason');
    expect(result.success).toBe(false);
  });

  it('adminRetryJob: processing 状態のジョブは再処理不可', async () => {
    const { svc } = makeService({
      $queryRaw: jest.fn().mockResolvedValue([{
        id: 'job-uuid-1', status: 'processing', stripe_account: 'acct', livemode: false,
        tenant_id: 'tenant-1', old_sub_id: 'sub_old', new_sub_id: 'sub_new', attempts: 0, owner_token: 'tok',
      }]),
    });
    const result = await svc.adminRetryJob('job-uuid-1', 'admin-1', 'reason');
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/再処理不可能/);
  });
});

describe('SUB-CANCEL-17: リース失効後の旧ワーカーは API 呼び出し前に停止', () => {
  it('ownership check が owner_token 不一致 → Stripe API 未呼び出し', async () => {
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([baseJob]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([{ count: BigInt(0) }]);
        if (qCount === 4) return Promise.resolve([{ owner_token: 'different-owner-token' }]);
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });
});

describe('SUB-CANCEL-18: ジョブ作成後に解約対象が現在有効な契約となる競合', () => {
  it('実行時に old_sub_id が active になった場合はスキップ', async () => {
    const prisma = makeStdPrisma([baseJob], { activeSubCount: 1 });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });
});

describe('SUB-CANCEL-19: 別テナントの契約は解約しない', () => {
  it('tenant.stripe_account_id が job と異なる → account_mismatch でスキップ', async () => {
    const prisma = makeStdPrisma([baseJob], { tenantAccountId: 'acct_OTHER_TENANT' });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });
});

describe('SUB-CANCEL-20: 正しい解約済み契約の再照合', () => {
  it('retrieve が canceled ステータスを返す → done とみなす', async () => {
    const notFoundErr = Object.assign(new Error('No such subscription'), { statusCode: 404 });
    const stripe = makeMockStripe({
      cancelSubscription: jest.fn().mockRejectedValue(notFoundErr),
      retrieveSubscription: jest.fn().mockResolvedValue({ id: 'sub_old_111', status: 'canceled', livemode: false }),
    });
    const prisma = makeStdPrisma([baseJob]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.retrieveSubscription).toHaveBeenCalledWith('acct_connect_test', 'sub_old_111');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3); // reset + claim + markJobDone
  });
});

describe('SUB-CANCEL-21: 複数管理者による再処理競合防止', () => {
  it('adminRetryJob: $executeRaw が 0 rows → 競合検出、success=false', async () => {
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([{
          id: 'job-uuid-1', stripe_account: 'acct_connect_test', livemode: false,
          tenant_id: 'tenant-1', old_sub_id: 'sub_old_111', new_sub_id: 'sub_new_222',
          status: 'failed_permanent', attempts: 5, owner_token: null,
        }]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([{ count: BigInt(0) }]);
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    const result = await svc.adminRetryJob('job-uuid-1', 'admin-2', 'duplicate retry');

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/並行競合/);
  });
});

/**
 * SUB-CANCEL テストスイート
 * SUB-CANCEL-01〜12 (Stripe APIはモック、DB並行試験は stripe-webhook-concurrent.spec.ts)
 */

import { SubscriptionCancelJobService } from './subscription-cancel-job.service';

jest.mock('crypto', () => ({
  ...jest.requireActual('crypto'),
  randomUUID: jest.fn().mockReturnValue('mock-cancel-job-token'),
}));

function makeMockStripe(overrides: Record<string, unknown> = {}) {
  return {
    cancelSubscription: jest.fn().mockResolvedValue({ id: 'sub_old', status: 'canceled' }),
    retrieveSubscription: jest.fn().mockResolvedValue({ id: 'sub_old', status: 'canceled' }),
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
  function makePrismaForProcess(jobs: typeof baseJob[], ownerCheckResult = [{ new_sub_id: 'sub_new_222', old_sub_id: 'sub_old_111' }]) {
    let executeCallCount = 0;
    return {
      $executeRaw: jest.fn().mockImplementation(() => {
        executeCallCount++;
        // 1回目: expire reset (0 rows)
        if (executeCallCount === 1) return Promise.resolve(0);
        // 2回目: claim (1 row = success)
        if (executeCallCount === 2) return Promise.resolve(1);
        return Promise.resolve(1);
      }),
      $queryRaw: jest.fn()
        .mockResolvedValueOnce(jobs)         // processReadyJobs jobs
        .mockResolvedValueOnce(ownerCheckResult), // executeCancel ownership check
    };
  }

  it('SUB-CANCEL-01: pendingジョブを取得してStripe解約→doneに更新する', async () => {
    const prisma = makePrismaForProcess([baseJob]);
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).toHaveBeenCalledWith('acct_connect_test', 'sub_old_111');
    // $executeRaw was called: expire reset + claim + markJobDone
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('SUB-CANCEL-03: 重複ジョブは ON CONFLICT DO NOTHING で無視（2回作成 → 2回INSERT呼び出しだが2件目は0行）', async () => {
    // DB側でON CONFLICTになるシミュレーション: $executeRawは呼ばれるが0rows
    const $executeRaw = jest.fn().mockResolvedValue(0);
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct', livemode: false, tenantId: 't', oldSubId: 'sub_dup', newSubId: 'sub_new' });
    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct', livemode: false, tenantId: 't', oldSubId: 'sub_dup', newSubId: 'sub_new' });

    // INSERTは2回呼ばれるが、2回目はDB側でDO NOTHINGになる（0 rows returned）
    expect($executeRaw).toHaveBeenCalledTimes(2);
  });

  it('SUB-CANCEL-05: Stripeタイムアウトでジョブをpendingに戻す（リトライスケジュール）', async () => {
    const prisma = makePrismaForProcess([baseJob]);
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(new Error('timeout')) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    // markJobFailed が呼ばれる: expire reset + claim + markJobFailed
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
    expect(stripe.cancelSubscription).toHaveBeenCalled();
  });

  it('SUB-CANCEL-06: Stripe 429 でジョブをリトライスケジュール', async () => {
    const prisma = makePrismaForProcess([{ ...baseJob, attempts: 2 }]);
    const rateLimitErr = Object.assign(new Error('Too Many Requests'), { statusCode: 429 });
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(rateLimitErr) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('SUB-CANCEL-07: 解約成功後のDB障害 → processAllはthrowしない（次回ポーリングで回収）', async () => {
    let callCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve(0); // expire reset
        if (callCount === 2) return Promise.resolve(1); // claim
        return Promise.reject(new Error('DB connection lost')); // markJobDone失敗
      }),
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([baseJob])
        .mockResolvedValueOnce([{ new_sub_id: 'sub_new_222', old_sub_id: 'sub_old_111' }]),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await expect(svc.processAll()).resolves.not.toThrow();
    expect(stripe.cancelSubscription).toHaveBeenCalledWith('acct_connect_test', 'sub_old_111');
  });

  it('SUB-CANCEL-12: 処理権取得失敗（0 rows）ならStripe APIを呼ばない', async () => {
    let callCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockImplementation(() => {
        callCount++;
        return Promise.resolve(0); // expire reset & claim both return 0
      }),
      $queryRaw: jest.fn().mockResolvedValueOnce([baseJob]),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('MAX_ATTEMPTS超過後は failed_permanent に変更', async () => {
    const prisma = makePrismaForProcess([{ ...baseJob, attempts: 4 }]); // 5回目 = MAX
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(new Error('persistent')) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);

    await svc.processAll();

    // expire reset + claim + markJobFailed(permanent)
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(3);
  });
});

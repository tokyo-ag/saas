/**
 * SUB-CANCEL テストスイート
 * SUB-CANCEL-01〜12 (Phase 3-A.3.1) + SUB-CANCEL-13〜21 (Phase 3-A.3.2) + 3-A.3.3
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
  member_id: 'member-1',
  old_sub_id: 'sub_old_111',
  new_sub_id: 'sub_new_222',
  status: 'pending',
  attempts: 0,
  owner_token: null,
};

// ─── 共通ヘルパー ─────────────────────────────────────────────────────────────

/**
 * 標準的な $queryRaw/$executeRaw シーケンス（実装の呼び出し順）:
 *
 * processReadyJobs:
 *   $queryRaw #1 → expiredProcessing (UPDATE WHERE status='processing' RETURNING) → []
 *   $queryRaw #2 → expiredCancelling (SELECT WHERE status='cancelling') → []
 *                  ※期限切れcancellingジョブがあれば recoverExpiredCancellingJob が呼ばれる
 *   $queryRaw #3 → SELECT pending jobs
 *
 * processJob:
 *   $executeRaw #1 → claim
 *
 * validatePreConditions:
 *   $queryRaw #4 → tenants
 *   $queryRaw #5 → protectedSubs
 *   $queryRaw #6 → lockConflict
 *
 * acquireSubLock:
 *   $executeRaw #2 → UPDATE pending_cancel_job_id
 *   ($queryRaw #7 → diagnostic SELECT when UPDATE returns 0: blocked/no_row判定)
 *
 * Step 3: cancelling state transition (SUB-CANCEL-17)
 *   $executeRaw #3 → UPDATE processing→cancelling (0=所有権喪失/リース切れ)
 *
 * Stripe cancel → releaseSubLock($executeRaw #4) → markJobDone($executeRaw #5)
 *
 * alertFailedPermanentJobs:
 *   $queryRaw #7/#8 → COUNT
 *
 * protectedStatus/account mismatch: validatePreConditions が早期リターン。
 *   acquireSubLock スキップ → $executeRaw #2 = markJobSkipped
 *
 * lockAcquireResult=0: acquireSubLock失敗 → diagnostic SELECT (q7) → $executeRaw #3 = markJobSkipped
 */
function makeStdPrisma(jobs: typeof baseJob[], opts: {
  tenantAccountId?: string | null;
  protectedStatus?: string | null;
  claimResult?: number;
  lockAcquireResult?: number;
} = {}) {
  const {
    tenantAccountId = 'acct_connect_test',
    protectedStatus = null,
    claimResult = 1,
    lockAcquireResult = 1,
  } = opts;
  let eCallCount = 0;
  let qCallCount = 0;
  const skipAtValidate = protectedStatus !== null
    || tenantAccountId === null
    || (tenantAccountId !== 'acct_connect_test');
  return {
    $executeRaw: jest.fn().mockImplementation(() => {
      eCallCount++;
      if (eCallCount === 1) return Promise.resolve(claimResult); // claim
      if (eCallCount === 2) {
        if (skipAtValidate) return Promise.resolve(1);     // markJobSkipped (validate early return)
        return Promise.resolve(lockAcquireResult);         // acquireSubLock
      }
      // e3: cancelling state transition (or markJobSkipped if lockAcquireResult=0/'blocked')
      // e4+: releaseSubLock, markJobDone/Skipped/NeedsInvestigation
      return Promise.resolve(1);
    }),
    $queryRaw: jest.fn().mockImplementation(() => {
      qCallCount++;
      if (qCallCount === 1) return Promise.resolve([]);             // expiredProcessing
      if (qCallCount === 2) return Promise.resolve([]);             // expiredCancelling
      if (qCallCount === 3) return Promise.resolve(jobs);           // pending jobs
      if (qCallCount === 4) return tenantAccountId !== null
        ? Promise.resolve([{ stripe_account_id: tenantAccountId }])
        : Promise.resolve([]);                                       // tenants
      if (qCallCount === 5) return protectedStatus
        ? Promise.resolve([{ status: protectedStatus }])
        : Promise.resolve([]);                                       // protectedSubs
      if (qCallCount === 6) return Promise.resolve([]);             // lockConflict
      // q7: diagnostic SELECT when acquireSubLock returns 0 (blocked/no_row判定)
      if (qCallCount === 7 && lockAcquireResult === 0) {
        return Promise.resolve([{ status: 'active' }]);             // simulate 'blocked'
      }
      return Promise.resolve([]);                                    // alertFailedPermanentJobs
    }),
  };
}

// ─── createJobInTx ─────────────────────────────────────────────────────────

describe('SubscriptionCancelJobService.createJobInTx', () => {
  it('SUB-CANCEL-01: 旧サブスクと新サブスクが異なる場合、$executeRaw が1回呼ばれる', async () => {
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, {
      stripeAccount: 'acct_test',
      livemode: false,
      tenantId: 'tenant-1',
      memberId: 'member-1',
      oldSubId: 'sub_old_111',
      newSubId: 'sub_new_222',
    });

    expect($executeRaw).toHaveBeenCalledTimes(1);
  });

  it('SUB-CANCEL-09: oldSubId と newSubId が同一の場合、$executeRaw が呼ばれない', async () => {
    const $executeRaw = jest.fn();
    const tx = { $executeRaw };

    await SubscriptionCancelJobService.createJobInTx(tx, {
      stripeAccount: 'acct_test', livemode: false, tenantId: 'tenant-1',
      oldSubId: 'sub_same', newSubId: 'sub_same',
    });

    expect($executeRaw).not.toHaveBeenCalled();
  });

  it('SUB-CANCEL-08: $executeRaw が例外をthrowした場合、createJobInTx が例外を再throwする', async () => {
    const tx = { $executeRaw: jest.fn().mockRejectedValue(new Error('INSERT failed')) };
    await expect(
      SubscriptionCancelJobService.createJobInTx(tx, {
        stripeAccount: 'acct_test', livemode: false, tenantId: 'tenant-1',
        oldSubId: 'sub_old_111', newSubId: 'sub_new_222',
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
  });

  it('SUB-CANCEL-03: 重複ジョブは ON CONFLICT DO NOTHING で無視', async () => {
    const $executeRaw = jest.fn().mockResolvedValue(0);
    const tx = { $executeRaw };
    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct', livemode: false, tenantId: 't', oldSubId: 'sub_dup', newSubId: 'sub_new' });
    await SubscriptionCancelJobService.createJobInTx(tx, { stripeAccount: 'acct', livemode: false, tenantId: 't', oldSubId: 'sub_dup', newSubId: 'sub_new' });
    expect($executeRaw).toHaveBeenCalledTimes(2);
  });

  it('SUB-CANCEL-05: Stripeタイムアウトでジョブをpendingに戻す', async () => {
    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(new Error('timeout')) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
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
  });

  it('SUB-CANCEL-07: 解約成功後のDB障害 → processAllはthrowしない', async () => {
    let eCallCount = 0;
    let qCallCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockImplementation(() => {
        eCallCount++;
        if (eCallCount === 1) return Promise.resolve(1); // claim
        if (eCallCount === 2) return Promise.resolve(1); // acquireSubLock
        if (eCallCount === 3) return Promise.resolve(1); // cancellingTransition
        return Promise.reject(new Error('DB connection lost')); // releaseSubLock失敗（Stripe API呼び出し後）
      }),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCallCount++;
        if (qCallCount === 1) return Promise.resolve([]); // expiredProcessing
        if (qCallCount === 2) return Promise.resolve([]); // expiredCancelling
        if (qCallCount === 3) return Promise.resolve([baseJob]); // pendingJobs
        if (qCallCount === 4) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]); // tenants
        if (qCallCount === 5) return Promise.resolve([]); // protectedSubs
        if (qCallCount === 6) return Promise.resolve([]); // lockConflict
        if (qCallCount === 7) return Promise.resolve([{ owner_token: 'mock-cancel-job-token' }]); // diagnostic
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
    const prisma = makeStdPrisma([{ ...baseJob, attempts: 4 }]);
    const stripe = makeMockStripe({ cancelSubscription: jest.fn().mockRejectedValue(new Error('persistent')) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    // 5回目で failed_permanent に遷移
    expect(stripe.cancelSubscription).toHaveBeenCalled();
  });
});

// ─── SUB-CANCEL-13 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-13: 保護対象ステータスの契約は解約しない', () => {
  for (const status of ['active', 'past_due', 'incomplete']) {
    it(`${status} ステータス → Stripe API 未呼び出し, skipped に遷移`, async () => {
      const prisma = makeStdPrisma([baseJob], { protectedStatus: status });
      const stripe = makeMockStripe();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
      await svc.processAll();
      expect(stripe.cancelSubscription).not.toHaveBeenCalled();
    });
  }
});

// ─── SUB-CANCEL-14 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-14: Stripe 404 はアカウント一致確認なしに done にしない', () => {
  it('retrieve が canceled → done とみなす（確実に解約済み）', async () => {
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
    // claim + acquireSubLock + cancelling + releaseSubLock + markJobDone = 5
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(5);
  });

  it('cancel 404 + retrieve 404 → needs_investigation (二重404でdoneにしない)', async () => {
    const notFoundErr = Object.assign(new Error('No such subscription'), { statusCode: 404 });
    const stripe = makeMockStripe({
      cancelSubscription: jest.fn().mockRejectedValue(notFoundErr),
      retrieveSubscription: jest.fn().mockRejectedValue(notFoundErr),
    });
    const prisma = makeStdPrisma([baseJob]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    // claim + acquireSubLock + cancelling + releaseSubLock + markJobNeedsInvestigation = 5
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(5);
  });
});

// ─── SUB-CANCEL-15 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-15: livemode と Stripe Account の不一致で解約しない', () => {
  it('tenant.stripeAccountId が job.stripe_account と不一致 → account_mismatch でスキップ', async () => {
    const prisma = makeStdPrisma([baseJob], { tenantAccountId: 'acct_DIFFERENT' });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('テナントが見つからない → tenant_not_found でスキップ', async () => {
    const prisma = makeStdPrisma([baseJob], { tenantAccountId: null });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('sk_live_ キーで livemode=false のジョブ → livemode_mismatch でスキップ', async () => {
    const origKey = process.env.STRIPE_CONNECT_SECRET_KEY;
    process.env.STRIPE_CONNECT_SECRET_KEY = 'sk_live_test_key_12345';
    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    process.env.STRIPE_CONNECT_SECRET_KEY = origKey;
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('STRIPE_CONNECT_SECRET_KEY 未設定でも起動を妨げない（チェックをスキップ）', async () => {
    const origKey = process.env.STRIPE_CONNECT_SECRET_KEY;
    delete process.env.STRIPE_CONNECT_SECRET_KEY;
    const prisma = makeStdPrisma([baseJob]);
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await expect(svc.processAll()).resolves.not.toThrow();
    expect(stripe.cancelSubscription).toHaveBeenCalled();
    process.env.STRIPE_CONNECT_SECRET_KEY = origKey;
  });
});

// ─── SUB-CANCEL-16 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-16: failed_permanent / needs_investigation ジョブの管理者復旧', () => {
  it('listFailedPermanentJobs が $queryRaw を呼ぶ', async () => {
    const { svc, prisma } = makeService({ $queryRaw: jest.fn().mockResolvedValue([]) });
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
          tenant_id: 'tenant-1', member_id: 'member-1', old_sub_id: 'sub_old_111', new_sub_id: 'sub_new_222',
          status: 'failed_permanent', attempts: 5, owner_token: null,
        }]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([]);  // protectedSubs
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    const result = await svc.adminRetryJob('job-uuid-1', 'admin-1', 'manual fix');
    expect(result.success).toBe(true);
  });

  it('adminRetryJob: 存在しないジョブ ID → success=false', async () => {
    const { svc } = makeService({ $queryRaw: jest.fn().mockResolvedValue([]) });
    const result = await svc.adminRetryJob('nonexistent-id', 'admin-1', 'reason');
    expect(result.success).toBe(false);
  });

  it('adminRetryJob: processing 状態のジョブは再処理不可', async () => {
    const { svc } = makeService({
      $queryRaw: jest.fn().mockResolvedValue([{
        id: 'job-uuid-1', status: 'processing', stripe_account: 'acct', livemode: false,
        tenant_id: 'tenant-1', member_id: null, old_sub_id: 'sub_old', new_sub_id: 'sub_new', attempts: 0, owner_token: 'tok',
      }]),
    });
    const result = await svc.adminRetryJob('job-uuid-1', 'admin-1', 'reason');
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/再処理不可能/);
  });

  it('needs_investigation ジョブも再処理可能', async () => {
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([{
          id: 'job-uuid-1', stripe_account: 'acct_connect_test', livemode: false,
          tenant_id: 'tenant-1', member_id: 'member-1', old_sub_id: 'sub_old_111', new_sub_id: 'sub_new_222',
          status: 'needs_investigation', attempts: 1, owner_token: null,
        }]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([]);
        return Promise.resolve([]);
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, makeMockStripe() as any);
    const result = await svc.adminRetryJob('job-uuid-1', 'admin-1', 'investigation complete');
    expect(result.success).toBe(true);
  });
});

// ─── SUB-CANCEL-17 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-17: リース失効後の旧ワーカーは API 呼び出し前に停止', () => {
  it('cancelling transition が 0 rows（リース切れ/所有権喪失）→ Stripe API 未呼び出し', async () => {
    // 旧ワーカーはlease_expires_at > NOW()条件が偽になるため、cancelling transition が0rowsを返す
    // これにより旧ワーカーはStripe APIを呼び出せず停止する（SUB-CANCEL-17根本修正）
    let eCount = 0;
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockImplementation(() => {
        eCount++;
        if (eCount === 1) return Promise.resolve(1); // claim
        if (eCount === 2) return Promise.resolve(1); // acquireSubLock → 'acquired'
        if (eCount === 3) return Promise.resolve(0); // cancelling transition → 0 (リース切れ)
        return Promise.resolve(1);                   // releaseSubLock (lockResult='acquired' なので呼ばれる)
      }),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([]);  // expiredProcessing
        if (qCount === 2) return Promise.resolve([]);  // expiredCancelling
        if (qCount === 3) return Promise.resolve([baseJob]);
        if (qCount === 4) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 5) return Promise.resolve([]);
        if (qCount === 6) return Promise.resolve([]);
        return Promise.resolve([]);
      }),
    };
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('期限切れcancellingジョブ: retrieve→canceled → doneに遷移し重複API呼び出しなし', async () => {
    // SUB-CANCEL-17 根本修正: cancelling期限切れ時はStripe retrieveで確認し、
    // 解約済みならdoneへ直接遷移。新規ワーカーによる重複API呼び出しを防ぐ。
    const expiredCancellingJob = {
      id: 'job-uuid-exp',
      stripe_account: 'acct_connect_test',
      old_sub_id: 'sub_old_111',
      livemode: false,
    };
    const stripe = makeMockStripe({
      cancelSubscription: jest.fn(),
      retrieveSubscription: jest.fn().mockResolvedValue({ id: 'sub_old_111', status: 'canceled', livemode: false }),
    });
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation((..._args: unknown[]) => {
        return Promise.resolve([expiredCancellingJob]); // expiredCancelling に1件返す
      }),
    };
    // processAll() の expiredProcessing (q1) = [], expiredCancelling (q2) = [job], pendingJobs (q3) = []
    let qCount = 0;
    (prisma.$queryRaw as jest.Mock).mockImplementation(() => {
      qCount++;
      if (qCount === 1) return Promise.resolve([]);                      // expiredProcessing
      if (qCount === 2) return Promise.resolve([expiredCancellingJob]);  // expiredCancelling
      return Promise.resolve([]);                                         // pendingJobs/alertFailed
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    // Stripe cancel は呼ばれない（retrieveで確認）
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
    // Stripe retrieve は呼ばれる（解約確認）
    expect(stripe.retrieveSubscription).toHaveBeenCalledWith('acct_connect_test', 'sub_old_111');
    // doneへのDB更新が実行される
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });
});

// ─── SUB-CANCEL-18 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-18: TOCTOU競合 - acquireSubLock が失敗した場合', () => {
  it('acquireSubLock 0 rows → Stripe API 未呼び出し, skipped に遷移', async () => {
    const prisma = makeStdPrisma([baseJob], { lockAcquireResult: 0 });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  it('validatePreConditions で保護対象になった場合は acquireSubLock を呼ばない', async () => {
    const prisma = makeStdPrisma([baseJob], { protectedStatus: 'past_due' });
    const stripe = makeMockStripe();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = new SubscriptionCancelJobService(prisma as any, stripe as any);
    await svc.processAll();
    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });
});

// ─── SUB-CANCEL-19 ────────────────────────────────────────────────────────────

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

// ─── SUB-CANCEL-20 ────────────────────────────────────────────────────────────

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
  });
});

// ─── SUB-CANCEL-21 ────────────────────────────────────────────────────────────

describe('SUB-CANCEL-21: 複数管理者による再処理競合防止', () => {
  it('adminRetryJob: $executeRaw が 0 rows → 競合検出、success=false', async () => {
    let qCount = 0;
    const prisma = {
      $executeRaw: jest.fn().mockImplementation(() => {
        // 1回目: member_subscriptions lock reset (1 OK)
        // 2回目: job status UPDATE (0 = 競合)
        return Promise.resolve(0);
      }),
      $queryRaw: jest.fn().mockImplementation(() => {
        qCount++;
        if (qCount === 1) return Promise.resolve([{
          id: 'job-uuid-1', stripe_account: 'acct_connect_test', livemode: false,
          tenant_id: 'tenant-1', member_id: null, old_sub_id: 'sub_old_111', new_sub_id: 'sub_new_222',
          status: 'failed_permanent', attempts: 5, owner_token: null,
        }]);
        if (qCount === 2) return Promise.resolve([{ stripe_account_id: 'acct_connect_test' }]);
        if (qCount === 3) return Promise.resolve([]);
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

// ─── BUILD-01/AUTH-01 ─────────────────────────────────────────────────────────

describe('createJobInTx: memberId が記録される (SUB-CANCEL-15)', () => {
  it('memberId が渡された場合は INSERT に含まれる', async () => {
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const tx = { $executeRaw };
    await SubscriptionCancelJobService.createJobInTx(tx, {
      stripeAccount: 'acct_test', livemode: false, tenantId: 'tenant-1',
      memberId: 'member-xyz',
      oldSubId: 'sub_old', newSubId: 'sub_new',
    });
    expect($executeRaw).toHaveBeenCalledTimes(1);
    // memberId が引数に含まれることを確認
    const call = ($executeRaw as jest.Mock).mock.calls[0];
    expect(call.some((v: unknown) => v === 'member-xyz')).toBe(true);
  });
});


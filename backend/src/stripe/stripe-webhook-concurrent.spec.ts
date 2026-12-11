/**
 * stripe-webhook-concurrent.test.ts
 * 実PostgreSQLを使った並行処理権取得テスト
 * 実行: DATABASE_URL=postgresql://comiu_user:comiu_pass@localhost:5435/stripe_audit_db npx jest stripe-webhook-concurrent
 */

import { Client } from 'pg';
import { randomUUID as uuidv4 } from 'crypto';

const DB_URL = process.env.DATABASE_URL ?? 'postgresql://audit:audit_password@localhost:5435/stripe_audit_db';

async function tryClaimRaw(
  client: Client,
  eventId: string,
  stripeAccount: string,
  livemode: boolean,
  ownerToken: string,
  leaseSeconds = 300,
): Promise<'claimed' | 'done' | 'active' | 'db_error'> {
  const leaseExpiry = new Date(Date.now() + leaseSeconds * 1000).toISOString();
  try {
    // コントローラーの tryClaimWebhookEvent と同じ SQL
    const res = await client.query<{ owner_token: string }>(
      `INSERT INTO stripe_webhook_events
         (id, stripe_account, livemode, event_type, status, owner_token, lease_expires_at, created_at)
       VALUES ($1, $2, $3, 'checkout.session.completed', 'processing', $4, $5, NOW())
       ON CONFLICT (id, stripe_account, livemode) DO UPDATE
         SET status           = 'processing',
             owner_token      = EXCLUDED.owner_token,
             lease_expires_at = EXCLUDED.lease_expires_at,
             error_message    = NULL
         WHERE stripe_webhook_events.status = 'failed'
            OR (stripe_webhook_events.status = 'processing'
                AND stripe_webhook_events.lease_expires_at < NOW())
       RETURNING owner_token`,
      [eventId, stripeAccount, livemode, ownerToken, leaseExpiry],
    );

    if (res.rows.length > 0) {
      return 'claimed';
    }

    // 取得失敗 — done か active かを判断する（フォールバック）
    const res2 = await client.query<{ status: string }>(
      'SELECT status FROM stripe_webhook_events WHERE id = $1 AND stripe_account = $2 AND livemode = $3',
      [eventId, stripeAccount, livemode],
    );
    if (res2.rows[0]?.status === 'done') {
      return 'done';
    }
    return 'active';
  } catch {
    return 'db_error';
  }
}

async function markDone(client: Client, eventId: string, stripeAccount: string, livemode: boolean, ownerToken: string) {
  // コントローラーの markEventDone と同じ（owner_token を NULL にして完了を記録）
  await client.query(
    `UPDATE stripe_webhook_events
     SET status = 'done', processed_at = NOW(), owner_token = NULL
     WHERE id = $1 AND stripe_account = $2 AND livemode = $3 AND owner_token = $4 AND status = 'processing'`,
    [eventId, stripeAccount, livemode, ownerToken],
  );
}

async function cleanupEvent(client: Client, eventId: string, stripeAccount: string, livemode: boolean) {
  await client.query(
    'DELETE FROM stripe_webhook_events WHERE id = $1 AND stripe_account = $2 AND livemode = $3',
    [eventId, stripeAccount, livemode],
  );
}

function makeClient() {
  const c = new Client({ connectionString: DB_URL });
  return c;
}

describe('Webhook concurrent claim (real PostgreSQL)', () => {
  let clients: Client[] = [];

  afterEach(async () => {
    for (const c of clients) {
      try { await c.end(); } catch { /* ignore */ }
    }
    clients = [];
  });

  async function runConcurrentClaims(concurrency: number) {
    const eventId = `evt_concurrent_${uuidv4()}`;
    const stripeAccount = 'acct_concurrent_test';
    const livemode = false;

    // 各クライアント作成・接続
    const localClients: Client[] = [];
    for (let i = 0; i < concurrency; i++) {
      const c = makeClient();
      await c.connect();
      localClients.push(c);
      clients.push(c);
    }

    // 並行にクレーム取得
    const tokens = localClients.map(() => uuidv4());
    const results = await Promise.all(
      localClients.map((c, i) => tryClaimRaw(c, eventId, stripeAccount, livemode, tokens[i])),
    );

    const claimedIndices = results.reduce<number[]>((acc, r, i) => {
      if (r === 'claimed') acc.push(i);
      return acc;
    }, []);

    // cleanup
    const cleanupClient = localClients[0];
    await cleanupEvent(cleanupClient, eventId, stripeAccount, livemode);

    return { results, claimedIndices };
  }

  it('2並行: 処理権を取得するプロセスはちょうど1つ', async () => {
    const { claimedIndices } = await runConcurrentClaims(2);
    expect(claimedIndices).toHaveLength(1);
  }, 10000);

  it('10並行: 処理権を取得するプロセスはちょうど1つ', async () => {
    const { claimedIndices } = await runConcurrentClaims(10);
    expect(claimedIndices).toHaveLength(1);
  }, 15000);

  it('20並行: 処理権を取得するプロセスはちょうど1つ', async () => {
    const { claimedIndices } = await runConcurrentClaims(20);
    expect(claimedIndices).toHaveLength(1);
  }, 20000);

  it('failed状態のイベントは再取得できる', async () => {
    const eventId = `evt_failed_retry_${uuidv4()}`;
    const stripeAccount = 'acct_concurrent_test';
    const livemode = false;
    const c = makeClient();
    await c.connect();
    clients.push(c);

    // まず failed 状態で挿入
    await c.query(
      `INSERT INTO stripe_webhook_events (id, stripe_account, livemode, status, owner_token, lease_expires_at, created_at)
       VALUES ($1, $2, $3, 'failed', 'old_token', NOW() - INTERVAL '1 second', NOW())`,
      [eventId, stripeAccount, livemode],
    );

    const newToken = uuidv4();
    const result = await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(result).toBe('claimed');
  }, 10000);

  it('done状態のイベントは再取得できない', async () => {
    const eventId = `evt_done_no_retry_${uuidv4()}`;
    const stripeAccount = 'acct_concurrent_test';
    const livemode = false;
    const c = makeClient();
    await c.connect();
    clients.push(c);

    // 処理権取得してdoneにする
    const ownerToken = uuidv4();
    await tryClaimRaw(c, eventId, stripeAccount, livemode, ownerToken);
    await markDone(c, eventId, stripeAccount, livemode, ownerToken);

    // 別トークンで再取得試行
    const newToken = uuidv4();
    const result = await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(result).toBe('done');
  }, 10000);

  it('期限切れリースは再取得できる', async () => {
    const eventId = `evt_expired_lease_${uuidv4()}`;
    const stripeAccount = 'acct_concurrent_test';
    const livemode = false;
    const c = makeClient();
    await c.connect();
    clients.push(c);

    // 期限切れリースで processing 状態を挿入
    await c.query(
      `INSERT INTO stripe_webhook_events (id, stripe_account, livemode, status, owner_token, lease_expires_at, created_at)
       VALUES ($1, $2, $3, 'processing', 'expired_token', NOW() - INTERVAL '1 second', NOW())`,
      [eventId, stripeAccount, livemode],
    );

    const newToken = uuidv4();
    const result = await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(result).toBe('claimed');
  }, 10000);

  it('有効リースは別プロセスが取得できない', async () => {
    const eventId = `evt_active_lease_${uuidv4()}`;
    const stripeAccount = 'acct_concurrent_test';
    const livemode = false;

    const c1 = makeClient(); await c1.connect(); clients.push(c1);
    const c2 = makeClient(); await c2.connect(); clients.push(c2);

    // c1が有効リースで取得
    const token1 = uuidv4();
    const result1 = await tryClaimRaw(c1, eventId, stripeAccount, livemode, token1, 300);

    // c2が同じイベントを取得試みる
    const token2 = uuidv4();
    const result2 = await tryClaimRaw(c2, eventId, stripeAccount, livemode, token2);

    await cleanupEvent(c1, eventId, stripeAccount, livemode);

    expect(result1).toBe('claimed');
    expect(result2).toBe('active');
  }, 10000);

  // ─── LEASE-01: 業務データ保護テスト ─────────────────────────────────────

  /**
   * LEASE-01コアパターン: BEGIN; SELECT ... FOR UPDATE; (check owner); business_update; COMMIT
   * 旧所有者がこのパターンで試みた場合、所有権不一致で ROLLBACK される。
   */
  async function runOwnershipTransaction(
    client: Client,
    eventId: string,
    stripeAccount: string,
    livemode: boolean,
    expectedOwnerToken: string,
    businessUpdateFn: (c: Client) => Promise<void>,
  ): Promise<'committed' | 'ownership_lost'> {
    await client.query('BEGIN');
    try {
      const lockRes = await client.query<{ owner_token: string | null }>(
        `SELECT owner_token FROM stripe_webhook_events
         WHERE id = $1 AND stripe_account = $2 AND livemode = $3
         FOR UPDATE`,
        [eventId, stripeAccount, livemode],
      );
      const currentOwner = lockRes.rows[0]?.owner_token;
      if (currentOwner !== expectedOwnerToken) {
        await client.query('ROLLBACK');
        return 'ownership_lost';
      }
      await businessUpdateFn(client);
      // markEventDone inside same transaction
      await client.query(
        `UPDATE stripe_webhook_events SET status = 'done', processed_at = NOW(), owner_token = NULL
         WHERE id = $1 AND stripe_account = $2 AND owner_token = $3 AND status = 'processing'`,
        [eventId, stripeAccount, expectedOwnerToken],
      );
      await client.query('COMMIT');
      return 'committed';
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  }

  it('LEASE-01-5: 旧所有者の予約更新トランザクションは新所有者取得後に拒否される', async () => {
    const eventId = `evt_lease01_res_${uuidv4()}`;
    const stripeAccount = 'acct_lease01_test';
    const livemode = false;
    const c = makeClient(); await c.connect(); clients.push(c);

    // Setup: stale owner holds row
    const staleToken = `stale_${uuidv4()}`;
    await c.query(
      `INSERT INTO stripe_webhook_events
         (id, stripe_account, livemode, event_type, status, owner_token, lease_expires_at, created_at)
       VALUES ($1, $2, $3, 'checkout.session.completed', 'processing', $4, NOW() - INTERVAL '1 second', NOW())`,
      [eventId, stripeAccount, livemode, staleToken],
    );

    // New owner claims
    const newToken = uuidv4();
    const claimed = await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);
    expect(claimed).toBe('claimed');

    // Stale owner tries to run its ownership transaction (business update = counter increment)
    let staleUpdateRan = false;
    const staleResult = await runOwnershipTransaction(c, eventId, stripeAccount, livemode, staleToken, async () => {
      staleUpdateRan = true;
    });

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(staleResult).toBe('ownership_lost');
    expect(staleUpdateRan).toBe(false);
  }, 10000);

  it('LEASE-01-6: 旧所有者のトランザクションは契約更新も拒否される（同一パターン）', async () => {
    const eventId = `evt_lease01_sub_${uuidv4()}`;
    const stripeAccount = 'acct_lease01_test';
    const livemode = false;
    const c = makeClient(); await c.connect(); clients.push(c);

    const staleToken = `stale_sub_${uuidv4()}`;
    await c.query(
      `INSERT INTO stripe_webhook_events
         (id, stripe_account, livemode, event_type, status, owner_token, lease_expires_at, created_at)
       VALUES ($1, $2, $3, 'customer.subscription.updated', 'processing', $4, NOW() - INTERVAL '1 second', NOW())`,
      [eventId, stripeAccount, livemode, staleToken],
    );

    const newToken = uuidv4();
    await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);

    let contractUpdateRan = false;
    const result = await runOwnershipTransaction(c, eventId, stripeAccount, livemode, staleToken, async () => {
      contractUpdateRan = true;
    });

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(result).toBe('ownership_lost');
    expect(contractUpdateRan).toBe(false);
  }, 10000);

  it('LEASE-01-7: 新所有者の ownership_transaction は正常にコミットされる', async () => {
    const eventId = `evt_lease01_new_ok_${uuidv4()}`;
    const stripeAccount = 'acct_lease01_test';
    const livemode = false;
    const c = makeClient(); await c.connect(); clients.push(c);

    const newToken = uuidv4();
    await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);

    let businessUpdateRan = false;
    const result = await runOwnershipTransaction(c, eventId, stripeAccount, livemode, newToken, async () => {
      businessUpdateRan = true;
    });

    // Verify status is done
    const statusRes = await c.query<{ status: string }>(
      'SELECT status FROM stripe_webhook_events WHERE id = $1 AND stripe_account = $2 AND livemode = $3',
      [eventId, stripeAccount, livemode],
    );

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(result).toBe('committed');
    expect(businessUpdateRan).toBe(true);
    expect(statusRes.rows[0].status).toBe('done');
  }, 10000);

  it('LEASE-01-8: 2並行 ownership_transaction は一方のみコミット（stale_business_updates = 0）', async () => {
    const eventId = `evt_lease01_conc_${uuidv4()}`;
    const stripeAccount = 'acct_lease01_test';
    const livemode = false;

    const c1 = makeClient(); await c1.connect(); clients.push(c1);
    const c2 = makeClient(); await c2.connect(); clients.push(c2);

    // Both claim — only one wins
    const token1 = uuidv4();
    const token2 = uuidv4();
    const r1 = await tryClaimRaw(c1, eventId, stripeAccount, livemode, token1);
    const r2 = await tryClaimRaw(c2, eventId, stripeAccount, livemode, token2);

    const winner = r1 === 'claimed' ? { client: c1, token: token1 } : { client: c2, token: token2 };
    const loser = r1 === 'claimed' ? { client: c2, token: token2 } : { client: c1, token: token1 };

    let winnerUpdated = false;
    let loserUpdated = false;

    // Run both ownership transactions concurrently
    const [winnerResult, loserResult] = await Promise.all([
      runOwnershipTransaction(winner.client, eventId, stripeAccount, livemode, winner.token, async () => { winnerUpdated = true; }),
      runOwnershipTransaction(loser.client, eventId, stripeAccount, livemode, loser.token, async () => { loserUpdated = true; }),
    ]);

    await cleanupEvent(c1, eventId, stripeAccount, livemode);

    // Winner commits, loser is rejected
    expect(winnerResult).toBe('committed');
    expect(loserResult).toBe('ownership_lost');
    expect(winnerUpdated).toBe(true);
    expect(loserUpdated).toBe(false);  // ← stale_business_updates = 0
  }, 15000);

  it('LEASE-01-9: DB障害中のトランザクションはROLLBACK後に再処理可能', async () => {
    const eventId = `evt_lease01_rollback_${uuidv4()}`;
    const stripeAccount = 'acct_lease01_test';
    const livemode = false;
    const c = makeClient(); await c.connect(); clients.push(c);

    const ownerToken = uuidv4();
    await tryClaimRaw(c, eventId, stripeAccount, livemode, ownerToken);

    // Simulate mid-transaction failure (begin + verify ownership + ROLLBACK without committing)
    await c.query('BEGIN');
    const lockRes = await c.query<{ owner_token: string | null }>(
      `SELECT owner_token FROM stripe_webhook_events WHERE id = $1 AND stripe_account = $2 AND livemode = $3 FOR UPDATE`,
      [eventId, stripeAccount, livemode],
    );
    expect(lockRes.rows[0]?.owner_token).toBe(ownerToken);  // ownership still valid
    await c.query('ROLLBACK');  // simulate mid-transaction crash

    // After rollback: event is still processing with same ownerToken → can retry
    const statusRes = await c.query<{ status: string; owner_token: string | null }>(
      'SELECT status, owner_token FROM stripe_webhook_events WHERE id = $1 AND stripe_account = $2 AND livemode = $3',
      [eventId, stripeAccount, livemode],
    );

    expect(statusRes.rows[0].status).toBe('processing');
    expect(statusRes.rows[0].owner_token).toBe(ownerToken);

    // Retry succeeds
    let retryRan = false;
    const retryResult = await runOwnershipTransaction(c, eventId, stripeAccount, livemode, ownerToken, async () => { retryRan = true; });

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(retryResult).toBe('committed');
    expect(retryRan).toBe(true);
  }, 10000);

  it('所有権を失った旧プロセスはmarkDoneで更新できない', async () => {
    const eventId = `evt_stale_owner_${uuidv4()}`;
    const stripeAccount = 'acct_concurrent_test';
    const livemode = false;
    const c = makeClient();
    await c.connect();
    clients.push(c);

    // まず期限切れリースで取得
    await c.query(
      `INSERT INTO stripe_webhook_events (id, stripe_account, livemode, status, owner_token, lease_expires_at, created_at)
       VALUES ($1, $2, $3, 'processing', 'stale_token', NOW() - INTERVAL '1 second', NOW())`,
      [eventId, stripeAccount, livemode],
    );

    // 新しいプロセスが取得
    const newToken = uuidv4();
    await tryClaimRaw(c, eventId, stripeAccount, livemode, newToken);

    // 古いトークンで done 更新を試みる
    await markDone(c, eventId, stripeAccount, livemode, 'stale_token');

    // ステータスはdoneになっていないはず
    const res = await c.query<{ status: string }>(
      'SELECT status FROM stripe_webhook_events WHERE id = $1 AND stripe_account = $2 AND livemode = $3',
      [eventId, stripeAccount, livemode],
    );

    await cleanupEvent(c, eventId, stripeAccount, livemode);

    expect(res.rows[0].status).toBe('processing');
  }, 10000);
});
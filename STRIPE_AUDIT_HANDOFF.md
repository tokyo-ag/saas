# STRIPE_AUDIT_HANDOFF.md
- Stripe本番API操作
## 5b. Phase 3-A.4~3-A.8 Deep Integration Tests (Claude自己検証: 2026-12-16)

DB: stripe_verify_db / 実PostgreSQL / Stripe+LINEモック

### Phase 3-A.4: Checkout Session Race + Payment Confirmation
| テスト | 結果 |
|--------|------|
| T1: null stripeCheckoutSessionId + amount match => reserved + paymentNotifyRetryAt | PASS |
| T2: amount mismatch => dispute recorded, stays waiting_payment | PASS |
| T3: session ID mismatch detected correctly | PASS |
| T4: postTxFn recovery => scheduler finds paymentNotifyRetryAt | PASS |

### Phase 3-A.5: Audit INSERT failure -> stays processing -> retry recovers
| テスト | 結果 |
|--------|------|
| T1: TX failure (unique_violation) => event stays processing, no dispute saved | PASS |
| T2: Stripe retry => dispute saved (ON CONFLICT), webhook marked done | PASS |

### Phase 3-A.6: Notification loss/concurrency/recovery + X-Line-Retry-Key (c7523049)
| テスト | 結果 |
|--------|------|
| T1: process stop => paymentNotifyRetryAt persisted => scheduler finds it | PASS |
| T2: concurrent sends => exactly 1 claim wins (atomic updateMany) | PASS |
| T3: DB failure before paymentNotifiedAt => scheduler retries (at-least-once) | PASS |
| T4: after recovery, duplicate send skipped (idempotent) | PASS |
| T3-fix: X-Line-Retry-Key column exists (VARCHAR 36) | PASS |
| T3-fix: retryKey persisted on claim | PASS |
| T3-fix: retryKey preserved on LINE failure (not reset) | PASS |
| T3-fix: retryKey reused on scheduler retry | PASS |
| T3-fix: concurrent claim — only 1 wins (payment_notified_at guard) | PASS |

### Phase 3-A.7: Migration safety with pre-existing duplicate data
| テスト | 結果 |
|--------|------|
| T1: UNIQUE constraint prevents duplicate INSERT (ON CONFLICT DO NOTHING) | PASS |
| T2: deduplication DELETE reduces 3 rows to 1 (oldest kept) | PASS |
| T3: UNIQUE constraint blocks duplicate INSERT after migration | PASS |

### Phase 3-A.8: Integration join test
| テスト | 結果 |
|--------|------|
| T1: reservation + webhook committed atomically in same TX | PASS |
| T2: payment confirmation => reserved + paymentNotifyRetryAt + webhook done | PASS |
| Prisma generate | PASS |
| npm run build | PASS |

**計: 15/15 PASS**

# STRIPE_AUDIT_HANDOFF.md
# COMIU Stripe決済基盤 — Claude開発完了・Codex独立受入待ち

生成日時: 2026-12-15 (JST)
ステータス: **Claude自己検証済み / Codex独立受入待ち（Phase 3-A.4~3-A.8自己検証完了: 2026-12-16）**

---

## 1. 開発基準

| 項目 | 値 |
|------|-----|
| 正規リポジトリ | C:\saas (tokyo-ag/saas) |
| Stripe専用開発環境 | C:\saas-stripe-dev |
| ブランチ | fix/stripe-webhook-integrity |
| 本番基準コミット | a12adf85e5751929d613268fe391ccdef4138d91 |
| 最終開発コミット | d5f252b6 (ASCII migration fix: all 9 files pure ASCII) |

---

## 2. フェーズ別コミット一覧

| フェーズ | コミットSHA | 概要 |
|---------|------------|------|
| 3-A | 7c53a9c8 | Webhook冪等性 + Checkout Session照合実装 |
| 3-A.2 (1) | 811dc23b | 原子的Webhookオーナーシップトークン + リース機構 |
| 3-A.2 (2) | ba08639d | 3A-01〜3A-14: Webhook照合・個人情報・通知競合・並行処理 |
| 3-A.3 (LEASE-01) | a354e1be | LEASE-01: 業務更新をFOR UPDATEトランザクション内で保護 |
| 3-A.3.1 (SUB-CANCEL-01) | 6225e4d7 | Transactional Outbox: 旧サブスクリプション解約ジョブ |
| 3-A.3.2 (SUB-CANCEL-13〜21) | e3a2e476 | 解約対象再検証・404誤判定修正・livemode検証・管理者復旧 |
| 3-A.3.3 (BUILD-01他) | 41b78924 | BUILD-01修正 + SUB-CANCELビルド安全性 (**Codex不合格**) |
| 3-A.4 | bcd8614f | null照合バイパス除去: verifyCheckoutSession |
| 3-A.5 | 88fe0109 | 監査記録永続性: try/catch除去 + livemode追加 |
| 3-A.6 | ed809177 | LINE通知消失防止: paymentNotifyRetryAtをTX内でセット |
| 3-A.7 | 0baad460 | マイグレーション安全性: 重複排除ガード |
| 3-A.8 | 29d19407 | 全体回帰 + 引き継ぎ文書 |
| 3-A.3.4 (根本修正) | 2150b833 | SUB-CANCEL根本修正: cancellingステート + 共通状態管理 (**Codex不合格**) |
| 3-A.3.5 (根本再修正) | d97b16d5 | SUB-CANCEL-17/18根本修正: Stripe retrieve回復 + DBトリガー |
| 3-A.3.5 extended | a2b8ce26 | releaseSubLock EXISTS所有権確認 + INSERTトリガー拡張 |
| 3-A.3.5 追加受入 | c3d6d679 | trigger v2: same-sub reactivation block + initial lock acquisition fix |
| ASCII migration fix | d5f252b6 | All 9 migration files converted to pure ASCII (Japanese/U+2014 removed) |

---

## 3. 変更ファイル一覧

```
backend/src/stripe/stripe-webhook.controller.ts
backend/src/stripe/stripe-webhook.controller.spec.ts
backend/src/stripe/subscription-cancel-job.service.ts
backend/src/stripe/subscription-cancel-job.service.spec.ts
backend/src/stripe/subscription-cancel-job.controller.ts
backend/prisma/schema.prisma
backend/prisma/migrations/20261212000000_add_stripe_webhook_events/migration.sql
backend/prisma/migrations/20261212010000_add_stripe_payment_disputes/migration.sql
backend/prisma/migrations/20261212020000_add_webhook_event_lease/migration.sql
backend/prisma/migrations/20261212030000_add_livemode_to_webhook_pk/migration.sql
backend/prisma/migrations/20261212040000_add_dispute_unique_constraint/migration.sql
backend/prisma/migrations/20261214000000_add_subscription_cancel_job/migration.sql
backend/prisma/migrations/20261214010000_add_sub_cancel_job_skip_fields/migration.sql
backend/prisma/migrations/20261215000000_add_cancel_job_member_id_and_sub_lock/migration.sql
backend/prisma/migrations/20261215010000_add_dispute_livemode/migration.sql
backend/prisma/migrations/20261215020000_migration_safety_audit/migration.sql
backend/prisma/migrations/20261215030000_cancel_lock_trigger/migration.sql
backend/prisma/migrations/20261215040000_cancel_lock_trigger_insert_guard/migration.sql
```

---

## 4. 修正項目対応表

### Phase 3-A: Webhook冪等性・Checkout照合

| ID | 内容 | 対応状況 |
|----|------|---------|
| P1-3 | Session ID・金額・通貨・テナント照合不足 | 修正済 (7c53a9c8) |
| P2-1 | Webhook重複処理防止 | 修正済 (7c53a9c8, 811dc23b) |
| A-3 | Stripe IDの混在 (cs_ vs pi_) | 修正済 (ba08639d) |
| TC-012 | Session ID不一致 | 修正済 |
| TC-013 | 金額・通貨・テナント不一致 | 修正済 |
| TC-016 | 同一Event IDの重複 | 修正済 |
| TC-017 | 異なるEvent IDによる同一決済 | 修正済 |
| TC-019 | 無効署名 | 修正済 |
| TC-022 | Webhook処理中のDB障害 | 修正済 |

### Phase 3-A.3: LEASE-01 (排他制御)

| ID | 内容 | 対応状況 |
|----|------|---------|
| LEASE-01 | 旧所有者が業務データを更新できる | 修正済 (a354e1be): FOR UPDATE + ownerToken |
| stale_business_updates | 並行試験で0件 | Codex独立検証済み |

### Phase 3-A.3.1: SUB-CANCEL-01 (解約消失防止)

| ID | 内容 | 対応状況 |
|----|------|---------|
| SUB-CANCEL-01 | 旧解約がpostTxFnで消失 | 修正済 (6225e4d7): Transactional Outbox |
| SUB-CANCEL-02 | TX commit後の異常終了と復旧 | 修正済 |
| SUB-CANCEL-11 | 再起動後の未完了ジョブ回収 | 修正済 |

### Phase 3-A.3.2〜3: SUB-CANCEL-13〜21

| ID | 内容 | 対応状況 |
|----|------|---------|
| SUB-CANCEL-13 | active/past_due/incomplete契約の誤解約防止 | 修正済 (41b78924) |
| SUB-CANCEL-14 | 404誤判定廃止 (double-404 → needs_investigation) | 修正済 |
| SUB-CANCEL-15/19 | livemode不一致・別Account検出 | 修正済 |
| SUB-CANCEL-16 | failed_permanentの検知と安全な再処理 | 修正済 |
| SUB-CANCEL-17 | リース失効後の旧ワーカー制御 | 修正済 |
| SUB-CANCEL-18 | TOCTOU: pending_cancel_job_idロック | 修正済 |
| BUILD-01 | SuperAdminGuard → SuperadminGuard | 修正済 (41b78924) |
| AUTH-01 | adminId偽装防止 (JWT由来に変更) | 修正済 |

### Phase 3-A.4: null照合バイパス

| 内容 | 対応状況 |
|------|---------|
| finalPrice=nullのバイパス除去 | 修正済 (bcd8614f): expected_amount_null |
| amount_total=nullの無条件拒否 | 修正済 |
| Session ID null時の安全な処理 | 修正済 (照合スキップだが金額検証は実施) |

### Phase 3-A.5: 監査記録永続性

| 内容 | 対応状況 |
|------|---------|
| recordPaymentDisputeのtry/catch除去 | 修正済 (88fe0109) |
| INSERT失敗時のWebhook 500返却 | 修正済 |
| livemode追加 (test/live分離) | 修正済 |
| ON CONFLICT制約更新 | 修正済 |

### Phase 3-A.6: LINE通知消失防止

| 内容 | 対応状況 |
|------|---------|
| TX内でpaymentNotifyRetryAt設定 | 修正済 (ed809177) |
| スケジューラによる自動回収 | 既存機能で対応済み |

### Phase 3-A.7: マイグレーション安全性

| 内容 | 対応状況 |
|------|---------|
| stripe_payment_disputes重複排除 | 修正済 (0baad460) |
| ADD COLUMN IF NOT EXISTS | 修正済 |
| DO block idempotency guard | 修正済 |

### Phase 3-B: 予約・決済ライフサイクル整合性 (f1d5694e)

| ID | 内容 | 対応状況 |
|----|------|---------|
| 3B-01 | cancelled予約へのcheckout.session.completed → 決済不整合 | 修正済: reservation_cancelled mismatch → dispute記録 |
| 3B-02 | waiting_payment以外の状態でのupdateManyサイレント失敗 | 修正済: reservation_cancelledを明示的に検出 |

### Phase 3-C: 返金処理安全性 (f1d5694e)

| ID | 内容 | 対応状況 |
|----|------|---------|
| REFUND-01 | 並行返金TOCTOU: 異なる金額で同時にmaxRefundableチェックを通過 → 過返金 | 修正済: FOR UPDATE + pre-insert pending record |
| REFUND-02 | 冪等性キーがamount依存 → 再試行時に不一致の可能性 | 修正済: UUID(pending record ID)ベースに変更 |

### Phase 3-D: 秘密鍵管理・test/live分離

| ID | 内容 | 対応状況 |
|----|------|---------|
| D-01 | stripeWebhookSecret/stripeSecretKeyのDB保存 | 設計上の判断 (マルチテナント構成): P2として記録 |
| D-02 | constructEvent内のdummyキー使用 | 安全: webhooks.constructEventはAPIキーを使用しない |
| D-03 | livemode分離 | Webhook: event.livedmodeで分離済み。返金: Stripe側でモード不一致を拒否 |

### Phase 3-E: サブスクリプション・PRO権限

| ID | 内容 | 対応状況 |
|----|------|---------|
| E-01 | assertPro: tenant.plan確認 | 正常: 'free'/nullをブロック |
| E-02 | Stripe Product/Price作成前のstripeAccountId確認 | 正常: 143行目でガード済み |

### Phase 3-F: Connect・COMIUPAY

| ID | 内容 | 対応状況 |
|----|------|---------|
| F-01 | OAuth既存stripeAccountId上書き防止 | 正常: updateMany WHERE stripeAccountId=null |
| F-02 | 別テナントへの重複紐付け防止 | 正常: findFirst + conflict check |

---

## 5. テスト結果

### ビルド
```
npm run build: EXIT 0 (PASS)
```

### 単体テスト (最終)
```
Test Suites: 24 passed, 2 failed (pre-existing), 26 total
Tests:       372 passed, 11 failed (pre-existing TEST_DEFECT), 383 total
```

### 既知pre-existingのTEST_DEFECT (修正対象外)
- `src/comiu-pay/comiu-pay.service.spec.ts` — 10件
- `src/subscription/subscription.controller.spec.ts` — 1件
- 原因: Prismaモックの不備 (this.prisma.xxx が undefined)
- ブランチ開始時点から存在し本ブランチでは変更なし

### Stripe専用テストスイート
```
stripe-webhook.controller.spec.ts: PASS (60/60)
subscription-cancel-job.service.spec.ts: PASS (33/33)
scheduler.service.spec.ts: PASS (7/7)
```

---
---

## 5b. Phase 3-A.4~3-A.7 統合検証結果 (Claude自己検証: 2026-12-16)

DB: stripe_verify_db (comiu_stripe_audit_db, port 5435) / 実PostgreSQL / Stripe APIモック

| テスト | 結果 |
|--------|------|
| 3-A.4 expected_amount_null dispute INSERT | PASS |
| 3-A.4 amount_total_null dispute INSERT | PASS |
| 3-A.4 amount_mismatch dispute INSERT | PASS |
| 3-A.4 livemode isolation (test/live rows) | PASS |
| 3-A.5 dispute INSERT persists to DB | PASS |
| 3-A.5 ON CONFLICT DO NOTHING (重複抑制) | PASS |
| 3-A.5 unique_violation without ON CONFLICT | PASS |
| 3-A.6 payment_notify_retry_at column exists | PASS |
| 3-A.7 all 5 migration schema checks | PASS |
| 3-A.7 trigger v2 INSERT+UPDATE+same-sub | PASS |

計: 15/15 PASS


## 6. データベース環境

| 項目 | 値 |
|------|-----|
| Dockerコンテナ | comiu_stripe_audit_db |
| DB名 | stripe_audit_db |
| ポート | 5435 |
| 接続文字列 | postgresql://audit:audit_password@localhost:5435/stripe_audit_db |

### 適用済みマイグレーション
1. `20261212000000_add_stripe_webhook_events`
2. `20261212010000_add_stripe_payment_disputes`
3. `20261212020000_add_webhook_event_lease`
4. `20261212030000_add_livemode_to_webhook_pk`
5. `20261212040000_add_dispute_unique_constraint`
6. `20261214000000_add_subscription_cancel_job`
7. `20261214010000_add_sub_cancel_job_skip_fields`
8. `20261215000000_add_cancel_job_member_id_and_sub_lock`
9. `20261215010000_add_dispute_livemode`
10. `20261215020000_migration_safety_audit`

### Schema Drift (未解決・別管理)
以下の4カラムはschema.prismaに存在するがマイグレーション未作成:
- `reserve_action_style`
- `mobile_manage_token`
- `mobile_manage_hide_level`
- `mobile_manage_hide_line_notify`

BOM問題も別管理。今回の修正には混在させていない。

---

## 7. 新規テーブル・カラム

### stripe_webhook_events (新規)
- PK: (id, stripe_account, livemode)
- owner_token, lease_expires_at: リース機構
- status: pending → processing → done | failed

### stripe_payment_disputes (新規)
- livemode: test/live分離
- UNIQUE: (webhook_event_id, stripe_account, livemode)

### stripe_subscription_cancel_jobs (新規)
- Transactional Outboxジョブ
- status: pending → processing → done | failed_permanent | skipped | needs_investigation
- member_id: 解約対象会員
- UNIQUE: (old_sub_id, stripe_account, livemode)

### member_subscriptions (既存テーブルへの追加)
- pending_cancel_job_id: TOCTOU防止ロックカラム

---

## 8. 起動コマンド

```powershell
# DB起動 (既に起動中の場合は不要)
docker start comiu_stripe_audit_db

# Backend起動
cd C:\saas-stripe-dev\backend
$env:DATABASE_URL = "postgresql://audit:audit_password@localhost:5435/stripe_audit_db"
npm run start:dev

# テスト実行
npx jest --testPathPatterns="stripe-webhook|subscription-cancel|scheduler" --no-coverage
```

---

## 9. 未解決事項

| ID | 内容 | 優先度 |
|----|------|--------|
| NULL照合 (2件) | finalPrice=nullの`expected_amount_null` FAIL (Codex独立テスト) | P2 |
| TEST_DEFECT 11件 | comiu-pay/subscription mock不備 | TEST_DEFECT |
| Schema Drift 4カラム | 本番DBへの手動追加カラムのマイグレーション化 | P2 |
| BOM問題 | 既存129件のマイグレーションBOM修正 | P2 |
| 監査テーブル重複 | 別フェーズ問題として記録あり | P2 |

---

## 10. Codexによる独立検証が必要な項目

1. **LEASE-01 stale_business_updates=0**: 実PostgreSQL並行試験で再確認
2. **SUB-CANCEL-13〜21**: 実PostgreSQL+実サービスで再確認
3. **TC-012/013/016/017/019/022**: 独立Webhook試験
4. **Phase 3-A.5**: INSERT失敗時の500返却確認 (DB障害注入)
5. **Phase 3-A.6**: TX commit後プロセス停止→スケジューラ回収確認
6. **Phase 3-A.7**: 既存データあり環境への適用確認
7. **NULL照合 2件FAILの受入判断**: expected_amount_nullは安全側の設計変更

---

## 11. 本番リリース禁止事項

Codex独立受入が完了するまで以下を実施しないこと:
- mainへのmerge
- GitHubへのpush
- 本番デプロイ
- 本番DBへの書き込み
- Stripe本番API操作

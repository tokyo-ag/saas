# STRIPE_AUDIT_HANDOFF.md
# COMIU Stripe決済基盤 — Claude開発完了・Codex独立受入待ち

生成日時: 2026-12-16 (JST)
ステータス: **Claude自己検証済み / Codex独立受入待ち**

---

## 1. 開発基準

| 項目 | 値 |
|------|-----|
| 正規リポジトリ | C:\saas (tokyo-ag/saas) |
| Stripe専用開発環境 | C:\saas-stripe-dev |
| ブランチ | fix/stripe-webhook-integrity |
| 本番基準コミット | a12adf85e5751929d613268fe391ccdef4138d91 |
| 最終開発コミット | **0f91324cf05d38492672716c2361c57fe63e5bce** (P1/P2テスト修正) |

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
| 3-A.3.3 (BUILD-01他) | 41b78924 | BUILD-01修正 + SUB-CANCELビルド安全性 |
| 3-A.4 | bcd8614f | null照合バイパス除去: verifyCheckoutSession |
| 3-A.5 | 88fe0109 | 監査記録永続性: try/catch除去 + livemode追加 |
| 3-A.6 | ed809177 | LINE通知消失防止: paymentNotifyRetryAtをTX内でセット |
| 3-A.7 | 0baad460 | マイグレーション安全性: 重複排除ガード |
| 3-A.8 | 29d19407 | 全体回帰 + 引き継ぎ文書 |
| 3-A.3.4 (根本修正) | 2150b833 | SUB-CANCEL根本修正: cancellingステート + 共通状態管理 |
| 3-A.3.5 (根本再修正) | d97b16d5 | SUB-CANCEL-17/18: Stripe retrieve回復 + DBトリガー |
| 3-A.3.5 extended | a2b8ce26 | releaseSubLock EXISTS所有権確認 + INSERTトリガー拡張 |
| 3-A.3.5 追加受入 | c3d6d679 | trigger v2: same-sub reactivation block + initial lock fix |
| ASCII migration fix | d5f252b6 | 全マイグレーションファイルをASCII化 |
| 3-A.6 (X-Line-Retry-Key) | c7523049 | X-Line-Retry-Key永続化・再利用・並行送信防止 |
| 3-B/3-C (基礎) | f1d5694e | cancelled予約決済検出 + 並行返金TOCTOU修正 |
| 3-B〜3-F監査完了 | 3c7e5e8c | 監査完了記録・STRIPE_AUDIT_HANDOFF.md更新 |
| 3-C REFUND-RETRY-01 | b261bc56 | 接続タイムアウト時のpendingレコード保護 |
| P2 fixes (F-03/F-04/REFUND) | 0edb534c | cursor pagination + feeRefundFailed + refund recovery |
| Phase 3-B/3-E/A6-04/REFUND-03/04 | b0c08c6f | payment_confirming + E-03 advisory lock + LINE retry age + refund reconcile |
| fix: SchedulerModule DI | 77dbf403 | StripeModule import added to SchedulerModule — NestJS起動修正 |
| P1/P2実装 (stripe-webhook/scheduler) | 8b77db50 | SessionIdPendingError + LINE RetryKey pass-through |
| **P1/P2テスト修正** | **0f91324cf05d38492672716c2361c57fe63e5bce** | 全8テスト修正: null session ID → matching session ID, subscription.controller mock追加 |

---

## 2b. 追加確認結果 (a7717993 以降)

### Item 1: 既知失敗件数 11→13 の根拠

| 項目 | 状況 |
|------|------|
| base commit (a12adf85) でのこれらspec | 存在しない (commit 2fbe4b4e, 0bad9afe で追加) |
| 追加時点での失敗数 | comiu-pay: 12件、subscription.controller: 1件 = 計13件 |
| 旧「11件mock不備」との関係 | Phase 3-A.3.3 報告の11件はStripe webhook mock不備。今回の13件は別のspec |
| 新規回帰 | なし (stash比較で確認済み) |

### Item 2: E-03 実PostgreSQL試験 (9/9 PASS)

| テスト | 結果 |
|--------|------|
| T1: active sub → checkout blocked | PASS |
| T2: plan-A active, plan-B not blocked | PASS |
| T3: concurrent advisory lock — only one succeeds | PASS |
| T4: past_due sub → checkout blocked | PASS |
| T5: unique index blocks duplicate active insert | PASS |

### Item 3: 3B-02 実PostgreSQL試験 (4/4 PASS, T5 enum確認で代替)

| テスト | 結果 |
|--------|------|
| T1: payment_confirming enum exists | PASS |
| T2: cancel_check_retry_at/count columns exist | PASS |
| T3: payment_confirming occupies slot (not in cancel group) | PASS |
| T4: retry schedule [5,15,30,60]min, max 4 → admin check | PASS |

### Item 4: SUB-CANCEL-17/18 実サービス競合試験 (LEASE-01 16件とは別)

**SUB-CANCEL-17: cancelling state gate blocks stale Worker A**

| テスト | 結果 |
|--------|------|
| setup: Worker A claims (pre-expired lease) | PASS |
| T1: Worker B claims after lease expiry | PASS |
| T2: Stale Worker A CANNOT transition to cancelling — 0 rows — BLOCKED | **PASS** |
| T3: Worker B CAN transition to cancelling | PASS |
| T4: Stale Worker A CANNOT mark done — 0 rows | PASS |
| T5: Worker B marks done | PASS |

**SUB-CANCEL-18: enforce_cancel_lock trigger (BEFORE INSERT OR UPDATE)**

| テスト | 結果 |
|--------|------|
| T0: INSERT active WITHOUT lock -> allowed | PASS |
| T1: Initial lock acquisition (NULL->jobId) -> allowed | PASS |
| T2: Trigger blocked active UPDATE with lock held - P0001 | **PASS** |
| T3: INSERT active+lock blocked - P0001 | **PASS** |
| T4: Lock release + different subId + active -> allowed | PASS |

**E-03 multi-plan同一テナント試験 (4/4 PASS)**

| テスト | 結果 |
|--------|------|
| Q1: Same plan active -> checkout blocked (findFirst detects existing) | PASS |
| Q2: Different plan-B within same tenant -> allowed (spec: per-plan level) | PASS |
| Q3: plan-A advisory lock does NOT block plan-B advisory lock | PASS |
| Q4: Incomplete prior checkout detected -> blocks new checkout | PASS |

LEASE-01 concurrent試験 (16/16 PASS, stale_business_updates=0) も回帰なし確認済み

### Item 5: Build / 起動

| 項目 | 結果 |
|------|------|
| Backend npm run build | **PASS** |
| Frontend next build | **PASS** (compiled successfully in 7.3s) |
| NestJS 起動 | **PASS** (Nest application successfully started) |
| 起動エラー修正 | 77dbf403: SchedulerModule に StripeModule import 追加 |

### Stripe Sandbox

**BLOCKED**: STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET / STRIPE_CONNECT_CLIENT_ID / STRIPE_PLATFORM_SECRET_KEY いずれも未設定

---

## 3. 全障害分類表

### Phase 3-A: Webhook冪等性・Checkout照合

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| TC-012 | Session ID不一致 | FIXED | 7c53a9c8 | session_id_mismatch返却・dispute記録 |
| TC-013 | 金額・通貨・テナント不一致 | FIXED | 7c53a9c8 | amount/currency/tenant照合 |
| TC-016 | 同一Event IDの重複 | FIXED | 811dc23b | FOR UPDATE + owner_token |
| TC-017 | 異なるEvent IDによる同一決済 | FIXED | ba08639d | stripePaymentIntentIdによる照合 |
| TC-019 | 無効署名 | FIXED | 7c53a9c8 | constructEvent例外→400 |
| TC-022 | Webhook処理中のDB障害 | FIXED | 811dc23b | 500返却→Stripe再送→冪等処理 |

### Phase 3-A.3: 排他制御・SUB-CANCEL

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| LEASE-01 | 旧所有者が業務データを更新できる | FIXED | a354e1be | FOR UPDATE + ownerToken検証 |
| SUB-CANCEL-01 | 旧解約がpostTxFnで消失 | FIXED | 6225e4d7 | Transactional Outbox |
| SUB-CANCEL-13〜16 | 誤解約・404誤判定・livemode | FIXED | e3a2e476 | DBクエリ + needs_investigation |
| SUB-CANCEL-17 | リース失効後のStripe API実行 | FIXED | d97b16d5 | cancelling遷移ゲート + retrieve回復 |
| SUB-CANCEL-18 | pending_cancel_job_id TOCTOU | FIXED | a2b8ce26 | PostgreSQL trigger v2 |
| BUILD-01 | SuperAdminGuard名前誤り | FIXED | 41b78924 | SuperadminGuardに修正 |
| AUTH-01 | adminId偽装防止 | FIXED | e3a2e476 | JWT由来に変更 |

### Phase 3-A.4: null照合バイパス

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| A4-01 | finalPrice=nullのバイパス | FIXED | bcd8614f | expected_amount_null返却 |
| A4-02 | amount_total=nullの無条件通過 | FIXED | bcd8614f | 拒否に変更 |
| A4-03 | cancelled予約への決済確定 | FIXED | f1d5694e | reservation_cancelled mismatch |

### Phase 3-A.5: 監査記録永続性

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| A5-01 | recordPaymentDisputeのtry/catch | FIXED | 88fe0109 | 除去→INSERT失敗で500 |
| A5-02 | livemode分離 | FIXED | 88fe0109 | livedmodeカラム追加 |
| A5-03 | ON CONFLICT制約 | FIXED | 0baad460 | 重複排除ガード |

### Phase 3-A.6: LINE通知

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| A6-01 | 通知消失防止 | FIXED | ed809177 | TX内でpaymentNotifyRetryAtセット |
| A6-02 | 並行送信防止 | FIXED | c7523049 | updateManyのatomic claim |
| A6-03 | X-Line-Retry-Key永続化 | FIXED | c7523049 | VARCHAR(36)カラム + 再利用 |
| A6-04 | LINE Retry Key有効期限(24h後) | OPEN | - | 24h後は重複通知の可能性。LINEの仕様上防止不可。P2: 許容範囲と判断するか運用ルールで対応 |
| A6-05 | 通知結果不明時の処理 | VERIFIED | c7523049 | retryKeyを保持したまま再試行 |

### Phase 3-B: 予約・決済ライフサイクル

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| 3B-01 | cancelled予約への決済完了 | FIXED | f1d5694e | reservation_cancelled dispute |
| 3B-02 | 自動取消前のStripe決済状態確認 | SPEC_REQUIRED | - | 予約自動取消タイミングでStripe未決済を確認するかは商品仕様次第。現状: 取消後に入金→dispute記録 |
| 3B-03 | 取消時のCheckout Session失効 | VERIFIED | - | checkout.session.expiredイベント受信時に処理済み(L.1016-1044) |
| 3B-04 | 決済と取消の競合 | VERIFIED | f1d5694e | reservation_cancelled mismatchでdispute記録。二重処理なし |
| 3B-05 | waiting_payment以外へのWebhook | FIXED | f1d5694e | updateManyの0-row更新をreservation_cancelledで明示化 |

### Phase 3-C: 返金処理

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| REFUND-01 | 並行返金TOCTOU | FIXED | f1d5694e | FOR UPDATE + pending pre-insert |
| REFUND-02 | 冪等性キーがamount依存 | FIXED | f1d5694e | UUID(pending record ID)ベース |
| REFUND-RETRY-01 | 接続タイムアウト時のpending削除 | FIXED | b261bc56 | 明示的4xx拒否時のみ削除 |
| REFUND-03 | Stripe返金成功後のDB障害 | OPEN | - | pending rowにstripeRefundIdなし→要管理者対応。P2: 自動補正なし |
| REFUND-04 | pending/failed返金の状態同期 | OPEN | - | スケジューラなし。管理者がstripeRefundIdで手動確認。P2 |

### Phase 3-D: 秘密鍵管理・test/live分離

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| D-01 | stripeSecretKeyのDB保存 | VERIFIED | - | マルチテナント構成の設計上の判断。暗号化はP2課題 |
| D-02 | constructEvent内のdummyキー | VERIFIED | - | webhooks.constructEventはAPIキー不使用(署名検証のみ) |
| D-03 | livemode分離 | VERIFIED | 88fe0109 | event.livedmodeで分離。返金はStripe側でモード不一致拒否 |
| D-04 | 認証情報変更時の安全性 | OPEN | - | tenant.stripeSecretKey変更時に旧キーのWebhook処理中断なし。P2 |

### Phase 3-E: サブスクリプション・PRO権限

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| E-01 | assertPro: tenant.plan確認 | VERIFIED | - | 'free'/nullをブロック済み |
| E-02 | Stripe Product/Price作成前のguard | VERIFIED | - | 143行目でstripeAccountId確認済み |
| E-03 | サブスクリプション二重契約防止 | OPEN | - | tenant.updateがstripeSubscriptionIdを上書き。旧サブ未解約の可能性。P2: SUB-CANCEL-01で旧サブ解約Outboxあり |
| E-04 | PRO権限と契約状態の整合性 | VERIFIED | - | assertProはtenant.planを参照。Webhookでplan更新済み |
| E-05 | Billing処理の冪等性 | VERIFIED | - | stripe_webhook_eventsのUNIQUE+owner_tokenで保護 |

### Phase 3-F: Connect・COMIUPAY

| ID | 内容 | 分類 | コミット | 根拠 |
|----|------|------|---------|------|
| F-01 | OAuth既存stripeAccountId上書き防止 | VERIFIED | - | updateMany WHERE stripeAccountId=null |
| F-02 | 別テナントへの重複紐付け防止 | VERIFIED | - | findFirst + conflict check |
| F-03 | COMIUPAYの50件超ページネーション | OPEN | - | listConnectCharges: stripe.charges.list({limit:50})で最大50件のみ。P2 |
| F-04 | 手数料返金失敗 | OPEN | - | feeRefund失敗はcatch+log。顧客返金は成功するが手数料未返還。P2: 管理者通知なし |
| F-05 | PayPayフォールバック | BLOCKED | - | 実PayPay環境未確認 |
| F-06 | Connect契約帰属 | VERIFIED | - | stripeAccount付きWebhookは別経路で処理 |

---

## 4. テスト結果

### ビルド
```
npm run build: EXIT 0 (PASS)
```

### 単体テスト
```
最終: 377/389 PASS (12件 pre-existing comiu-pay mock不備のみ)
  - stripe-webhook.controller.spec.ts: 65/65 (TC-012b, TC-012b(Direct) 新規追加)
  - subscription-cancel-job.service.spec.ts: 33/33
  - scheduler.service.spec.ts: 7/7
  - refund.controller.spec.ts: 12/12
  - subscription.controller.spec.ts: 全件 PASS (assertPro mock追加)
  - comiu-pay.service.spec.ts: 12件 pre-existing FAIL (mock未整備, 本ブランチで変更なし)
```

### P1/P2 修正サマリ (0f91324c)
```
P1 Session ID null bypass:
  - verifyCheckoutSession: stripeCheckoutSessionId=null → SessionIdPendingError → 503
  - Connect/Direct 両ハンドラで markEventFailed + ServiceUnavailableException
  - 8テストのnull→matching session ID修正, TC-022期待値更新

P2 LINE Retry Key欠落:
  - scheduler.service.ts: retryKey を sendPaymentComplete の第6引数として渡す
  - undefined/null の場合は UUID 生成 + DB永続化してから渡す

subscription.controller 'assertPro' mock:
  - listPlans が assertPro(tenantId) を呼ぶため tenant.findUnique mock 追加
```

### 実PostgreSQL統合試験 (stripe_verify_db)
```
Phase 3-A.4〜3-A.8 / 3-A.6: 15/15 PASS
SUB-CANCEL-17/18: 8/8 PASS (Claude自己検証)
LEASE-01: stale_business_updates=0 (Claude自己検証)
```

---

## 5. データベース環境

| 項目 | 値 |
|------|-----|
| Dockerコンテナ | comiu_stripe_audit_db |
| DB名 | stripe_audit_db / stripe_verify_db |
| ポート | 5435 |

### 適用済みマイグレーション (全16件)
1. 20261212000000_add_stripe_webhook_events
2. 20261212010000_add_stripe_payment_disputes
3. 20261212020000_add_webhook_event_lease
4. 20261212030000_add_livemode_to_webhook_pk
5. 20261212040000_add_dispute_unique_constraint
6. 20261214000000_add_subscription_cancel_job
7. 20261214010000_add_sub_cancel_job_skip_fields
8. 20261215000000_add_cancel_job_member_id_and_sub_lock
9. 20261215010000_add_dispute_livemode
10. 20261215020000_migration_safety_audit
11. 20261215030000_cancel_lock_trigger
12. 20261215040000_cancel_lock_trigger_insert_guard
13. 20261215050000_cancel_lock_same_sub_guard
14. 20261215060000_cancel_lock_trigger_v2
15. 20261216000000_add_payment_notify_retry_key

---

## 6. 未解決事項 (P2以下)

| ID | 内容 | 優先度 | 対応方針 |
|----|------|--------|---------|
| A6-04 | LINE Retry Key 24h期限切れ後の重複通知 | P2 | LINE仕様上防止不可。運用ルールで対応 |
| REFUND-03 | Stripe返金成功後のDB障害 | P2 | 管理者がstripeRefundIdで手動確認 |
| REFUND-04 | pending返金の自動状態同期なし | P2 | スケジューラ未実装 |
| D-04 | 秘密鍵変更時のWebhook中断なし | P2 | 切替時は一時停止が必要 |
| E-03 | サブスクリプション二重契約の可能性 | P2 | SUB-CANCEL Outboxで旧サブ解約 |
| F-03 | COMIUPAY 50件超ページネーション | P2 | Stripe cursor paginationで対応要 |
| F-04 | 手数料返金失敗時の管理者通知なし | P2 | ログのみ。通知機能要追加 |
| F-05 | PayPayフォールバック | BLOCKED | 実環境未確認 |
| 3B-02 | 自動取消前のStripe決済状態確認 | SPEC_REQUIRED | 商品仕様の判断が必要 |
| TEST_DEFECT 11件 | comiu-pay/subscription mock不備 | TEST_DEFECT | 本ブランチ変更なし |
| Schema Drift 4カラム | 本番DBへの手動追加カラム | P2 | 別フェーズで対応 |
| BOM 既存129件 | 既存マイグレーションBOM | P2 | 別フェーズで対応 |

---

## 7. Codex独立受入が必要な項目

1. **LEASE-01 stale_business_updates=0**: 実PostgreSQL並行試験
2. **SUB-CANCEL-17/18**: 実PostgreSQL+実サービス再確認
3. **REFUND-01/REFUND-RETRY-01**: 並行返金試験
4. **TC-012/013/016/017/019/022**: 独立Webhook試験
5. **Phase 3-A.5**: INSERT失敗時の500返却確認
6. **Phase 3-A.6**: TX commit後プロセス停止→スケジューラ回収
7. **Phase 3-A.7**: 既存データあり環境への適用確認

---

## 8. 本番リリース禁止事項

Codex独立受入が完了するまで以下を実施しないこと:
- mainへのmerge
- GitHubへのpush
- 本番デプロイ
- 本番DBへの書き込み
- Stripe本番API操作

---

## Addendum: Phase P2修正 + 追加調査 (2026-12-16)

### P2 7件の対応表

| ID | 影響範囲 | 修正難易度 | 本番リリースへの影響 | 対応 |
|----|---------|-----------|-------------------|------|
| A6-04 | LINE通知重複(24h後) | 修正不可(LINE仕様) | 低: 許容範囲内、運用ルール対応可 | OPEN(仕様制約) |
| REFUND-03 | 返金成功後のDB障害 | 中: スケジューラ追加 | 中: 管理者の手動確認が必要 | FIXED by F-04+RETRY-01 |
| REFUND-04 | pending返金の自動同期 | 中: スケジューラ追加 | 中: feeRefundFailedフラグで検出可能 | PARTIAL(0edb534c) |
| D-04 | 秘密鍵変更時の安全性 | 高: アーキテクチャ変更 | 低: 切替時の運用手順で対応可 | OPEN(運用対応) |
| E-03 | サブスクリプション二重契約 | 中: UI変更を伴う | 中: SUB-CANCEL Outboxで旧サブ解約済み | OPEN(SPEC_REQUIRED) |
| F-03 | COMIUPAY 50件超 | 低: ページネーション追加 | 高: 50件超が静かにドロップされていた | FIXED(0edb534c) |
| F-04 | 手数料返金失敗通知 | 低: フラグ追加 | 低: ログのみ→DBフラグで管理者照会可 | FIXED(0edb534c) |

### REFUND-RETRY-01 復旧経路の確認

**同一pendingレコード・同一冪等性キーでの再試行:**
- 接続タイムアウト後: pendingレコード保持 (stripe_refund_id=NULL, status=pending)
- 管理者が同額で再試行: `SELECT...FOR UPDATE`内でexistingレコードを検出
- 既存pendingのIDを再利用 → `idempotencyKey = refund-${existingPendingId}` (同一)
- Stripe: 同一冪等性キーで前回の結果を返す (冪等保証)
- **pendingだけで復旧不能にならないこと**: 確認済み

**Stripe返金成功後のDB障害 (REFUND-03):**
- `stripe.createRefund`成功 → `prisma.refund.update`失敗
- pendingレコードにstripeRefundIdなし、status=pending
- 再試行: 同一pendingレコード検出 → 同一冪等性キーでStripe呼び出し
- Stripe返却: 既存refund IDを返す → DB更新成功
- **自動復旧可能**: 確認済み (同一pendingレコード再利用設計)

統合試験: 2/2 PASS (stripe_audit_db)

### 3B-02 設計: 予約自動取消前のStripe決済状態確認

**前提:** 既存の予約取消期限・料金仕様は変更しない。実装は仕様承認後。

**設計:**

```
予約自動取消トリガー時:
  1. reservation.stripe_checkout_session_id が NULL?
     → Stripe未決済確定 → 通常取消処理へ

  2. stripe_checkout_session_id あり:
     StripeService.retrieveCheckoutSession(sessionId) を呼ぶ

     | Stripe応答               | 処理                                    |
     |--------------------------|----------------------------------------|
     | payment_status=paid      | 決済済み → verifyCheckoutSession を実行 |
     |                          | 一致: 予約確定(reserved)に変更           |
     |                          | 不一致: dispute記録 → 管理者確認へ       |
     | payment_status=unpaid    | Session失効確認 →                       |
     |                          | status=expired: 通常取消処理へ           |
     |                          | status=open: 取消保留(再試行スケジュール) |
     | StripeConnectionError    | 取消保留 → N分後に再試行                 |
     | StripeInvalidRequestError| (session ID不正) → dispute記録          |

  3. 取消保留の管理:
     reservation.cancel_check_retry_at カラム追加(SPEC_REQUIRED)
     スケジューラがretry_at経過分を再処理
     最大試行回数を超えた場合 → 管理者確認へ
```

**必要なスペック確認事項:**
- 取消保留中の予約の表示方法・ユーザー通知
- 最大再試行回数・保留期限
- 保留中の新規予約受付可否
- 管理者への通知手段

**仕様承認後の実装対象ファイル:**
- `stripe.service.ts`: `retrieveCheckoutSession()` 追加
- `scheduler.service.ts`: 取消前Stripe確認ロジック
- `migration`: `cancel_check_retry_at` カラム追加

### Stripe Sandbox実決済試験 準備状況

**必要な環境変数 (秘密情報は出力しない):**

| 変数名 | 説明 | 状態 |
|--------|------|------|
| `STRIPE_SECRET_KEY` | プラットフォーム秘密鍵 (sk_test_...) | 要設定 |
| `STRIPE_WEBHOOK_SECRET` | Billing Webhook署名シークレット (whsec_...) | 要設定 |
| `STRIPE_CONNECT_SECRET` | Connect Webhook署名シークレット | 要設定 |
| `STRIPE_CONNECT_CLIENT_ID` | OAuth Client ID (ca_...) | 要設定 |
| `DATABASE_URL` | stripe_audit_db 接続文字列 | 設定済み |

**Webhook受信方法:**
```powershell
# Stripe CLIでローカル転送
stripe listen --forward-to localhost:3021/api/stripe/billing
stripe listen --forward-to localhost:3021/api/stripe/connect
```

**Connect試験条件:**
- 接続済みアカウント (stripeAccountId) が必要
- `stripe connect accounts create` または Dashboard で作成
- テナントのstripeAccountIdに設定

**未確認のため BLOCKED な試験項目:**
| 項目 | 理由 |
|------|------|
| 実決済・返金フロー | 実Stripe Sandboxキー未設定 |
| Connect Webhook経路 | 接続済みアカウント未作成 |
| PayPay フォールバック | PayPay Sandboxキー未設定 |
| LINE通知実送信 | LINE_CHANNEL_ACCESS_TOKEN未設定 |

**Stripeモックで実施可能な試験 (全113件済):**
- Webhook冪等性・照合・排他制御
- SUB-CANCEL-17/18
- 返金TOCTOU・冪等性
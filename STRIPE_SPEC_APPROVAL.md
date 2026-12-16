# COMIU Stripe決済基盤 — 承認用最終仕様書

作成日: 2026-12-16  
基準コミット: 374ff8a3  
ステータス: **承認待ち（実装前）**

---

## 1. 3B-02: 予約自動取消前のStripe決済状態確認

### 1-1. 目的

予約の自動取消タイミングでStripeに決済が完了している場合、取消を中止して予約を確定する。
決済中・障害時は即時取消せず保留し、安全性を確保する。

### 1-2. 既存仕様への影響

- 予約取消期限・料金仕様：**変更なし**
- 取消処理のトリガー（スケジューラ）：**変更なし（処理内容のみ追加）**
- ReservationStatus 追加値：`payment_confirming`（決済確認保留中）

### 1-3. 状態遷移

```
waiting_payment（取消期限到達）
  │
  ├─ stripe_checkout_session_id が NULL
  │    → 通常取消（cancelled）
  │
  └─ stripe_checkout_session_id あり
       │
       ├─ retrieveCheckoutSession 成功
       │    ├─ payment_status = paid
       │    │    → verifyCheckoutSession 実行
       │    │         一致: waiting_payment → reserved（予約確定）
       │    │         不一致: dispute記録 → 管理者確認（payment_confirming）
       │    │
       │    ├─ payment_status = unpaid
       │    │    └─ session.status
       │    │         expired: → cancelled
       │    │         open:    → payment_confirming（再試行スケジュール）
       │    │
       │    └─ payment_status = no_payment_required
       │         → cancelled
       │
       └─ StripeConnectionError / タイムアウト
            → payment_confirming（再試行スケジュール）
```

### 1-4. 再試行スケジュール

| 試行回数 | 待機時間 |
|---------|---------|
| 1回目 | 5分後 |
| 2回目 | 15分後 |
| 3回目 | 30分後 |
| 4回目 | 60分後 |
| 5回目以上 | 管理者確認（payment_confirming 維持） |

`cancel_check_retry_at` カラムで次回試行時刻を管理。

### 1-5. 予約枠・重複予約の扱い

- **payment_confirming 中は予約枠を維持**（capacity カウントに含める）
- 同一メンバーの同一イベントへの重複予約：**禁止**
  （waiting_payment / payment_confirming は「予約中」として扱う）
- 同一メンバーの別イベントへの予約：**許可**

### 1-6. 管理者確認対象

以下の条件に該当する予約は管理者確認キュー対象：
- 再試行上限（5回）到達
- verifyCheckoutSession での照合不一致（決済済みだが金額等が不一致）

管理者画面への通知方式：**要仕様確認（メール / LINE / 管理画面バッジ）**

### 1-7. 必要なDB変更

| カラム | テーブル | 型 | 説明 |
|--------|---------|-----|------|
| `cancel_check_retry_at` | reservations | DateTime? | 次回確認試行時刻 |
| `cancel_check_retry_count` | reservations | Int default 0 | 試行回数 |
| `payment_confirming` | ReservationStatus enum | 追加値 | 決済確認保留中 |

### 1-8. 承認前の確認事項

- [ ] payment_confirming 中の予約の表示文言（ユーザー向け・管理者向け）
- [ ] 管理者への通知手段（メール / LINE / バッジ）
- [ ] 再試行上限数（現案: 5回）
- [ ] 保留中の新規予約受付可否（現案: 枠を維持するため不可）
- [ ] StripeInvalidRequestError（session ID不正）時の処理（現案: dispute記録）

---

## 2. E-03: サブスクリプション二重契約防止

### 2-1. 目的

同一メンバーが同一団体（テナント）に対して複数のアクティブなサブスクリプションを持つことを防止する。

### 2-2. 既存仕様への影響

- 別テナントへの加入：**変更なし（許可）**
- 既存の解約フロー（SUB-CANCEL Outbox）：**変更なし**

### 2-3. 二重契約防止ロジック

#### checkout.session.completed 受信時（Billing Webhook）

```
新規 stripeSubscriptionId 受信
  │
  ├─ MemberSubscription.status IN (active, past_due, incomplete) の既存契約なし
  │    → 新規契約として通常処理
  │
  └─ 既存契約あり（同一 memberId × tenantId × planId）
       ├─ 既存 stripeSubscriptionId == 新規
       │    → 冪等: 何もしない（done）
       │
       ├─ 既存 stripeSubscriptionId != 新規 かつ 既存 status = incomplete
       │    → 既存契約の復旧を優先
       │       新規 Subscription を Stripe でキャンセル（SUB-CANCEL Outbox追加）
       │       既存契約はそのまま維持
       │
       └─ 既存 stripeSubscriptionId != 新規 かつ 既存 status IN (active, past_due)
            → dispute記録（二重課金の可能性）→ 管理者確認
               新規 Subscription を Stripe でキャンセル（SUB-CANCEL Outbox追加）
```

#### 並行 Checkout 生成の対策

Checkout Session 作成 API に以下を追加：
- `SELECT FOR UPDATE` でメンバーの既存契約を確認
- `active / past_due / incomplete` の契約が存在する場合は Session 作成を拒否（409）
- ユーザーへのメッセージ：「既存の契約があります。管理画面から確認してください。」

### 2-4. 必要なDB変更

既存テーブル変更なし。
新規インデックス追加（任意）：
```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_sub_active
  ON member_subscriptions (tenant_id, member_id, plan_id)
  WHERE status IN ('active', 'past_due', 'incomplete');
```

### 2-5. 承認前の確認事項

- [ ] incomplete 状態の既存契約への対応（現案: 復旧優先）
- [ ] 管理者への通知手段（二重課金検出時）
- [ ] Checkout Session 作成拒否のエラーメッセージ文言
- [ ] 並行 Checkout（複数タブ開き）の許容範囲

---

## 3. 残存課題の対応方針

### 3-1. A6-04: LINE Retry Key 有効期限経過後

**現状:** 24時間後に Retry Key が LINE 側で無効化される。現在のコードは期限確認なし。

**対応方針（実装不要・運用対応）:**  
`payment_notify_retry_key` の生成時刻を `payment_notify_retry_at` と照合し、
24時間を超えた場合は通知を **送信せず `needs_manual_check` フラグを立てる**。

| 状態 | 処理 |
|------|------|
| retryAt 設定から 24時間未満 | 通知送信（Retry Key 再利用） |
| retryAt 設定から 24時間以上 | 無条件再送せず → 管理者確認対象 |

承認が必要な事項：
- [ ] 管理者確認手段（通知 or 管理画面フラグ）
- [ ] 24時間経過後の通知をスキップするか手動で再送するか

### 3-2. D-04: Stripe 秘密鍵変更時の安全な手順

**影響範囲:**

| 対象 | 影響 |
|------|------|
| 処理中の Webhook | 旧キーで受信・旧署名シークレットで検証 → 旧署名シークレット無効化後にエラー |
| 進行中の返金 | `createRefund` の呼び出しは新キーで実行される → 問題なし（Stripe側でPIは維持） |
| 進行中の Checkout Session | 決済完了通知（Webhook）が旧署名シークレットで届く可能性あり |
| SUB-CANCEL ジョブ | ジョブ実行中に `stripe.subscriptions.cancel` の認証が変わる |

**推奨変更手順:**

```
1. 新しい秘密鍵・署名シークレットを Stripe Dashboard で生成
2. Railway 環境変数を新旧両方対応できるよう「旧+新」の二重検証に切り替え
   （実装が必要: constructEvent を旧→新の順で試行）
3. 未完了ジョブ・保留 Webhook がないことを確認
4. 旧署名シークレットを無効化
5. Railway 環境変数から旧キーを削除
```

現在の実装は単一シークレットのみ対応。ロールオーバー実装は **承認後**。

### 3-3. REFUND-03/04: pending 返金の長期間復旧保証

**現状の復旧フロー (0edb534c 実装済み):**

```
接続タイムアウト → pending記録保持
           ↓
管理者が同額で再試行
           ↓
FOR UPDATE 内で既存 pending 検出（stripe_refund_id IS NULL）
           ↓
同一 idempotencyKey = refund-${existingPendingId}
           ↓
Stripe: 前回と同一 refund ID を返す（冪等保証: Stripe は同一冪等性キーの結果を24時間保持）
           ↓
DB 更新: stripeRefundId 設定、status 更新
```

**長期間経過（24時間超）の場合:**

| 経過時間 | Stripe の冪等性保証 | 対応 |
|---------|-----------------|------|
| 24時間未満 | 保証あり: 同一 refund ID 返却 | 自動復旧 |
| 24時間以上 | 保証なし: 新規 refund として処理 | Stripe側で重複確認が必要 |

**24時間超の安全な復旧手順（運用）:**

```
1. Stripe Dashboard で payment_intent ID から返金済みか確認
2. 返金済み: stripe_refund_id を手動でDBに設定（admin API or 直接更新）
3. 未返金: pending レコードを削除 → 新規返金実行
```

**スケジューラ自動同期（REFUND-04、将来実装）:**  
30分毎に `stripe_refund_id IS NULL AND created_at < NOW() - INTERVAL '30 minutes'` を検索し、
Stripe Retrieve API で状態確認 → 自動更新。承認後に実装。

### 3-4. F-04: feeRefundFailed の検知・復旧・解消

**検知（実装済み: 0edb534c）:**
```sql
SELECT * FROM refunds
WHERE fee_refund_failed = true
  AND created_at > NOW() - INTERVAL '30 days'
ORDER BY created_at DESC;
```

**復旧手順:**

```
1. reservation.stripe_application_fee_id を確認
2. Stripe Dashboard で applicationFee の refund 状況確認
3. 未返金: Stripe Dashboard から手動で fee refund 実行
4. 完了後: refunds.fee_refund_failed = false、stripe_fee_refund_id を設定
   （admin 修正 API の実装、または DB 直接更新）
```

**解消条件:** `stripe_fee_refund_id IS NOT NULL AND fee_refund_failed = false`

---

## 4. Stripe Sandbox 実決済試験準備

> **更新:** 2026-12-16 環境変数名を実コードと一致。Price ID 2件追加。本番分離確認追加。

### 4-1. 必要な環境変数（実コード照合済み）

**設定先:** `C:\saas-stripe-dev\backend\.env.test.local`（`.gitignore` 対象であることを確認）

| 変数名 | 用途 | 取得元 |
|--------|------|--------|
| `STRIPE_BILLING_SECRET_KEY` | プラットフォーム API 秘密鍵 (sk_test_...) | Stripe Dashboard > Developers > API keys > テストモード秘密鍵 |
| `STRIPE_BILLING_WEBHOOK_SECRET` | Billing Webhook 署名検証 (whsec_...) | `stripe listen --forward-to .../stripe-webhook/billing` 起動時に表示 |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | Connect Webhook 署名検証 (whsec_...) | `stripe listen --forward-to .../stripe-webhook/connect` 起動時に表示（別の値） |
| `STRIPE_CONNECT_CLIENT_ID` | Connect OAuth Client ID (ca_...) | Stripe Dashboard > Connect > Settings > Client ID |
| `STRIPE_PRO_PRICE_ID` | PRO プランの Price ID (price_...) | Stripe Dashboard > Products > PRO > Price ID |
| `STRIPE_STANDARD_PRICE_ID` | スタンダードプランの Price ID (price_...) | Stripe Dashboard > Products > スタンダード > Price ID |

> `STRIPE_BILLING_WEBHOOK_SECRET` と `STRIPE_CONNECT_WEBHOOK_SECRET` は
> `stripe listen` 起動のたびに異なる値が発行される。
> 起動後に `.env.test.local` を更新し Backend を再起動すること。

**秘密情報は絶対に環境変数ファイル外・Git コミット・チャットに出力しないこと。**

### 4-1b. 本番環境との完全分離確認

| サービス | 分離方法 | 確認事項 |
|---------|---------|---------|
| **PostgreSQL** | port 5435 / `stripe_audit_db` / Docker `comiu_stripe_audit_db` | `DATABASE_URL=postgresql://audit:audit_password@localhost:5435/stripe_audit_db` |
| **Stripe** | テストモード (`sk_test_...`) のみ使用 | `STRIPE_BILLING_SECRET_KEY` が `sk_test_` 始まりであること |
| **LINE** | テスト用チャネルのみ | 本番チャネルアクセストークン使用禁止 |
| **Gmail** | テスト用 Gmail アカウントのみ | 本番 `GMAIL_USER` 使用禁止 |
| **Vercel Blob** | テスト不要なら未設定でよい | 画像アップロードを試験しない場合は `BLOB_READ_WRITE_TOKEN` 不要 |
| **Railway** | 検証環境は Railway に接続しない | `DATABASE_URL` が Railway URL でないことを確認 |
| **Frontend API 接続先** | `NEXT_PUBLIC_API_URL=http://localhost:3021` | Frontend の `.env.test.local` に設定 |


### 4-2. Stripe CLI 接続・Webhook 転送手順

**Webhook ルート（Controller 実装確認済み）:**
- Billing : `POST /stripe-webhook/billing`  → stripe-webhook.controller.ts:289
- Connect : `POST /stripe-webhook/connect`  → stripe-webhook.controller.ts:503
- Direct  : `POST /stripe-webhook/:tenantId` → stripe-webhook.controller.ts:1187

```powershell
# ターミナル 1: Stripe CLI ログイン
stripe login

# ターミナル 2: Billing Webhook 転送
# 表示された whsec_ を STRIPE_BILLING_WEBHOOK_SECRET に設定
stripe listen --forward-to http://localhost:3021/stripe-webhook/billing

# ターミナル 3: Connect Webhook 転送
# 表示された whsec_ を STRIPE_CONNECT_WEBHOOK_SECRET に設定（Billingとは別の値）
stripe listen --forward-to http://localhost:3021/stripe-webhook/connect

# ターミナル 4: Backend 起動（.env.test.local 設定後）
cd C:\saas-stripe-dev\backend
npm run start:dev
# NestJS が port 3021 で起動することを確認

# ターミナル 5: Frontend 起動（オプション）
cd C:\saas-stripe-dev\frontend
npm run dev
# Next.js が port 3022 で起動することを確認
```

### 4-3. Connect アカウント準備

```powershell
# テスト用 Connected Account 作成
stripe accounts create --type=express --country=JP

# 返却された acct_xxxx を tenant.stripe_account_id に設定
```

### 4-4. 実決済試験一覧

| # | 試験項目 | 前提 | 期待結果 | BLOCKED理由 |
|---|---------|------|---------|------------|
| S-01 | Checkout Session 作成→決済完了 | `STRIPE_BILLING_SECRET_KEY` | reservation → reserved | BLOCKED（キー未設定） |
| S-02 | checkout.session.completed Webhook 受信 | `STRIPE_BILLING_WEBHOOK_SECRET` + CLI転送中 | stripe_webhook_events に記録 | BLOCKED（キー未設定） |
| S-03 | 金額不一致 Webhook | S-01後 finalPrice 変更 | dispute記録 | BLOCKED（S-01未実施） |
| S-04 | 署名無効テスト (`stripe trigger`) | `STRIPE_BILLING_WEBHOOK_SECRET` | 400返却 | BLOCKED（キー未設定） |
| S-05 | 管理者返金実行 | S-01後 | refunds テーブルに記録 | BLOCKED（S-01未実施） |
| S-06 | 返金後 Webhook (charge.refunded) | S-05後 + CLI転送中 | stripe_webhook_events に記録 | BLOCKED（S-05未実施） |
| S-07 | Connect 経由決済 | `STRIPE_BILLING_SECRET_KEY` + acct設定 | S-01〜S-06 と同等 | BLOCKED（Connected Account未作成） |
| S-08 | サブスクリプション契約 | 全4件 + Price ID両件 + acct | customer.subscription.created | BLOCKED（Price ID未設定） |
| S-09 | サブスクリプション更新 | S-08後 | customer.subscription.updated | BLOCKED（S-08未実施） |
| S-10 | サブスクリプション解約 | S-08後 | SUB-CANCEL ジョブ実行 | BLOCKED（S-08未実施） |
| S-11 | Webhook 重複配信 | `STRIPE_BILLING_WEBHOOK_SECRET` + CLI転送中 | 2回目は done で即返却 | BLOCKED（キー未設定） |
| S-12 | LINE 決済完了通知 | `LINE_CHANNEL_ACCESS_TOKEN`（テスト用） | pushMessage 送信 | BLOCKED（LINEキー未設定） |

---

## 5. 承認依頼サマリー

| 仕様 | 承認が必要な決定事項 | 実装影響 |
|------|-------------------|---------|
| 3B-02 | payment_confirming 表示文言、管理者通知手段、再試行上限、並行予約制限 | スケジューラ変更、DB追加2カラム、ReservationStatus追加 |
| E-03 | incomplete 優先復旧、Checkout 作成拒否メッセージ | Webhook Controller修正、LIFF Checkout API修正 |
| A6-04 | 24時間超のスキップ方針、管理者通知手段 | スケジューラ修正 |
| D-04 | 二重シークレット検証の要否 | stripe-webhook.controller.ts 修正 |
| REFUND-04 | 自動同期スケジューラの優先度 | scheduler.service.ts 追加 |
| F-04 | fee refund 修正用 admin API の要否 | admin endpoint 追加 |

# Stripe 環境分離・誤使用防止ガイド

作成日: 2026-12-16  
対象SHA: 876cd3b58ba219dfdcf29a761522f735e131922b  
ステータス: **運用ルール（コード変更なし）**

---

## 1. 過去に発生したミスと再発防止策

### 発生事象
Stripe のテスト用認証情報を本番環境変数として設定してしまい、テストモードのキーで本番 Webhook が検証される状態が生じた。

### 根本原因
- 環境ごとの認証情報が同一ファイルに混在
- `sk_test_` / `sk_live_` のプレフィックス確認が手動作業に依存
- Webhook Secret のテスト用・本番用の区別が不明確

---

## 2. 環境別の認証情報管理ルール

### 2-1. 設定ファイルの対応表

| 環境 | 設定先 | Git 管理 | 変更権限 |
|------|--------|---------|---------|
| **Sandbox 検証** | `backend/.env.test.local` | 追跡対象外（`.gitignore` 済） | 開発者のみ・ローカル |
| **本番** | Railway Variables（GUI） | コードに含めない | 本番リリース承認後のみ |

**ルール:**
- `backend/.env.test.local` に記載した値は **Railway に設定しない**
- Railway Variables の値は **`.env.test.local` にコピーしない**
- `.env` ファイルは存在しない状態を維持する（誤読み込み防止）

---

## 3. テスト用 / 本番用 認証情報の分離

### 3-1. Stripe APIキー

| 種別 | プレフィックス | 使用環境 |
|------|-------------|---------|
| テスト秘密鍵 | `sk_test_...` | Sandbox 検証のみ |
| 本番秘密鍵 | `sk_live_...` | 本番 Railway のみ |
| テスト公開鍵 | `pk_test_...` | Frontend Sandbox のみ |
| 本番公開鍵 | `pk_live_...` | Frontend 本番のみ |

**絶対禁止:**
- `sk_live_` を `backend/.env.test.local` に設定すること
- `sk_test_` を Railway 本番環境変数に設定すること

### 3-2. Webhook Secret

`stripe listen`（CLI）が発行する `whsec_` は **一時的なテスト用**です。

| 種別 | 形式 | 使用環境 |
|------|------|---------|
| CLI 発行（テスト） | `whsec_...`（`stripe listen` 起動時に表示） | Sandbox 検証のみ。起動のたびに変わる |
| Dashboard 登録（本番） | `whsec_...`（Dashboard > Webhooks > エンドポイント > Signing secret） | Railway 本番のみ |

**ルール:**
- CLI 発行の `whsec_` は Railway に設定しない
- Dashboard 登録の `whsec_` は `.env.test.local` に設定しない
- `stripe listen` を再起動するたびに `.env.test.local` の値を更新し Backend を再起動する

### 3-3. Price ID

| 種別 | プレフィックス | 説明 |
|------|-------------|------|
| テスト用 Price ID | `price_...`（テストモードで作成） | Sandbox 検証用。本番の商品と別に作成 |
| 本番 Price ID | `price_...`（本番モードで作成） | Railway 本番のみ |

**確認方法:** Stripe Dashboard で Price ID をクリック → 右上に「テスト」バッジが表示されればテスト用。

---

## 4. 本番環境でテスト用認証情報が混入しないための検証方法

### 4-1. デプロイ前チェック（手動）

Railway にデプロイする前に、以下を必ず確認すること:

```
[ ] Railway Variables の STRIPE_BILLING_SECRET_KEY が sk_live_ で始まる
[ ] Railway Variables の STRIPE_BILLING_WEBHOOK_SECRET が Dashboard 登録の whsec_ である
    （stripe listen で発行した一時的な whsec_ でないこと）
[ ] Railway Variables の STRIPE_CONNECT_WEBHOOK_SECRET が Dashboard 登録の whsec_ である
[ ] Railway Variables の STRIPE_PRO_PRICE_ID / STRIPE_STANDARD_PRICE_ID が
    本番モードで作成した Price ID である
[ ] DATABASE_URL が Railway の本番 PostgreSQL を指している
    （localhost:5435 でないこと）
```

### 4-2. アプリケーション起動時の自動検証（現在の実装）

`stripe-webhook.controller.ts:206` に以下の検証が実装済み:

```typescript
if (session.livemode !== undefined && session.livemode !== eventLivemode) {
  return { mismatch: 'livemode_mismatch', expectedAmount: null };
}
```

- Stripe が送信する Webhook イベントには `livemode: true/false` が含まれる
- Checkout Session の `livemode` とイベントの `livemode` が不一致の場合、照合失敗として記録される
- **テストキーで本番 Webhook を受信した場合、または本番キーでテスト Webhook を受信した場合は必ず照合失敗となる**

また `stripe_webhook_events` テーブルの主キーに `livemode` カラムが含まれており（`UNIQUE(id, stripe_account, livemode)`）、テストと本番のイベントが DB 上で混在することはない。

### 4-3. 起動後の確認クエリ

```sql
-- テストイベントと本番イベントが混在していないか確認
SELECT livemode, COUNT(*) FROM stripe_webhook_events GROUP BY livemode;

-- 期待値（Sandbox）: livemode=false のみ
-- 期待値（本番）: livemode=true のみ
```

---

## 5. Sandbox 終了後の本番移行チェックリスト

### Phase A: 移行前の準備（Railway を変更する前）

```
[ ] A-1. Sandbox 検証がすべて完了し、STRIPE_AUDIT_HANDOFF.md に記録されている
[ ] A-2. Codex 最終独立受入が完了している
[ ] A-3. main ブランチへのマージが承認されている
[ ] A-4. Railway 本番 DB のバックアップを取得している
[ ] A-5. 本番 Stripe Dashboard で本番用 Webhook エンドポイントが登録されている
         （URL: https://comiu.up.railway.app/stripe-webhook/billing 等）
[ ] A-6. 本番用 Webhook Signing Secret を Railway Variables に控えている（表示しないこと）
[ ] A-7. 本番用 Price ID（PRO / スタンダード）が Stripe Dashboard に存在する
[ ] A-8. 本番用 Connect Client ID が Stripe Dashboard > Connect > Settings に存在する
```

### Phase B: Railway Variables の更新

```
[ ] B-1. STRIPE_BILLING_SECRET_KEY を sk_live_... に更新
[ ] B-2. STRIPE_BILLING_WEBHOOK_SECRET を本番 Dashboard 登録の whsec_ に更新
[ ] B-3. STRIPE_CONNECT_WEBHOOK_SECRET を本番 Dashboard 登録の whsec_ に更新
[ ] B-4. STRIPE_CONNECT_CLIENT_ID を本番の ca_... に更新
[ ] B-5. STRIPE_PRO_PRICE_ID を本番の price_... に更新
[ ] B-6. STRIPE_STANDARD_PRICE_ID を本番の price_... に更新
[ ] B-7. DATABASE_URL が本番 PostgreSQL を指していることを確認（変更不要なはず）
```

### Phase C: デプロイ後の確認

```
[ ] C-1. Railway デプロイが成功している（ビルド・起動ログ確認）
[ ] C-2. Prisma migrate deploy が成功している（マイグレーション適用）
[ ] C-3. Stripe Dashboard で本番 Webhook エンドポイントがアクティブになっている
[ ] C-4. テスト決済（Stripe Dashboard > Developers > 本番の test clock）で疎通確認
[ ] C-5. stripe_webhook_events テーブルに livemode=true のレコードが記録された
[ ] C-6. .env.test.local の値を Railway に誤設定していないこと
         （sk_test_ が Railway に存在しないことを確認）
[ ] C-7. Stripe Dashboard > Webhook > 最新配信履歴でエラーがないこと
```

### Phase D: Sandbox 環境のクリーンアップ

```
[ ] D-1. .env.test.local をローカルから削除（または値を空にする）
[ ] D-2. Docker コンテナ comiu_stripe_audit_db を停止（本番稼働後は不要）
[ ] D-3. C:\saas-stripe-dev worktree を削除しても問題ないか確認
[ ] D-4. Stripe CLI の stripe listen プロセスを停止
[ ] D-5. テスト用 Connected Account（acct_...）が不要なら Stripe Dashboard で削除
```

---

## 6. Railway 本番環境変数の変更禁止事項

以下は **承認なしに変更禁止**:

| 変数 | 理由 |
|------|------|
| `DATABASE_URL` | 本番 DB の接続先変更は即時障害 |
| `STRIPE_BILLING_SECRET_KEY` | 未処理決済・返金・Webhook に影響 |
| `STRIPE_BILLING_WEBHOOK_SECRET` | Webhook 署名検証が全件失敗する |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | Connect Webhook が全件失敗する |
| `JWT_SECRET` | 全ユーザーのセッションが無効化される |

変更が必要な場合は **D-04 安全変更手順**（STRIPE_SPEC_APPROVAL.md § 3-2）に従うこと。

---

## 7. .env.test.local の設定済み状態確認コマンド

```powershell
# キーのプレフィックスのみ確認（値は表示しない）
Get-Content C:\saas-stripe-dev\backend\.env.test.local |
  Where-Object { $_ -match 'STRIPE_BILLING_SECRET_KEY=' } |
  ForEach-Object {
    $v = ($_ -split '=', 2)[1]
    if ($v -like 'sk_test_*') { "OK: sk_test_ プレフィックス確認" }
    elseif ($v -like 'sk_live_*') { "ERROR: sk_live_ は使用禁止" }
    else { "UNSET: 未設定" }
  }
```

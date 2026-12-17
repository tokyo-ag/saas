# AI Development Handoff

This file is the shared, repository-tracked handoff between Codex and Claude
Code. Both agents must read it before development and update it before pausing
or finishing.

## Stripe final acceptance (2026-12-18, Codex)

- Final SHA: `006403016a521cd906bc3876a1bcc2f71b473b6b`.
- Local development excluding external integrations: complete.
- Codex independent acceptance: PASS; no major remaining issue in the verified scope.
- E-03 migration atomicity: PASS with unmodified committed SQL and actual
  `prisma migrate deploy` against isolated PostgreSQL.
  - No duplicates: migration applied successfully.
  - Existing duplicates: migration failed safely; the old index and existing
    rows remained unchanged.
  - Explicit `BEGIN`/`COMMIT` present; no UTF-8 BOM.
- Blocked: external-auth-dependent checks and production DB duplicate inspection.
- No application code, production operation, push, merge, or deployment was performed.
- Next action: retain the current development artifacts. Production work requires
  a separate authorized operation.

## Current objective

**特商法キャッシュ対策 完了・稼働中（2026-12-10）**

### 正常稼働基準点（2026-12-10 更新）

| 項目 | 値 |
|------|-----|
| Commit | `20f88ef3` |
| Backend Deployment | `d788efa3`（saas / `1f084a41`） |
| 旧 Backend Deployment | `60383de3` |
| フロントエンド | `comiu.link` ✅ Online |

---

**COMIU特商法キャッシュ対策 実装完了・デプロイ済み（2026-12-10 commit 822851a0）**

### COMIU特商法キャッシュ対策（2026-12-10 commit c0a53f23 + 822851a0）

#### 変更内容

| ファイル | 変更内容 |
|---------|---------|
| `frontend/src/app/tokushouhou/page.tsx` | `revalidate=3600` → `export const dynamic='force-dynamic'` + `cache:'no-store'` |
| `frontend/src/app/clubs/[tenantCode]/tokushouhou/page.tsx` | fetch を `next:{revalidate:3600}` → `cache:'no-store'` に変更 |
| `backend/src/business-info/business-info.controller.ts` | `/public/business-info/:tenantCode` / `/public/operator-info` に `Cache-Control: no-store, private` 追加 |
| `frontend/src/app/superadmin/operator-info/page.tsx` | 保存成功メッセージを「即時反映」に修正 |
| `frontend/src/app/admin/business-registration/page.tsx` | revalidate API呼び出しのコメントをno-store移行後の説明に更新 |

#### セキュリティ効果

- COMIU `/tokushouhou`: スーパー管理者が事業者情報を更新したら次回アクセス時に即時反映（ISRキャッシュなし）
- 団体 `/clubs/[tenantCode]/tokushouhou`: 公開設定OFF後にon-demand再検証が失敗しても旧個人情報が残らない
- バックエンドAPIに `Cache-Control: no-store, private` → CDN・プロキシが個人情報をキャッシュしない
- RSCペイロードにも個人情報キャッシュは残らない（force-dynamic）

#### TSC検証結果
- backend: ✅ エラーなし（`test/functional.e2e-spec.ts` は既存エラー、今回の変更とは無関係）
- frontend: ✅ エラーなし

#### 本番デプロイ結果（2026-12-10 完了）

| サービス | Deployment ID | 状態 |
|---------|--------------|------|
| バックエンド（`1f084a41`） | `d788efa3` | ✅ Online（Nest application successfully started 確認） |
| フロントエンド（`135d5709`） | 未取得（CLIリンクがバックエンドを向くため） | ✅ Online（HTTPヘッダーで新コード動作確認） |

#### 本番動作確認（2026-12-10 実測）

| 確認項目 | 結果 |
|---------|------|
| `GET /api/public/operator-info` Cache-Control | ✅ `no-store, private` |
| `GET /api/public/business-info/11221185` Cache-Control | ✅ `no-store, private` |
| `GET comiu.link/tokushouhou` Cache-Control | ✅ `private, no-cache, no-store, max-age=0, must-revalidate`（force-dynamic確認） |
| `GET comiu.link/clubs/11221185/tokushouhou` Cache-Control | ✅ `private, no-cache, no-store, max-age=0, must-revalidate` |
| COMIU特商法ページ HTML内容 | ✅ 「請求があった場合、遅滞なく開示いたします。」5箇所・個人情報ハードコードなし |
| `/api/public/tenants/11221185`（BELL） | ✅ 200（既存テナントAPI正常） |
| `comiu.link/`（トップページ） | ✅ 200 |
| `comiu.link/admin`（管理画面） | ✅ 307リダイレクト（認証ガード正常） |

#### 未完了確認事項（技術的ブロック）

**本番DB visibility整合性確認**（承認済み・技術的ブロック中）:
`DATABASE_URL` は `postgres.railway.internal` を指しローカルから到達不可。
Railwayダッシュボード → Postgres → Data タブのSQL Editorで以下を実行してください:
```sql
SELECT
  COUNT(*) FILTER (WHERE b.representative_name_public = false AND t.representative_name_public = true) AS name_mismatch,
  COUNT(*) FILTER (WHERE b.address_public = false AND t.address_public = true) AS addr_mismatch,
  COUNT(*) FILTER (WHERE b.phone_public = false AND t.phone_public = true) AS phone_mismatch
FROM tenants t JOIN business_info b ON b.tenant_id = t.id;
```
期待値: 全カラム `0`（前回のタスク1・タスク2デプロイでTenantテーブルにDEFAULT trueで追加済み）

#### タスク完了状況（2026-12-10）

**要件確認済み**: 各団体の事業者情報が未登録の場合、COMIU運営元の個人情報を代替表示しない。
- `findPublic()` → `!tenant.businessInfo` → `throw NotFoundException`（404）
- 団体特商法ページ → `if (!info) notFound()`（404）
- `getPublicOperatorInfo()`（COMIU専用）は `official_site_settings` のみ参照。団体ページから呼ばれない。
- 2系統は完全分離済み。

#### 未検証事項（保留・手動確認が必要）

**本番DB visibility整合性確認**（承認済み・技術的ブロック中・保留）:
Auto modeがDB接続を「Unauthorized Access」でブロックするため実測不可。
Railwayダッシュボード → Postgres → Data タブのSQL Editorで以下を手動実行:
```sql
SELECT
  COUNT(*) AS total_rows,
  COUNT(*) FILTER (WHERE b.representative_name_public != t.representative_name_public
                      OR b.address_public != t.address_public
                      OR b.phone_public != t.phone_public) AS any_mismatch,
  COUNT(*) FILTER (WHERE b.representative_name_public = false AND t.representative_name_public = true) AS name_bi_false_tenant_true,
  COUNT(*) FILTER (WHERE b.address_public = false AND t.address_public = true) AS addr_bi_false_tenant_true,
  COUNT(*) FILTER (WHERE b.phone_public = false AND t.phone_public = true) AS phone_bi_false_tenant_true
FROM tenants t JOIN business_info b ON b.tenant_id = t.id;
```
期待値: `any_mismatch = 0`

#### COMIU事業者情報登録
`comiu.link/superadmin/operator-info` からCOMIU事業者情報を登録（現在全項目 null）。
スーパー管理者CMSから操作。

---

### タスク1: 団体の公開設定（Tenant保存化）/ タスク2: COMIU事業者情報管理

#### タスク1 変更内容

| ファイル | 内容 |
|---------|------|
| `backend/prisma/migrations/20261209220000_add_tenant_visibility/migration.sql` | `tenants` テーブルに3フィールド追加（ADD COLUMN IF NOT EXISTS DEFAULT true） |
| `backend/prisma/schema.prisma` | `Tenant` モデルに visibility 3フィールド追加 |
| `backend/src/business-info/business-info.service.ts` | `getVisibility()` 追加・`updateVisibility()` をTenant保存に変更・`findByTenant/findPublic` でTenant値を優先 |
| `backend/src/business-info/business-info.controller.ts` | `GET/PATCH /admin/business-info/visibility` を追加 |
| `frontend/src/app/admin/business-registration/page.tsx` | `getVisibility()` で未登録時もTenantから読込・保存ボタン常時有効化 |
| `frontend/src/lib/api.ts` | `businessInfo.getVisibility()` / `VisibilityStatus` 型を追加 |

**動作保証**:
- PRO未登録テナント → `GET /visibility` で `{hasBusinessInfo: false, ...defaults}` 取得
- PRO未登録テナント → `PATCH /visibility` で全公開設定 → ✅ Tenantに保存可
- PRO未登録テナント → `PATCH /visibility` で非公開設定 → ✅ 400エラー（メール未登録のため）
- 架空データ・ダミーデータのBusinessInfo登録なし

#### タスク2 変更内容

| ファイル | 内容 |
|---------|------|
| `backend/prisma/migrations/20261209230000_add_operator_info/migration.sql` | `official_site_settings` に事業者情報6フィールド追加 |
| `backend/prisma/schema.prisma` | `OfficialSiteSetting` に operator 6フィールド追加 |
| `backend/src/superadmin/superadmin.service.ts` | `getOperatorInfo()` / `updateOperatorInfo()` / `getPublicOperatorInfo()` 追加 |
| `backend/src/superadmin/superadmin.controller.ts` | `GET/PUT /superadmin/operator-info` 追加 |
| `backend/src/business-info/business-info.service.ts` | `getPublicOperatorInfo()` 追加（循環依存回避） |
| `backend/src/business-info/business-info.controller.ts` | `GET /public/operator-info` 追加 |
| `frontend/src/app/tokushouhou/page.tsx` | force-dynamic + cache:no-store・`/public/operator-info` から動的取得（キャッシュなし） |
| `frontend/src/app/superadmin/operator-info/page.tsx` | COMIU事業者情報管理CMSページ（新規作成） |
| `frontend/src/app/superadmin/page.tsx` | ヘッダーに「COMIU事業者情報」リンク追加 |
| `frontend/src/lib/api.ts` | `OperatorInfo` / `OperatorInfoInput` / `PublicOperatorInfo` 型・`superadmin.getOperatorInfo/updateOperatorInfo`・`businessInfo.getPublicOperatorInfo` 追加 |
| `frontend/src/lib/config.ts` | `SUPPORT_EMAIL` ハードコードフォールバック（`comiunoreply@gmail.com`）→ 空文字に変更 |

**セキュリティ確認**:
- `/public/operator-info` は非公開設定時 `DISCLOSURE_TEXT` を返す（個人情報は返さない）
- 管理エンドポイント `GET/PUT /superadmin/operator-info` は SuperadminGuard で保護
- `/tokushouhou` SSRは `cache: no-store` のサーバー側フェッチ（クライアントに渡らない・キャッシュなし）

#### TSC検証結果
- backend: ✅ エラーなし（`test/functional.e2e-spec.ts` は既存エラー、今回の変更とは無関係）
- frontend: ✅ エラーなし

#### デプロイ状態（2026-12-09 完了）

| サービス | Commit | 状態 |
|---------|--------|------|
| バックエンド | `3988011e` | ✅ Online（マイグレーション適用済み・Nest起動確認） |
| フロントエンド | `3988011e` | ✅ Online（git push → GitHub自動デプロイ） |

#### マイグレーション（本番適用前確認必須）

```sql
-- migration 20261209220000: PostgreSQL互換（検証済みパターン）
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS representative_name_public BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS address_public BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS phone_public BOOLEAN NOT NULL DEFAULT true;

-- migration 20261209230000: PostgreSQL互換（検証済みパターン）
ALTER TABLE official_site_settings ADD COLUMN IF NOT EXISTS operator_name TEXT;
ALTER TABLE official_site_settings ADD COLUMN IF NOT EXISTS operator_phone VARCHAR(50);
ALTER TABLE official_site_settings ADD COLUMN IF NOT EXISTS inquiry_email VARCHAR(255);
ALTER TABLE official_site_settings ADD COLUMN IF NOT EXISTS operator_name_public BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE official_site_settings ADD COLUMN IF NOT EXISTS address_public BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE official_site_settings ADD COLUMN IF NOT EXISTS phone_public BOOLEAN NOT NULL DEFAULT true;
```

#### 本番動作確認（2026-12-09）

| 確認項目 | 結果 |
|---------|------|
| マイグレーション20261209220000 | ✅ 適用済み（tenants visibility 3列） |
| マイグレーション20261209230000 | ✅ 適用済み（official_site_settings operator 6列） |
| GET /api/public/operator-info | ✅ `{"operatorName":null,...,"hasUndisclosedItems":false}` |
| GET /api/admin/business-info/visibility | ✅ 401（認証ガード正常） |
| /tokushouhou | ✅ 200・個人情報ハードコードなし（HTML確認済み） |
| comiu.link | ✅ 200（フロントエンド正常） |

---

**特商法公開設定機能 実装完了・デプロイ承認待ち（2026-12-09 commit 2c612758）**

### 特商法ページ 項目別公開設定 実装内容

#### 概要
CMS事業者登録画面に「事業者氏名・所在地・電話番号」のON/OFFトグルを追加。
OFFにすると特商法ページに「請求があった場合、遅滞なく開示いたします。」と表示。
個人事業主（`legalType === 'individual'`）は法令上省略不可のためトグル無効化・常時公開。

#### 変更ファイル

| ファイル | 内容 |
|---------|------|
| `backend/prisma/migrations/20261209210000_add_business_info_visibility/migration.sql` | `business_info` テーブルに3列追加（DEFAULT true） |
| `backend/prisma/schema.prisma` | `BusinessInfo` モデルに `representativeNamePublic` / `addressPublic` / `phonePublic` 追加 |
| `backend/src/business-info/business-info.service.ts` | `findPublic()` にマスク処理追加、`DISCLOSURE_TEXT` 定数、`hasUndisclosedItems`・`inquiryEmail` を返却 |
| `frontend/src/lib/api.ts` | `BusinessInfo` / `PublicBusinessInfo` インターフェースに3フラグ・`hasUndisclosedItems`・`inquiryEmail` 追加 |
| `frontend/src/app/clubs/[tenantCode]/tokushouhou/page.tsx` | 非公開フィールドを開示請求テキストに置換、問い合わせセクション追加 |
| `frontend/src/app/admin/business-registration/page.tsx` | `VisibilityToggle` コンポーネント追加、3フィールドにトグル設置 |

#### TSC検証結果
- backend: ✅ エラーなし（`test/functional.e2e-spec.ts` は既存エラー）
- frontend: ✅ エラーなし

#### デプロイ状態（2026-12-09 完了）

| サービス | Deployment ID | 状態 |
|---------|---|---|
| バックエンド（`1f084a41`） | `1aedb0e2` | ✅ Online（マイグレーション適用済み・Nest起動確認） |
| フロントエンド（`135d5709`） | GitHub連携自動デプロイ | ✅ Online（comiu.link 200確認） |

#### マイグレーション結果
```
127 migrations found in prisma/migrations
Applying migration `20261209210000_add_business_info_visibility`
All migrations have been successfully applied.
```

#### 本番動作確認（2026-12-09）

| 確認項目 | 結果 |
|---------|------|
| バックエンド起動 | ✅ 9:02 AM Nest application successfully started |
| マイグレーション適用 | ✅ 20261209210000_add_business_info_visibility 適用済み |
| 公開API（/public/business-info） | ✅ 未登録時404（情報漏洩なし） |
| 認証保護（/admin/business-info） | ✅ 401（認証ガード正常） |
| フロントエンド疎通 | ✅ comiu.link 200 / /admin 307 |
| 公開イベントAPI | ✅ 既存イベント正常取得 |
| 特商法ページ（未登録） | ✅ 404（HTML内に個人情報漏洩なし確認） |

#### 注意事項
- `ADD COLUMN IF NOT EXISTS ... DEFAULT true` → PostgreSQL互換構文（検証済みパターン）
- 既存データ: 全行デフォルトtrue（既存の表示に変化なし）
- Stripe/PayPay/決済/LINE通知に一切影響なし
- 個人事業主の強制公開ロジックは commit 156b1c22 で撤廃済み（消費者庁ガイドライン・Stripe公式ガイドに基づく）
- 公開設定はCMSからユーザーが操作（CLIによる変更なし）

---

**イベント変更通知機能 バックエンドデプロイ済み・フロントエンドデプロイ承認待ち（2026-12-09）**

### イベント変更通知機能 実装内容（2026-12-09 commit fcc0dd0d）

#### 背景
12/9 BELL×放課後ばすけコラボイベント（雨天による変更）の予約者向け緊急LINE通知を送信するため実装。今後も CMS から利用可能な正式機能として追加。

#### 変更ファイル

| ファイル | 内容 |
|---------|------|
| `backend/prisma/migrations/20261209200000_add_event_change_notifications/migration.sql` | event_change_notifications テーブル新規作成 |
| `backend/src/events/events.service.ts` | `getChangeNotificationPreview` / `getChangeNotificationHistory` / `sendChangeNotification` / `buildChangeNotificationMessage` メソッド追加 |
| `backend/src/events/events.controller.ts` | GET/POST `/admin/events/:id/change-notification/*` エンドポイント追加 |
| `frontend/src/lib/api.ts` | `api.events.changeNotificationPreview / changeNotificationHistory / sendChangeNotification` 追加 |
| `frontend/src/app/admin/events/page.tsx` | 「変更通知」ボタン + ChangeNotificationModal コンポーネント追加 |

#### 設計のポイント

- `collabReadOnly=true` のイベント（BELLのコラボ閲覧専用）でも変更通知を送信可能（`assertEventEditable` を通さない専用エンドポイント）
- 各テナントは自テナントの予約者にのみ送信（テナント分離保持）
- LINEユーザーID 重複排除
- 既存のリマインド・予約確定通知に影響なし
- 配信履歴を `event_change_notifications` テーブルに記録

#### デプロイ状態

| サービス | Deployment ID | 状態 |
|---------|---|---|
| バックエンド（`1f084a41`） | `0f1b1828` | ✅ Online（マイグレーション適用済み / エンドポイント 401 確認） |
| フロントエンド（`135d5709`） | 未デプロイ | ⏳ 承認待ち |

#### 次のアクション（承認待ち）

1. フロントエンドのデプロイ（`cd frontend && railway deployment up --service 135d5709-c815-43d9-9e89-d9fc6df8a6fd`）
2. CMS からの実際のイベントID確認
3. 変更通知の送信（CMS /admin/events → 変更通知ボタン）

---

**LINEシナリオ UI/UX 改善 P0-P2 ローカル実装完了・push承認待ち（2026-12-09）**

### LINEシナリオ UI/UX 改善 実装内容（2026-12-09）

#### 概要
LINE公式アカウントの自動応答シナリオを改善する P0-P2 実装。ローカルのみ完了、本番 push/deploy/LINE配信は未承認。

#### 変更ファイル

| ファイル | 内容 |
|---------|------|
| `backend/src/line-messaging/line-messaging.service.ts` | `pushMessages()` メソッド追加（任意メッセージ型のプッシュ送信） |
| `backend/src/line-scenario/line-scenario.dto.ts` | `type` に `'date'` 追加、`lineLabel?: string` フィールド追加 |
| `backend/src/line-scenario/line-scenario.service.ts` | ①LIFF checkbox化 ②postback化 ③datetimepicker ④メッセージ改善 全面改修 |
| `backend/src/webhook/webhook.service.ts` | datetimepicker `params.date` ハンドリング追加 |
| `backend/src/webhook/webhook.service.spec.ts` | `null` → `undefined as any`（LineScenarioService 型エラー修正） |
| `backend/src/liff/liff.module.ts` | `LineScenarioModule` import 追加 |
| `backend/src/liff/liff.service.ts` | `resolveTenantWithToken()` public メソッド追加 |
| `backend/src/liff/liff.controller.ts` | `GET/POST /liff/:tenantId/scenario/checkbox` エンドポイント追加 |
| `frontend/src/lib/api.ts` | `api.liff.scenarioCheckboxInfo()` / `scenarioCheckboxSubmit()` 追加 |
| `frontend/src/app/liff/[tenantId]/scenario/checkbox/page.tsx` | LIFF複数選択ページ（新規作成） |

#### 実装内容詳細

**①複数選択LIFF化**: checkbox ノードに URI ボタン（LIFF ページへのリンク）を送信。LIFF ページで複数選択 → confirm → `closeWindow()`。選択中は LINE に通知なし。

**②postback化**: 全 QuickReply を `message` → `postback` action（`displayText` 付き）に変更。内部制御文字列 `__start_profile__` 等がユーザーのチャットに表示されない。

**③datetimepicker**: `date` 型質問に LINE datetimepicker（`max: 今日`）を使用。`params.date` を webhook で取得し回答として処理。

**④メッセージ改善**: 任意表記を `（任意）` に簡潔化、`lineLabel` フィールドで LINE 専用表示テキストを設定可能。

#### ローカル検証結果

| 検証項目 | 結果 |
|---------|------|
| TSC（backend） | ✅ エラーなし（test/functional.e2e-spec.ts は既存エラー） |
| TSC（frontend） | ✅ エラーなし |
| バックエンドビルド | ✅ 成功 |
| フロントエンドビルド | ✅ 成功 |
| ユニットテスト（webhook / line-scenario） | ✅ 52件全通過 |

#### 本番デプロイ結果（2026-12-09 commit c42a6692）

| サービス | Deployment ID | 状態 |
|---------|--------------|------|
| バックエンド（saas / `1f084a41`） | `d50a726d` | ✅ Online（Nest application successfully started 確認） |
| フロントエンド（`135d5709`） | `3a8437db` | ✅ Online（Next.js Ready in 137ms 確認） |

#### デプロイ後 HTTP 確認

| エンドポイント | ステータス | 備考 |
|-------------|---------|------|
| `comiu.link/` | 200 | フロントエンド正常 |
| `comiu.up.railway.app/api/liff/45801967` | 200 | LIFF テナント情報取得正常 |
| `comiu.up.railway.app/api/liff/45801967/scenario/checkbox` | 401 | LiffGuard 正常（認証必須） |

#### 本番 LINE 実機テスト 承認待ち

以下はユーザーによる LINE 実機テストが必要（他ユーザーへの一括配信は禁止）：
- F-ONEの公式LINEでブロック解除後、シナリオが開始すること
- checkbox ノードで LIFF ページが開くこと
- LIFF での複数選択 → 確定 → LINEトークへ戻ること
- 次の質問が1回だけ届くこと
- 生年月日選択で datetimepicker が出ること
- 内部制御文字列がチャットに表示されないこと
- 参加者名簿に回答が保存されること

**F-ONEシナリオ enabled=true** への変更は別途承認が必要。

---

**LINEシナリオ不起動バグ修正・デプロイ完了（2026-12-09）**

### webhook.service.ts DI バグ修正（2026-12-09 commit a1749e47）

#### 根本原因
`@Optional() private lineScenario: LineScenarioService | null` の union type `| null` により、TypeScript `emitDecoratorMetadata` が `design:paramtypes` に `Object` を記録。NestJS DI が `LineScenarioService` トークンを認識できず `@Optional()` により null が注入され、`follow` イベントでシナリオが起動しない原因となっていた。

#### 修正内容
```typescript
// Before:
@Optional() private lineScenario: LineScenarioService | null,
// After:
@Optional() private lineScenario: LineScenarioService,
```

#### デプロイ結果（2026-12-09）
| サービス | commit | 状態 |
|---------|--------|------|
| バックエンド（`1f084a41`） | `a1749e47` | SUCCESS（Nest application successfully started 確認） |

#### 次のアクション
- F-ONEの公式LINEでブロック解除テストを実施し、シナリオが起動することを確認
- 本番ログで `handleFollowEvent` が呼ばれることを確認
- F-ONEシナリオ enabled=true への変更（準備できたら管理画面から）

---

**CMS改善 ①②③④ ローカル実装完了・push承認待ち（2026-12-09）**

### CMS改善 ①②③④ 実装内容（2026-12-09）

#### 変更ファイル

| ファイル | 内容 |
|---------|------|
| `frontend/src/app/admin/events/page.tsx` | ① ライブフィード設定下に「イベント後の感想・口コミ回収」ON/OFF・タイミング・リンク・保存ボタンを追加 |
| `frontend/src/app/admin/reviews/page.tsx` | ② 公開URLと口コミ一覧の間に口コミ自動回収詳細設定（ON/OFF・タイミング・テンプレート・ボタン文言・LINEプレビュー・統計・保存）を追加 |
| `frontend/src/app/admin/line-marketing/page.tsx` | ③ Promise.all→独立fetchに変更。blasts/membersの失敗がシナリオ表示をブロックしないよう修正 |
| `frontend/src/lib/api.ts` | `reviewCollectStats()` API追加 |
| `backend/src/tenant/tenant.service.ts` | `reviewCollectButtonText` DTO・更新マッピング追加、`getReviewCollectStats()` 新メソッド追加 |
| `backend/src/tenant/tenant.controller.ts` | `GET /admin/tenant/review-collect-stats` エンドポイント追加 |

#### ④ サブスク加入完了通知確認

- 設定UI: `frontend/src/app/admin/settings/line/page.tsx`（タスク⑤⑥⑦で実装済み）
- 保存: `api.tenant.update({ subscriptionNotifyEnabled, subscriptionNotifyTemplate, subscriptionNotifyButtonText, subscriptionNotifyButtonUrl })`
- バックエンド: `stripe-webhook.controller.ts`（checkout.session.completed → 初回のみ送信）
- 設定画面・保存状態は既存実装で正常動作

#### ローカル検証結果

| 検証項目 | 結果 |
|---------|------|
| TSC（frontend） | ✅ エラーなし |
| TSC（backend src/） | ✅ エラーなし（test/はタスク⑤⑥⑦以前からある既存エラー） |
| Turbopackコンパイル（3ページ） | ✅ Ready / コンパイルエラーなし |
| reviewCollectButtonText DTO欠落 | ✅ 修正済み（DB列は既存・DTOに追加） |
| シナリオ表示ブロック問題（③） | ✅ 修正済み（独立fetch化） |

#### 本番デプロイ結果（2026-12-09 commit 1348c470）

| サービス | Deployment ID | 状態 |
|---------|--------------|------|
| バックエンド（saas / `1f084a41`） | `f22277b1` | SUCCESS |
| フロントエンド（`135d5709`） | `dc1bc045` | SUCCESS |

#### デプロイ後 HTTP 確認

| エンドポイント | ステータス | 備考 |
|-------------|---------|------|
| `comiu.link/` | 200 | Next.js フロントエンド正常 |
| `comiu.link/admin` | 307 | ログインリダイレクト（正常） |
| `comiu.up.railway.app/api/admin/tenant/review-collect-stats` | 401 | 認証ガード正常 |

#### Railway サービス構成メモ（2026-12-09判明）

- バックエンド（NestJS）: service `1f084a41` / `comiu.up.railway.app`
  - デプロイ: `frontend/` または `backend/` ディレクトリから `railway up`（いずれも `1f084a41` に向く）
  - 注意: `frontend/` からの `railway up` もこのサービスに向く（CLIリンク設定）
- フロントエンド（Next.js）: service `135d5709` / `comiu.link`
  - デプロイ: `railway deployment up --service 135d5709-c815-43d9-9e89-d9fc6df8a6fd` (from `frontend/`)
  - GitHub 連携自動デプロイは未設定（手動デプロイが必要）

#### 次のアクション

- 本番管理画面（comiu.link/admin）でのログイン後の目視確認（ユーザーにお願い）
  - /admin/events: ライブフィード下に口コミ回収 ON/OFF があること
  - /admin/reviews: 口コミ自動回収詳細設定があること
  - /admin/line-marketing: シナリオが表示されること（enabled=false でも）
  - サブスク加入完了通知設定（/admin/settings/line）が保存できること
- 本番LINE動作確認（LINE Webhook設定変更後）
- F-ONEシナリオ enabled=true への変更（準備できたら管理画面から）

---

**タスク⑤⑥⑦ LINE マーケティング 本番デプロイ・本番動作検証完了（2026-12-09）**

### タスク⑤⑥⑦ 本番デプロイ結果（2026-12-09）

| 項目 | 結果 |
|------|------|
| commit | `6dcfa5ce` |
| Railway Deployment ID | `aaf2a86d` |
| マイグレーション | `20261209100000_add_line_notifications` 適用済み |
| F-ONE seed | ✅ 完了（SSH経由 `e722da15` / 13ノード / enabled=false） |

#### 本番動作検証結果

| 検証項目 | 結果 |
|---------|------|
| comiu.link | ✅ 200 |
| comiu.link/e/45801967（F-ONE イベント） | ✅ 200 |
| comiu.link/e/11221185（BELL イベント） | ✅ 200 |
| comiu.link/admin | ✅ 307→ログイン画面 |
| comiu.link/sitemap.xml | ✅ 200 |
| comiu.up.railway.app/api/liff/45801967 | ✅ 200 |
| comiu.up.railway.app/api/liff/11221185 | ✅ 200 |
| Stripe Webhook エンドポイント | ✅ 動作確認（POSTのみ / GETは404） |
| 新カラム（subscriptionNotifyEnabled等） | ✅ DB確認済み・全デフォルト値正常 |
| line_notification_logs テーブル | ✅ 存在確認（件数0 = 初期状態） |
| join_notified_at カラム | ✅ 存在確認 |
| F-ONE シナリオ（本番DB） | ✅ id=e722da15 / 13ノード / enabled=false |

#### 本番初期状態

- **全テナント**: subscriptionNotifyEnabled=false, reviewCollectEnabled=false（既存ユーザーへの通知なし）
- **F-ONEシナリオ**: enabled=false（有効化は別途承認が必要）
- **LINE Webhook設定**: 未変更（本番LINE配信は未承認）

#### 未承認・残課題

1. F-ONEシナリオ enabled=true（準備できたらダッシュボードから有効化）
2. 本番LINE動作確認（友だち追加 → シナリオ開始の実通信確認）
3. LINE Webhook設定変更（本番LINEアカウントとの接続）
4. 口コミ自動回収の有効化（テナントごとに管理画面から）

#### SSH接続情報（本番デプロイ用）

- Railway CLI 5.79.0 / 公開鍵登録済み（mead8132-dev）
- SSH config: `C:\Users\ktgwg\.ssh\config`（railway-saasホスト定義済み）
- 鍵: `C:\Users\ktgwg\.ssh\mead8132`（.gitignore対象外 / git未追跡）

---

### タスク⑤⑥⑦ 実装内容（参照用）

#### 完了した変更

| ファイル | コミット | 内容 |
|---------|---------|------|
| `backend/src/line-scenario/line-scenario.service.ts` | `9f538436` `7bf23b80` | バリデーション・name保存・optionalスキップ・flexContents |
| `backend/src/webhook/webhook.service.ts` | `c88685cd` | replyToken競合修正（scenarioAttempted フラグ） |
| `backend/src/webhook/webhook.service.spec.ts` | `afeb0461` | 重複受信テストのモック修正（既存バグ修正） |
| `backend/seed_fone_scenario.cjs` | `9f538436` | F-ONE 友だち追加シナリオ 13ノード 冪等seed |
| `backend/prisma/schema.prisma` | `c88685cd` | Tenant/Event/MemberSubscription/LineNotificationLog 追加 |
| `backend/prisma/migrations/20261209100000_add_line_notifications/migration.sql` | `c88685cd` | マイグレーション（ローカルDB適用済み） |
| `backend/src/stripe/stripe-webhook.controller.ts` | `c88685cd` | サブスク加入完了LINE通知（初回のみ・失敗しても決済に影響なし） |
| `backend/src/scheduler/scheduler.service.ts` | `c88685cd` | processReviewCollect()（EVERY_MINUTE・JST timing計算・楽観ロック） |
| `backend/src/tenant/tenant.service.ts` | `c88685cd` | UpdateTenantDto にsubscriptionNotify*/reviewCollect* フィールド追加 |
| `backend/src/events/dto/update-event.dto.ts` | `c88685cd` | reviewCollect* フィールド追加 |
| `backend/src/events/events.service.ts` | `c88685cd` | イベント更新でreviewCollect* フィールドを保存 |
| `frontend/src/lib/api.ts` | `c88685cd` | Event/Tenant型にreviewCollect*/subscriptionNotify* フィールド追加 |
| `frontend/src/app/admin/settings/line/page.tsx` | `c88685cd` | サブスク通知・口コミ回収設定UI |
| `frontend/src/app/admin/events/[eventId]/page.tsx` | `c88685cd` | イベント個別 口コミ回収設定UI |

#### ローカル検証結果（2026-12-09）

| 検証項目 | 結果 |
|---------|------|
| TSC（backend src/ のみ） | ✅ エラーなし |
| TSC（frontend） | ✅ エラーなし |
| nest build | ✅ exit 0 |
| unit test（webhook.service.spec） | ✅ 7/7 pass |
| ローカルDBマイグレーション適用 | ✅ Docker port 5433 |
| シナリオ13ステップ遷移検証 | ✅ 全ステップ通過 |
| シナリオ disabled 初期状態 | ✅ セッション開始なし |
| 名前・性別・学年プロフィール保存 | ✅ Member テーブルへの書き込み確認 |
| 任意項目スキップ → 次ノードへ遷移 | ✅ |
| 途中中断・再開（completedAt=null で保持） | ✅ |
| 設定優先順位（イベント設定 > テナントデフォルト）| ✅ 3パターン確認 |
| LineNotificationLog unique制約（重複防止） | ✅ P2002 検知 |
| 失敗後リトライ（楽観ロック） | ✅ count=1 / 2回目=0 |
| retryCount >= 3 → 永久停止 | ✅ |
| 設定データ重複管理なし（単一DB列） | ✅ コード静的確認 |

#### F-ONE シナリオ（テストDB）

- Docker port 5433 に全マイグレーション・seedを適用済み
- follow シナリオ id: 7e2a9512、13ノード、enabled=false（本番適用前）
- customProfileQuestions: 9問登録済み（name/gender/birthday/university/grade/etc.）

#### 未検証項目（本番環境での確認が必要）

- LINE Webhook 実際の通信（本番LINEアカウントで友だち追加）
- Stripe checkout.session.completed → サブスク加入完了通知の実送信
- Scheduler processReviewCollect() の実際のイベント後タイミング

#### 本番適用前に別途承認が必要な作業

1. push・本番デプロイ
2. 本番 DB マイグレーション（`20261209100000_add_line_notifications`）
3. 本番 DB への F-ONE seed（`DATABASE_URL=本番URL node backend/seed_fone_scenario.cjs`）
4. 本番LINE動作確認（友だち追加 → シナリオ開始確認）
5. F-ONEシナリオ enabled=true への変更（本番確認後）

---

**タスク④ F-ONE公開サイト デザイン再設計 完了・本番デプロイ済み（2026-12-09）**

### タスク④ F-ONE公開サイト デザイン再設計（2026-12-09）完了

#### 完了した変更

| ファイル | コミット | 内容 |
|---------|---------|------|
| `frontend/src/app/admin/public-page/page.tsx` line 645 | `997751ea` | F-ONE写真上限 5→6枚 |
| `frontend/src/components/public/FonePublicPage.tsx` | このコミット | デザイン全面再設計（詳細下記） |

#### FonePublicPage.tsx 再設計内容

- **背景**: 白(#fff) → 深紫黒(#0D0B17)（メイン写真の紫・黒調を基調）
- **アクセント**: アンティークゴールド #C9A84C
- **写真**: オーバーレイなし・全幅・縦横比維持・上下12%グラデーション接続
- **イベント**: UnifiedReservationSchedule viewStyle="media"（左右交互MediaLayout維持）
- **FAQ**: CMS faqブロック優先・未設定時FALLBACK_FAQ（SEO/AEO保護）
- **JSON-LD**: Organization/BreadcrumbList/ItemList(Events)/FAQPage
- **TSC**: エラーなし / ローカル390px確認済み

#### 管理画面での推奨設定

- `page.subtitle`（キャッチコピー）を設定するとヒーローh1に表示される
- `footerText.reserveLineUrl` を設定するとLINE友だち追加ボタンが表示される
- FAQブロックをCMSに登録するとFALLBACKから切り替わる

---

**恒久開発規約 制定完了（2026-12-08）/ タスク③ Mac移行 完了 / タスク④ デザイン再設計 完了**

### 恒久規約制定（2026-12-08）

以下のファイルを新規作成・更新した（コミット未作成・push未承認）：

| ファイル | 状態 | 内容 |
|---------|------|------|
| `CLAUDE.md` | 更新 | 旧3行→規約参照・基本理念・タスク管理を追記 |
| `docs/SEO_AEO_POLICY.md` | 新規 | SEO・AEO・コンテンツ品質 恒久規約 v1.0 |
| `docs/DEPLOYMENT_POLICY.md` | 新規 | デプロイ・本番環境・開発プロセス 恒久規約 v1.0 |

規約変更にはユーザー承認が必要。AI_HANDOFF更新で規約を変更しない。

### タスク③ Mac移行 進行中（2026-12-08）

bash版ランナースクリプトを作成済み（`C:\newprogram\`・コミット外・gitリポジトリ外）：

| ファイル | 状態 | 内容 |
|---------|------|------|
| `community_media_rotation_run.sh` | 作成済み | PS1版の完全bash変換 |
| `circlebook_scheduled_run.sh` | 作成済み | PS1版の完全bash変換 |
| `labola_login_account.sh` | 作成済み | macOS Keychain対応 |
| `credentials_setup_mac.sh` | 作成済み | 初回Keychain設定スクリプト |
| `install_cron_mac.sh` | 作成済み | crontabインストーラ |

追加作成済み：
- `verify_mac_migration.sh` — 移行後の動作確認チェックリスト（PASS/WARN/FAIL表示）

Chromeバイナリ・プロファイルパス変更済み（`process.platform === 'darwin'` 分岐）：
`.circlebook_login_probe.cjs` / `.labola_login.cjs` / `.netmenber_login_probe.cjs` /
`.jimoty_login_probe.cjs` / `.x_login_probe.cjs` / `meetup_register.cjs` / `pf489_autobook.cjs`

**未対応（Mac側で実施が必要）：**
- Macへのファイル転送（`C:\newprogram\` → `~/newprogram/`）
- `npm install`（wsパッケージ）
- `bash credentials_setup_mac.sh`（パスワードをKeychainへ再登録、DPAPI不可のため再入力必要）
- `bash verify_mac_migration.sh` で全チェックPASS確認
- `bash install_cron_mac.sh` でcrontab登録

**完成条件:** `verify_mac_migration.sh` の全チェックがPASS（WARNは許容）

---

## タスク② 完了報告（2026-12-08）

### 本番デプロイ済みcommit（push: 2026-12-08）

| commit | 内容 |
|--------|------|
| `b2c81127` | docs: AI_HANDOFF前セッション更新 |
| `79bc10fa` | CircleCardMini slugリンク修正（/clubs/{code}/{slug}） |
| `5ef86ca7` | sitemap・compare canonical・ガイド記事SEO/E-E-A-T改善 |
| `afbe9bd8` | docs: AI_HANDOFF全対応状況記録 |

### 本番確認結果（2026-12-08 実測）

| URL | HTTP | 確認 |
|-----|------|------|
| `/guide/tokyo-intercollege-circle-recommend` | 200 | ✓ 公開日2026-07-21・更新日2026-07-31・COMIU編集部表示 |
| `/guide/tokyo-badminton-circle-guide` | 200 | ✓ 公開日2026-07-15・更新日2026-07-18・COMIU編集部表示 |
| `/sitemap.xml` | 200 | ✓ /find収録（131エントリ） |
| `/compare` | 200 | ✓ noindex（競合未公開のため意図的）・canonicalコードは正しい |
| `/clubs/11221185/bell` | 200 | ✓ FAQ 16項目（男女比・参加費¥金額・ノンアル追加確認） |
| `/` | 200 | ✓ CircleCardMini → `/clubs/11221185/bell` / `/e/11221185` なし |
| `/find` | 200 | ✓ noindexなし・canonical絶対URL |

### Lighthouse スコア（ガイド記事: tokyo-intercollege-circle-recommend）

| カテゴリ | スコア |
|---------|--------|
| **SEO** | **100** |
| Performance | 95 |
| Accessibility | 96 |
| Best Practices | 96 |
| Core Web Vitals: FCP 2.4s / LCP 2.4s / TBT 50ms / CLS 0 | ✓ |

### Search Console URL検査結果（2026-12-08 実測）

| URL | verdict | coverageState | lastCrawl |
|-----|---------|--------------|-----------|
| /guide/tokyo-intercollege-circle-recommend | **PASS** | 送信して登録されました | 2026-12-05 |
| /guide/tokyo-badminton-circle-guide | **PASS** | 送信して登録されました | 2026-12-05 |
| /clubs/11221185/bell | **PASS** | 送信して登録されました | 2026-11-30 |
| / | **PASS** | 送信して登録されました | 2026-11-28 |
| /find | **PASS** | 送信して登録されました | 2026-11-24 |

### インデックス登録リクエスト推奨URL（Search Console UI から手動）

1. `https://comiu.link/guide/tokyo-intercollege-circle-recommend`（更新日・著者改善・最優先）
2. `https://comiu.link/guide/tokyo-badminton-circle-guide`（同上）
3. `https://comiu.link/clubs/11221185/bell`（FAQ追加・最終クロールが古い）
4. `https://comiu.link/`（CircleCardMini リンク修正）
5. `https://comiu.link/find`（sitemap追加・最終クロールが古い）

### 改善前基準値（Search Consoleデータ 2026-12-08時点）

ガイド記事落下データ: `audit/guide_drop_dates.md` に保存済み
- インカレ記事: 11/23 10クリック(5.5位) → 12/06 0クリック(9.8位)
- バドミントン記事: 11/24 1クリック(4.9位) → 12/06 0クリック(19位)
- 落下原因: Google November 2026 Core Update（11/24完了）による E-E-A-T 再評価

### 効果測定方法

- **基準日**: 2026-12-08（本番デプロイ日）
- **計測タイミング**: 2026-12-22（2週間後）・2027-01-08（1ヶ月後）
- **計測指標**: Search Console 週次クリック数・平均順位（上記2記事）
- **スクリプト**: `C:\newprogram\gsc_auth.cjs`（OAuth2接続済み）
- **目標**: インカレ記事 5位台回復（11/23週水準）・バドミントン記事 10位以内

### 残課題（タスク②スコープ外・次セッションで検討）

| 優先度 | 内容 |
|--------|------|
| P3 | HSTS設定（Railway側に依存、コード変更は可） |
| P3 | SportsOrganization型の汎用性（非スポーツ系団体） |
| 中期 | 個人著者情報の追加（CMS管理者プロフィールフィールド）|
| 中期 | BELLページ→ガイド記事への双方向内部リンク |

---

**SEO・AEO徹底調査・改善計画策定（2026-12-08〜）**

### Google Search Console OAuth2 接続情報

- **プロジェクト**: comiu-seo（GCP）
- **認証方式**: OAuth 2.0 デスクトップアプリ
- **認証JSONパス**: `C:\comiu-secrets\google-oauth.json`（Gitに含めない）
- **トークンパス**: `C:\comiu-secrets\gsc_token.json`（Gitに含めない）
- **実行スクリプト**: `C:\newprogram\gsc_auth.cjs`（ポート3001でコールバック待受）
- **対象プロパティ**: `sc-domain:comiu.link`（siteOwner権限確認済み）
- **スコープ**: `https://www.googleapis.com/auth/webmasters.readonly`
- **テストユーザー**: GCP「対象」→「テストユーザー」に追加済み
- **再実行**: `node C:\newprogram\gsc_auth.cjs`（トークンあれば自動更新、なければブラウザOAuth）

### P0 draft化 完了（2026-12-08）

| 対象 | テナント | 変更 | バックアップ |
|------|--------|------|------------|
| `900ae2b9`（【テスト】事前決済の動作確認） | F-ONE | open→draft | `backend/p0_draft_backup_2026-12-08.json` |
| `41378bc8`（test） | CONNECT | open→draft | 同上 |
| `inkare-sakuru-bell-aeo-...`（AEO対策用内部資料） | BELL | published→draft | 同上 |

### CircleCardMini リンク修正 完了（commit `79bc10fa`）

- ガイド記事`{{circles}}`ブロックのhrefが`/clubs/{code}`→`/clubs/{code}/{slug}`に修正
- TSC通過済み・本番デプロイは別途承認制

### SEO・AEO徹底調査 完了（2026-12-08）

- **調査報告書**: `audit/seo_aeo_report_2026-12-08.md`（更新済み）
- **競合分析**: `audit/competitor_analysis.md`
- **テクニカルSEO監査**: `audit/technical_seo_audit.md`（NEW: コード直読・全ページ監査）
- **BELL FAQドラフト**: `audit/bell_faq_draft.md`（CMS追加待ち）
- **ガイド記事落下 原因確定**: Google November 2026 Core Update（完了2026-11-24）による E-E-A-T 再評価
  - 落下開始11/27週 = Core Update完了3日後、HTTP/index状態は正常
- **P0完了**: テストイベント2件・BELL内部資料ブログ → draft化
- **P0残**: ガイド記事著者情報追加（コード修正要、承認未取得）
- **push承認待ち**: commits `b2c81127`・`79bc10fa`（前セッションのAI_HANDOFF更新・CircleCardMini修正）
- **CMS作業（承認済み・未実施）**: ガイド記事内BELLリンク更新・BELLページFAQ追加

### SEO/AEO全対応状況（2026-12-08 タスク② 継続）

**commit `5ef86ca7`（push承認待ち）**

| ファイル | 修正内容 | 優先度 |
|---------|---------|--------|
| `sitemap.ts` | `/find` ページをsitemapに追加 | P1 |
| `compare/page.tsx` | canonical・OGP urlを相対→絶対URL | P2 |
| `compare/[slug]/page.tsx` | canonicalを相対→絶対URL | P2 |
| `guide/[slug]/page.tsx` | excerpt null時のmeta description fallback | P2 |
| `guide/[slug]/page.tsx` | 公開日・更新日・COMIU編集部表示追加（E-E-A-T） | P0残 |
| `guide/[slug]/page.tsx` | JSON-LD author/publisherにurl追加 | P2 |

**CMS対応完了（本セッション DB直接）**
- BELLページFAQ: 既存13項目に3項目追加（男女比・参加費の具体金額・ノンアルOK）→ 計16項目
- ガイド記事のBELLリンク: `{{owncircle:11221185}}` 形式（動的slug取得）で正常 → 更新不要

**TSC**: 型エラーなし ✓ / **next build**: エラーなし ✓

**P0〜P3 最終対応状況:**

| 優先度 | # | 問題 | 状態 |
|--------|---|------|------|
| P0 | 1 | F-ONEテストイベント draft化 | ✅ 完了（本セッション）|
| P0 | 2 | CONNECTテストイベント draft化 | ✅ 完了（本セッション）|
| P0 | 3 | BELL内部資料ブログ draft化 | ✅ 完了（本セッション）|
| P0 | 4 | ガイド記事著者情報なし（E-E-A-T） | ✅ 更新日・COMIU編集部表示追加（commit `5ef86ca7`）|
| P1 | 5 | /find sitemapに未収録 | ✅ 完了（commit `5ef86ca7`）|
| P1 | 6 | CircleCardMiniのslugなし | ✅ 完了（commit `79bc10fa`）|
| P1 | 7 | ガイド記事内BELLリンク更新 | ✅ 不要（`{{owncircle}}`形式で動的取得済み）|
| P1 | 8 | BELL FAQブロック未設置 | ✅ 完了（DB更新 16項目）|
| P2 | 9 | 特商法ページ全件404 | 対応不要（business_info入力待ち）|
| P2 | 10 | compare canonical相対URL | ✅ 完了（commit `5ef86ca7`）|
| P2 | 11 | ガイド記事 description null | ✅ 完了（commit `5ef86ca7`）|
| P2 | 12 | ガイドタグ/エリアhub noindex | 意図的動作（コンテンツ空ページを除外）→ 対応不要 |
| P3 | 13 | SportsOrganization型の汎用性 | 対応保留（影響小）|
| P3 | 14 | HSTS未設定 | 対応保留（Railway側依存）|

**push承認待ちcommit一覧:**
- `b2c81127` docs: AI_HANDOFF（前セッション）
- `79bc10fa` CircleCardMini slugリンク修正
- `5ef86ca7` SEO/E-E-A-T改善（今セッション）

---

**SEO・AEO監査 + 料金表示 + 下書き公開制御 修正（2026-12-08）**

### 本番デプロイ完了（2026-12-08 16:30 JST）

| commit | 内容 | Railway |
|--------|------|---------|
| `b90673c8` | 差分B: 下書きイベントを公開APIから除外（draft→404） | SUCCESS ✓ |
| `9ef4a75d` | 差分A: 男女別料金設定時の共通料金二重表示修正 | SUCCESS ✓ |

**本番確認結果（2026-12-08 実測）:**
- 公開中イベント `ea856557`（BELL）→ HTTP 200, `isEnded: false` ✓
- 存在しない UUID → HTTP 404 ✓
- BELL予約一覧 `/e/11221185` sr-only 9件: BUG 0件（全件 gender-only のみ、`参加費N円` 混入なし）✓
- BELL団体紹介 `/clubs/11221185/bell` sr-only 9件: BUG 0件 ✓
- 下書きイベント直接URL→404: 本番DBに draft が存在しない（3件の draft 化は承認待ち）ため実測未実施。コードは unit 8/8・integration 13/13 で検証済み。

### 差分D・E・E2・F: 本番デプロイ完了（2026-12-08）

| commit | 内容 | Railway |
|--------|------|---------|
| `cc5ded6f` | 差分D: ブログ詳細・イベント詳細の502→誤404修正 | SUCCESS ✓ |
| `7c6927e7` | 差分E: 公開済み団体紹介URLへのリンク統一（バック+フロント） | SUCCESS ✓ |
| `811c0931` | 差分F: イベント詳細JSON-LDのorganizer.url修正 | SUCCESS ✓ |
| `ed3c11d2` | 差分E2: 単一テナントAPIのpages sort統一（updatedAt:desc→createdAt:asc） | SUCCESS ✓ |

**バックエンド deployment ID: `16f2e769`**

**本番確認結果（2026-12-08 実測）:**
- `/api/public/tenants` BELL pages: `[{"slug":"bell"}]` ✓
- `/api/public/tenants/11221185` pages[0].slug: `"bell"` ✓
- COMIUトップ BELL団体カード → `/clubs/11221185/bell` ✓（1件、`/e/11221185` as href: 0件）
- `/find` BELL リンク → `/clubs/11221185/bell` ✓
- イベント詳細 JSON-LD `organizer.url` → `https://comiu.link/clubs/11221185/bell` ✓
- 公開紹介なし団体（code=53992806）→ `/e/53992806` フォールバック ✓
- `/e/11221185`（BELL予約一覧）→ HTTP 200 ✓
- `/e/11221185/ea856557-...`（BELLイベント詳細）→ HTTP 200 ✓

**ISR 備考**: フロントビルド時に旧バックエンドのキャッシュが先行したため、デプロイ直後は `/e/11221185` が残存。revalidate=60 後の2回目リクエストで `/clubs/11221185/bell` に更新済み。

**差分D 実測結果（next dev + mock502）:**

| シナリオ | ルート | HTTP | 測定方法 |
|---|---|---|---|
| バックエンド正常 | ブログ詳細 `/clubs/11221185/blog/bell` | **200** | next dev ログ確認 |
| 真の404 | ブログ詳細 `/clubs/11221185/blog/nonexistent-zzz` | **404** | next dev |
| バックエンド正常 | イベント詳細 `/e/11221185/ea856557-b308-4cc9-b326-4ed135cbe938` | **200** | next dev ログ確認 |
| 真の404 | イベント詳細 `/e/11221185/00000000-0000-0000-0000-000000000000` | **404** | next dev |
| 502モック(port 4502) | ブログ詳細 `/clubs/11221185/blog/bell` | **500** | next dev + mock502 |
| 502モック(port 4502) | イベント詳細 `/e/11221185/ea856557` | **500** | next dev + mock502 |

> `next build → next start`確認: **2026-12-08 完了**

| シナリオ | ルート | HTTP | 測定方法 |
|---|---|---|---|
| バックエンド正常 | ブログ詳細 `/clubs/11221185/blog/bell` | **200** | next start (port 3030) |
| 真の404 | ブログ詳細 `/clubs/11221185/blog/nonexistent-zzz` | **404** | next start (port 3030) |
| バックエンド正常 | イベント詳細 `/e/11221185/ea856557-...` | **200** | next start (port 3030) |
| 真の404 | イベント詳細 `/e/11221185/00000000-...` | **404** | next start (port 3030) |
| 502モック | ブログ詳細 | **500** | next start + mock502 (port 3031) |
| 502モック | イベント詳細 | **500** | next start + mock502 (port 3031) |

**差分E 変更内容:**
- バックエンド `public.controller.ts`: `/api/public/tenants` リスト に `pages: [{ slug }]`（createdAt:asc、published）追加
- フロントエンド `/find/page.tsx`: `pages?.[0]?.slug` によるリンク生成（`/clubs/{code}/{slug}` or `/e/{code}`）
- フロントエンド `page.tsx`（トップ）: `tenantHref()` に同ロジック追加
- フロントエンド `HomeClient.tsx`（`RankingCard`）: 独自ロジックを `pages?.[0]?.slug` ベースに修正

**差分E 確認状態:**
- コードレビュー済み ✓
- 本番APIにまだ`pages`フィールドなし（バックエンドが未デプロイのため）
- **BELLでの動作確認（`/clubs/11221185/bell`）はpush・デプロイ後に本番で確認**

**差分E2 変更内容（`ed3c11d2`）:**
- バックエンド `public.controller.ts` `getTenantByCode`: `publicPages.orderBy` を `updatedAt:desc` → `createdAt:asc` に変更
- 目的: 一覧API（差分E）と単一API（差分F経由）が同じ公開ページを `pages[0]` として返すよう統一
- 効果: 通常の本文編集（updatedAt更新）で正規紹介先が変わらなくなる
- TSC: frontend エラー0 ✓、backend 既存テストファイルの null 型エラーのみ（本番コードに無関係）

**差分F 変更内容:**
- `buildJsonLd`の`organizer.url`を `tenantSlug ? '/clubs/{code}/{slug}' : '/e/{code}'` に修正
- `tenantSlug`は`fetchTenantStyling`（単一テナントAPI・差分E2適用後はcreatedAt:asc順）から取得

**差分F 確認状態:**
- 本番実測済み ✓: JSON-LD `organizer.url` = `https://comiu.link/clubs/11221185/bell` 確認

**CMS 3件対応（承認済み・未実施）:**
- F-ONEテストイベント `900ae2b9` → `status = 'draft'`
- CONNECTテストイベント `41378bc8` → `status = 'draft'`
- BELLブログ内部資料 `inkare-sakuru-bell-aeo-taisaku-yo-sanka-sha-jittai-to-un-ei` → `status = 'draft'`

**Mac引き継ぎ（2026-12-08）:**
- `C:\saas\COMIU_HANDOFF.md` 作成済み（git状態・.env変数名・Mac側手順）
- `C:\saas\MAC_MIGRATION_REPORT.md` 作成中（サークルブック・LARABO自動化調査）

---

### 差分C + /compare修正: 本番デプロイ完了（2026-12-08 17:58 JST）

| commit | 内容 | Railway デプロイID | 結果 |
|--------|------|-------------------|------|
| `a3dd821c` | 差分C: API障害時の誤404・noindex修正 | `23ee5763`（フロント）/ `edb6f9d8`（バック） | SUCCESS ✓ |
| `2c8eed94` | /compare: Array.isArrayガードでプリレンダーエラー修正 | 同上 | SUCCESS ✓ |
| `9104fcbc` | docs: AI_HANDOFF更新 | 同上 | SUCCESS ✓ |
| `31280798` | docs: AI_HANDOFF更新 | 同上 | SUCCESS ✓ |

**本番確認結果（2026-12-08 実測）:**
- `/e/11221185`（BELL予約一覧）→ HTTP 200 ✓
- `/clubs/11221185/bell`（BELL団体紹介）→ HTTP 200 ✓
- `/compare` → HTTP 200、`noindex,nofollow`、「比較データを準備中」（本番APIが競合0件のため想定通り）✓
- 1件ケース（カード表示・index可）: **コードレビュー済み・HTTP未実測**（比較記事を公開した際に実確認）

### 差分C: API障害時の誤404・noindex修正（本番反映済み）

- **不具合**: バックエンドが一時的に 502/タイムアウト/接続拒否になった場合、公開ページが HTTP 404・`noindex` になっていた
- **影響ページ**: `/e/[tenantCode]`（予約一覧）・`/clubs/[tenantCode]/[slug]`（団体紹介）
- **修正内容**:
  - `fetchTenant`（予約一覧）・`fetchPage`（団体紹介）: `res.status===404` のみ `null` 返却、502 等は `throw`
  - `generateMetadata` 両ページ: throw をキャッチして `{}` 返却 → robots 指定なし（noindex させない）
  - ページ本体: throw が error.tsx に委ねられ → HTTP 500（fake 404 ではない）
- **commit**: `a3dd821c`（push 未実施、承認待ち）
- **TSC**: エラーなし ✓
- **unit 8/8・functional 13/13 全パス** ✓

#### 実ビルド実測結果（2026-12-08）

ビルド構成: Next.js 16.2.6 / `next build` → `next start` / 本番APIまたはmock使用

| シナリオ | ルート | HTTP | meta robots | 測定方法 |
|---|---|---|---|---|
| バックエンド正常（200） | 予約一覧 `/e/11221185` | **200** | `index, follow` | **実測** |
| バックエンド正常（200） | 団体紹介 `/clubs/11221185/bell` | **200** | `index, follow` | **実測** |
| 真の404（存在しないテナント） | 予約一覧 `/e/NONEXISTENT99999` | **404** | `noindex` | **実測** |
| 真の404（存在しないテナント） | 団体紹介 `/clubs/NONEXISTENT/x` | **404** | `noindex` | **実測** |
| バックエンド502 | 予約一覧 `/e/11221185` | **500** | `noindex`\* | **実測** |
| バックエンド502 | 団体紹介 `/clubs/11221185/bell` | **500** | `noindex`\* | **実測** |
| 接続拒否（ECONNREFUSED） | 予約一覧 `/e/11221185` | **500** | `noindex`\* | **実測** |
| 接続拒否（ECONNREFUSED） | 団体紹介 `/clubs/11221185/bell` | **500** | `noindex`\* | **実測** |
| タイムアウト（2秒で切断） | 予約一覧 `/e/11221185` | **500** | `noindex`\* | **実測** |
| タイムアウト（2秒で切断） | 団体紹介 `/clubs/11221185/bell` | **500** | `noindex`\* | **実測** |
| 旧slug転送 | `/clubs/11221185/index` | **308** | ― | **実測** |

> **\*** 500の`noindex`はNext.js組み込みの動作（エラーページHTMLに自動付与）。我々のコードは`generateMetadata`で`{}`を返し、noindexを付与していない。
> **5xxとGooglebot**: Googleは5xxを「一時的なエラー」として扱い、登録済みURLをすぐには削除しない。ただし5xxが長期化するとインデックスから外れる場合がある。今回の修正の効果は「一時障害を存在しないページとして404で返さない」こと。

**ISRキャッシュ動作（コード分析）:**
- キャッシュ有効中: stale-while-revalidate により障害中も旧キャッシュで配信継続（ユーザー影響なし）
- キャッシュ期限切れ中の再検証失敗: 旧キャッシュをもう1サイクル提供（Next.js ISR仕様）→ 未実測
- キャッシュ未存在かつ障害中: HTTP 500（修正前は HTTP 404）→ 実測確認済み

**ブログ詳細 `/clubs/[tenantCode]/blog/[slug]`**: 同じ失敗経路あり（別差分で対応が必要）
**`error.tsx` 未設置**: Next.js デフォルトの 500 エラーページが表示される。UX 改善のために追加可能だが今回スコープ外

### /compare prerender バグ修正（push承認待ち）

- **不具合**: Turbopackのminification後、`extractEventAdvanceFees()`の引数が非配列になる場合に`TypeError: a is not iterable`でビルドが失敗
- **原因**: `api.publicCompetitors.list()`が非配列を返す状況（原因の完全特定は未解決）でguardなし
- **修正**: `Array.isArray`チェックを追加（比較ページのデータは空になるが動作継続）
- **commit**: `2c8eed94`（push 未実施、承認待ち）
- **差分Cとの依存関係**: 差分Cのみでは`next build`が失敗する（compareプリレンダーエラー）。2コミットを同一デプロイに含めることが必須
- **verify**: 本番APIで`/compare` HTTP 200 ✓、競合データ表示 ✓
- **空配列時**: HTTP 200、`noindex`（`generateMetadata`で`hasPublished=false`→意図的）、"比較データを準備中" 表示 ✓
- **サイトマップ**: noindex時は除外（正常動作）✓

### HTTP 全件実測結果（2026-12-08 実測・90件）

| ステータス | 件数 | 内訳 |
|-----------|------|------|
| 200 OK | 77 | 静的ページ22・ガイド4・団体系25・ブログ一覧4・BELL個別ブログ24・テストイベント2 |
| 404（想定内）| 8 | `/tokushouhou/*` 全8テナント（business_info 未入力） |
| 404（CSV誤記）| 2 | `/guide/inkare-sakuru`・`/guide/badominton`（サイトマップ・本番リンクには存在しない） |
| 404（プレースホルダー）| 3 | CSV に `[6件]` 等 → 実URLを個別確認: SHUTTLES 6件・放課後ばすけ 12件・ゆるばど 20件 → 全件 200 ✓ |
| **合計** | **90** | 77+13=90 ✓ |

**F-ONE テストイベント `900ae2b9` / CONNECT テストイベント `41378bc8`**: 現在 HTTP 200（まだ open）。draft 化は承認待ち・未反映。

**残課題（別途承認制）:**
- F-ONEテストイベント `900ae2b9` → `status = 'draft'`（承認済み・本番未反映）
- CONNECTテストイベント `41378bc8` → `status = 'draft'`（承認済み・本番未反映）
- BELLブログ内部資料 `ae5c5d5f...`（先頭8桁）→ `status = 'draft'`（承認済み・本番未反映）。完全 UUID は `SELECT id FROM events WHERE id LIKE 'ae5c5d5f%'` で取得要
- 特商法ページ（`/tokushouhou/[code]`）全件 404: business_info データ入力が必要
- ブログ詳細の 502→404 修正（差分D 相当、スコープ未確定）
- ~~差分C `a3dd821c` + compare修正 `2c8eed94` push 承認（2コミット同一デプロイ必須）~~ **完了 2026-12-08**
- 差分C デプロイ後の下書きイベント実URL 404 確認（UUID 判明後、3件のdraft化本番未反映）
- /compare 公開済み1件ケース: コードレビュー済み・HTTP未実測（比較記事公開時に確認）

### 差分A: 料金表示バグ修正（全テスト通過・push承認待ち）

- **不具合**: 男女別料金設定時、共通料金「参加費0円」が `sr-only` ul 内で重複表示
- **影響**: 4テナント・73件（BELL 41、F-ONE 13、放課後ばすけ 16、ゆるばど 3）
- **修正ファイル**:
  - `frontend/src/app/e/[tenantCode]/page.tsx` L326
  - `frontend/src/app/clubs/[tenantCode]/[slug]/page.tsx` L1023
- **テスト（修正済みプロダクションビルドで実行・全 PASS）**:
  - `frontend/e2e/10-price-display.spec.ts`: 3/3 PASS（port 3010 プロダクションビルドで実測）
    - 予約スケジュール `/e/11221185`: 全9件「男女別料金のみ」・`参加費0円` 混入なし ✓
    - 団体紹介 `/clubs/11221185/bell`: 同様 ✓
    - 料金ロジック純関数: 全5ケース ✓
  - `backend/src/public/public.controller.spec.ts`: 8/8 ✓
- **TSC**: frontend・backend 両方エラーなし ✓

### 差分B: 下書きイベントの公開制御修正（全テスト通過・push承認待ち）

- **不具合**: `GET /api/public/events/:eventId`（公開API）が draft イベントも 200 で返していた
- **影響**: 直接URLを知るユーザーが draft イベントの本文・料金を閲覧可能だった
- **修正ファイル**:
  - `backend/src/public/public.controller.ts` L1067: `status: { not: 'draft' }` フィルタ追加
- **管理画面への影響**: なし（`GET /admin/events/:eventId` は別コントローラ・`AdminOrMobileManageGuard` 保護）
- **テスト追加・全 PASS**:
  - `backend/src/public/public.controller.spec.ts` 2テスト追加（unit）: 8/8 ✓
  - `backend/test/functional.e2e-spec.ts` 3テスト追加（integration）: 13/13 ✓
    - draft → 404（`status: { not: 'draft' }` がクエリに含まれることを検証） ✓
    - open → 200, `isEnded: false` ✓
    - closed → 200, `isEnded: true`（閲覧可・予約不可） ✓
  - `frontend/e2e/10-price-display.spec.ts`: 下書き 404 テスト追加済み（`TEST_DRAFT_EVENT_ID` 設定時のみ実行）
- **TSC**: 両方エラーなし ✓

### SEO・AEO監査 完了状況（2026-12-08）

監査成果物: `docs/seo_audit_report_2026-12-08.md`

#### HTTP 監査件数（正直な報告）

- **コードベース分析**: 89件のURL分類（`audit/seo_url_audit.csv`）
  - index: 79件、noindex（意図的）: 2件（/find・/compare）、noindex（always・404）: 8件（tokushouhou全件）
  - サイトマップ収録: 77件
- **HTTP 実測**: **0件**（前回エージェントが DNS unreachable により断念し、コードベース分析のみ実施）
- **API 502・タイムアウト再現**: **未実施**

#### 本番DB書き込み 承認待ち

- F-ONEテストイベント `900ae2b9-d1a7-4c24-96c6-cafcd0be2086` → `status = 'draft'`
- CONNECTテストイベント `41378bc8-1e97-4d34-8158-199023d17d9c` → `status = 'draft'`
- BELLブログ内部資料 `inkare-sakuru-bell-aeo-...` → blog `status = 'draft'`

#### 未対応（別途判断要）

- 特商法ページ（`/tokushouhou/[code]`）全件 404: business_info データ入力が必要
- HTTP 実測（133件 + 追加URL）: ローカルからは DNS 未到達のため本番環境での確認が必要
- API 障害再現テスト: 未実施
- `/find` → 団体紹介リンク: backend API 変更が必要（pageSlug 追加）

---

**F-ONE公開サイト MediaLayout・フルスクリーンメニュー・CMS写真5枚対応 本番デプロイ完了（2026-12-08）**

- **正常稼働基準SHA: `1457d06b`（2026-12-08 Section02 MediaLayout・フルスクリーンメニュー）**
  - ロールバック先: `e14bcd36`（1世代前の正常稼働基準）
  - ロールバック方法: `git revert 854e7dfa 1457d06b`（force-push禁止）

### デプロイ後確認（2026-12-08）

- F-ONE公開ページ https://comiu.link/clubs/45801967/ibento-komyuniti-f-one: HTTP 200 ✓
- 予約ページ https://comiu.link/e/45801967: HTTP 200 ✓
- Railway backend: SUCCESS（JSON応答確認） ✓

### デプロイ済みコミット（2026-12-08）

| SHA | 内容 |
|-----|------|
| `288f21de` | feat: 全テナント共通メディア形式イベント表示 |
| `eb10b42e` | feat(fone): F-ONE公開サイト刷新・CMS連携・ハンバーガーメニュー追加 |
| `09739730` | docs: AI_HANDOFF更新 |
| `34702e60` | fix(cms): F-ONE専用デザインCMS注意バナー有効フィールド一覧を更新 |
| `94d9e905` | docs: メディア形式+F-ONE刷新 本番デプロイ完了 |
| `e14bcd36` | feat(fone): F-ONE公開サイト写真配置刷新・スティッキーCTA削除 |
| `1457d06b` | feat(fone): Section02 MediaLayout・フルスクリーンメニュー・CMS写真5枚対応 |
| `854e7dfa` | docs: Section02 MediaLayout・フルスクリーンメニュー ローカル実装完了をAI_HANDOFFに記録 |

### 写真配置仕様（e14bcd36）

- imageUrls[0]: Section 01（メインビジュアル）直前
- imageUrls[1]: Section 02（UPCOMING EVENTS）直前
- imageUrls[2]: Section 03（ACTIVITY & JOURNAL）直前
- imageUrls[3]: Section 04（ABOUT & VOICE）直前 ← CMSから追加登録で表示
- imageUrls[4]: Section 05（FAQ）直前 ← CMSから追加登録で表示
- Section 06・CTAには写真なし
- 未登録写真は非表示（空白・代替画像なし）
- 写真上限: CMS admin/public-page で 5枚に引き上げ済み

### dev環境専用修正（本番への影響なし）

- `next.config.ts`: `unoptimized: process.env.NODE_ENV === 'development'`
  - Windows NAT64 DNS解決による SSRFブロック回避（dev専用）
  - 本番（NODE_ENV=production）では無効、画像最適化・SSRF保護は有効

### デプロイ後確認結果（実測・2026-12-08）

- F-ONE公開ページ https://comiu.link/clubs/45801967/ibento-komyuniti-f-one: HTTP 200 ✓
- 画像URL（pc2eyeqk22ch6su6.public.blob.vercel-storage.com）: 取得確認 ✓
- 予約ページ https://comiu.link/e/45801967: HTTP 200 ✓
- 管理画面ログイン https://comiu.link/admin/login: 308（HTTPS/パスリダイレクト）✓

### 保留中タスク（個別承認制・このcommitには含まない）

- revalidate-public-page/route.ts: テナント認可追加・タイムアウト5秒
- auth.service.ts: getMe()にtenantCode追加
- admin/public-page/page.tsx: .catch(() => null)→try/catchログ記録

**コミット① `288f21de` — 全テナント共通 MediaView:**
- `UnifiedReservationSchedule.tsx`: `MediaView` 追加（4:5比率・object-contain・左右交互）
- `ReservationViewShowcase.tsx`: `MediaMini` 追加（CMS管理画面プレビュー）
- `admin/public-page/page.tsx`: 'media' を許可リスト・UIに追加（グリッド4列化）
- `admin/events/page.tsx`: 'media' をオプション・許可リストに追加
- backend DTO は `@IsString()` のみのため変更不要

**コミット② `eb10b42e` — F-ONE公開サイト刷新:**
- 白×黒交互セクション（全面黒廃止）
- `orgLogoWordmarkUrl` によるロゴ画像表示（フォント再現廃止）
- `coverImageUrl`/`imageUrls` ヒーロー表示（`heroImageMode` 対応）
- `page.subtitle` キャッチコピー化（ハードコード廃止）
- CSS checkbox ハンバーガーメニュー（開閉・リンク遷移・アクセシブル）
- `aboutLabel`/`reserveLabel`/`blogLabel` CMS連携
- `footerText.reserveLineUrl` から LINE URL 取得（ハードコード廃止）

**TSC・production build: エラーなし ✓**

### デプロイ後確認事項（ユーザー手動確認待ち）

- [ ] F-ONE公開サイト正常表示（CMS画像・正式ロゴ反映）
- [ ] 背景モード（heroImageMode=background）でヒーローデザイン確認
- [ ] ハンバーガーメニュー開閉動作
- [ ] メディア形式の保存・再読み込み
- [ ] 公開予約ページ・LIFFへの反映
- [ ] イベント詳細の既存構造維持
- [ ] F-ONE予約ページの配色統一
- [ ] BELL・YURUBADO・COMIUへの影響なし確認
- [ ] 既存3種類（カード/カレンダー/スレッド）の表示形式正常動作

### 画像アップロード（Vercel Blob・復旧完了 2026-12-08）

**現在の状態:**
- `STORAGE_PROVIDER=vercel`・`BLOB_READ_WRITE_TOKEN` 設定済み・デプロイ反映済み
- `POST /api/upload` → `https://pc2eyeqk22ch6su6.public.blob.vercel-storage.com/icons/...` → **HTTP 200 ✓**
- 復旧確認日時: 2026-12-08 03:23 JST（実測）

**既存DB内画像URLの状態（確認済み）:**
- 既存画像（イベント/ブログ/PublicPage等）: Vercel Blob URL → HTTP 200（壊れていない）
- DB内に `images.comiu.link`（R2）URLは存在しない
- F-ONEのCMS画像はDBに未登録（coverImageUrl・imageUrls null）

**コードのR2依存除去（別タスク・個別承認制）:**
- `frontend/src/app/api/upload/route.ts` のR2コード除去
- `frontend/next.config.ts` の `images.comiu.link` / `*.r2.cloudflarestorage.com` remotePatterns除去
- `frontend/package.json` の `@aws-sdk/client-s3` 削除
- **注意:** 変更前にDBに `images.comiu.link` / `r2.cloudflarestorage.com` URLが存在しないことをSQLで確認必須

## インフラ運用方針（確定・2026-12-08）

| 役割 | サービス |
|-----|---------|
| ホスティング | Railway |
| データベース | Railway PostgreSQL |
| 画像ストレージ | **Vercel Blob**（BLOB_READ_WRITE_TOKENで認証） |
| DNS管理 | Vercel DNS |
| **Cloudflare** | **廃止方針**（依存を解消する） |
| GitHub/LINE/Stripe | 維持 |

**R2移行は実施しない。Cloudflare R2・R2カスタムドメイン（images.comiu.link）は使用しない。**
既存画像のURLおよびデータは破損・消失させないこと。

### 完了タスク（2026-12-08）

**F-ONE改善タスク（commit `238a7142` + `d2c642e7`）本番デプロイ完了**

- FonePublicPage 集客特化版リライト（Hero/数値実績/イベント/F-ONEとは/初参加者向け/口コミ/事業内容/ブログ/FAQ/参加方法/フッター）
- CMSプレビュー: F-ONE iframeライブプレビュー対応（保存後リロード）・非反映設定の注意バナー追加
- 黒×金テーマ統一: reviews/blog一覧/tokushouhouページ
- アイコン優先度統一: 全関連ページで `iconUrl ?? linePictureUrl`（CMS優先）
- 動作確認: F-ONE公開・口コミ・ブログ HTTP 200 ✓ / COMIU・BELL影響なし ✓

### 独立した保留タスク（個別承認制）

各タスクは独立して調査・実装・検証し、本番反映前に承認を得ること。

| タスク | 状態 | 備考 |
|--------|------|------|
| 非公開イベントの公開一覧表示 | 要調査 | テストイベントstatus=openのため表示中 |
| F-ONE事業者登録・特商法ページ | 承認待ち | 登録後 `/tokushouhou` が正常表示 |
| 画像ストレージ切り替え | **環境変数変更完了・動作確認実施済み** | Vercel Blob URL HTTP 200 ✓。アップロードAPIは管理者認証が必要なため手動テスト推奨。DBのR2 URL残存確認は未実施（DB接続不可） |
| F-ONE全ページ黒×金テーマ | **本番デプロイ完了（2026-12-08）** | commit `c487be80`。イベント一覧・詳細・LIFF全ページ動作確認済み。payページは除外（バックエンド改修が必要・別タスク） |
| 公開サイトデザイン改善 | 保留 | 別タスク |
| LINEマーケティングUI・UX改善 | 保留 | 別タスク |
| LINE Webhook・本番配信 | 承認待ち | 設定未実施 |

### 事業者登録（承認待ち・本番未書き込み）
- 合同会社Next Value / 代表社員 丸谷 七森 / 〒160-0023 東京都新宿区西新宿7-19-15 小田切ビル（4階/402の表記不一致確認要）/ fone.alwaysworking@gmail.com
- 電話番号: 特商法で「請求時開示」のため登録不可

## Status

- **F-ONE全ページ黒×金テーマ統一（2026-12-08）: 本番デプロイ完了**
  - commit `c487be80`、push→Railway自動デプロイ
  - 動作確認: イベント一覧(fone-theme ✓) / イベント詳細(fone-theme ✓) / BELL影響なし ✓ / COMIU影響なし ✓ / Backend API 200 ✓
  - CSSはF-ONE tenantCode(45801967)限定の条件分岐で保護

- **F-ONE専用ページ（タスクA）: 完了・本番デプロイ済み（2026-12-07）**
  - commit `9aa5eea4`、deploy ID `7e00e815` SUCCESS
  - URL: https://comiu.link/clubs/45801967/ibento-komyuniti-f-one
  - ブラック×ゴールドデザイン、CMS連動（events/blog/reviews動的取得）、JSON-LD SEO

- **LINEマーケティング機能（タスクB）: バックエンド + フロントエンド実装完了（2026-12-08）**
  - ブランチ: `feature/line-marketing`
  - 設計方針: 既存`Tenant.customProfileQuestions`と`Member.customAnswers`を再利用（重複DB不要）
  - バックエンド実装済み（commit `72efc78a`）:
    - `backend/prisma/schema.prisma`: LineScenario/LineChatSession/LineBlastモデル追加、Member.lineMarketingConsent/lineMarketingOptOutAt追加
    - `backend/prisma/migrations/20261207200000_add_line_marketing/migration.sql`: 純粋additive
    - `backend/src/line-scenario/`: ScenarioNode・チャットボットエンジン（skipIfAnswered・プロフィール保存・同意管理・統計）
    - `backend/src/line-blast/`: セグメント配信（customAnswersフィルター・multicast 500件バッチ）
    - `backend/src/line-messaging/line-messaging.service.ts`: replyMessage/multicastMessage追加
    - `backend/src/webhook/webhook.service.ts`: message/postback/followイベント委譲
    - `backend/src/app.module.ts`: LineScenarioModule/LineBlastModule登録
  - フロントエンド実装済み（commit `dc66be8f`）:
    - `frontend/src/app/admin/line-marketing/page.tsx`: 3タブ一覧（シナリオ/一斉配信/友だち管理）
    - `frontend/src/app/admin/line-marketing/scenarios/ScenarioForm.tsx`: ノードエディタ付きフォーム
    - `frontend/src/app/admin/line-marketing/scenarios/new/page.tsx`: 新規作成
    - `frontend/src/app/admin/line-marketing/scenarios/[id]/page.tsx`: 編集
    - `frontend/src/app/admin/line-marketing/blasts/new/page.tsx`: 配信作成+フィルター設定
    - `frontend/src/components/admin/Sidebar.tsx`: F-ONE（code=45801967）限定ナビリンク
    - `frontend/src/lib/api.ts`: lineMarketing/lineBlast APIクライアント・型定義追加
  - TSC検証: バックエンド・フロントエンド両方 **エラーゼロ**
  - 次のステップ: ユーザー承認後に本番DBマイグレーション + デプロイ

- **PRO権限制御・事業者登録・特商法ページ（タスクC）: 実装完了（2026-12-08）**
  - commits `ecb3c35c`・`1a88b413`・`20ae57f0`、ブランチ: `feature/line-marketing`
  - Sidebar再構成: カテゴリ整理、PRO機能（COMIU PAY・サブスク・LINEマーケティング）にPROバッジ表示（freeプラン時はロック）
  - Prismaスキーマ: BusinessInfo・ProcessedWebhookEventモデル追加
  - マイグレーション: `20261208100000_add_business_info`・`20261208200000_add_webhook_dedup`（純粋additive）
  - バックエンド: `backend/src/business-info/`（service/controller/module）
    - `GET/PUT /admin/business-info`（AdminGuard）
    - `GET /public/business-info/:tenantCode`（公開、websiteUrl/tokushouhouUrlを自動生成）
  - フロントエンド: `/admin/business-registration`（websiteUrl入力欄なし、COMIUcanonical URL自動表示）
  - 公開ページ: `/clubs/[tenantCode]/tokushouhou`（特定商取引法に基づく表示、ISR 1時間）
  - `frontend/src/app/api/revalidate-tokushouhou/route.ts`: 保存時on-demand revalidation
  - TSC検証: バックエンド・フロントエンド両方 **エラーゼロ**（2026-12-08最終確認）
  - 本番適用には追加マイグレーションの承認が必要

- **LINEチェックボックス複数選択・Webhookデdup改善（2026-12-08、commit `20ae57f0`）**
  - LINE複数選択: Flex Message + Postback(`checkbox_toggle:{nodeId}:{value}` / `checkbox_confirm:{nodeId}`)
    - Quick Replyは単一選択のみのため代替実装
    - トグル状態はLineChatSession.answers['checkbox_state:{nodeId}']に一時保持
    - confirm時にMember.customAnswers[questionId]へ配列保存
    - 「今は特に興味なし」は排他選択
  - Webhook重複排除をDB永続化へ変更（ProcessedWebhookEvent テーブル使用）
    - in-memory Setはマルチインスタンス環境で重複処理が発生するリスクがあった
    - unique constraintのviolationで重複を検知（try/catch）

- **COMIUページパフォーマンス改善: 完了・本番デプロイ済み（2026-12-07）**
  - Phase 1（commit `9bbcd1c6`）: Google Fonts削除・ロゴ画像Next.js Image priority化（FCP/LCP大幅改善）
  - Phase 2（commit `a504922f`）: next/dynamic変換（BELLページ微改善、COMIUへの実効なし）
  - Lighthouse実測（モバイル、2026-12-07T14:26:55 JST）:
    - Performance: **95**（目標90+達成）
    - Accessibility: **100** ✓
    - Best Practices: **100** ✓
    - SEO: **100** ✓
    - FCP: 1.5s / LCP: 2.7s / TBT: 110ms / CLS: 0
  - デスクトップ（前回測定 2026-12-07T13:48:50）: Performance **99**（CLIデスクトップ計測はファイル生成不可のため）
  - デプロイID: `e8f4a6d6-22e0-43ee-bc11-95c0aedb6300`
  - BELL含む他テナント: 正常動作確認（200 OK、コンテンツ確認済み）
  - 予約・認証・決済ロジック: 変更なし（表示層のみ変更）
- **性別情報統一・不正価格操作防止: 実装完了、push承認待ち（commit `179a031e`、2026-12-07）**
  - 変更内容: liff.service.ts（予約upsert性別保護・性別未登録ブロック・updateProfile性別ロック）
  - 変更内容: members.service.ts（updateGender + 変更履歴記録）
  - 変更内容: members.controller.ts（PATCH /admin/members/:id/gender）
  - 変更内容: prisma/schema.prisma（MemberGenderHistoryモデル追加）
  - 変更内容: migration 20261207100000_gender_history
  - 329 unit tests全合格
- **PayPayデフォルトON: 本番デプロイ済み（commit `ea4e7e3f`、2026-12-07）**
- **バックアップ基盤: 完成**（復元テスト2026-11-18合格、詳細は下記）
- **payment flow feature: デプロイ済み（commit 344692cd）**
  - 事前決済・男女別料金・LINE通知・返金管理・サブスクリプション管理
  - Stripe Connect/Direct対応・COMIU PAY管理画面
  - 全テスト合格: TSC✓、unit✓、functional E2E 10/10、Playwright E2E 44/44
  - 実DB結合テスト 15/15、並行処理テスト 5/5、migration BOM checksum一致
- **Application Fee + PayPay管理 + サブスクAppFee: 全検証完了・push済み（2026-12-05）**
  - 標準料率: event_advance=0.9%、payment_link=0.9%、subscription=0.7%（全てdisabled初期値）
  - DBマイグレーション: `backend/prisma/migrations/20261205100000_add_app_fee/migration.sql`
  - 追加: `backend/src/app-fee/app-fee.service.ts`, `app-fee.module.ts`, `app-fee.service.spec.ts`
  - 変更: stripe.service.ts, stripe-webhook.controller.ts, comiu-pay.service.ts, liff.service.ts, refund.controller.ts
  - 変更: superadmin.controller.ts, superadmin.service.ts（togglePaypay追加）
  - 変更: subscription-liff.controller.ts（AppFeeService注入・applicationFeePercent連携）
  - フロント: `frontend/src/app/superadmin/fees/page.tsx`（新規）、`superadmin/page.tsx`（PayPay ON/OFFトグル）
  - フロント: `frontend/src/app/admin/comiu-pay/page.tsx`（概要タブに手数料内訳追加）
  - E2E: `frontend/e2e/07-fees.spec.ts`（新規7件）、`04-comiu-pay.spec.ts`（4件追加）
  - **全検証結果（2026-12-05）**:
    - TSC: backend✓ frontend✓（エラー0）
    - backend本番ビルド: `nest build` exit 0 ✓
    - frontend本番ビルド: `npm run build` exit 0 ✓（NODE_OPTIONS=--max-old-space-size=3072）
    - unit tests: 379件以上全合格（全specファイル）
      - app-fee.service.spec: 20件（新規）
      - comiu-pay.service.spec: 19件（うち5件新規: 徴収ON/OFF、非遡及、feeSummary）
      - superadmin.service.spec: 6件（うち3件新規: togglePaypay）
      - subscription-liff.controller.spec: 9件（うち2件新規: AppFee ON/OFF）
      - 他specファイル: 全合格
    - functional E2E: 10/10 ✓
    - 実DB結合テスト: 20/20 ✓
    - 並行処理テスト: 5/5 ✓
    - Playwright E2E: 55/55 ✓（07-fees.spec含む）
    - 114→115アップグレードマイグレーション: migration_upgrade_test 115件適用確認 ✓
    - テーブル確認: app_fee_configs, app_fee_config_histories, tenants.paypay_enabled ✓
  - **既知の事前存在問題（今回の変更で導入していない）**:
    - `20261201200000_add_flex_message_enabled/migration.sql` にBOM（EF BB BF）→ フレッシュDB時にのみ影響
    - 本番DBは既存マイグレーション完適用済みのため影響なし
- FONE 12月イベント10件を本番DBに投入済み（2026-11-18）
- **comiu.link → Vercel正常化: 完了**（2026-11-24、commit b978190）
- **LINE予約認証400エラー根本修正: 完了**（2026-11-24、commit fc96090e）
  - 根本原因: `@line/liff` v2.28.0がLINEに廃止（`/liff/v1/authorize`がexternal browserで400）
  - 修正: `@line/liff` v2.28.0 → v2.32.0 にアップデート
  - 副次対応: Railway旧フロントエンドURLをcomiu.linkへ308リダイレクト（commit 714f8eaf）

## インフラ構成（2026-12-05時点・正規構成）

| レイヤー | サービス | 用途 |
|---------|---------|------|
| ドメイン契約・更新 | お名前.com | comiu.link |
| DNS管理 | Vercel DNS（ns1/ns2.vercel-dns.com） | comiu.linkのNS |
| フロントエンド | **Railway** | Next.js（frontendサービス） |
| バックエンド | **Railway** | NestJS API（backendサービス） |
| DB | Railway（Postgresサービス） | PostgreSQL |
| 画像 | Vercel Blob | pc2eyeqk22ch6su6.public.blob.vercel-storage.com |
| ソースコード | GitHub（tokyo-ag/saas） | mainブランチ |

**重要**: Frontend・Backendともに Railway で稼働。Vercelはドメイン/DNS/Blob のみ使用。

**DNS設定（comiu.link）：**
- NS: `ns1.vercel-dns.com` / `ns2.vercel-dns.com`
- ALIAS `comiu.link` → `0e8939d2ff862540.vercel-dns-017.com`（Vercel edge）
- CNAME `*.comiu.link` → `cname.vercel-dns-016.com`（Vercel edge）

**Vercel Production（現行）：**
- デプロイID: `comiu-aodc0fi7k`（`dpl_6RMMHsGnstLoE7V9xaq325zZWq7L`）
- バックエンドAPIは `next.config.ts` の `/api/backend/:path*` → Railway rewrite で疎通
- `frontend/vercel.json` = `{}` （experimentalServices 削除済み）

**ロールバック手順（緊急時）：**
```
vercel rollback https://comiu-9zfwyh0fw-ktgw-s-projects.vercel.app  # 直前の本番
# または
vercel rollback https://comiu-6sojy3t2s-ktgw-s-projects.vercel.app  # 1つ前の安定版
```

## 正常稼働基準SHA: `a504922f`（2026-12-07）

**COMIUページパフォーマンス改善 + SEO/AEO強化 デプロイ済み**
- Phase 1: Google Fonts削除・ロゴ画像Next.js Image priority化
- Phase 2: next/dynamic変換
- SEO/AEO: title/description最適化・JSON-LD強化・FAQ追加・llms.txt更新
- Lighthouse Mobile Performance 95点（目標90+達成）・A11y/BP/SEO全100点
- Railway デプロイID: `e8f4a6d6-22e0-43ee-bc11-95c0aedb6300`

## 旧稼働基準SHA: `6d4f7b35`（2026-12-07）

**コラボイベント参加費・決済設定個別編集機能 デプロイ済み**（詳細は旧記録を参照）

## Task B 完了記録（2026-12-05）

### 変更内容
- **DTOバリデーション修正（根本原因修正）**: `ValidationPipe(whitelist:true)` により decoratorなしDTOのフィールドが全strip→意図せず400エラーが発生していた
  - `CreatePaymentLinkDto`（comiu-pay.service.ts）: `@IsString @IsNotEmpty @IsInt @Min(100) @MaxLength` 追加
  - `CreatePlanDto` / `UpdatePlanDto`（subscription.controller.ts）: 全フィールドにデコレータ追加
  - `CreateRefundDto`（refund.controller.ts）: `@IsString @IsNotEmpty @IsInt @Min(1) @IsOptional` 追加
  - `UpsertFeeConfigDto`（superadmin.controller.ts）: `@IsString @IsEnum @IsNumber @Min @Max @IsBoolean` 追加
- **100円単位バリデーション**: サブスク月額・会員参加費・手動決済リンク金額（フロント+バックend、返金は除外）
- **サブスクプランフォーム**: 特典欄削除→説明欄に統合、改行をLIFF加入ページに反映（`whitespace-pre-line`）
- **手動決済リンクラベルバグ**: root cause修正によりVIPラベル+3,000円入力が正常動作
- **新規テスト**: `backend/test/dto-validation.e2e-spec.ts`（29件）、Playwright回帰テスト追加

### 最終検証結果（2026-12-05）
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- Backend本番ビルド: `nest build` exit 0 ✓
- Frontend本番ビルド: `npm run build` exit 0 ✓
- ユニットテスト: **303件/23スイート全合格** ✓（379件は旧handoffの集計誤り）
- app.e2e-spec.ts: 1/1 ✓（integration_test DB使用）
- functional e2e: 10/10 ✓
- 実DB結合テスト: 20/20 ✓
- 並行処理テスト: 5/5 ✓
- DTOバリデーション回帰テスト: **29/29** ✓
- Playwright E2E: **69/69** ✓

### 本番稼働確認（2026-12-05 22:57 JST）
- **Frontend**: Online ✓ (https://comiu.link, Next.js 16.2.6起動確認)
- **Backend**: Online ✓ (https://comiu.up.railway.app, NestJS全ルートマップ確認)
- **Postgres**: Online ✓ (115 migrations, No pending migrations to apply)
- **5xxエラー**: なし（デプロイ後30分ログ確認）
- **管理画面**: /admin/subscriptions, /admin/comiu-pay → /loginへ307リダイレクト（認証ミドルウェア正常）
- **LIFF**: /liff/fone/subscriptions → 200 OK、CSS bundle内`white-space:pre-line`確認
- **DTOバリデーション**: POST /api/admin/comiu-pay/links, /api/admin/subscriptions/plans, /api/admin/refunds, PUT /api/superadmin/fee-configs → 認証なし時に全て`{"statusCode":401,"message":"認証が必要です"}`（Guardが先行動作、ValidationPipe設定正常）
- **【未検証】**: 手動決済リンク発行の実際の操作（Stripe Connect/認証が必要）、サブスクプラン作成・編集の実操作、Application Fee設定画面の表示・操作、返金管理画面の表示、既存イベント予約フロー、LINE/LIFF認証フロー。認証付き画面の実操作はすべて本番ログイン環境が必要。

## 現在の稼働基準SHA: `03a3b971`

**正常稼働確認日**: 2026-12-06  
**push SHA**: `03a3b971` (fix: 競合比較ページSEO修正) / 競合CMS実装: `300d95f3`
**デプロイID**: Frontend `bdf279d2` / Backend `2fa2efb1`（GitHub push自動デプロイ）

## 現在の稼働基準SHA: `cafcbea2`

**正常稼働確認日**: 2026-12-06  
**push SHA**: `cafcbea2` (feat: COMIU PAY利用規約同意機能・Stripe連携ゲート実装)  
**デプロイID**: Frontend `6cad1d6d`（railway up from frontend/）/ Backend `saas` ● Online  
**マイグレーション**: 118件（`20261206200000_add_pay_tos` 適用済み）

### 本番稼働確認（2026-12-06）

- Frontend ✅ https://comiu.link → 200 OK（東京の20代向けサークル・交流イベント検索）
- Backend ✅ https://comiu.up.railway.app Online（PayTosModule起動確認）
- Postgres ✅ Online（118 migrations, No pending migrations）
- マイグレーションログ: `Applying migration 20261206200000_add_pay_tos` → `All migrations have been successfully applied.` ✓
- `/terms/pay` ✅ 200 OK（利用規約ページ）
- `/api/public/tos/current` ✅ 200 OK（空レスポンス = 現行規約未登録、正常）
- `/api/stripe-connect/consent/status` ✅ 401（認証必須エンドポイント正常）
- `/superadmin/tos` ✅ 200 OK（規約管理画面）
- `/admin/settings/stripe` ✅ 200 OK（Stripe設定画面）
- `/api/public/events` ✅ 200 OK（既存API疎通確認）

### 新規Stripe連携ゲート動作（本番）

- 現行規約未設定 → POST /onboard, GET /oauth-url → 403「準備中」（予期動作）
- 既存連携済みテナントの決済・Webhook・返金 → 影響なし（ゲートは新規連携のみ）

## Next action

利用規約の正式公開（別途ユーザー承認が必要）:
1. スーパー管理画面（/superadmin/tos）から `docs/comiu_pay_tos_v1.md` の内容を登録
2. 下書き作成 → 公開 → 現行バージョンに設定
3. 施行日を設定して公開完了

### 第3回修正内容（2026-12-06）

**変更ファイル一覧:**
- `backend/src/pay-tos/pay-tos.service.ts`
  - `hasConsentedToCurrent()`: 現行規約なし → `false`（元に戻した）
  - `requireConsentForNewConnection()` メソッド追加: 現行規約なし=「準備中」ForbiddenException、未同意=「同意が必要」ForbiddenException
- `backend/src/stripe/stripe-connect.controller.ts`
  - `startOnboarding()` / `getOAuthUrl()`: `hasConsentedToCurrent` gate → `requireConsentForNewConnection()` に変更（差別化メッセージ対応）
- `backend/src/pay-tos/pay-tos.service.spec.ts`
  - `hasConsentedToCurrent: 現行バージョンなし→true（同意不要）` → `false` に修正
- `backend/src/stripe/stripe-connect.controller.spec.ts`
  - `makePayTos()` に `requireConsentForNewConnection` モック追加
- `backend/test/pay-tos.e2e-spec.ts`
  - `StripeConnectController - 現行規約未設定時` describeブロック追加（3テスト）
    - 現行規約未設定で /onboard は403（準備中メッセージ）
    - 現行規約未設定で /oauth-url は403（準備中メッセージ）
    - 現行規約未設定でも /consent/status は取得できる
- `frontend/src/app/admin/settings/stripe/page.tsx`
  - `handleConnect()` else branch: `proceedConnect()` → 「準備中」エラーメッセージ表示に変更

**新規作成ファイル:**
- `docs/comiu_pay_tos_v1.md`: COMIU PAY利用規約全文Markdown（14条、施行日は正式公開時に設定）
  - 準拠法: 日本法、管轄: 東京地方裁判所、事業者: 当社
  - 変更通知: 原則30日前（法令改正・Stripe仕様変更・緊急セキュリティ対応は除外）
  - Stripe手数料: 固定率保証なし（方法・契約により異なる）
- `frontend/e2e/09-pay-tos-consent.spec.ts`: 同意画面Playwright E2E 11シナリオ

**検証結果:**
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- Backend ユニットテスト: 329/329件全通過 ✓
- Playwright: 11シナリオ定義済み（開発サーバー起動後に実行可能）

**adminEmail保存についての判断（第3回）:**
保持が妥当。理由: 管理者アカウント削除後でも「誰が同意したか」を人間可読な形で監査記録できる。
規約同意には法的証拠能力が要求される場面があり、IDのみでは削除後の照合が不可能。
本規約第9条3項で開示済み。

**未完了（本番反映条件）:**
1. Playwright E2E 全96件実行・合格確認（開発サーバー起動後）
2. Backend E2E統合テスト（実PostgreSQL DB使用）
3. Backend本番ビルド確認
4. 本番DBマイグレーション実行承認
5. COMIU PAY利用規約の正式公開承認（docs/comiu_pay_tos_v1.md を使用予定）
6. mainへのpush承認・本番デプロイ承認

### COMIU PAY 利用同意機能（ローカル実装完了・未push）

**実装概要（2026-12-06）:**  
Stripe Connect開始前にCOMIU PAY利用規約への同意を必須とする機能。

**スコープ（承認済み）:**
- 新規連携: `/onboard` と `/oauth-url` にDB上の同意チェックgate追加
- 既存連携済みテナント: バナー表示のみ（決済処理への影響なし）
- スーパー管理者: 規約バージョン管理（作成・公開・現行設定・再同意設定）+ 同意概況確認・団体別履歴
- **現行規約未設定時**: `hasConsentedToCurrent()` → `true`（新規連携をブロックしない）

**Backend新規ファイル:**
- `backend/prisma/migrations/20261206200000_add_pay_tos/migration.sql`: PayTosVersion・PayTosConsentテーブル、partialユニークindex
- `backend/src/pay-tos/pay-tos.service.ts`: PayTosService（全CRUD・同意判定・冪等処理）
- `backend/src/pay-tos/pay-tos.module.ts`: PayTosModule
- `backend/src/pay-tos/pay-tos.service.spec.ts`: unitテスト21件
- `backend/test/pay-tos.e2e-spec.ts`: E2Eテスト23件

**Backend変更ファイル:**
- `backend/prisma/schema.prisma`: PayTosVersion・PayTosConsent・PayTosStatus enum追加
- `backend/src/stripe/stripe-connect.controller.ts`: POST /consent, GET /consent/status 追加; /onboard・/oauth-urlに同意gate
- `backend/src/superadmin/superadmin.controller.ts`: TOS管理エンドポイント群追加
- `backend/src/public/public.controller.ts`: GET /api/public/tos/* 追加（3エンドポイント）
- `backend/src/app.module.ts`, `stripe.module.ts`, `superadmin.module.ts`, `public.module.ts`: PayTosModule配線

**Frontend新規ファイル:**
- `frontend/src/components/admin/PayTosConsentModal.tsx`: 4チェックボックス同意モーダル
- `frontend/src/app/terms/pay/page.tsx`: 規約公開ページ（ISR 1h, /api/public/tos/currentからSSG）
- `frontend/src/app/superadmin/tos/page.tsx`: 規約バージョン管理・同意概況UI

**Frontend変更ファイル:**
- `frontend/src/lib/api.ts`: api.payTos・api.superadminTos・TosVersion・TosConsentRecord型追加
- `frontend/src/app/admin/settings/stripe/page.tsx`: 同意チェック→モーダル表示フロー追加; 連携済みテナント向け再同意バナー追加

**DB設計（主要ポイント）:**
- `pay_tos_versions`: partialユニークindex `WHERE is_current = true`（現行1件保証）
- `pay_tos_consents`: FK → pay_tos_versions（RESTRICT）、tenantId/adminAccountIdは文字列保存（監査保存のため外部テナントFKなし）
- `@@unique([tenantId, tosVersionId])` で冪等同意
- 公開後の内容変更不可（アプリ層でForbiddenException）

**全検証結果（2026-12-06 第2回）:**
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- Backend unit: **329件/24スイート全合格** ✓（うちPayTosService 21件）
- Backend E2E: **111件/6スイート全合格** ✓（うちpay-tos 23件）
- Backend本番ビルド: `nest build` exit 0 ✓
- Frontend本番ビルド: `npm run build` exit 0 ✓（/superadmin/tos・/terms/pay生成確認）
- Playwright E2E: **85件全合格** ✓
- migration_upgrade_test: 116→117→118件適用確認 ✓（add_competitor_cms + add_pay_tos）

**未実施（別途承認が必要）:**
- 規約の正式公開（mainへのpush）
- 本番DBマイグレーション
- 本番デプロイ

---

### 未push変更（このセッションで実装・テスト完了）

**commit f6ec3df6（前セッション）:**
- `pricing/page.tsx`: カード 3.96%/4.86%, サブスク 4.73%/5.43%, PayPay 4.378%/5.278% に修正
- `actions.ts`: /pricing も再検証対象追加、RevalidateResult を返却（エラー可視化）
- `[id]/page.tsx`: InfoTab/PlansTab/FeaturesTab 全タブに再検証追加・失敗をUI表示

**このセッションの追加実装（未コミット）:**
- `frontend/src/lib/competitor-fees.ts`（新規）: 公開済み競合の手数料をFeeSimulator用に変換
- `frontend/src/components/FeeSimulator.tsx`: 競合ハードコード廃止→CMS連動props受け取りに刷新
- `frontend/src/app/pricing/page.tsx`: ISR(86400)+CMS取得+FeeSimulator連携+消費税注釈追加
- `frontend/src/app/compare/page.tsx`: 同上CMS→FeeSimulator連携
- `frontend/src/app/superadmin/competitors/[id]/page.tsx`: PaymentFeeSection手数料追加・削除後にもキャッシュ再検証追加（onRevalidate prop）

**全テスト合格（2026-12-06）:**
- Frontend TSC: エラー0 ✓
- Backend TSC: エラー0 ✓
- Backend unit: 308件/23スイート全合格 ✓
- Playwright E2E: 85件全合格 ✓

**スクリプト（scratchpadに保存）:**
- `populate_competitors.cjs`: dry-run対応・冪等・12社全社draft・feeRate null除外
- 実行: `SUPERADMIN_TOKEN=<JWT> node populate_competitors.cjs --dry-run` でDB差分確認後に本番実行

### 競合比較CMS実装・本番デプロイ完了（2026-12-06）

**本番稼働確認（2026-12-06）:**
- Frontend Online ✓ (https://comiu.link)
- Backend Online ✓ (https://comiu.up.railway.app)
- マイグレーション `20261206100000_add_competitor_cms` 適用済み ✓
  - 確認: `GET /api/public/competitors → []`, `/api/public/feature-definitions → 5カテゴリ30件`
- `/compare` 200 ✓（全12社draft→「準備中」）、noindex確認 ✓
- `/pricing` 200 ✓（FeeSimulator 4.5%計算）
- `REVALIDATE_SECRET` Railway Frontend設定済み ✓

**競合12社は全て draft 状態。公開手順:**
1. `/superadmin/competitors` にログイン
2. 各社の公式情報・料金・出典を確認
3. 個別に `status=published` に変更
4. `/api/revalidate` POST で `/compare` のキャッシュを更新

**競合公開後の変化:**
- `/compare` noindexが解除される（`generateMetadata`でpublished >0 を検出）
- `/compare/[slug]` ページが生成される
- sitemap.xml に `/compare` と `/compare/[slug]` が追加される

---

### 旧: 競合比較CMS実装（ローカル検証完了・未デプロイ・2026-12-06）

**概要:** 競合12社（Lステップ/エルメ/Peatix/メンバーペイ/サブスクライン/SelectType/STORES予約/RESERVA/Sgrum/hacomono/Wix/ペライチ）の機能比較CMSを実装。

**実装範囲（ローカル・integration_test DB検証済み）:**

**Backend（完了）:**
- `backend/prisma/schema.prisma`: 6モデル追加（Competitor/CompetitorPlan/CompetitorPaymentFee/CompetitorFeatureCategory/CompetitorFeatureDefinition/CompetitorFeature）
- `backend/prisma/migrations/20261206100000_add_competitor_cms/migration.sql`: 6テーブル・partial unique index・seedデータ（5カテゴリ30機能定義）
- `backend/src/competitor/`: NestJSモジュール一式（module/service/controller×2/dto×9）
- `backend/src/app.module.ts`: CompetitorModule追加
- `backend/apply_competitor_migration.cjs`: integration_test DBへの直接マイグレーション適用スクリプト
- `backend/prisma/seed_competitors.sql`: 12社シードデータ（40プラン・24決済手数料）

**Frontend（完了）:**
- `frontend/src/lib/api.ts`: Competitor関連型定義・api.superadmin関数20+件・api.publicCompetitors追加
- `frontend/src/app/superadmin/page.tsx`: 他社比較・比較項目のナビリンク追加
- `frontend/src/app/superadmin/competitors/page.tsx`: 一覧ページ（ステータスフィルタ付き）
- `frontend/src/app/superadmin/competitors/new/page.tsx`: 新規作成フォーム
- `frontend/src/app/superadmin/competitors/[id]/page.tsx`: 詳細4タブ（基本情報・料金プラン・機能比較・関連記事）
- `frontend/src/app/superadmin/feature-definitions/page.tsx`: 機能定義カテゴリ管理
- `frontend/src/components/FeeSimulator.tsx`: 手数料シミュレーター（applicationFeeRate prop、公開ページは0.009固定）
- `frontend/src/app/compare/page.tsx`: 公開比較一覧（SSR・ISR・JSON-LD BreadcrumbList・FAQ・SEO/AEO対応）
- `frontend/src/app/compare/[slug]/page.tsx`: 公開比較詳細（generateStaticParams・generateMetadata・JSON-LD 4種・FAQ・FeeSimulator）
- `frontend/src/app/api/revalidate/route.ts`: ISRキャッシュ再検証API（REVALIDATE_SECRET認証・パスホワイトリスト `^\/compare(\/[a-z0-9-]+)?$`）
- `frontend/src/app/admin/settings/stripe/page.tsx`: FeeSimulator追加（実際の適用料率）
- `frontend/src/app/pricing/page.tsx`: FeeSimulator追加（標準料率）

**全テスト結果（2026-12-06）:**
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- Backend本番ビルド: `nest build` exit 0 ✓
- Frontend本番ビルド: `npm run build` exit 0 ✓（全競合ページ含む）
- ユニットテスト: **308件/23スイート全合格** ✓
- HTTP経由DTOバリデーション回帰（dto-validation.e2e-spec）: **52件全合格** ✓（うち競合CRUD・権限テスト13件新規）
- 実DB結合テスト（integration.e2e-spec）: **20件/1スイート全合格** ✓
- 並行処理テスト（concurrency.e2e-spec）: **5件/1スイート全合格** ✓
- Functional E2E（functional.e2e-spec）: **10件/1スイート全合格** ✓
- Playwright E2E: **85件/8スイート全合格** ✓
- sitemap: `/compare` ページを追加 ✓

**公式情報調査結果（2026-12-06）:**

| 社 | 状態 | 月額料金 | 決済手数料 |
|---|---|---|---|
| Lステップ | draft（確認済み） | ¥0〜¥32,780 | 決済機能なし |
| エルメ | draft（URL未確認） | - | - |
| Peatix | draft（確認済み） | 無料 | 未取得（公式ページ変更）|
| メンバーペイ | draft（確認済み） | 0円（成果報酬） | 月額5.5% / 単発7.0%|
| サブスクライン | draft（確認済み） | ¥0〜¥98,000 | 14.9%〜4.9% |
| SelectType | draft（確認済み） | ¥0〜¥11,000 | 4.6%〜5.6% |
| STORES予約 | draft（確認済み） | ¥0〜¥66,000 | 3.3%〜5.2% |
| RESERVA | draft（403・未確認） | - | - |
| Sgrum | draft（情報なし） | - | - |
| hacomono | draft（確認済み） | ¥35,000/月 | 非公開 |
| Wix | draft（JS・未確認） | - | - |
| ペライチ | draft（403・未確認） | - | - |

**注意: 新規環境変数が必要**
- `REVALIDATE_SECRET`: ISRキャッシュ再検証API用（バックエンドCMSがpublish時にPOST /api/revalidateを呼ぶために使用）
- 本番デプロイ時にRailwayのfrontendサービスに追加が必要

**本番デプロイ前チェックリスト:**
- [ ] 本番DBへのマイグレーション適用（`prisma migrate deploy`）承認
- [ ] `REVALIDATE_SECRET` をRailway frontendに設定
- [ ] 12社データの公式確認・published化（現在全てdraft）
- [ ] mainへのpush承認

**禁止事項（本タスク）:**
- 既存決済処理・AppFee・Stripe Billing・PayPay設定の変更
- 適用済みマイグレーション変更
- Dockerfile・railway.toml変更
- mainへのpush・本番DBマイグレーション・本番デプロイ（別途承認必要）

### PayPay CMS設定実装（commit 7020918b・本番デプロイ済み・2026-12-06）

**背景:**
スーパー管理者の `paypayEnabled` ON/OFFだけでなく、団体管理者も自分でPayPayを使いたいかどうかを設定できるようにした。

**DBスキーマ変更:**
- `tenants` テーブルに `paypay_wanted boolean NOT NULL DEFAULT false` カラム追加
- マイグレーション: `backend/prisma/migrations/20261205120000_add_paypay_wanted/migration.sql`
- integration_test DBには直接SQLで適用済み
- **本番DBへの適用は別途承認が必要**

**変更ファイル（10件）:**
1. `backend/prisma/schema.prisma`: `paypayWanted Boolean @default(false) @map("paypay_wanted")` 追加
2. `backend/src/app-fee/app-fee.service.ts`: `getAdminFeeDisplayInfo()` の戻り値に `paypayWanted` 追加
3. `backend/src/tenant/tenant.controller.ts`: `getFeeConfigs()` に `paypayWanted` 追加、`PATCH /admin/tenant/paypay` エンドポイント追加
4. `backend/src/tenant/tenant.service.ts`: `updatePaypayWanted(tenantId, wanted)` メソッド追加
5. `backend/src/liff/liff.service.ts`: PayPay チェックを `paypayEnabled && paypayWanted` に変更
6. `backend/src/stripe/stripe.service.ts`: `createConnectPaymentLink()` に `paymentMethodTypes?: string[]` 追加
7. `backend/src/comiu-pay/comiu-pay.service.ts`: PayPay capability確認＋`paymentMethodTypes` 渡す処理追加
8. `frontend/src/lib/api.ts`: `TenantFeeDisplayInfo.paypayWanted: boolean` 追加、`api.tenant.updatePaypay()` 追加
9. `frontend/src/app/admin/settings/stripe/page.tsx`: `PayPaySection` にトグルUI追加、`handlePaypayToggle` 追加
10. `frontend/e2e/helpers/mock-api.ts`: `fee-configs` モックに `paypayWanted` 追加、`PATCH /paypay` モック追加

**追加テスト:**
- `backend/test/dto-validation.e2e-spec.ts`: `PATCH /admin/tenant/paypay` テスト4件追加（計76件）
- `frontend/e2e/08-stripe-settings.spec.ts`: トグルテスト5件追加（計16件）

**全テスト結果（2026-12-05）:**
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- ユニットテスト: app-fee.service.spec 25件 ✓
- E2Eテスト（dto-validation含む全5スイート）: **76/76** ✓
- Playwright E2E（08-stripe-settings）: **16/16** ✓

**PayPay有効化条件（コードロジック）:**
`paypayEnabled（superadmin）&& paypayWanted（tenant）&& paypay_payments=active（Stripe）`

**全テスト結果（2026-12-06）:**
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- Backend 本番ビルド: `nest build` exit 0 ✓
- Frontend 本番ビルド: `npm run build` exit 0 ✓
- ユニットテスト: **308/308** ✓
- E2Eテスト（dto含む全5スイート）: **77/77** ✓
- Playwright E2E: **85/85** ✓
- マイグレーション 115→116: 適用成功・paypay_wanted確認 ✓

**PayPay有効化条件（コードロジック）:**
`plan=pro && paypayEnabled（superadmin）&& paypayWanted（tenant）&& paypay_payments=active（Stripe）`

**本番稼働確認（2026-12-06）:**
- Frontend: Online ✓ (comiu.link, deployment `bd481e1e`)
- Backend: Online ✓ (comiu.up.railway.app, deployment `79a3b6ef`)
- `GET /api/admin/tenant/fee-configs` → 401（認証正常）✓
- `PATCH /api/admin/tenant/paypay` → 401（新エンドポイント登録済み）✓
- マイグレーション: prisma migrate deploy exit 0 ✓（startCommand経由）

### Stripe設定画面手数料表記修正（commit 5e648248・本番デプロイ済み）

**背景:**
Application Fee実装後の仕様（標準料率0.9%/0.9%/0.7%）と画面表記（「COMIU手数料0%」）が一致していなかった。

**変更ファイル（5件）:**
1. `backend/src/app-fee/app-fee.service.ts`: `getAdminFeeDisplayInfo(tenantId)` メソッド追加
2. `backend/src/tenant/tenant.module.ts`: `AppFeeModule` import追加
3. `backend/src/tenant/tenant.controller.ts`: `GET /admin/tenant/fee-configs` エンドポイント追加
4. `frontend/src/lib/api.ts`: `TenantFeeDisplayInfo` 型定義・`api.tenant.feeConfigs()` 追加
5. `frontend/src/app/admin/settings/stripe/page.tsx`: 全面改修（FeeSection・PayPaySection追加、旧表記削除）

**追加テスト（2件）:**
- `backend/src/app-fee/app-fee.service.spec.ts`: `getAdminFeeDisplayInfo` 5件追加（計25件）
- `frontend/e2e/08-stripe-settings.spec.ts`: Stripe設定画面E2E 9件（新規）

**全テスト結果（2026-12-05）:**
- Backend TSC: エラー0 ✓
- Frontend TSC: エラー0 ✓
- Backend本番ビルド: `nest build` exit 0 ✓（確認済み）
- Frontend本番ビルド: `npm run build` exit 0 ✓
- ユニットテスト: **308件/23スイート全合格** ✓
- Playwright E2E: **78件全合格** ✓（08-stripe-settings.spec 9件含む）
- 旧表記検索（`手数料はCOMIU側では0%` 等）: frontend全体で0件 ✓

**禁止事項（継続）:**
- Application Fee計算仕様変更
- 既存団体の料率変更、徴収の有効化
- Stripe Billing変更、DBスキーマ変更
- Dockerfile/railway.toml/環境変数変更
- 本番実課金・実返金・AppFee設定変更・PayPay有効化

---

### 未コミットの変更（Task B・承認待ち → 本番デプロイ済み commit 01f53095）

**根本原因:**  
`ValidationPipe({ whitelist: true })` + DTOにclass-validatorデコレータ未設定 → `whitelist:true` が全フィールドを除去 → `dto.label = undefined` → ラベル入力済みでも「ラベルを入力してください」エラー発生。

**変更ファイル（5件）:**
1. `backend/src/comiu-pay/comiu-pay.service.ts`: `CreatePaymentLinkDto`にclass-validatorデコレータ追加、100円単位バリデーション追加
2. `backend/src/subscription/subscription.controller.ts`: `CreatePlanDto`/`UpdatePlanDto`にclass-validatorデコレータ追加、100円単位バリデーション追加
3. `frontend/src/app/admin/subscriptions/page.tsx`: 特典欄削除・説明欄統合・step=100・100円単位フロントバリデーション・LIFF ID未設定警告
4. `frontend/src/app/admin/comiu-pay/page.tsx`: ラベル・金額の個別バリデーション・step=100・100円単位チェック
5. `frontend/src/app/liff/[tenantId]/subscriptions/page.tsx`: 説明文に`whitespace-pre-line`追加（改行反映）

**追加回帰テスト（2件）:**
- `frontend/e2e/04-comiu-pay.spec.ts`: 手動決済リンクバリデーション回帰テスト4件追加
- `frontend/e2e/05-subscriptions.spec.ts`: サブスクプラン作成フォーム回帰テスト6件追加

**全テスト結果（2026-12-05）:**
- Backend TSC: exit 0 ✓
- Backend unit tests: 303/303 ✓
- Frontend TSC: exit 0 ✓
- Frontend 本番ビルド: exit 0 ✓
- Playwright E2E: **69/69 ✓**（新規回帰テスト10件含む）

**デプロイ不要事項:** DBスキーマ変更なし・マイグレーションなし

### デプロイ済みコミット一覧（2026-12-05）

- `1aa9d272` fix: pass no args to initLiff() in LIFF subscriptions page to fix LINE 400 error
- `e2691e0e` feat: update pricing page and plan settings for STANDARD/PRO
- `0bad9afe` feat: application fee, PayPay management, subscription AppFee
- `ab7168e0` docs: update AI_HANDOFF for payment flow feature deployment

### 正常稼働基準コミット

- `1aa9d272`（2026-12-05・LIFF サブスクLINE 400エラー修正）

### 確認済み事項
- 公開料金ページ `/pricing`: FREE/STANDARD/PROの3プラン。おすすめバッジはPRO。Application Fee表と¥4,000差額セクション掲載
- 管理画面 `/admin/settings/plan`: 機能表を実装と一致させた。複数管理者・メンバー人数制限の誤表記削除
- Application Fee: disabled初期値。有効化は別途告知後に superadmin/fees で設定
- PayPay: 全テナントOFF。Stripe側資格確認済み団体のみsuperadminでON可

### 未完了タスク（後日）

- Vercelからの完全移行・依存関係調査（`BLOB_READ_WRITE_TOKEN`等）
- `NEXT_PUBLIC_LIFF_ID` 設定（LINE LIFFログイン用。DBのtenant.liffIdで確認可）
- Stripe本番切り替え（`STRIPE_BILLING_SECRET_KEY`等をRailway環境変数にセット）

### 旧DNS設定記録（移行前・参考）

**移行前（お名前.com DNS）：**
- A レコード: `comiu.link` → `153.52.255.100`
- お名前.com DNS（01-04.dnsv.jp）

**移行後（Cloudflare DNS）：**
- CNAME `@` → `g91ksdkb.up.railway.app`（CNAMEフラットニング）
- TXT `_railway-verify` → Railway認証値

---

### 旧: comiu.link復旧（移行済み・参考）

**旧DNS設定（お名前.com・削除済み）：**
```
nslookup comiu.link
```
`153.52.255.100` が返ったら `https://comiu.link` で動作確認。

**TXTレコード注意：**
Railwayは `_railway-verify.comiu.link` を要求するが、`railway-verify.comiu.link`（アンダースコアなし）で登録済み。
ドメイン検証が通らない場合は、お名前.comでTXTレコードを削除→ `_railway-verify` で再登録が必要。

**Railway環境変数（設定済み）：**
- `NEXT_PUBLIC_API_URL=https://comiu.up.railway.app`
- `NEXT_PUBLIC_SITE_URL=https://comiu.link`
- `NEXT_PUBLIC_SUPPORT_EMAIL=comiunoreply@gmail.com`

**未設定（必要に応じて）：**
- `NEXT_PUBLIC_LIFF_ID`: LINE LIFF ID（DBのtenant.liffIdで確認可）
- `BLOB_READ_WRITE_TOKEN`: Vercel Blob token（画像アップロード用）

---

### ユーザーが実施する必要がある作業（2項目）

**【優先度高】1. GitHub Secrets設定**
GitHubリポジトリ > Settings > Secrets and variables > Actions:
- `PGBACKUP_DATABASE_URL`: 以下のコマンドで取得
  ```
  wsl bash -c "grep PGBACKUP_DATABASE_URL /mnt/c/saas/backend/.env.backup"
  ```
- `GPG_PASSPHRASE`: 以下のコマンドで取得
  ```
  wsl bash -c "grep GPG_PASSPHRASE /mnt/c/saas/backend/.env.backup"
  ```
- R2 Secrets（任意。未設定時はGitHub Artifactsに自動フォールバック）

**【優先度高】2. GPGパスフレーズのオフライン保管**
- 上記で確認したGPG_PASSPHRASEをBitwarden等に登録（名前:「COMIU GPG Backup Passphrase」）
- 紙にも書いて保管（PCが壊れても復元できるように）
- ⚠️ GitHub Secretsはバックアップ保管先として数えません

**GitHub Actions手動テスト（Secrets設定後）**
Actions > DB Backup (Daily) > Run workflow

### 課金フロー

1. /superadmin でFONEテナント「課金管理」→「プロ 支払いURL発行」
2. URLをFONEに送信 → カード入力
3. Stripe本番切り替え（`STRIPE_BILLING_SECRET_KEY`等をRailway環境変数にセット）

## Pending: リマインドが届かない問題

FONEのLINE設定完了後にリマインドが届かない可能性。
- 診断：ブラウザコンソールで `fetch('/api/admin/events').then(r=>r.json()).then(d=>console.log(d.events?.map(e=>({title:e.title,remindAt:e.remindAt,remindedAt:e.remindedAt}))))` を実行
- `remindedAt`がセット済みならDBで`null`にリセットが必要

## Completed changes (2026-11-24 session 10/11, Claude Code)

### LINE予約認証400エラー修正（fdb8abe）＋comiu.link Vercel正常化（b978190）

**根本原因A（PKCE 400エラー）:**  
`initLiff()` の catch ブロックが `clearLiffSdkState()` を無条件呼び出し → PKCE code_verifier（`LIFF[_:]` パターンのキー）を消去 → LINEがOAuthコールバック後のcode交換でverifier照合失敗 → HTTP 400。

**修正A:** `frontend/src/lib/liff.ts` lines 181-186  
URLに `code` パラメータがある場合（OAuthコールバック処理中）は `clearLiffSdkState()` をスキップ。  
Vercel production JSバンドル（`0uf_c16o5xe93.js`）で fix 確認済み: `has("code")||r7()`。

**根本原因B（fix が本番に届かなかった問題）:**  
`frontend/vercel.json` に `experimentalServices` があり、VercelのProduction deploy が `Services` env var（Railway URL）経由でRailwayにプロキシされていた。  
結果: `comiu.link` → `Server: railway-hikari`（Railway旧フロントエンド配信）。

**修正B:**
1. `frontend/vercel.json` の `experimentalServices` を削除（commit `b978190`）
2. `vercel env rm Services production` で環境変数削除
3. `vercel redeploy` → 新デプロイ `comiu-aodc0fi7k`
4. `vercel alias set comiu-aodc0fi7k-... comiu.link` → Success

**最終確認（2026-11-24）:**
- DNS: `216.150.16.193`（Vercel edge IP）✓
- `Server: Vercel` ✓
- バックエンドAPI `/api/backend/public/events` 200 OK ✓
- SSRページ `/sports/basketball` 200 OK ✓
- Vercel Blob画像URL レスポンスに含む ✓
- PKCE fix Vercel JSバンドルで確認 ✓

**ユーザー実施予定:** 実機でLINE予約認証をテストして400エラー解消を確認。

---

## Completed changes (2026-11-19 session 9, Claude Code)

### Android LIFF認証調査（3点追加検証）

**調査指示:** 原因確定までコード変更・コミット・本番デプロイ禁止。

#### 「INTO1」の正体（確定）
コードに `"INTO1"` という文字列は存在しない。`reserve/page.tsx:216` の `setAuthError(\`Step1: ${getInitError() ?? '不明'}\`)` が表示する **「Step1:」** が誤読されている。

#### ① clearLiffSdkState() の影響

削除されるキー: `/^LIFF[_:]/` パターン（`LIFF_STORE:{liffId}:xxx` 等）をlocalStorage・sessionStorage両方から削除（liff.ts:67）。PKCE verifier も含まれる可能性あり。

**呼び出しタイミングが問題:**
1. `initLiff()` 失敗後（liff.ts:180）→ SDKストレージ全消去
2. `redirectToLiffApp()` → liff.line.me → LINEがOAuth `code`+`state`付きでコールバック
3. コールバックで再び `liff.init()` → **PKCE verifierが消えているため検証失敗 → 再びStep1エラー**

**コード確認済み証拠:** clearLiffSdkState() はinit失敗後とリダイレクト前の両方で呼ばれる。  
**未確認:** LIFF SDK 2.28.0がPKCE verifierを `LIFF_STORE:` キーで保存するか（dist/が存在しない）。

#### ② LIFFリダイレクト処理（iPhone vs Android）

**iPhone成功・Android失敗を説明できる根拠:**
- iPhone LINEアプリ内→ `liff.isInClient()` = true → Step2別フロー → init()失敗でもOAuthリダイレクトしない
- Android外部アプリ（WebView）→ `liff.isInClient()` = false → init()失敗 → clearLiffSdkState() → PKCEなしでOAuth往復 → 失敗ループ
- `isInLineInAppBrowser()` は `/\bLine\//i` のみ検出（config.ts:65）→ Android WebView（サークルブック等）は検出されない

**「Chrome/LINE/サードパーティすべて失敗」の意味:**
- ブラウザ固有の問題ではなく、`liff.init()` 自体が失敗し続けている
- 765471c修正（sessionStorage→localStorage）でループは止まったが、init()失敗の根本原因は未解決の可能性

#### ③ LIFF設定の整合性

コードで確認済み: LIFF IDはDBのtenant.liffIdから取得・SITE_URL=`https://comiu.link`・エンドポイント構築は `liff.line.me/{liffId}/{suffix}`  
**未確認:** LINE Developersコンソールの実際のエンドポイントURL設定

#### 原因確定に必要な次の確認（コード変更なし）

1. **Android実機** → ブラウザ開発者ツールで `window.__LIFF_INIT_ERROR` の値確認
2. **LINE Developersコンソール** → テナントのLIFFアプリのエンドポイントURL確認
3. **LIFF SDK npm展開** → `LIFF_STORE:{liffId}:codeVerifier` 等のキーが存在するか確認

**コード変更禁止継続（指示遵守）**

---

## Completed changes (2026-11-18 session 8, Claude Code)

### COMIU 未特定人数 再計算・全件分類検証

**訂正推移:**
- 旧: 34未特定（47 - 13 dead tuple = 34）
- session 8第1報: **21未特定**（誤り：事後新規3人を含む総数を使用）
- **正確な数字: 24未特定**（47 - 23 = 24）

**根拠:**
読み取り専用DBクエリで `xmin`（PostgreSQL行挿入トランザクションID）と `staff_note` を確認：

| イベント | Dead tuple復元 | バッチ移行（xmin=21443） | その他 | 合計（DB在籍） | 未特定 |
|---------|---:|---:|---:|---:|---:|
| 12/01（28人） | 11 | 4 | 1（北 cancelled） | **16** | **12** |
| 12/23（19人） | 2 | 4（うち1 cancelled） | 1（石井） | **7** | **12** |
| **合計** | **13** | **8** | **2** | **23** | **24** |

**重要発見 — xmin=21443:**  
8件（12/01: 北村瞬典・椿公介・吉田巧歩・菅原大知、12/23: 佐々木拓海・梶浦主之和・佐藤光翼・高橋琉貴斗）が同一 xmin=21443 を共有。12/01・12/23の**異なる2イベントにまたがる**ため、これらはユーザーが個別予約したものではなく**バッチスクリプトによる一括挿入**。reserved_atが事故前の値なのは、移行時に元の予約時刻が設定されたためと考えられる。

**旧audit CSVの誤り:**  
bell_audit_12_01.csv・12_23.csvで「事故後予約（JST 12:42）」等と記録されていたが、12:42 JSTは事故時刻（17:46 JST）より前であり誤分類。

**作成ファイル:**
- `audit/reservation_classification_verified.md` — 全件分類（xmin・staff_note根拠）・計算訂正・旧CSV誤り記録
- `audit/reservation_matching_procedure.md` — LINE照合・復元手順書

**承認待ち（BELL運営の承認が必要）:**
1. 参加者への告知送信（LINE一斉送信）
2. xmin=21443バッチ移行の経緯確認（誰がいつ何のスクリプトで実行したか）
3. 本番DBへの予約復元（照合後）

---

## Completed changes (2026-11-18 session 7, Claude Code)

### COMIU 最終技術調査 完了

**作成ファイル:** `audit/final_recovery_report.md` — A〜E全項目・最終集計表・調査済み証拠ソース一覧を含む確定版

**GitHub Actions db-backup.yml の重要事実（新確認）:**  
全8回の実行が `push` イベント（事故後push）。ワークフロー自体が事故後に追加されたため、事故前にバックアップが実行されたことは一度もない。GitHub Artifactsにも事前バックアップなし。

**B（13件原因）新重要発見（a09536a4フォーク確認）:**
- `last_autovacuum: 2026-10-29` — 事故当日にautovacuumは一度も動いていなかった（確定）。autovacuum主因説は証拠なし
- `last_autoanalyze: 2026-11-17T08:47:29Z` — 削除完了と同時刻にautoanalyzeが起動（大量削除がトリガー）。ただしanalyzeは統計収集のみでデータは消さない
- 15件→9件差異・47件→13件差異の真因は依然未解明

**C（データ探索）a338be67フォーク完了:**
- JSONL L1〜L13000・c--newprogramプロジェクト全JSONL・Downloads・C:\newprogram\comiu\ → 予約データ新発見なし
- `bell_restore_candidates.json` の `dead_tuple_comparison`: 1回目スキャン(recover_v3)=15件 → 2回目スキャン=9件。差異-6件の原因は未解明（autoanalyzeはdead tupleを削除しない）
- ローカルPostgreSQL 17（postgresql-x64-17）: Running状態だが認証パスワード不明で接続不可

**調査結論（確定）:**  
技術的回収経路は全て枯渇。残21人の特定は参加者のLINE予約確認通知からの手動申告照合のみ。

---

## Completed changes (2026-11-18 session 6, Claude Code)

### COMIU未復元34人 最終技術調査

**更新ファイル:** `audit/missing_reservations_recovery.md`

**最終確認事項（A〜E）:**

**A. Railway PITR 事故前の復元ポイント: 存在しない（確定）**
- RECOVERY_GUIDE.md の「強く推奨します」は事故後に追加された推奨文言（未設定時の文言）
- GitHub Actions db-backup.yml: 全8回の実行が `push` イベント（事故後push）。ワークフロー自体が事故後に追加されたため JST 02:00 の定時バックアップは一度も実行されていない。GitHub Artifactsにも事前バックアップなし。
- backup/ ディレクトリ最古ファイル: JST 2026-11-17 21:05（事故後）

**B. 13/47の原因: 新たな証拠なし（依然未解明）**
- recover_v2 と recover_v3 の差異を発見: v2 に `t_xmax >= 21000` フィルターあり（v3 はなし）
- bell_recovery_evidence.json は「recover_v3で前セッション取得」と明記 → v2フィルターは今回の13件に影響なし
- 事故から約40分後（JST 18:20）のスキャン時点で既に14件（tenant-001）しか存在しなかった。残34件消失の原因は未解明。

**C. 新たに特定された未特定34人: 0人**
- 全調査ソース（JSONL全範囲・旧セッション・forensicファイル群）で予約データ新発見なし

**D. 新たに発見された復元可能な場所: なし**
- 全ルートが枯渇または確認不可（Railway PITR未設定、GitHub Artifacts未存在、backup/事故後のみ）

**E. 技術ルート枯渇後に残る未確認事項（ユーザー対応が必要）:**
1. Railwayダッシュボード → Backupsタブ → PITR有効化状態の直接確認
2. Railwayダッシュボード → 旧Volume・旧Database の残存確認
3. BELL運営から参加者への告知（「12/01・12/23に事故前予約していた方は申し出てください」）→ LINE通知経由で申告可能

**最終サマリー:**
| 対象 | 事故前 | 既に再構築 | 新たに特定 | 未特定 |
|------|-------|----------|-----------|-------|
| 12/01 | 28人 | 11人 | 0人 | **17人** |
| 12/23 | 19人 | 2人 | 0人 | **17人** |
| 合計 | 47人 | 13人 | 0人 | **34人** |

---

## Completed changes (2026-11-18 session 5, Claude Code)

### COMIU事故原因の完全解明と未復元34人の調査

**作成済みファイル:**
- `C:\saas\audit\incident_cause.md` - 事故原因の完全報告（削除コード全文・操作タイムライン・予約消失の仕組み）
- `C:\saas\audit\missing_reservations_recovery.md` - 未特定34人の調査報告

**incident_cause.md の主要確認事項（全て確認済み）:**
- L14991: 10件の個別IDリスト削除スクリプト（全ID確認済み）
- L15010/L15018/L15040: `filter(heldAt.startsWith('2026-12'))` による全削除スクリプト（全文確認済み）
- `events.service.ts:570`: `reservation.deleteMany({ where: { eventId: id } })` → Event削除前に全予約を削除
- Prisma schema: `Reservation → Event` の onDelete は NoAction（Cascade なし）→ Service層で先行削除
- 削除された元イベント: e43c2f1b（12/01）, 20eae236（12/23）, 1b017dcd（12/30）

**missing_reservations_recovery.md の主要確認事項:**
- dead tupleで確認: 13人（12/01: 11人 + 12/23: 2人）
- 未特定: 34人（47人 - 13人）
- dead tupleが見つからなかった原因: PostgreSQLのpage pruneの可能性
- 追加復元経路: LINE Messaging API送信履歴、Railwayアクセスログ（Claude Codeでは調査不可）
- バックアップは事故後取得のため、削除済み予約データは含まれていない

---

## Completed changes (2026-11-18 session 4, Claude Code)

### COMIU独立監査 追加確認・ファイル整備

**監査ファイル完全整備（C:\saas\audit\）**
- audit_inventory.md, audit_timeline.md, audit_findings.md, audit_evidence.md, audit_unresolved.md, audit_final_report.md 全6ファイル確認・更新済み

**f→one 12月イベント確認（確定）**
- tenant-1779403327733（FONE正テナント）に12月イベント10件存在（12/03〜12/29）
- BELLのdead events内のf→one系は「誤テナント作成後削除」の痕跡と確定。現在のFONEイベントに問題なし

**過去報告の訂正（確定）**
- 「技術的に不可能（確定）」→ 「調査範囲（バックアップ・PITR・dead tuple・セッションログ）においては追加復元経路は確認できない」が正確な表現
- U2（f→one系dead events原因）をLowに格下げ・解決済みとしてマーク

---

## Completed changes (2026-11-18 session 4, Claude Code)

### COMIU特別監査 完了

**監査ファイル群（C:\saas\audit\ ）:**
- audit_inventory.md, audit_timeline.md, audit_findings.md, audit_evidence.md, audit_unresolved.md, audit_final_report.md 全6ファイル作成済み
- F02（e43c2f1b 17件内訳）：4件null-staff_note = bell_audit_report.jsonのC分類（事故後新規）と完全一致確認済み→ **解決済み**
- F03（09:21=独立スキャンでなかった）: find_bell_dec_members.cjsのコード確認により確定
- f→one系dead events（BELL tenant-001に6件）: FONEイベント誤テナント作成後削除の痕跡（現FONEテナントに正常な10件存在）
- e43c2f1b reserved_at: 再構築11件全件 2026-11-17T06:21:26.206Z（同一）、4件は事故後新規

**未解決（調査継続中）:**
- U2: f→one系dead eventsの作成経緯（意図的テストか誤操作か：ユーザー確認待ち）
- U4: 再構築11件のreserved_at同一タイムスタンプの実務影響（ユーザーへの正式通知が必要）
- U5: 「28人/19人/47人」は証明されていない（ユーザー申告のみ）

---

## Completed changes (2026-11-18 session 3, Claude Code)

### バックアップ強化・BELL事故調査最終監査

**新規バックアップ取得（2026-11-18 09:40 JST）**

| 項目 | 値 |
|------|-----|
| ファイル | `backup/backup_full_2026-11-18T00-40-08.sql` |
| サイズ | 3.72 MB |
| SHA256 | `2858cad8ba3f00eb9c2975eda455056a8d2a46a6430651e7806202a844032e7f` |
| 総行数 | 11,963行 |
| reservations | 1,188件 |
| BELL 12/01予約 | 17件（現在DBの実際の件数） |
| BELL 12/23予約 | 7件（現在DBの実際の件数） |

**復元テスト（部分的）**
- ローカルPostgresのパスワード不明のためpsql復元は未実施
- SQLファイル整合性確認済み: BEGIN/COMMIT=1/1、INSERT文数=11,963、主要テーブル全件確認済み
- `run_restore_test.ps1`でローカルPostgresパスワード入力すれば完全テスト可能

**復旧手順書作成**
- `docs/RECOVERY_PROCEDURE.md`: バックアップ取得・通常復元・事故後新規予約を消さない部分復元手順を記載

**BELL事故最終監査（JSONLログ実証）**
- recover_v3.cjsの09:12 UTC生出力をJSONLログ（Line 15642）で確認
- 15件全件のevent_id・member_idが確定（12/01×11, 12/23×2, b6154fac×1, 他テナント×1）
- 「14件→9件」はrestore_reservations.cjsのスクリプト実装差が原因（autovacuumではない）
- 「10件→11件」は生ログで直接確認できない（コンテキスト圧縮前のやり取りに含まれる）
- 13件に含まれなかったレコード: b6154fac（11/17当日イベント/ゆき）が1件除外済み

---

## Completed changes (2026-11-18 session 2, Claude Code)

### バックアップ基盤完成 (commits 246de96, f879b08, ce2xxxx)

**復元テスト結果（✅ 合格）**

| 項目 | 結果 |
|------|------|
| GPG復号 | ✅ 成功 (AES256) |
| SHA256整合性 | ✅ OK (285d36f5...) |
| テーブル数 | ✅ 26 |
| インデックス数 | ✅ 65 |
| FK制約数 | ✅ 22 |
| 文字コード | ✅ UTF8 |
| 孤立した予約 | ✅ 0件 |
| Prismaマイグレーション | ✅ 105件 |
| tenants / events / reservations / members | ✅ 7 / 121 / 1185 / 784 |

**復元テスト方法:** PostgreSQL 17（Windows）で`initdb --auth=trust`による隔離テストクラスターを作成し、ポート5433で実施。既存DBは一切変更なし。

**スクリプト:**
- `backend/decrypt_helper.sh`: GPG復号ヘルパー（パスフレーズをコマンドラインに渡さない）
- `backend/verify_decrypt.sh`: 復号・SHA256・SQL構造検証（DB不要ステップ）
- `backend/decrypt_test_windows.ps1`: Windows PostgreSQL対応復元テストスクリプト

**その他完了:**
- `.claude/settings.local.json`: PowerShell toolをPreToolUseフックに追加
- `backend/pre_psql_backup.sh`: `railway run` + SQL操作の検出、`prisma migrate reset`検出を追加
- `.github/workflows/db-backup.yml`: R2未設定時にGitHub Artifactsへ自動フォールバック
- `backend/.env.backup`: 本番DB接続URL + GPG_PASSPHRASE設定済み（Gitコミット対象外）
- Windows Task Schedulerタスク（COMIU-PgBackup-Daily）: 2:00 AM JSTに正常動作確認済み

**未完了（ユーザーアクションが必要）:**
- GitHub Secrets設定（下記参照）
- GPGパスフレーズのパスワードマネージャー登録

---

## Completed changes (2026-11-18 session 1, Claude Code)

### バックアップ基盤改善 (commit eca35ac)

- `backend/pg_backup.sh`: check_bell.cjs依存を排除。`PGBACKUP_DATABASE_URL`環境変数または`.env.backup`から接続情報を取得。GPG対称暗号化（AES256）を追加（`GPG_PASSPHRASE`が設定されている場合）。
- `backend/pre_psql_backup.sh`: prisma migrate deploy/dev・prisma db pushも自動バックアップのトリガーに追加。
- `backend/.env.backup.template`: 接続情報テンプレート（Git管理、シークレットなし）。
- `.gitignore`: `.env.backup.template`を除外対象外に追加（`.env.backup`は引き続き除外）。
- `.github/workflows/db-backup.yml`: GitHub Actions日次バックアップ（Cloudflare R2への暗号化保存）。毎日02:00 JST実行・30日世代管理・月次12ヶ月保持。
- `backend/RECOVERY_GUIDE.md`: バックアップ体制・復旧手順を最新アーキテクチャに更新。

**次のアクション（バックアップ関連）:**
1. GitHub Secretsを設定（`PGBACKUP_DATABASE_URL`, `GPG_PASSPHRASE`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT`）
2. Cloudflare R2バケットを作成（無料枠: 10GB/月、エグレス無料）
3. `.env.backup`を作成（`cp .env.backup.template .env.backup`して実際の値を設定）
4. Railway PostgreSQLダッシュボードでPITRを有効化（Backups タブ > Enable PITR）
5. 復元テスト（WSLローカルPostgreSQLで）: `wsl bash /mnt/c/saas/backend/pg_backup.sh`実行後 `RECOVERY_GUIDE.md`の定期復元テスト手順を参照

**ローカル復元テストについて:** WSL上のPostgreSQL 18サーバーインストールが完了していない（インストール試行中）。完了後は`RECOVERY_GUIDE.md`の定期復元テスト手順で実施可能。

---

## Completed changes (2026-11-17 session 2, Claude Code)

### 課金管理機能追加 (commit 3c0315a)
- `backend/src/stripe/stripe-webhook.controller.ts`: `invoice.payment_failed` Webhook追加 → プランをfreeに自動ダウングレード
- `backend/src/superadmin/superadmin.controller.ts`: `POST /superadmin/tenants/:id/billing-checkout` エンドポイント追加
- `backend/src/superadmin/superadmin.service.ts`: `createBillingCheckoutForTenant()` メソッド追加（COMIUのStripe Billingで任意テナント向けCheckout URLを発行）
- `frontend/src/lib/api.ts`: `api.superadmin.billingCheckout(id, plan)` 追加・`TenantWithStats`に`stripeSubscriptionId`追加
- `frontend/src/app/superadmin/page.tsx`: `BillingMenu`コンポーネント追加（支払いURL発行・フリー強制変更）

### その他完了（session 1）
- FONEをフルカスタマイザー（showLegacyCustomizer）に追加 (commit b33deb4)
- EventFormのremindEnabledデフォルトをtrueに変更 (commit ae2918c)
- LINE設定ガイドのWebhook URL説明修正 (commit 62a1359)

## Completed changes (2026-11-17, Claude Code)

### Android login loop fix (commit 765471c)
Root cause: Androidユーザーが予約ページで"ずっとログインできない"状態。3つの原因を修正:
1. `STEP1_REDIRECT_KEY` を `sessionStorage` → `localStorage + 2分TTL` に変更。Android Chrome Custom TabsはバックグラウンドでsessionStorageを消すため、`liff.line.me`へのリダイレクト制限が消えて無限ループになっていた。
2. `liff.init()`タイムアウト 10s → 20s に延長。Android低端末+遅い回線でOAuthコード交換が10秒超えることがあった。
3. `handleLoginRetry()`（エラー画面の再試行ボタン）が`liff-login-tried`フラグを消さずに再リダイレクトしていたため、戻ってくると即エラー表示になっていた。

### Sitemap / SEO fixes
- `NEXT_PUBLIC_SITE_LAST_MODIFIED=2026-11-16` をRailwayにセット済み（ユーザーが設定）
- `/e/bell` → `/e/11221185` 301リダイレクト (commit 1739817)
- `/clubs/bell/bell` → `/clubs/11221185/bell` 301リダイレクト (commit 587d99f)
- 内部向けblog post 3件を`status='draft'`に変更（DBで直接更新済み）

### メディア対応
- LaBOLA ユーザー名 → 放課後ばすけ に変更（画像は要確認）
- Meetup: 無料プランでは価値なしとユーザー判断 → **対応終了・タスク外**

## Completed changes (2026-11-14, Claude Code)

- X profile (@comiu2027) アイコン・bio更新: `_x_profile_setup.cjs` にモバイルUAエミュレーション追加 (mobile UA workaround)。bio「放課後ばすけ」正常反映。アイコン (icon.png) アップロード完了。
- `community_media_rotation_prompt.txt` Xセクション更新: 各サークルのツイートに初心者向け訴求フレーズ（バスケ未経験OK／ラケット無料貸出等）を必須化。情報系ツイート (ranking_incircle / ranking_badminton) にも初心者切り口を追加。

## Completed changes (2026-11-12, Claude Code)

- Added individual reservation status update endpoint and bulk cancel-all
  endpoint to `backend/src/public/public.controller.ts`.
- Added approval/cancel buttons per row and "全員キャンセル" with double-confirm
  guard to `frontend/src/app/staff/[token]/events/[eventId]/page.tsx`.
- Added `updateStaffViewReservationStatus` and `cancelAllStaffViewReservations`
  to `frontend/src/lib/api.ts`.
- All 81 backend tests pass; frontend build succeeded.

## Next action

- Monitor Vercel deployment of `ba46791`.
- Enable jimoty entries in `C:\newprogram\community_media_rotation.json`
  (bell/gakuori/yurubado — set `"enabled": true`). Conditions met as of
  2026-11-04 (credentials saved, posts created). Blocked by auto mode classifier;
  requires user approval or manual edit.

## Prior deployed state

- GAKUORI's retained detailed CMS is deployed in `f727ea2`.
- BELL approval mode is deployed in `c68d553`; handoff deployment update is
  `f609131`.
- BELL gender-ratio auto mode is deployed in `5998508`.

## Session log

- 2026-10-20 (Codex): Integrated the event-date display branch onto current
  `main`, preserving newer public event-page behavior; lint and build passed.
- 2026-10-14 (Codex): Enabled the retained detailed CMS only for GAKUORI while
  preserving the simplified CMS for all other tenants. Deployed as `f727ea2`.
- 2026-10-12 (Codex): Implemented but did not commit staff-view approval,
  cancellation, and bulk-cancellation controls.

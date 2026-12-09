# インシデント記録：団体特商法ページへの個人情報ハードコード

**発生日**: 2026-12-07  
**検知日**: 2026-12-09  
**重大度**: 高（個人情報の意図しない公開）  
**ステータス**: 解消済み（2026-12-08 ecb3c35c）  

---

## 概要

COMIU運営元の特定個人情報が、事業者情報未登録の全団体の特商法ページに表示されていた。

---

## 原因

### 問題A（主要因）：団体特商法ページへのハードコード

**コミット**: `205e9129`（2026-12-07 13:55）  
**ファイル**: `frontend/src/app/clubs/[tenantCode]/tokushouhou/page.tsx`

`const ROWS = [...]` に COMIU 運営元の個人情報（氏名・電話番号・メールアドレス）が静的にハードコードされた状態で実装された。表示条件は「tenantCode が有効な団体」のみで、事業者情報の登録状況を参照していなかった。

**影響範囲**: 全団体の `/clubs/[tenantCode]/tokushouhou` ページ（BELL含む全未登録団体）  
**影響期間**: 2026-12-07 13:55 ～ 2026-12-08 00:15（約10.5時間）

### 問題B（副次問題）：COMIU本体特商法ページのハードコード

**コミット**: `281d86d5`（2026-12-07）  
**ファイル**: `frontend/src/app/tokushouhou/page.tsx`  
こちらは `/tokushouhou`（COMIU運営元ページ）として意図的に記載されたものだが、動的取得への切替が遅れていた。  
**修正コミット**: `463c2561`（2026-12-09）

---

## 修正内容

| コミット | 内容 |
|---------|------|
| `ecb3c35c`（2026-12-08） | 団体特商法ページを動的取得に変更。BusinessInfo未登録時は `notFound()`（404）を返すよう修正 |
| `463c2561`（2026-12-09） | COMIU本体特商法ページを SSR 動的取得に変更（revalidate: 3600）。ハードコード撤廃 |
| `3988011e`（2026-12-09） | BusinessInfo未登録時の公開設定保存のメールチェックを修正 |

---

## 現在の状態（2026-12-09 本番確認済み）

- 本番ソースコード（`frontend/src`・`backend/src`）に個人情報の実値なし
- 本番 HTML（`comiu.link/tokushouhou`）に個人情報なし（curl確認済み）
- 団体特商法ページ（未登録団体）は404を返す

---

## 残存リスク

### R1: Git履歴（書き換え未承認）
コミット `205e9129`・`281d86d5` の diff に個人情報が含まれる。  
リポジトリへのアクセス権を持つ者は `git log -p` で閲覧可能。  
**GitHub Private 設定**: gh CLIが環境にないため自動確認不可。ユーザーが手動確認要。  
**対応方針**: 承認後に `git filter-repo` で履歴削除を実施予定。

### R2: ISRキャッシュ（revalidate: 3600）

| ページ | revalidate | オンデマンド再検証 | リスク |
|-------|-----------|-----------------|------|
| 団体特商法 `/clubs/[tenantCode]/tokushouhou` | 3600秒 | あり（CMS保存時に `/api/revalidate-tokushouhou` を呼出） | **低**：公開設定変更時は即時再検証される |
| COMIU特商法 `/tokushouhou` | 3600秒 | なし | **中**：スーパー管理者が事業者情報を更新後、最大1時間は旧内容を表示 |

---

## 改善事項（承認待ち）

| 項目 | 優先度 | 内容 |
|-----|--------|------|
| ① Git履歴削除 | 中 | `git filter-repo` で該当コミットの diff から個人情報を削除 |
| ② COMIU特商法のオンデマンド再検証 | 低 | スーパー管理者が operator-info を PUT したとき `/tokushouhou` のキャッシュを即時パージ |
| ③ Tenantへの既存visibility同期確認 | 低 | 下記「移行整合性確認」を参照 |

---

## 再発防止策（実装方針）

1. **個人情報をフロントエンドソースにハードコードしない**  
   → レビューチェックリストに追加。サーバー取得 or CMS管理に統一。

2. **団体情報と COMIU 運営元情報の完全分離**  
   → エンドポイント分離済み：`/public/business-info/:tenantCode` と `/public/operator-info`  
   → フロントエンドで両者を混在させない・フォールバックしない設計を維持。

3. **未登録団体に COMIU 運営元情報を自動補完しない**  
   → `findPublic()` は BusinessInfo 未登録時に `NotFoundException` を返す（フォールバックなし）。

4. **非公開情報が公開 API・HTML・RSC ペイロードに含まれないことのテスト**  
   → `DISCLOSURE_TEXT` 変換が findPublic・getPublicOperatorInfo で機能することを確認。

5. **別テナントの事業者情報が返却されないことのテスト**  
   → `findPublic(tenantCode)` は WHERE 句で tenantCode を絞り込む。クロステナント漏洩の経路なし（現時点）。

---

## 移行整合性確認（visibility フラグ）

**背景**: マイグレーション `20261209210000`（BusinessInfo visibility列追加）と `20261209220000`（Tenant visibility列追加）の間に約35分の空白があった。

| 状態 | 内容 |
|-----|------|
| `20261209210000` 適用（9:02 AM） | BusinessInfo に visibility 3列を DEFAULT true で追加 |
| `20261209220000` 適用（9:37 AM） | Tenant に visibility 3列を DEFAULT true で追加 |
| 空白期間（約35分） | ユーザーが CMS で visibility を false に設定できた期間 |

**影響**: 空白期間中に visibility を false に設定したテナントは、`20261209220000` 適用後に Tenant.visibility = true（DEFAULT）になり、BusinessInfo の false 設定が無効化される可能性がある。

**現時点のリスク評価**: 機能デプロイ直後（告知なし）かつ35分の短い空白期間のため、実際に設定変更したテナントはほぼゼロと推定される。  
**推奨対応**: 本番 DB で `SELECT * FROM tenants WHERE representative_name_public = false OR address_public = false OR phone_public = false` を実行し、visibility が false になった Tenant が存在するかを確認してから判断（承認制）。

---

*記録作成: 2026-12-09*

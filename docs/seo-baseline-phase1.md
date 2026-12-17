# SEO Baseline — Phase 1 適用前（2026-12-18 取得）

本番稼働SHA（取得時点）: 3afd877a

## BELL clubs (/clubs/11221185/bell)
- HTTP: 200
- title: インカレサークルBELL公式サイト｜東京の学生交流・スポーツサークル | COMIU
- description: 東京を中心に活動するインカレサークルBELLの公式サイト。大学生・短大生・専門学生を対象に、学生交流会やスポーツイベントを開催。活動内容・口コミ・参加方法をご紹介します。

## BELL events (/e/11221185)
- HTTP: 200
- title: イベント予約・開催スケジュール｜インカレサークルBELL | COMIU
- description: インカレサークルBELLのイベント予約ページ。学生交流会、バスケ、バドミントンなどの開催日程・参加料金・空き状況を確認し、イベントへの参加予約ができます。

## F-ONE events (/e/45801967)
- HTTP: 200
- title: 【公式】イベントコミュニティf→oneのイベント・予約一覧 | COMIU
- description: 新宿を中心に、池袋・渋谷などで月約8回イベントを開催している、学生・20代のイベントコミュニティです🎉...（DB自動生成）

## ゆるばど (/e/36842231)
- HTTP: 200
- title: ゆるばど🏸のイベント・予約一覧 | COMIU
- description: ゆるばどは、初心者から経験者まで気軽に参加できる...（DB自動生成）

## 放課後ばすけ (/e/18285255)
- HTTP: 200
- title: 放課後ばすけのイベント・予約一覧 | COMIU
- description: 放課後ばすけは、東京都内を中心に活動する10代〜20代限定のバスケットボールサークルです...（DB自動生成）

## SHUTTLES! (/e/10569920)
- HTTP: 200
- title: SHUTTLES！のイベント・予約一覧 | COMIU
- description: 初心者から上級者まで幅広く募集中のバドミントンサークルです🏸...（DB自動生成）

## COMIU (/e/53978920)
- HTTP: 200
- title: COMIU～もっとCOMIUを知りたい人の為に。のイベント・予約一覧 | COMIU
- description: COMIUは、サークル・イベント・社会人コミュニティの集客から運営までを支援する総合プラットフォームです...（DB自動生成）

## Phase 1適用後の期待値

### BELL clubs
- Phase 1後: PublicPage.seoTitle（DB）→ ハードコードフォールバック の順で参照
- BELLのPublicPage.seoTitleがDBに設定済みであれば変化なし
- 未設定の場合: migrate-seo-data.cjs実行後にDB投入されるため変化なし

### BELL events
- Phase 1後: Tenant.eventsSeoTitle（DB）→ 自動生成 の順で参照
- migrate-seo-data.cjs実行後: DB値を使用→ 本baseline値と一致

### 他テナント
- Phase 1コードの変更により影響なし（eventsSeoTitle/DescriptionはNULLのため自動生成が継続）

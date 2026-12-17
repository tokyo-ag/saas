# Phase 1 本番適用手順

## 前提条件
- feature/cms-seo-phase1 ブランチの最終監査が完了済み
- docs/seo-baseline-phase1.md にベースライン記録済み
- 本番DB接続: railway run --service saas -- node ...

## 本番適用順序

### Step 1: バックアップ確認
docs/seo-baseline-phase1.md が存在し、全テナントのtitle/descriptionが記録されていること。

### Step 2: mainへマージ
```bash
cd C:\saas
git checkout main
git merge feature/cms-seo-phase1 --no-ff -m "Merge feature/cms-seo-phase1: Phase 1 SEO設定管理基盤正常化"
```

### Step 3: push → Railwayデプロイ
```bash
git push origin main
```
Railwayが自動デプロイを開始する。

### Step 4: Migration自動適用（railway.jsonで自動）
startCommand: `npx prisma migrate deploy && node dist/main`
Migration が自動適用される:
- ALTER TABLE tenants ADD COLUMN events_seo_title VARCHAR(160)
- ALTER TABLE tenants ALTER COLUMN events_seo_description TYPE VARCHAR(320)

Railwayデプロイのログで "Migration deployed" を確認する。

### Step 5: データ移行スクリプト実行（BELL SEO値の投入）
```bash
cd C:\saas\backend
# まずdry-runで確認
DRY_RUN=1 railway run -- node ../docs/migrate-seo-data.cjs
# 問題なければ実行
railway run -- node ../docs/migrate-seo-data.cjs
```

### Step 6: 本番URLで確認
```powershell
$urls = @(
    "https://comiu.link/clubs/11221185/bell",
    "https://comiu.link/e/11221185",
    "https://comiu.link/e/45801967"
)
foreach ($url in $urls) {
    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20
    $title = [regex]::Match($r.Content, '<title[^>]*>(.*?)</title>', 'IgnoreCase,Singleline').Groups[1].Value
    Write-Host "[$url] $title"
}
```
baseline値と一致することを確認する。

### Step 7: 全テナントHTTPステータス確認
全テナントが200を返すことを確認する。

## ロールバック手順

### コードのロールバック（Railwayで旧デプロイを再起動）
Railwayダッシュボード → Deployments → 旧デプロイ（3afd877a相当）→ Redeploy

または:
```bash
git revert <phase1-merge-sha> --no-edit
git push origin main
```

### DBのロールバック（カラム値のリセット）
Migration で追加した events_seo_title カラムはNULL許容のため、コードをロールバックしても
既存データへの影響はない（NULLのまま）。

データ移行スクリプトで投入した値をリセットする場合:
```bash
cd C:\saas\backend
railway run -- node -e "
const {PrismaClient}=require('@prisma/client');
const p=new PrismaClient();
p.tenant.updateMany({where:{code:'11221185'},data:{eventsSeoTitle:null,eventsSeoDescription:null}})
  .then(r=>{console.log('reset done',r);p.\$disconnect();})
  .catch(e=>{console.error(e);p.\$disconnect();});
"
```

PublicPage.seoTitle のリセット（投入した場合のみ）:
```bash
railway run -- node -e "
const {PrismaClient}=require('@prisma/client');
const p=new PrismaClient();
p.publicPage.updateMany({where:{tenantCode:'11221185',slug:'bell'},data:{seoTitle:null,seoDescription:null}})
  .then(r=>{console.log('reset done',r);p.\$disconnect();})
  .catch(e=>{console.error(e);p.\$disconnect();});
"
```

## 注意事項
- git revert だけではDBデータは元に戻らない
- events_seo_title カラム自体のDROP COLUMNは実施しない（後方互換性維持）
- BELLのtitle/descriptionがbaselineと異なる場合は即時調査する

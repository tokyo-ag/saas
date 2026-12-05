-- 競合サービス シードデータ
-- 生成日: 2026-12-06
-- 調査方法: 各社公式サイトへのHTTPアクセス
-- 注意: status='draft' のデータは公式ページで手数料等を確認できていない。
--       公式確認後に status='published' に変更すること。
--       未確認の手数料は competitor_payment_fees に登録しない。

-- ─── 競合サービス一覧 ──────────────────────────────────────────────────────────

INSERT INTO competitors (id, slug, name, official_url, tagline, summary, target_audience, sort_order, status, surveyed_at)
VALUES
  -- Lステップ: linestep.jp で料金ページ確認済（2026-12-06）
  (gen_random_uuid(), 'lstep', 'Lステップ',
   'https://linestep.jp/',
   'LINEマーケティングの自動化ツール',
   'LINE公式アカウントのマーケティングを自動化するツール。シナリオ配信・予約管理・流入経路分析などの機能を提供。月額0円から利用可能で、配信数に応じた4プランがある。',
   'LINE公式アカウントを使った集客・顧客育成を行う事業者',
   10, 'draft', '2026-12-06'),

  -- エルメ: 公式URLが不明（elme.jpは別サービス）→ 要確認
  (gen_random_uuid(), 'elme', 'エルメ',
   NULL,
   'LINEステップ配信・自動化ツール（要URL確認）',
   'LINE公式アカウントの自動化・CRMツール。公式サイトのURLが調査時点で確認できなかったため、情報は未入力。',
   'LINE公式アカウントを運用する店舗・コミュニティ運営者',
   20, 'draft', NULL),

  -- Peatix: イベント・チケット販売プラットフォーム（手数料は公式ページ取得できず）
  (gen_random_uuid(), 'peatix', 'Peatix',
   'https://peatix.com/',
   'イベント・チケット販売プラットフォーム',
   'オンライン・オフラインイベントのチケット販売・参加者管理を行うプラットフォーム。個人・団体向けに無料で利用開始できる。決済手数料は公式サイトでの確認が必要。',
   'イベント主催者・コミュニティ運営者・勉強会主催者',
   30, 'draft', '2026-12-06'),

  -- メンバーペイ: memberpay.jp で確認済（2026-12-06）
  (gen_random_uuid(), 'memberpay', 'メンバーペイ',
   'https://memberpay.jp/',
   '月額会員サービスの決済・管理ツール',
   '月額会費の自動更新決済・会員管理・メール配信を提供。初期費用・月額費用は0円で、成果報酬型の手数料モデル。月額会員5.5%、単発販売7.0%の手数料が発生。',
   'オンラインサロン、スクール、ジム、習い事などの月額課金サービス運営者',
   40, 'draft', '2026-12-06'),

  -- サブスクライン: subscline.com で確認済（2026-12-06）
  (gen_random_uuid(), 'subscline', 'サブスクライン',
   'https://subscline.com/',
   'LINE内で完結するサブスク・予約管理システム',
   'LINEアプリ内でサブスク決済・予約・QR入退場・会員証を提供するSaaS。月額¥0〜¥98,000の5プラン構成で、プランが高いほど決済手数料が低下（14.9%〜4.9%）。',
   'クリニック、サロン、無人ジム、飲食店、スクールなどの店舗',
   50, 'draft', '2026-12-06'),

  -- SelectType: select-type.com で確認済（2026-12-06）
  (gen_random_uuid(), 'selecttype', 'SelectType',
   'https://select-type.com/',
   '予約・フォーム・会員・ホームページを統合するシステム',
   '予約受付・フォーム・会員管理・ホームページ作成を一元化できるSaaS。無料プランから利用でき、月額¥1,650〜¥11,000のプランで決済手数料が低下（クレカ4.6〜5.6%）。',
   '個人サロン、スクール、各種店舗、コミュニティ運営者',
   60, 'draft', '2026-12-06'),

  -- STORES予約: stores.fun/reserve で確認済（2026-12-06）
  (gen_random_uuid(), 'stores-reserve', 'STORES予約',
   'https://stores.fun/reserve',
   '予約受付・顧客管理・事前決済を備えた予約システム',
   '24時間予約受付・顧客管理・事前カード決済・LINEミニアプリ連携を提供する予約SaaS。フリー0円、スモール¥9,790〜エンタープライズ¥66,000。事前決済手数料フリー5.2%、スタンダード3.3%。',
   '美容・フィットネス・パーソナルジム・ヨガ・スクール・診療',
   70, 'draft', '2026-12-06'),

  -- RESERVA: reserva.be（403で取得不可）→ 要確認
  (gen_random_uuid(), 'reserva', 'RESERVA',
   'https://reserva.be/',
   '予約システム（要公式確認）',
   'オンライン予約管理システム。公式サイト（reserva.be）が調査時に取得できなかったため、料金・手数料情報は未確認。',
   '美容・サロン・スクール・各種予約受付事業者',
   80, 'draft', NULL),

  -- Sgrum: 未調査→ 要確認
  (gen_random_uuid(), 'sgrum', 'Sgrum',
   'https://sgrum.jp/',
   'コミュニティ向けSNS・会員管理ツール（要公式確認）',
   'コミュニティ管理・会員向けSNS機能を提供するSaaS。公式情報が調査時点で未確認のため、詳細情報は入力待ち。',
   'コミュニティ運営者・サークル・同好会・ファンクラブ管理者',
   90, 'draft', NULL),

  -- hacomono: hacomono.jp で確認済（2026-12-06）
  (gen_random_uuid(), 'hacomono', 'hacomono',
   'https://hacomono.jp/',
   'フィットネス・スタジオ向け店舗管理システム',
   'フィットネスジム・スタジオ向けの予約・会員管理・QR入退館・物販・LINE配信を統合したSaaS。基本プラン¥35,000/月（初期費用¥150,000）。決済手数料は非公開（個別見積もり）。',
   'フィットネスジム、ヨガスタジオ、パーソナルジム、スクール、多店舗展開事業者',
   100, 'draft', '2026-12-06'),

  -- Wix: JSレンダリングで料金取得不可→ 要確認
  (gen_random_uuid(), 'wix', 'Wix',
   'https://www.wix.com/ja/',
   'ノーコードWebサイト作成・ECプラットフォーム',
   'ドラッグ＆ドロップでWebサイトを作成できるノーコードプラットフォーム。日本向け料金は公式サイトがJSレンダリングで取得できなかったため未確認。予約・EC・会員管理機能も提供。',
   'スモールビジネス・フリーランス・コミュニティ・個人事業主',
   110, 'draft', NULL),

  -- ペライチ: peraichi.com（403で取得不可）→ 要確認
  (gen_random_uuid(), 'peraichi', 'ペライチ',
   'https://peraichi.com/',
   'ランディングページ・予約・決済を簡単作成',
   'LPページ・予約フォーム・決済ページを簡単に作成できるSaaS。公式サイト（peraichi.com）が調査時に取得できなかったため、料金・手数料情報は未確認。',
   '個人事業主・スモールビジネス・副業・ハンドメイド販売者',
   120, 'draft', NULL)

ON CONFLICT (slug) DO UPDATE SET
  name            = EXCLUDED.name,
  official_url    = EXCLUDED.official_url,
  tagline         = EXCLUDED.tagline,
  summary         = EXCLUDED.summary,
  target_audience = EXCLUDED.target_audience,
  sort_order      = EXCLUDED.sort_order,
  status          = EXCLUDED.status,
  surveyed_at     = EXCLUDED.surveyed_at,
  updated_at      = CURRENT_TIMESTAMP;

-- ─── 料金プラン ──────────────────────────────────────────────────────────────

-- Lステップのプラン（税込・2026-12-06調査）
INSERT INTO competitor_plans (id, competitor_id, plan_name, plan_type, monthly_fee_jpy, tax_included, notes, source_url, confirmed_at, sort_order)
SELECT
  gen_random_uuid(),
  c.id,
  p.plan_name,
  p.plan_type,
  p.monthly_fee_jpy,
  true,
  p.notes,
  'https://linestep.jp/2021/07/09/line-lstep-price/',
  '2026-12-06'::timestamp,
  p.sort_order
FROM competitors c
CROSS JOIN (VALUES
  ('フリープラン', 'free', 0, 'LINE公式アカウント別途必要。配信200通/月', 10),
  ('スタートプラン', 'paid', 5000, '配信5,000通/月。全機能利用可', 20),
  ('スタンダードプラン', 'paid', 21780, '配信30,000通/月。全機能利用可', 30),
  ('プロプラン', 'paid', 32780, '配信50,000通/月。全機能利用可', 40)
) AS p(plan_name, plan_type, monthly_fee_jpy, notes, sort_order)
WHERE c.slug = 'lstep'
ON CONFLICT DO NOTHING;

-- メンバーペイのプラン（2026-12-06調査）
INSERT INTO competitor_plans (id, competitor_id, plan_name, plan_type, monthly_fee_jpy, tax_included, notes, source_url, confirmed_at, sort_order)
SELECT
  gen_random_uuid(),
  c.id,
  '成果報酬プラン',
  'free',
  0,
  true,
  '初期費用・月額費用0円。月額会員5.5%・単発7.0%の成果報酬型',
  'https://memberpay.jp/',
  '2026-12-06'::timestamp,
  10
FROM competitors c
WHERE c.slug = 'memberpay'
ON CONFLICT DO NOTHING;

-- サブスクラインのプラン（2026-12-06調査・税抜）
INSERT INTO competitor_plans (id, competitor_id, plan_name, plan_type, initial_fee_jpy, monthly_fee_jpy, tax_included, notes, source_url, confirmed_at, sort_order)
SELECT
  gen_random_uuid(),
  c.id,
  p.plan_name,
  p.plan_type,
  p.initial_fee_jpy,
  p.monthly_fee_jpy,
  false,
  p.notes,
  'https://subscline.com/',
  '2026-12-06'::timestamp,
  p.sort_order
FROM competitors c
CROSS JOIN (VALUES
  ('フリー',    'free',       0,       0,     '決済手数料14.9%。全機能利用可', 10),
  ('スターター', 'paid',  100000,    9800,   '決済手数料9.9%。2026年末まで初期費用0円キャンペーン', 20),
  ('グロース',  'paid',  150000,   29800,   '決済手数料7.9%', 30),
  ('プロ',      'paid',  200000,   49800,   '決済手数料5.9%', 40),
  ('マックス',  'paid',  300000,   98000,   '決済手数料4.9%', 50)
) AS p(plan_name, plan_type, initial_fee_jpy, monthly_fee_jpy, notes, sort_order)
WHERE c.slug = 'subscline'
ON CONFLICT DO NOTHING;

-- SelectTypeのプラン（2026-12-06調査・税込）
INSERT INTO competitor_plans (id, competitor_id, plan_name, plan_type, monthly_fee_jpy, tax_included, notes, source_url, confirmed_at, sort_order)
SELECT
  gen_random_uuid(),
  c.id,
  p.plan_name,
  p.plan_type,
  p.monthly_fee_jpy,
  true,
  p.notes,
  'https://select-type.com/price.php',
  '2026-12-06'::timestamp,
  p.sort_order
FROM competitors c
CROSS JOIN (VALUES
  ('フリー',              'free', 0,     'クレカ手数料5.6%（Stripe3.6%+2%）、銀行振込3.5%', 10),
  ('ベーシック',          'paid', 1650,  'クレカ手数料4.9%（SelectType1.3%）、銀行振込2.8%', 20),
  ('プロフェッショナル',  'paid', 3300,  'クレカ手数料4.6%（SelectType1%）、銀行振込2.5%', 30),
  ('プレミアム',          'paid', 11000, 'クレカ手数料4.6%（SelectType1%）、銀行振込2.5%', 40)
) AS p(plan_name, plan_type, monthly_fee_jpy, notes, sort_order)
WHERE c.slug = 'selecttype'
ON CONFLICT DO NOTHING;

-- STORES予約のプラン（2026-12-06調査・税込・年間契約）
INSERT INTO competitor_plans (id, competitor_id, plan_name, plan_type, monthly_fee_jpy, contract_period, tax_included, notes, source_url, confirmed_at, sort_order)
SELECT
  gen_random_uuid(),
  c.id,
  p.plan_name,
  p.plan_type,
  p.monthly_fee_jpy,
  '年間契約',
  true,
  p.notes,
  'https://stores.fun/reserve',
  '2026-12-06'::timestamp,
  p.sort_order
FROM competitors c
CROSS JOIN (VALUES
  ('フリー',          'free',       0, '月間予約200件。事前決済手数料5.2%', 10),
  ('スモール',        'paid',    9790, '月間予約200件、ページ10件。事前決済3.3%（中小特別料率）', 20),
  ('チーム',          'paid',   19690, '月間予約300件、スタッフ3名', 30),
  ('ビジネス',        'paid',   28600, '月間予約2,000件、スタッフ20名', 40),
  ('エンタープライズ', 'enterprise', 66000, '月間予約5,000件、スタッフ無制限', 50)
) AS p(plan_name, plan_type, monthly_fee_jpy, notes, sort_order)
WHERE c.slug = 'stores-reserve'
ON CONFLICT DO NOTHING;

-- hacomonoのプラン（2026-12-06調査・税抜）
INSERT INTO competitor_plans (id, competitor_id, plan_name, plan_type, initial_fee_jpy, monthly_fee_jpy, tax_included, notes, source_url, confirmed_at, sort_order)
SELECT
  gen_random_uuid(),
  c.id,
  '基本プラン',
  'paid',
  150000,
  35000,
  false,
  '1店舗あたり。決済手数料は非公開（個別見積もり）。クレジットカード・口座振替オプションは別途¥5,000/店舗/月。',
  'https://hacomono.jp/price',
  '2026-12-06'::timestamp,
  10
FROM competitors c
WHERE c.slug = 'hacomono'
ON CONFLICT DO NOTHING;

-- ─── 決済手数料（確認済みデータのみ登録） ─────────────────────────────────────

-- メンバーペイ: 月額会員手数料（2026-12-06調査）
INSERT INTO competitor_payment_fees (id, plan_id, payment_type, payment_method, fee_rate, fixed_fee_jpy, fee_paid_by, source_url, confirmed_at, notes, sort_order)
SELECT
  gen_random_uuid(),
  pl.id,
  pf.payment_type,
  pf.payment_method,
  pf.fee_rate,
  pf.fixed_fee_jpy,
  'seller',
  'https://memberpay.jp/',
  '2026-12-06'::timestamp,
  pf.notes,
  pf.sort_order
FROM competitor_plans pl
JOIN competitors c ON pl.competitor_id = c.id
CROSS JOIN (VALUES
  ('subscription', 'credit_card', 0.0550::decimal(6,4), 0,  '月額会員：決済3.5%+利用料2.0%=5.5%', 10),
  ('payment_link', 'credit_card', 0.0700::decimal(6,4), 99, '単発販売：決済3.5%+利用料3.5%=7.0%。¥99はシステム利用料（購入者負担、変更可）', 20)
) AS pf(payment_type, payment_method, fee_rate, fixed_fee_jpy, notes, sort_order)
WHERE c.slug = 'memberpay'
ON CONFLICT DO NOTHING;

-- SelectType フリープラン手数料（2026-12-06調査）
INSERT INTO competitor_payment_fees (id, plan_id, payment_type, payment_method, fee_rate, fee_paid_by, source_url, confirmed_at, notes, sort_order)
SELECT
  gen_random_uuid(),
  pl.id,
  pf.payment_type,
  pf.payment_method,
  pf.fee_rate,
  'seller',
  'https://select-type.com/price.php',
  '2026-12-06'::timestamp,
  pf.notes,
  pf.sort_order
FROM competitor_plans pl
JOIN competitors c ON pl.competitor_id = c.id
CROSS JOIN (VALUES
  ('payment_online', 'credit_card', 0.0560::decimal(6,4), 'クレカ: Stripe3.6% + SelectType2.0%', 10),
  ('payment_online', 'bank_transfer', 0.0350::decimal(6,4), '銀行振込: Stripe1.5% + SelectType2.0%', 20)
) AS pf(payment_type, payment_method, fee_rate, notes, sort_order)
WHERE c.slug = 'selecttype' AND pl.plan_name = 'フリー'
ON CONFLICT DO NOTHING;

-- SelectType ベーシックプラン手数料（2026-12-06調査）
INSERT INTO competitor_payment_fees (id, plan_id, payment_type, payment_method, fee_rate, fee_paid_by, source_url, confirmed_at, notes, sort_order)
SELECT
  gen_random_uuid(),
  pl.id,
  pf.payment_type,
  pf.payment_method,
  pf.fee_rate,
  'seller',
  'https://select-type.com/price.php',
  '2026-12-06'::timestamp,
  pf.notes,
  pf.sort_order
FROM competitor_plans pl
JOIN competitors c ON pl.competitor_id = c.id
CROSS JOIN (VALUES
  ('payment_online', 'credit_card',    0.0490::decimal(6,4), 'クレカ: Stripe3.6% + SelectType1.3%', 10),
  ('payment_online', 'bank_transfer',  0.0280::decimal(6,4), '銀行振込: Stripe1.5% + SelectType1.3%', 20)
) AS pf(payment_type, payment_method, fee_rate, notes, sort_order)
WHERE c.slug = 'selecttype' AND pl.plan_name = 'ベーシック'
ON CONFLICT DO NOTHING;

-- STORES予約 フリープラン手数料（2026-12-06調査）
INSERT INTO competitor_payment_fees (id, plan_id, payment_type, payment_method, fee_rate, fee_paid_by, source_url, confirmed_at, notes, sort_order)
SELECT
  gen_random_uuid(),
  pl.id,
  'payment_online',
  'credit_card',
  0.0520::decimal(6,4),
  'seller',
  'https://stores.fun/reserve',
  '2026-12-06'::timestamp,
  '事前クレジットカード決済 5.2%',
  10
FROM competitor_plans pl
JOIN competitors c ON pl.competitor_id = c.id
WHERE c.slug = 'stores-reserve' AND pl.plan_name = 'フリー'
ON CONFLICT DO NOTHING;

-- STORES予約 スモールプラン手数料（中小特別料率・2026-12-06調査）
INSERT INTO competitor_payment_fees (id, plan_id, payment_type, payment_method, fee_rate, fee_paid_by, source_url, confirmed_at, notes, sort_order)
SELECT
  gen_random_uuid(),
  pl.id,
  'payment_online',
  'credit_card',
  0.0330::decimal(6,4),
  'seller',
  'https://stores.fun/reserve',
  '2026-12-06'::timestamp,
  '事前クレジットカード決済 3.3%（中小特別料率適用時）',
  10
FROM competitor_plans pl
JOIN competitors c ON pl.competitor_id = c.id
WHERE c.slug = 'stores-reserve' AND pl.plan_name = 'スモール'
ON CONFLICT DO NOTHING;

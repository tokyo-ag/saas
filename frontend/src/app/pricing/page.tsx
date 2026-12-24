import type { Metadata } from 'next'
import Link from 'next/link';

import PublicFooter from '@/components/public/PublicFooter';
import FeeSimulator from '@/components/FeeSimulator';
import { SITE_URL } from '@/lib/config';
import { api } from '@/lib/api';
import { extractEventAdvanceFees } from '@/lib/competitor-fees';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: 'サークル・イベント管理の料金プラン｜LINE予約・集客ツール',
  description:
    'COMIUの料金プラン。フリーは永久無料で団体ページ作成・イベント掲載が可能。PRO月額¥6,980でLINE予約・事前決済・サブスク管理まで一元化。サークル・コミュニティ運営に最適。',
  alternates: {
    canonical: `${SITE_URL}/pricing`,
  },
  openGraph: {
    title: 'サークル・イベント管理の料金プラン | COMIU',
    description: 'フリーは永久無料で団体ページ・イベント掲載が可能。PRO月額¥6,980でLINE予約・決済・サブスク管理まで一元化。',
    url: `${SITE_URL}/pricing`,
    locale: 'ja_JP',
    type: 'website',
    images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '料金プラン | COMIU',
    description: 'フリーは永久無料。PRO月額¥6,980でLINE連携・事前決済・サブスク管理まで一元管理。',
    images: [`${SITE_URL}/opengraph-image`],
  },
}

const FAQ_ITEMS = [
  { q: 'フリープランでもLINE連携は使えますか？', a: 'フリープランでもLINEウェブフックとLIFF（参加者向けアプリ画面）はご利用いただけます。リマインド通知はスタンダード以上、LINE API設定（通知カスタマイズ・Flex Message等）はPROプランでご利用可能です。' },
  { q: 'プランはいつでも変更できますか？', a: 'はい、いつでも変更可能です。アップグレードは即時反映されます。ダウングレードは次回請求サイクルから適用されます。' },
  { q: '支払い方法は何が使えますか？', a: 'クレジットカード（Visa / Mastercard / JCB）がご利用いただけます。Stripeを通じた安全な決済です。' },
  { q: 'フリープランの上限に達したらどうなりますか？', a: '当月のイベント作成（2件）またはメンバー数（50人）が上限に達した場合、新規のイベント作成・メンバー追加ができなくなります。既存のイベントは引き続き管理できます。' },
  { q: 'COMIU PROの決済手数料はいくらですか？', a: 'COMIU Application Fee（COMIU手数料）は事前決済・手動決済0.9%、サブスク・月謝0.7%です。これとは別にStripe手数料がテナント（運営者）負担となります。2026年4月1日以降、Stripe手数料は消費税課税対象のため税込表記となります（国内カード：3.96%、サブスク：4.73%、PayPay：4.378%）。COMIU独自の固定手数料・振込手数料はありません。イベント事前決済の合計目安は4.86%。なお、COMIU手数料の消費税区分は確認中です。ご契約条件により実際の料率が異なる場合があります。' },
  { q: 'PayPayは使えますか？', a: 'PROプランでStripe側のPayPay利用資格を取得済みの団体のみご利用いただけます。資格未取得の場合もカード決済はご利用いただけます。' },
];

type PlanFeature = { label: string; value: string; dim?: boolean };

const FREE_FEATURES: PlanFeature[] = [
  { label: 'イベント作成', value: '月2件' },
  { label: 'メンバー上限', value: '50人' },
  { label: '予約管理', value: '✅' },
  { label: 'LINEウェブフック', value: '✅' },
  { label: 'LIFF（参加者画面）', value: '✅' },
  { label: 'CSVエクスポート', value: '✅' },
  { label: 'Google検索インデックス', value: '✗', dim: true },
  { label: 'COMIUポータル掲載', value: '✗', dim: true },
  { label: 'リマインド通知', value: '✗', dim: true },
  { label: 'LINE API設定', value: '✗', dim: true },
  { label: 'COMIU PAY', value: '✗', dim: true },
];

const STANDARD_FEATURES: PlanFeature[] = [
  { label: '団体専用ホームページ', value: '✅' },
  { label: 'SEO / AEO対策', value: '✅' },
  { label: 'COMIUポータル掲載', value: '✅' },
  { label: 'イベント掲載・ブログ', value: '✅' },
  { label: 'イベント作成', value: '無制限' },
  { label: 'メンバー登録', value: '無制限' },
  { label: 'リマインド通知', value: '✅' },
  { label: 'CSVエクスポート', value: '✅' },
  { label: 'COMIU PAY', value: '✗', dim: true },
  { label: 'LINE API設定', value: '✗', dim: true },
];

const PRO_FEATURES: PlanFeature[] = [
  { label: 'STANDARDの全機能', value: '✅' },
  { label: 'LINE API連携', value: '✅' },
  { label: 'LIFF予約管理', value: '✅' },
  { label: 'LINE自動通知', value: '✅' },
  { label: 'Flex Message', value: '✅' },
  { label: 'コラボイベント管理', value: '✅' },
  { label: 'COMIU PAY（事前決済）', value: '✅' },
  { label: '手動決済リンク発行', value: '✅' },
  { label: 'PayPay（資格確認済み団体）', value: '✅' },
  { label: 'サブスク・月謝管理', value: '✅' },
  { label: '会員特典・参加費割引', value: '✅' },
  { label: '売上・返金管理', value: '✅' },
];

const PRO_UPGRADE_FEATURES = [
  'LINE API連携・LIFF予約管理',
  'LINE自動通知・Flex Message',
  'COMIU PAY（事前決済・手動決済）',
  'PayPay対応（利用資格確認済み団体）',
  'サブスク・月謝管理',
  '売上・返金管理',
  '会員特典・参加費割引',
];

export default async function PricingPage() {
  // 公開済み競合のイベント事前決済手数料をCMSから取得してFeeSimulatorに渡す
  let competitorFees: ReturnType<typeof extractEventAdvanceFees> = [];
  try {
    const competitors = await api.publicCompetitors.list();
    competitorFees = extractEventAdvanceFees(competitors);
  } catch {
    // 取得失敗時はCOMIUのみ表示（サイレントフォールバック）
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: 'COMIU',
        url: SITE_URL,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: 'コミュニティのイベント管理・参加者募集・決済をLINEで完結するSaaS',
        offers: [
          { '@type': 'Offer', name: 'フリー', price: '0', priceCurrency: 'JPY' },
          { '@type': 'Offer', name: 'スタンダード', price: '2980', priceCurrency: 'JPY' },
          { '@type': 'Offer', name: 'PRO', price: '6980', priceCurrency: 'JPY' },
        ],
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: '料金プラン', item: `/pricing` },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <div className="min-h-screen bg-gray-50">
        {/* ヘッダー */}
        <div className="bg-white border-b border-gray-100 px-4 py-4 flex items-center justify-between max-w-5xl mx-auto">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 bg-[#06C755] rounded-xl flex items-center justify-center">
              <span className="text-white text-sm font-bold">C</span>
            </div>
            <span className="font-bold text-gray-900">COMIU</span>
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/login" className="text-sm text-gray-600 hover:text-gray-900">ログイン</Link>
            <Link href="/register" className="bg-[#06C755] text-white text-sm font-medium px-4 py-2 rounded-lg hover:bg-[#05a847] transition-colors">
              無料で始める
            </Link>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 py-16">
          {/* タイトル */}
          <div className="text-center mb-12">
            <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
              料金プラン
            </h1>
            <p className="text-gray-500 text-base md:text-lg max-w-xl mx-auto">
              団体専用HP・SEO・ポータル掲載・LINE連携・予約・決済・サブスクまで、コミュニティ運営を一元管理
            </p>
          </div>

          {/* プランカード */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            {/* FREE */}
            <div className="bg-white rounded-2xl border-2 border-gray-200 p-6 flex flex-col">
              <div className="mb-5">
                <p className="text-sm font-medium text-gray-500 mb-1">フリー</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-gray-900">¥0</span>
                  <span className="text-sm text-gray-400">永久無料</span>
                </div>
              </div>
              <ul className="space-y-3 flex-1 mb-6">
                {FREE_FEATURES.map((f) => (
                  <li key={f.label} className="flex items-center justify-between text-sm">
                    <span className={f.dim ? 'text-gray-300' : 'text-gray-600'}>{f.label}</span>
                    <span className={`font-medium ${f.dim ? 'text-gray-300' : f.value === '✅' ? 'text-[#06C755]' : f.value === '✗' ? 'text-gray-300' : 'text-gray-900'}`}>
                      {f.value}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                href="/register"
                className="block text-center py-3 rounded-xl text-sm font-bold transition-colors border border-[#06C755] text-[#06C755] hover:bg-green-50"
              >
                無料で始める
              </Link>
            </div>

            {/* STANDARD */}
            <div className="bg-white rounded-2xl border-2 border-gray-200 p-6 flex flex-col">
              <div className="mb-5">
                <p className="text-sm font-medium text-gray-500 mb-1">スタンダード</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-gray-900">¥2,980</span>
                  <span className="text-sm text-gray-400">/ 月</span>
                </div>
                <p className="mt-1 text-xs text-gray-400">集客・サイト運営特化</p>
              </div>
              <ul className="space-y-3 flex-1 mb-6">
                {STANDARD_FEATURES.map((f) => (
                  <li key={f.label} className="flex items-center justify-between text-sm">
                    <span className={f.dim ? 'text-gray-300' : 'text-gray-600'}>{f.label}</span>
                    <span className={`font-medium ${f.dim ? 'text-gray-300' : f.value === '✅' ? 'text-[#06C755]' : f.value === '✗' ? 'text-gray-300' : 'text-gray-900'}`}>
                      {f.value}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                href="/register?plan=standard"
                className="block text-center py-3 rounded-xl text-sm font-bold transition-colors bg-gray-100 text-gray-700 hover:bg-gray-200"
              >
                スタンダードで始める
              </Link>
            </div>

            {/* PRO */}
            <div className="bg-white rounded-2xl border-2 border-gray-900 p-6 flex flex-col relative">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-bold text-white bg-gray-900">
                おすすめ
              </div>
              <div className="mb-5">
                <p className="text-sm font-medium text-gray-500 mb-1">PRO</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-gray-900">¥6,980</span>
                  <span className="text-sm text-gray-400">/ 月</span>
                </div>
                <p className="mt-1 text-xs text-gray-400">集客から決済・運営まで一元管理</p>
              </div>
              <ul className="space-y-3 flex-1 mb-6">
                {PRO_FEATURES.map((f) => (
                  <li key={f.label} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600">{f.label}</span>
                    <span className="font-medium text-[#06C755]">{f.value}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/register?plan=pro"
                className="block text-center py-3 rounded-xl text-sm font-bold transition-colors bg-gray-900 text-white hover:bg-gray-700"
              >
                PROで始める
              </Link>
            </div>
          </div>

          {/* STANDARDとの差額訴求 */}
          <div className="bg-gray-900 rounded-2xl p-6 md:p-8 mb-10 text-white">
            <div className="flex flex-col md:flex-row md:items-center gap-4 mb-6">
              <div>
                <p className="text-sm text-gray-400 mb-1">STANDARDから</p>
                <p className="text-2xl md:text-3xl font-bold">月額+¥4,000でできること</p>
              </div>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PRO_UPGRADE_FEATURES.map((f) => (
                <li key={f} className="flex items-center gap-2 text-sm">
                  <span className="text-[#06C755] font-bold flex-shrink-0">✓</span>
                  <span className="text-gray-200">{f}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* PRO決済手数料 */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 md:p-8 mb-10">
            <h2 className="text-lg font-bold text-gray-900 mb-1">PRO 決済手数料</h2>
            <p className="text-sm text-gray-500 mb-5">
              COMIUの固定手数料・振込手数料はありません。Stripe手数料はテナント（運営者）負担です。
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left pb-3 font-medium text-gray-500">決済種別</th>
                    <th className="text-right pb-3 font-medium text-gray-500">COMIU手数料</th>
                    <th className="text-right pb-3 font-medium text-gray-500">Stripe手数料目安</th>
                    <th className="text-right pb-3 font-medium text-gray-500">合計目安</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <tr>
                    <td className="py-3 text-gray-700">イベント事前決済</td>
                    <td className="py-3 text-right font-medium text-gray-900">0.9%</td>
                    <td className="py-3 text-right text-gray-500">3.96%</td>
                    <td className="py-3 text-right font-bold text-gray-900">4.86%</td>
                  </tr>
                  <tr>
                    <td className="py-3 text-gray-700">手動決済リンク</td>
                    <td className="py-3 text-right font-medium text-gray-900">0.9%</td>
                    <td className="py-3 text-right text-gray-500">3.96%</td>
                    <td className="py-3 text-right font-bold text-gray-900">4.86%</td>
                  </tr>
                  <tr>
                    <td className="py-3 text-gray-700">サブスク・月謝</td>
                    <td className="py-3 text-right font-medium text-gray-900">0.7%</td>
                    <td className="py-3 text-right text-gray-500">4.73%</td>
                    <td className="py-3 text-right font-bold text-gray-900">5.43%</td>
                  </tr>
                  <tr>
                    <td className="py-3 text-gray-700">PayPay</td>
                    <td className="py-3 text-right font-medium text-gray-900">0.9%</td>
                    <td className="py-3 text-right text-gray-500">4.378%</td>
                    <td className="py-3 text-right font-bold text-gray-900">5.278%</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-gray-400">
              ※ 合計目安の計算式：Stripe手数料（消費税込み）＋ COMIU手数料。2026年4月1日以降、Stripe決済手数料は消費税課税対象のため税込表記（国内カード：3.6%×1.1＝3.96%、サブスク：(3.6%+Billing 0.7%)×1.1＝4.73%、PayPay：3.98%×1.1＝4.378%）。COMIU手数料の消費税区分は現在確認中です。ご契約の条件・為替レート・国際カード等により実際の手数料率が異なる場合があります。
            </p>
          </div>

          {/* FAQ */}
          <div className="max-w-2xl mx-auto">
            <h2 className="text-xl font-bold text-gray-900 mb-6 text-center">よくある質問</h2>
            <div className="space-y-4">
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} className="bg-white rounded-xl p-5 border border-gray-200">
                  <p className="font-semibold text-gray-900 text-sm mb-2">{item.q}</p>
                  <p className="text-gray-500 text-sm leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 手数料シミュレーター */}
          <div className="max-w-3xl mx-auto mt-16">
            <h2 className="text-xl font-bold text-gray-900 mb-4 text-center">決済手数料シミュレーター</h2>
            <p className="text-sm text-gray-500 text-center mb-6">
              イベント売上に対する決済手数料を主要サービスと比較できます。
            </p>
            <FeeSimulator applicationFeeRate={0.009} competitorServices={competitorFees} />
          </div>

          {/* フッターCTA */}
          <div className="text-center mt-16">
            <p className="text-gray-500 text-sm mb-4">まずは無料でお試しください。クレジットカード不要。</p>
            <Link
              href="/register"
              className="inline-block bg-[#06C755] text-white font-bold px-8 py-4 rounded-2xl text-base hover:bg-[#05a847] transition-colors"
            >
              無料で始める →
            </Link>
          </div>
        </div>
        <PublicFooter />
      </div>
    </>
  );
}

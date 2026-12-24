import { Metadata } from 'next';
import Link from 'next/link';
import { api, Competitor } from '@/lib/api';
import FeeSimulator from '@/components/FeeSimulator';
import { extractEventAdvanceFees } from '@/lib/competitor-fees';
import { SITE_URL } from '@/lib/config';

export const revalidate = 86400;

// 公開済み競合0件時は noindex を返す
export async function generateMetadata(): Promise<Metadata> {
  let hasPublished = false;
  try {
    const list = await api.publicCompetitors.list();
    hasPublished = list.length > 0;
  } catch { /* ignore */ }
  if (!hasPublished) {
    return {
      title: '交流会管理サービス比較【放課後ばすけ vs 12社】料金・機能・手数料',
      robots: { index: false, follow: false },
    };
  }
  return {
    title: '交流会管理サービス比較【放課後ばすけ vs 12社】料金・機能・手数料',
    description:
      '放課後ばすけ（COMIU）とLステップ・Peatix・メンバーペイ・SelectType・STORES予約など12社を機能・料金・決済手数料で比較。LINE連携・イベント予約・サブスクを一元管理できるサービス選びの参考に。',
    openGraph: {
      title: '交流会管理サービス比較【放課後ばすけ vs 12社】料金・機能・手数料',
      description: '放課後ばすけと主要競合12社を機能・料金・決済手数料で徹底比較します。',
      type: 'website',
      url: `${SITE_URL}/compare`,
    },
    alternates: { canonical: `${SITE_URL}/compare` },
  };
}

const COMIU_STRENGTHS = [
  { title: 'LINE連携が強い', desc: 'LINE公式アカウントと連携し、LIFF・Flex Message・自動リマインドをネイティブサポート' },
  { title: 'コミュニティ向け機能が充実', desc: 'コラボイベント・男女別料金設定・団体横断の送客など、交流会・サークル運営に特化' },
  { title: '手数料が明確', desc: 'Stripe Connect + プラットフォーム手数料0.9%〜の透明な料金体系。振込手数料なし' },
  { title: 'サブスクと予約を一元管理', desc: '月謝・会費サブスクからイベント事前決済・手動決済リンクまで1つの管理画面で対応' },
];

export default async function ComparePage() {
  let competitors: Competitor[] = [];
  try {
    const list = await api.publicCompetitors.list();
    if (Array.isArray(list)) competitors = list;
  } catch {
    // empty list on error
  }

  // 公開済み競合の手数料データをシミュレーターに渡す（下書き・未確認は除外済み）
  const competitorFees = extractEventAdvanceFees(competitors);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: '競合比較', item: `/compare` },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          { '@type': 'Question', name: '交流会の予約管理ツールはどれがおすすめですか？', acceptedAnswer: { '@type': 'Answer', text: 'LINE連携・コミュニティ特化・低手数料を重視するならCOMIUがおすすめです。LINEから参加者が直接予約でき、自動リマインドも設定できます。Peatixは集客力がありますが手数料が高く、LステップはLINE特化ですがイベント予約機能が別途必要です。' } },
          { '@type': 'Question', name: '交流会のイベント手数料はどのくらいかかりますか？', acceptedAnswer: { '@type': 'Answer', text: 'サービスによって異なります。COMIUはStripe手数料＋0.9%〜、Peatixは3.5%＋税、メンバーペイは2.5%〜など。COMIUの手数料シミュレーターで比較できます。' } },
          { '@type': 'Question', name: 'LINEで予約できるイベント管理ツールはありますか？', acceptedAnswer: { '@type': 'Answer', text: 'はい。COMIUはLINE公式アカウントと連携し、LIFF経由でLINEから直接イベント予約・決済ができます。LINEリマインドも自動送信されます。' } },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\u003c') }}
      />

      <main className="max-w-5xl mx-auto px-4 py-10">
        <nav className="text-sm text-gray-500 mb-6">
          <Link href="/" className="hover:underline">ホーム</Link>
          <span className="mx-2">/</span>
          <span>競合比較</span>
        </nav>

        <h1 className="text-3xl font-bold mb-4">交流会管理サービス比較</h1>
        <p className="text-gray-600 mb-2 text-lg">
          放課後ばすけ（COMIU）と他の交流会管理・チケット販売・LINE連携サービスを
          <strong>機能・料金・決済手数料</strong>で比較しています。
        </p>
        <p className="text-gray-500 text-sm mb-8">
          LINE公式アカウント連携・イベント予約・サブスク管理をまとめて使いたい方の参考にしてください。
        </p>

        {/* 放課後ばすけの強み */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">放課後ばすけが選ばれる理由</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {COMIU_STRENGTHS.map((s) => (
              <div key={s.title} className="bg-indigo-50 rounded-xl p-5 border border-indigo-100">
                <p className="font-semibold text-indigo-800 mb-1">{s.title}</p>
                <p className="text-sm text-gray-700">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 競合一覧 */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">他社サービスとの詳細比較</h2>
          {competitors.length === 0 ? (
            <p className="text-gray-400 py-12 text-center">比較データを準備中です。</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {competitors.map((c) => (
                <Link
                  key={c.id}
                  href={`/compare/${c.slug}`}
                  className="bg-white rounded-xl border hover:shadow-md transition-shadow p-6 group"
                >
                  <div className="flex items-center gap-3 mb-3">
                    {c.logoUrl && (
                      <img src={c.logoUrl} alt={c.name} className="w-10 h-10 rounded object-contain" />
                    )}
                    <h3 className="text-lg font-semibold group-hover:text-indigo-600">{c.name}</h3>
                  </div>
                  {c.tagline && <p className="text-sm text-gray-500 mb-3">{c.tagline}</p>}
                  {c.summary && <p className="text-sm text-gray-600 line-clamp-3">{c.summary}</p>}
                  <div className="mt-4 text-sm text-indigo-600 group-hover:underline">詳細比較を見る →</div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 決済手数料シミュレーター */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">決済手数料を比較するといくら違う？</h2>
          <p className="text-sm text-gray-600 mb-4">
            売上金額を入力すると各サービスの手数料と振込額を試算できます。
            放課後ばすけはStripe 3.96%（税込）+ プラットフォーム 0.9% = 合計4.86%（イベント事前決済標準）です。
          </p>
          <FeeSimulator applicationFeeRate={0.009} title="決済手数料シミュレーター" competitorServices={competitorFees} />
        </section>

        {/* よくある質問 */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">よくある質問</h2>
          <div className="space-y-4">
            {[
              {
                q: '放課後ばすけの料金はいくらですか？',
                a: 'フリーは永久無料。スタンダード月額¥2,980、PRO月額¥6,980でご利用いただけます。決済手数料はStripe 3.96%（税込）+ プラットフォーム手数料0.9%〜、合計目安4.86%（イベント事前決済標準）です。',
              },
              {
                q: 'LINEを使わずに放課後ばすけは使えますか？',
                a: 'ホームページ・イベント予約・決済は利用できます。LINE連携はオプション機能です。',
              },
              {
                q: '他社サービスから放課後ばすけへの乗り換えは可能ですか？',
                a: '可能です。既存の参加者リストや決済データは移行サポートをご利用いただけます。詳細はCOMIUサポートにお問い合わせください。',
              },
            ].map((item) => (
              <div key={item.q} className="bg-white rounded-xl border p-5">
                <p className="font-semibold text-gray-900 mb-2">{item.q}</p>
                <p className="text-gray-600 text-sm leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="text-xs text-gray-400 border-t pt-4">
          ※ 掲載情報は調査時点のものです。最新情報は各社公式サイトでご確認ください。
        </div>
      </main>
    </>
  );
}

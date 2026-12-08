import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, Competitor, CompetitorFeatureCategory, FeatureStatus } from '@/lib/api';
import FeeSimulator from '@/components/FeeSimulator';
import { SITE_URL } from '@/lib/config';

export const revalidate = 86400;

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  try {
    const competitors = await api.publicCompetitors.list();
    return competitors.map((c) => ({ slug: c.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const c = await api.publicCompetitors.get(slug);
    const title = `放課後ばすけ vs ${c.name}の比較【料金・機能・手数料】`;
    const desc = c.summary
      ? `${c.summary} 放課後ばすけと${c.name}の料金・機能・決済手数料を公式情報をもとに比較しました。`
      : `放課後ばすけと${c.name}の料金・機能・決済手数料を比較しました。`;
    return {
      title,
      description: desc,
      openGraph: { title, description: desc, type: 'article' },
      alternates: { canonical: `${SITE_URL}/compare/${slug}` },
    };
  } catch {
    return { title: '比較ページ | 放課後ばすけ' };
  }
}

const FEATURE_STATUS_LABELS: Record<FeatureStatus, string> = {
  support: '◯', unsupported: '✕', conditional: '△', unconfirmed: '?',
};
const FEATURE_STATUS_COLORS: Record<FeatureStatus, string> = {
  support: 'text-green-600 font-bold',
  unsupported: 'text-red-500',
  conditional: 'text-yellow-600',
  unconfirmed: 'text-gray-400',
};

export default async function CompareDetailPage({ params }: Props) {
  const { slug } = await params;

  let competitor: Competitor;
  let categories: CompetitorFeatureCategory[] = [];

  try {
    [competitor, categories] = await Promise.all([
      api.publicCompetitors.get(slug),
      api.publicCompetitors.featureDefinitions(),
    ]);
  } catch {
    notFound();
  }

  const featureMap: Record<string, FeatureStatus> = {};
  const featureNoteMap: Record<string, string> = {};
  for (const f of competitor.features) {
    if (f.planId == null) {
      featureMap[f.featureKey] = f.status;
      if (f.note) featureNoteMap[f.featureKey] = f.note;
    }
  }

  const supportedFeatureCount = Object.values(featureMap).filter((s) => s === 'support').length;
  const unsupportedFeatureCount = Object.values(featureMap).filter((s) => s === 'unsupported').length;

  const faqItems = [
    {
      q: `放課後ばすけと${competitor.name}、どちらを選べばよいですか？`,
      a: `LINE連携・コミュニティ向けイベント予約・サブスク管理をまとめて使いたい場合は放課後ばすけが向いています。${competitor.tagline ? competitor.name + 'は' + competitor.tagline + 'が特徴です。' : ''}目的に合わせてお選びください。`,
    },
    {
      q: `${competitor.name}の決済手数料はいくらですか？`,
      a: competitor.plans[0]?.paymentFees[0]
        ? `${competitor.plans[0].planName}プランでは${competitor.plans[0].paymentFees[0].feeRate != null ? (parseFloat(String(competitor.plans[0].paymentFees[0].feeRate)) * 100).toFixed(2) + '%' : '要確認'}の手数料がかかります。詳細は公式サイトでご確認ください。`
        : `${competitor.name}の決済手数料は公式サイトでご確認ください。`,
    },
    {
      q: '放課後ばすけの料金はいくらですか？',
      a: 'フリープランは永久無料。スタンダード月額¥2,980（集客・サイト運営）、PROプラン月額¥6,980（LINE連携・COMIU PAY・サブスク管理）でご利用いただけます。',
    },
  ];

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `放課後ばすけ vs ${competitor.name}の比較【料金・機能・手数料】`,
    description: competitor.summary,
    dateModified: competitor.updatedAt,
    datePublished: competitor.createdAt,
    publisher: { '@type': 'Organization', name: '放課後ばすけ', url: 'https://comiu.jp' },
    author: { '@type': 'Organization', name: '放課後ばすけ編集部' },
  };

  const softwareJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: competitor.name,
    url: competitor.officialUrl,
    description: competitor.summary,
    applicationCategory: 'BusinessApplication',
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://comiu.jp/' },
      { '@type': 'ListItem', position: 2, name: '競合比較', item: 'https://comiu.jp/compare' },
      { '@type': 'ListItem', position: 3, name: competitor.name, item: `https://comiu.jp/compare/${slug}` },
    ],
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />

      <main className="max-w-5xl mx-auto px-4 py-10">
        <nav className="text-sm text-gray-500 mb-6">
          <Link href="/" className="hover:underline">ホーム</Link>
          <span className="mx-2">/</span>
          <Link href="/compare" className="hover:underline">競合比較</Link>
          <span className="mx-2">/</span>
          <span>{competitor.name}</span>
        </nav>

        {/* ヘッダー */}
        <div className="flex items-start gap-6 mb-6">
          {competitor.logoUrl && (
            <img src={competitor.logoUrl} alt={competitor.name} className="w-16 h-16 rounded-xl object-contain border" />
          )}
          <div>
            <h1 className="text-3xl font-bold mb-1">放課後ばすけ vs {competitor.name}</h1>
            <p className="text-gray-500 text-sm">料金・機能・決済手数料の徹底比較</p>
            {competitor.officialUrl && (
              <a href={competitor.officialUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-600 hover:underline">
                {competitor.name}公式サイト →
              </a>
            )}
          </div>
        </div>

        {/* 冒頭の明確な回答 */}
        <section className="bg-indigo-50 border border-indigo-100 rounded-xl p-6 mb-8">
          <h2 className="text-lg font-bold text-indigo-900 mb-3">結論：どちらを選ぶべきか？</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="bg-white rounded-lg p-4 border border-indigo-100">
              <p className="font-semibold text-indigo-700 mb-2">放課後ばすけが向いている人</p>
              <ul className="space-y-1 text-gray-700 list-disc list-inside">
                <li>LINE公式アカウントとの連携が必要</li>
                <li>イベント予約・事前決済・サブスクをまとめて管理したい</li>
                <li>コミュニティ・交流会・サークルの運営</li>
                <li>COMIU PAY（Stripe Connect）で安心して収益化したい</li>
              </ul>
            </div>
            <div className="bg-white rounded-lg p-4 border border-indigo-100">
              <p className="font-semibold text-gray-700 mb-2">{competitor.name}が向いている人</p>
              <p className="text-gray-600">
                {competitor.tagline ?? competitor.summary ?? '公式サイトでご確認ください。'}
              </p>
              {competitor.targetAudience && (
                <p className="text-xs text-gray-500 mt-2">対象: {competitor.targetAudience}</p>
              )}
            </div>
          </div>
        </section>

        {competitor.summary && (
          <section className="mb-8">
            <h2 className="text-xl font-bold mb-3">{competitor.name}とはどんなサービスか？</h2>
            <p className="text-gray-700 leading-relaxed">{competitor.summary}</p>
          </section>
        )}

        {/* 料金プラン比較 */}
        {competitor.plans.length > 0 && (
          <section className="mb-10">
            <h2 className="text-xl font-bold mb-4">{competitor.name}の料金プランはいくら？</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {competitor.plans.map((plan) => (
                <div key={plan.id} className="bg-white rounded-xl border p-5">
                  <div className="font-semibold mb-1">{plan.planName}</div>
                  {plan.monthlyFeeJpy != null && (
                    <div className="text-2xl font-bold text-gray-900">
                      ¥{plan.monthlyFeeJpy.toLocaleString()}<span className="text-sm font-normal text-gray-500">/月</span>
                      {!plan.taxIncluded && <span className="text-xs text-gray-400">（税抜）</span>}
                    </div>
                  )}
                  {plan.initialFeeJpy != null && (
                    <div className="text-sm text-gray-500">初期費用 ¥{plan.initialFeeJpy.toLocaleString()}</div>
                  )}
                  {plan.contractPeriod && <div className="text-xs text-gray-400 mt-1">契約期間: {plan.contractPeriod}</div>}
                  {plan.notes && <p className="text-xs text-gray-500 mt-2">{plan.notes}</p>}
                  {plan.paymentFees.length > 0 && (
                    <div className="mt-3 space-y-1 border-t pt-2">
                      <div className="text-xs font-medium text-gray-600">決済手数料</div>
                      {plan.paymentFees.map((fee) => (
                        <div key={fee.id} className="text-xs text-gray-500">
                          {fee.paymentMethod ?? fee.paymentType}:{' '}
                          {fee.feeRate != null ? `${(parseFloat(String(fee.feeRate)) * 100).toFixed(2)}%` : '要確認'}
                          {fee.fixedFeeJpy != null ? ` + ¥${fee.fixedFeeJpy}` : ''}
                          {fee.withdrawalFeeJpy != null ? ` 振込¥${fee.withdrawalFeeJpy}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                  {plan.sourceUrl && (
                    <a href={plan.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-500 hover:underline mt-2 block">
                      公式出典 →
                    </a>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 決済手数料シミュレーター */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">決済手数料を計算するといくら違う？</h2>
          <p className="text-sm text-gray-600 mb-4">
            実際の売上に対して各サービスの手数料がいくらかかるかシミュレーションできます。
          </p>
          <FeeSimulator applicationFeeRate={0.009} />
        </section>

        {/* 機能比較 */}
        {categories.length > 0 && (
          <section className="mb-10">
            <h2 className="text-xl font-bold mb-2">機能は何が違う？</h2>
            {Object.keys(featureMap).length > 0 && (
              <p className="text-sm text-gray-600 mb-4">
                調査した機能のうち、{competitor.name}が対応しているもの: <strong>{supportedFeatureCount}件</strong>、
                非対応: <strong>{unsupportedFeatureCount}件</strong>
              </p>
            )}
            <div className="space-y-6">
              {categories.map((cat) => (
                <div key={cat.id} className="bg-white rounded-xl border overflow-hidden">
                  <div className="px-6 py-3 bg-gray-50 border-b">
                    <h3 className="font-semibold text-gray-800">{cat.label}</h3>
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-gray-500 border-b">
                        <th className="text-left px-6 py-2 w-1/2">機能</th>
                        <th className="text-center px-4 py-2">放課後ばすけ</th>
                        <th className="text-center px-4 py-2">{competitor.name}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {cat.definitions.map((def) => {
                        const status = featureMap[def.key] ?? 'unconfirmed';
                        const note = featureNoteMap[def.key];
                        return (
                          <tr key={def.key} className="hover:bg-gray-50">
                            <td className="px-6 py-3">
                              <div>{def.label}</div>
                              {def.description && <div className="text-xs text-gray-400">{def.description}</div>}
                              {note && <div className="text-xs text-gray-400 italic">{note}</div>}
                            </td>
                            <td className="px-4 py-3 text-center text-green-600 font-bold">◯</td>
                            <td className={`px-4 py-3 text-center ${FEATURE_STATUS_COLORS[status]}`}>
                              {FEATURE_STATUS_LABELS[status]}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="px-6 py-2 bg-gray-50 border-t text-xs text-gray-400">
                    ◯ 対応 / ✕ 非対応 / △ 条件付き / ? 未確認
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* FAQ */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">よくある質問</h2>
          <div className="space-y-4">
            {faqItems.map((item) => (
              <div key={item.q} className="bg-white rounded-xl border p-5">
                <p className="font-semibold text-gray-900 mb-2">{item.q}</p>
                <p className="text-gray-600 text-sm leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 出典・更新情報 */}
        <footer className="text-xs text-gray-400 border-t pt-4 space-y-1">
          {competitor.surveyedAt && (
            <p>調査日: {new Date(competitor.surveyedAt).toLocaleDateString('ja-JP')}</p>
          )}
          <p>最終更新: {new Date(competitor.updatedAt).toLocaleDateString('ja-JP')}</p>
          {competitor.officialUrl && (
            <p>
              情報源:{' '}
              <a href={competitor.officialUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-600">
                {competitor.name}公式サイト
              </a>
            </p>
          )}
          <p className="mt-2 text-gray-300">
            ※ 掲載情報は調査時点のものです。最新情報は各社公式サイトでご確認ください。
          </p>
        </footer>

        {/* 関連比較リンク */}
        <div className="mt-8">
          <Link href="/compare" className="text-sm text-indigo-600 hover:underline">← 競合比較一覧に戻る</Link>
        </div>
      </main>
    </>
  );
}

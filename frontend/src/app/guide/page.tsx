import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { API_URL, SITE_URL } from '@/lib/config';
import { buildCategoryAreaPath } from '@/lib/lpTags';

export const revalidate = 60;

type OfficialArticle = {
  id: string;
  title: string;
  slug: string;
  excerpt?: string | null;
  category?: string | null;
  areaTags?: string[];
  targetKeyword?: string | null;
  publishedAt?: string | null;
};

export const metadata: Metadata = {
  title: 'サークル・イベント運営ガイド｜バドミントン・バスケ・インカレ',
  description: 'バドミントン・バスケ・インカレサークルの探し方、参加費・活動場所・一人参加率など、COMIU公式の情報記事をまとめています。',
  alternates: { canonical: `${SITE_URL}/guide` },
  openGraph: {
    title: 'サークル・イベント運営ガイド｜バドミントン・バスケ・インカレ | COMIU',
    description: 'バドミントン・バスケ・インカレサークルの探し方、参加費・活動場所・一人参加率など、COMIU公式の情報記事をまとめています。',
    url: `${SITE_URL}/guide`,
    type: 'website',
    locale: 'ja_JP',
    images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image' as const,
    images: [`${SITE_URL}/opengraph-image`],
  },
};

async function fetchArticles(): Promise<OfficialArticle[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/official-articles?limit=120`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

export default async function GuidePage() {
  const articles = await fetchArticles();
  const categories = Array.from(new Set(articles.map((a) => a.category).filter(Boolean))) as string[];
  const areas = Array.from(new Set(articles.flatMap((a) => a.areaTags ?? [])));
  const guideUrl = `${SITE_URL}/guide`;
  const description = metadata.description as string;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}#website`,
        url: SITE_URL,
        name: 'COMIU',
        inLanguage: 'ja',
      },
      {
        '@type': 'CollectionPage',
        '@id': `${guideUrl}#webpage`,
        url: guideUrl,
        name: 'サークル・イベント運営ガイド',
        description,
        inLanguage: 'ja',
        isPartOf: { '@id': `${SITE_URL}#website` },
        mainEntity: { '@id': `${guideUrl}#itemlist` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${guideUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'ガイド', item: guideUrl },
        ],
      },
      {
        '@type': 'ItemList',
        '@id': `${guideUrl}#itemlist`,
        name: 'COMIUガイド記事一覧',
        numberOfItems: articles.length,
        itemListElement: articles.map((article, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: article.title,
          url: `${SITE_URL}/guide/${article.slug}`,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'サークルの立ち上げ方を教えてください',
            acceptedAnswer: { '@type': 'Answer', text: 'コンセプト設定・参加者募集・予約管理の3ステップが基本です。COMIUを使えばLINE予約・参加費管理・リマインドを無料で自動化できます。詳しくはガイド記事をご覧ください。' },
          },
          {
            '@type': 'Question',
            name: 'COMIUを使うとどんなことができますか？',
            acceptedAnswer: { '@type': 'Answer', text: 'イベント予約・LINE自動リマインド・参加費管理・ポータル掲載を一括で管理できます。主催者はスマートフォンだけで運営でき、参加者はLINEから簡単に予約できます。' },
          },
          {
            '@type': 'Question',
            name: '集客を自動化する方法はありますか？',
            acceptedAnswer: { '@type': 'Answer', text: 'COMIUに登録すると検索ポータルに掲載され、SEO経由で参加者が自然に集まります。さらにLINEリマインドでリピーターが増え、口コミによる自然な集客も期待できます。' },
          },
          {
            '@type': 'Question',
            name: '東京のバドミントンサークルの探し方を教えてください',
            acceptedAnswer: { '@type': 'Answer', text: 'COMIUポータルの「バドミントン」カテゴリーページ（comiu.link/find/badminton）から探せます。初心者歓迎・一人参加率・参加費・活動エリアでしぼり込めます。' },
          },
          {
            '@type': 'Question',
            name: '東京で上京後に友達を作る方法はありますか？',
            acceptedAnswer: { '@type': 'Answer', text: '東京で上京後に友達を作る方法として、スポーツサークルへの参加が効果的です。COMIUでは一人参加率の高いバドミントン・バスケ・社会人サークルを掲載しており、初参加でも安心して参加できます。' },
          },
        ],
      },
    ],
  };

  return (
    <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    <main className="min-h-screen bg-[#F7F8FA] text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <Image src="/icon.png" alt="" width={32} height={32} className="rounded-lg" />
            COMIU
          </Link>
          <nav className="ml-auto flex items-center gap-4 text-sm font-bold text-gray-500">
            <Link href="/organizers" className="hover:text-gray-900">主催者向け</Link>
            <Link href="/pricing" className="hover:text-gray-900">料金</Link>
          </nav>
        </div>
      </header>

      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-10">
          <p className="text-sm font-bold text-[#06C755]">COMIU GUIDE</p>
          <h1 className="mt-3 text-3xl font-bold">サークル・イベント運営ガイド</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-500">
            ブログを毎日更新する場所ではなく、検索から主催者に届く記事を丁寧にストックしていく場所です。
          </p>
          {(categories.length > 0 || areas.length > 0) && (
            <div className="mt-6 flex flex-wrap gap-2">
              {categories.map((category) => (
                <Link key={category} href={buildCategoryAreaPath(category)} className="rounded-full bg-[#06C755]/10 px-3 py-1 text-xs font-bold text-[#06C755] hover:bg-[#06C755]/20">
                  {category}
                </Link>
              ))}
              {areas.map((area) => (
                <Link key={area} href={`/guide/area/${encodeURIComponent(area)}`} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600 hover:bg-gray-200">
                  {area}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-8">
        {articles.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center text-sm text-gray-400">
            公開中の記事がありません。
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {articles.map((article) => (
              <Link key={article.id} href={`/guide/${article.slug}`} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex flex-wrap items-center gap-2">
                  {article.category && <span className="rounded-full bg-[#06C755]/10 px-2 py-0.5 text-[11px] font-bold text-[#06C755]">{article.category}</span>}
                  {(article.areaTags ?? []).map((area) => (
                    <span key={area} className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-600">{area}</span>
                  ))}
                  {article.targetKeyword && <span className="truncate text-[11px] text-gray-400">{article.targetKeyword}</span>}
                </div>
                <h2 className="mt-3 line-clamp-2 text-lg font-bold leading-7">{article.title}</h2>
                {article.excerpt && <p className="mt-3 line-clamp-3 text-sm leading-7 text-gray-500">{article.excerpt}</p>}
                <p className="mt-5 text-xs font-bold text-gray-400">記事を読む</p>
              </Link>
            ))}
          </div>
        )}

        {/* Category links to /find */}
        <div className="mt-10 rounded-xl border border-[#06C755]/20 bg-[#06C755]/5 px-6 py-8">
          <p className="text-base font-bold text-gray-900 mb-4">カテゴリー別にサークルを探す</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'バドミントン', slug: 'badminton' },
              { label: 'バスケ', slug: 'basket' },
              { label: 'インカレサークル', slug: 'inkare' },
              { label: '社会人サークル', slug: 'shakaijin' },
            ].map((cat) => (
              <Link
                key={cat.slug}
                href={`/find/${cat.slug}`}
                className="rounded-lg border border-[#06C755]/30 bg-white px-4 py-3 text-sm font-bold text-[#06C755] hover:bg-[#06C755]/5 transition text-center"
              >
                {cat.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ section */}
      <section className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-10">
          <h2 className="text-lg font-bold text-gray-900 mb-5">よくある質問</h2>
          <div className="flex flex-col gap-3">
            {[
              { q: 'サークルの立ち上げ方を教えてください', a: 'コンセプト設定・参加者募集・予約管理の3ステップが基本です。COMIUを使えばLINE予約・参加費管理・リマインドを無料で自動化できます。詳しくはガイド記事をご覧ください。' },
              { q: 'COMIUを使うとどんなことができますか？', a: 'イベント予約・LINE自動リマインド・参加費管理・ポータル掲載を一括で管理できます。主催者はスマートフォンだけで運営でき、参加者はLINEから簡単に予約できます。' },
              { q: '集客を自動化する方法はありますか？', a: 'COMIUに登録すると検索ポータルに掲載され、SEO経由で参加者が自然に集まります。さらにLINEリマインドでリピーターが増え、口コミによる自然な集客も期待できます。' },
            ].map((item, i) => (
              <details key={i} className="group rounded-xl border border-gray-200 bg-white px-5 py-4">
                <summary className="flex cursor-pointer items-center justify-between font-bold text-gray-900 text-sm">
                  {item.q}
                  <span className="ml-2 shrink-0 text-gray-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <p className="mt-3 text-sm leading-7 text-gray-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
    </>
  );
}

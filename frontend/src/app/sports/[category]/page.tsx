import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';

import { API_URL, SITE_URL } from '@/lib/config';

export const revalidate = 60;

type PortalTenant = {
  id: string;
  code: string | null;
  name: string;
  lineDisplayName: string | null;
  linePictureUrl: string | null;
  iconUrl: string | null;
  description: string | null;
  activityTags: string[];
  tenantAttributes: string[];
  typeTags: string[];
  portalCategory: string | null;
  tenantAreaTags: string[];
  plan: string;
  soloParticipationRate: number | null;
  skillLevel: number | null;
};

type CategoryMeta = {
  slug: string;
  portalCategory: string | null;
  label: string;
  shortLabel?: string;
  title: string;
  description: string;
  intro: string;
  searchTags: string[];
  index: boolean;
};

const CATEGORY_META: Record<string, CategoryMeta> = {
  badminton: {
    slug: 'badminton',
    portalCategory: 'バドミントン',
    label: 'バドミントン',
    title: '東京バドミントンサークル・個人参加歓迎【初心者〜経験者】',
    description:
      '東京のバドミントンサークルをCOMIUで探せます。初心者歓迎・ラケット貸出あり・一人参加OK。実際の参加者データで比較できます。',
    intro:
      '初心者から経験者まで参加できる東京のバドミントンコミュニティを掲載しています。ラケット貸出あり・一人参加歓迎のサークルを中心に紹介します。',
    searchTags: ['初心者歓迎', 'ラケット貸出あり', '個人参加型'],
    index: true,
  },
  basketball: {
    slug: 'basketball',
    portalCategory: 'バスケ',
    label: 'バスケ',
    title: '東京バスケサークル・個人参加歓迎【初心者〜社会人】',
    description:
      '東京のバスケサークルをCOMIUで探せます。初心者歓迎・一人参加OK・社会人向け。実際の参加者データで比較できます。',
    intro:
      '初心者から社会人経験者まで参加できる東京のバスケコミュニティを掲載しています。一人参加歓迎のサークルを中心に紹介します。',
    searchTags: ['初心者歓迎', '個人参加型'],
    index: true,
  },
  incircle: {
    slug: 'incircle',
    portalCategory: 'インカレサークル',
    label: 'インカレサークル',
    shortLabel: 'インカレ',
    title: '東京インカレサークル・友達作り・一人参加歓迎',
    description:
      '東京のインカレサークルをCOMIUで探せます。大学を超えた友達作り・一人参加OK・出会いの場。実際の参加者データで比較できます。',
    intro:
      '大学の垣根を超えて参加できる東京のインカレサークルを掲載しています。友達作り・新しいつながりを求める学生に向いています。',
    searchTags: ['個人参加型'],
    index: true,
  },
  shakaijin: {
    slug: 'shakaijin',
    portalCategory: '社会人サークル',
    label: '社会人サークル',
    shortLabel: '社会人',
    title: '東京社会人サークル・友達作り・趣味でつながる',
    description: '東京の社会人サークルをCOMIUで探せます。友達作り・趣味・一人参加OK。実際の参加者データで比較できます。',
    intro: '社会人向けの東京のサークルを掲載しています。友達作り・新しい趣味・つながりを求める社会人に向いています。',
    searchTags: ['個人参加型'],
    index: false,
  },
  // 以下は旧カテゴリーのため NOINDEX
  futsal: {
    slug: 'futsal',
    portalCategory: null,
    label: 'フットサル',
    title: 'フットサルサークル 東京',
    description: '東京のフットサルサークル・交流イベントを探せます。',
    intro: '東京で20代向けのフットサルサークル・交流イベントを探せます。',
    searchTags: [],
    index: false,
  },
  volleyball: {
    slug: 'volleyball',
    portalCategory: null,
    label: 'バレー',
    title: 'バレーサークル 東京',
    description: '東京のバレーサークル・交流イベントを探せます。',
    intro: '東京で20代向けのバレーサークル・交流イベントを探せます。',
    searchTags: [],
    index: false,
  },
  tabletennis: {
    slug: 'tabletennis',
    portalCategory: null,
    label: '卓球',
    title: '卓球サークル 東京',
    description: '東京の卓球サークル・交流イベントを探せます。',
    intro: '東京で20代向けの卓球サークル・交流イベントを探せます。',
    searchTags: [],
    index: false,
  },
};

async function fetchPortalTenants(): Promise<PortalTenant[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/portal-tenants`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

function excerpt(text: string | null, len = 100): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export function generateStaticParams() {
  return Object.keys(CATEGORY_META).map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = CATEGORY_META[category];
  if (!meta) return {};

  if (!meta.index) {
    return {
      title: meta.title,
      robots: { index: false, follow: true },
    };
  }

  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: `${SITE_URL}/sports/${category}` },
    openGraph: {
      title: `${meta.title} | COMIU`,
      description: meta.description,
      url: `${SITE_URL}/sports/${category}`,
      locale: 'ja_JP',
      type: 'website',
      images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${meta.title} | COMIU`,
      description: meta.description,
      images: [`${SITE_URL}/opengraph-image`],
    },
  };
}

export default async function SportsCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ tag?: string }>;
}) {
  const { category } = await params;
  const { tag: rawTag } = await searchParams;
  const meta = CATEGORY_META[category];
  if (!meta) notFound();

  const allTenants = await fetchPortalTenants();

  // Show minimal page only for legacy categories with no portalCategory
  if (!meta.portalCategory) {
    return (
      <main className="min-h-screen bg-[#F7F8FA]">
        <header className="border-b border-gray-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4">
            <Link href="/" className="font-bold text-gray-900">COMIU</Link>
            <nav className="ml-auto flex items-center gap-4 text-sm font-bold text-gray-500">
              <Link href="/find" className="hover:text-gray-900">すべてのサークル</Link>
            </nav>
          </div>
        </header>
        <section className="mx-auto max-w-2xl px-5 py-16 text-center">
          <p className="text-sm font-bold text-[#06C755]">{meta.label}</p>
          <h1 className="mt-3 text-2xl font-bold text-gray-900">{meta.intro}</h1>
          <p className="mt-4 text-sm leading-7 text-gray-500">
            現在、{meta.label}のサークルは準備中です。<br />
            バドミントン・バスケ・インカレサークルを掲載中です。近日公開予定のカテゴリーもあります。
          </p>
          <Link
            href="/find"
            className="mt-8 inline-flex rounded-lg bg-[#06C755] px-6 py-3 text-sm font-bold text-white hover:opacity-90"
          >
            サークルを探す
          </Link>
        </section>
      </main>
    );
  }

  const activeTag = meta.searchTags.includes(rawTag ?? '') ? rawTag! : null;

  const filtered = allTenants.filter((t) => {
    if (meta.portalCategory && t.portalCategory !== meta.portalCategory) return false;
    if (activeTag && !t.tenantAttributes.includes(activeTag)) return false;
    return true;
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: meta.title,
    description: meta.description,
    url: `${SITE_URL}/sports/${category}`,
    inLanguage: 'ja',
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <main className="min-h-screen bg-[#F7F8FA] text-gray-900">
        {/* Header */}
        <header className="border-b border-gray-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4">
            <Link href="/" className="flex items-center gap-2 font-bold">
              COMIU
            </Link>
            <nav className="ml-auto flex items-center gap-5 text-sm font-bold text-gray-500">
              <Link href="/sports/badminton" className={`hover:text-gray-900 ${category === 'badminton' ? 'text-gray-900' : ''}`}>バドミントン</Link>
              <Link href="/sports/basketball" className={`hover:text-gray-900 ${category === 'basketball' ? 'text-gray-900' : ''}`}>バスケ</Link>
              <Link href="/sports/incircle" className={`hover:text-gray-900 ${category === 'incircle' ? 'text-gray-900' : ''}`}>インカレ</Link>
              <Link href="/sports/shakaijin" className={`hidden lg:inline hover:text-gray-900 ${category === 'shakaijin' ? 'text-gray-900' : ''}`}>社会人</Link>
              <Link
                href="/register"
                className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-bold text-white hover:opacity-90"
              >
                登録
              </Link>
            </nav>
          </div>
        </header>

        {/* Hero */}
        <section className="border-b border-gray-200 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
            <nav className="flex items-center gap-2 text-xs text-gray-400">
              <Link href="/" className="hover:underline">COMIU</Link>
              <span>›</span>
              <Link href="/find" className="hover:underline">サークルを探す</Link>
              <span>›</span>
              <span className="text-gray-600">{meta.label}</span>
            </nav>
            <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">
              {meta.shortLabel ?? meta.label}サークルを探す
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-500">
              {meta.intro}
            </p>

            {/* Search tag filter */}
            {meta.searchTags.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-xs font-bold text-gray-400 uppercase tracking-wide">絞り込み</p>
                <div className="flex flex-wrap gap-2 text-sm">
                  <Link
                    href={`/sports/${category}`}
                    className={`rounded-full px-4 py-1.5 font-medium transition ${!activeTag ? 'bg-[#06C755] text-white' : 'border border-gray-200 bg-white text-gray-600 hover:border-[#06C755]'}`}
                  >
                    すべて
                  </Link>
                  {meta.searchTags.map((t) => (
                    <Link
                      key={t}
                      href={activeTag === t ? `/sports/${category}` : `/sports/${category}?tag=${encodeURIComponent(t)}`}
                      className={`rounded-full px-4 py-1.5 font-medium transition ${activeTag === t ? 'bg-gray-800 text-white' : 'border border-gray-200 bg-white text-gray-600 hover:border-gray-800'}`}
                    >
                      {t}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Club list */}
        <section className="mx-auto max-w-6xl px-5 py-8">
          <p className="mb-4 text-sm text-gray-400">
            {filtered.length}件のサークル{activeTag ? ` ／ ${activeTag}` : ''}
          </p>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center">
              <p className="text-sm text-gray-400">
                {activeTag ? `「${activeTag}」に該当するサークルはまだありません。` : 'このカテゴリーのサークルはまだありません。'}
              </p>
              <Link
                href="/find"
                className="mt-5 inline-flex rounded-lg bg-[#06C755] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
              >
                すべてのサークルを見る
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((t) => {
                const imgSrc = t.linePictureUrl ?? t.iconUrl;
                return (
                  <Link
                    key={t.id}
                    href={`/e/${t.code}`}
                    className="group flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div className="flex items-center gap-3">
                      {imgSrc ? (
                        <img src={imgSrc} alt={t.name} className="h-12 w-12 rounded-xl object-cover" />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#06C755]/10 text-lg font-bold text-[#06C755]">
                          {(t.lineDisplayName ?? t.name).slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-bold text-gray-900">{t.lineDisplayName ?? t.name}</p>
                        <p className="mt-0.5 truncate text-xs text-gray-400">{meta.label}</p>
                      </div>
                    </div>
                    {t.description && (
                      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-7 text-gray-500">
                        {excerpt(t.description, 120)}
                      </p>
                    )}
                    {t.tenantAttributes.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {t.tenantAttributes.slice(0, 3).map((a) => (
                          <span key={a} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                    {t.tenantAreaTags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {t.tenantAreaTags.slice(0, 2).map((a) => (
                          <span key={a} className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-500">
                            📍 {a}
                          </span>
                        ))}
                      </div>
                    )}
                    {(t.soloParticipationRate != null || t.skillLevel != null) && (
                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-500">
                        {t.soloParticipationRate != null && (
                          <span>👤 一人参加率 <strong className="text-gray-700">{t.soloParticipationRate}%</strong></span>
                        )}
                        {t.skillLevel != null && (
                          <span>⭐ レベル <strong className="text-gray-700">{t.skillLevel}/5</strong></span>
                        )}
                      </div>
                    )}
                    <p className="mt-4 text-xs font-bold text-[#06C755] group-hover:underline">
                      詳細を見る →
                    </p>
                  </Link>
                );
              })}
            </div>
          )}

          {/* CTA */}
          <div className="mt-10 rounded-xl border border-[#06C755]/20 bg-[#06C755]/5 px-6 py-8 text-center">
            <p className="text-lg font-bold text-gray-900">
              {meta.label}のサークルを運営していますか？
            </p>
            <p className="mt-2 text-sm leading-7 text-gray-600">
              COMIUに無料登録すると、このページに掲載されて参加者が見つけやすくなります。
              予約受付・LINEリマインド・参加費管理もまとめて管理できます。
            </p>
            <Link
              href="/register"
              className="mt-5 inline-flex rounded-lg bg-[#06C755] px-6 py-3 text-sm font-bold text-white hover:opacity-90"
            >
              無料でサークルを登録する
            </Link>
          </div>

          {/* Category nav */}
          <div className="mt-8 flex flex-wrap justify-center gap-3 text-sm">
            {(['badminton', 'basketball', 'incircle', 'shakaijin'] as const)
              .filter((c) => c !== category)
              .map((c) => (
                <Link key={c} href={`/sports/${c}`} className="rounded-full border border-gray-200 bg-white px-4 py-2 font-medium text-gray-600 hover:border-[#06C755] hover:text-[#06C755]">
                  {CATEGORY_META[c].label}のサークルを探す →
                </Link>
              ))}
            <Link href="/find" className="rounded-full border border-gray-200 bg-white px-4 py-2 font-medium text-gray-600 hover:border-[#06C755] hover:text-[#06C755]">
              すべてのサークルを見る →
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}

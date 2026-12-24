import type { Metadata } from 'next';
import Link from 'next/link';

import { SITE_URL, API_URL, OFFICIAL_LINE_URL, SUPPORT_EMAIL } from '@/lib/config';
import { TopSearchBar } from '@/components/TopSearchBar';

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

type PickupItem = {
  id: string;
  itemType: string;
  itemId: string | null;
  sortOrder: number;
  tenant: { id: string; code: string | null; name: string; linePictureUrl: string | null; iconUrl: string | null } | null;
};

async function fetchPortalTenants(): Promise<PortalTenant[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/portal-tenants`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

type OfficialArticleSummary = {
  slug: string;
  title: string;
  category: string | null;
  excerpt: string | null;
};

async function fetchLatestArticles(): Promise<OfficialArticleSummary[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/official-articles?limit=4`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

async function fetchPickupItems(): Promise<PickupItem[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/pickup-items`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

function excerpt(text: string | null, len = 55): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export const metadata: Metadata = {
  title: '東京のインカレサークル探し・予約｜COMIU',
  description:
    '東京のインカレサークルを探してLINEで予約。バドミントン・バスケ・社会人サークルも掲載。初心者歓迎・一人参加OKの団体を比較して、そのまま参加申込まで完結。',
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: '東京のインカレサークル探し・予約｜COMIU',
    description: '東京のインカレサークルを探してLINEで予約。初心者歓迎・一人参加OKの団体を比較して、そのまま参加申込まで完結。',
    url: SITE_URL,
    locale: 'ja_JP',
    type: 'website',
    images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '東京のインカレサークル探し・予約｜COMIU',
    description: '東京のインカレサークルを探してLINEで予約。バドミントン・バスケ・社会人サークルも。初心者歓迎・一人参加OKの団体を比較できます。',
    images: [`${SITE_URL}/opengraph-image`],
  },
};

const CATEGORIES = [
  {
    slug: 'badminton',
    label: 'バドミントン',
    gradient: 'from-[#14532d] to-[#052e16]',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="h-10 w-10 text-white/90" aria-hidden="true">
        <circle cx="24" cy="16" r="8" stroke="currentColor" strokeWidth="2" fill="none"/>
        <line x1="24" y1="24" x2="24" y2="42" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
        <line x1="16" y1="8" x2="24" y2="16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <line x1="32" y1="8" x2="24" y2="16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <line x1="16" y1="24" x2="24" y2="16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <line x1="32" y1="24" x2="24" y2="16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    slug: 'basket',
    label: 'バスケ',
    gradient: 'from-[#7c2d12] to-[#431407]',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="h-10 w-10 text-white/90" aria-hidden="true">
        <circle cx="24" cy="24" r="14" stroke="currentColor" strokeWidth="2" fill="none"/>
        <path d="M10 24h28" stroke="currentColor" strokeWidth="1.8"/>
        <path d="M24 10v28" stroke="currentColor" strokeWidth="1.8"/>
        <path d="M14 14.5a12 12 0 0 1 10 9.5" stroke="currentColor" strokeWidth="1.8" fill="none"/>
        <path d="M34 14.5a12 12 0 0 0-10 9.5" stroke="currentColor" strokeWidth="1.8" fill="none"/>
        <path d="M14 33.5a12 12 0 0 0 10-9.5" stroke="currentColor" strokeWidth="1.8" fill="none"/>
        <path d="M34 33.5a12 12 0 0 1-10-9.5" stroke="currentColor" strokeWidth="1.8" fill="none"/>
      </svg>
    ),
  },
  {
    slug: 'inkare',
    label: 'インカレ',
    gradient: 'from-[#1e3a8a] to-[#172554]',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="h-10 w-10 text-white/90" aria-hidden="true">
        <path d="M24 11L7 20l17 9 17-9-17-9z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="none"/>
        <path d="M14 25.5v9c0 2.5 4.5 5 10 5s10-2.5 10-5v-9" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="none"/>
        <line x1="41" y1="20" x2="41" y2="30" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <circle cx="41" cy="32" r="1.5" fill="currentColor"/>
      </svg>
    ),
  },
  {
    slug: 'shakaijin',
    label: '社会人',
    gradient: 'from-[#5b21b6] to-[#2e1065]',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="h-10 w-10 text-white/90" aria-hidden="true">
        <circle cx="18" cy="16" r="5" stroke="currentColor" strokeWidth="2" fill="none"/>
        <path d="M8 38c0-6 4.5-10 10-10s10 4 10 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none"/>
        <circle cx="32" cy="16" r="4" stroke="currentColor" strokeWidth="1.8" fill="none"/>
        <path d="M28 38c0-5 2.5-8 6-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
      </svg>
    ),
  },
] as const;

export default async function TopPage() {
  const [allTenants, pickupItems, latestArticles] = await Promise.all([
    fetchPortalTenants(),
    fetchPickupItems(),
    fetchLatestArticles(),
  ]);

  const pickupTenants = pickupItems
    .filter((p) => p.itemType === 'tenant' && p.tenant)
    .slice(0, 8)
    .map((p) => p.tenant!);

  const featured = pickupTenants.length > 0
    ? allTenants.filter((t) => pickupTenants.some((p) => p.id === t.id))
    : allTenants.filter((t) => t.portalCategory).slice(0, 8);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'COMIU',
        url: SITE_URL,
        inLanguage: 'ja',
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/find?cat={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Organization',
        name: 'COMIU',
        url: SITE_URL,
        logo: `${SITE_URL}/icon.png`,
        sameAs: [OFFICIAL_LINE_URL],
        description: '東京のインカレサークル・バドミントン・バスケ・社会人サークルを探してLINEで参加予約できるサービスです。',
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: SUPPORT_EMAIL,
          url: OFFICIAL_LINE_URL,
          availableLanguage: ['ja'],
        },
      },
      {
        '@type': 'SiteNavigationElement',
        name: 'メインナビゲーション',
        hasPart: [
          { '@type': 'WebPage', name: 'バドミントンサークル', url: `${SITE_URL}/find/badminton` },
          { '@type': 'WebPage', name: 'バスケサークル', url: `${SITE_URL}/find/basket` },
          { '@type': 'WebPage', name: 'インカレサークル', url: `${SITE_URL}/find/inkare` },
          { '@type': 'WebPage', name: '社会人サークル', url: `${SITE_URL}/find/shakaijin` },
          { '@type': 'WebPage', name: 'サークルを探す', url: `${SITE_URL}/find` },
          { '@type': 'WebPage', name: 'ガイド', url: `${SITE_URL}/guide` },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'COMIUとは何ですか？',
            acceptedAnswer: { '@type': 'Answer', text: 'COMIUは東京のインカレサークルを探してLINEで参加予約できるサービスです。インカレサークル・バドミントン・バスケ・社会人サークルなど、初心者歓迎・一人参加OKの団体を一覧で比較し、そのまま参加申込まで完結できます。' },
          },
          {
            '@type': 'Question',
            name: '東京のインカレサークルを探すには？',
            acceptedAnswer: { '@type': 'Answer', text: 'COMIUのインカレサークル検索ページ（comiu.link/find/inkare）から、東京のインカレサークルをカテゴリー別に探せます。一人参加率・競技レベルなどのデータで自分に合ったサークルを見つけてLINEで予約できます。' },
          },
          {
            '@type': 'Question',
            name: '1人でサークルに参加しても大丈夫ですか？',
            acceptedAnswer: { '@type': 'Answer', text: 'はい。COMIUに掲載しているサークルは一人参加率データを公開しています。個人参加率が高いサークルは、友達なしでも参加しやすい雰囲気です。上京したての方や「友達を作りたい」という社会人・学生に多く利用されています。' },
          },
          {
            '@type': 'Question',
            name: 'サークルへの参加費はいくらですか？',
            acceptedAnswer: { '@type': 'Answer', text: '東京のスポーツサークルは1回あたり500〜2,000円程度が一般的です。バドミントンなど用具が必要なスポーツは体育館代・用具レンタル込みで1,000〜1,500円が相場です。各サークルのページで参加費を確認できます。' },
          },
          {
            '@type': 'Question',
            name: '上京したての社会人が友達を作るには？',
            acceptedAnswer: { '@type': 'Answer', text: '東京で上京後に友達を作る方法として、スポーツサークルへの参加が効果的です。COMIUでは一人参加率が高いバドミントン・バスケの社会人サークルを掲載しており、初参加でも自然に馴染める環境です。LINEで気軽に問い合わせができます。' },
          },
          {
            '@type': 'Question',
            name: 'インカレサークルは大学生以外でも参加できますか？',
            acceptedAnswer: { '@type': 'Answer', text: '多くのインカレサークルは大学生を対象としています。ただしCOMIUでは大学生向け・社会人向けそれぞれのカテゴリーで検索できるので、自分の状況に合ったサークルを見つけられます。' },
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <main className="relative min-h-screen" style={{ background: '#0C0C14' }}>

        {/* ── Header (absolute over hero) ── */}
        <header className="absolute top-0 left-0 right-0 z-20">
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-5">
            <Link href="/" className="text-base font-bold text-white tracking-tight">
              COMIU
            </Link>
            <nav className="ml-auto flex items-center gap-5">
              <Link href="/find/badminton" className="hidden lg:inline text-sm font-medium text-white/60 hover:text-white transition-colors">バドミントン</Link>
              <Link href="/find/basket" className="hidden lg:inline text-sm font-medium text-white/60 hover:text-white transition-colors">バスケ</Link>
              <Link href="/find/inkare" className="hidden lg:inline text-sm font-medium text-white/60 hover:text-white transition-colors">インカレ</Link>
              <Link href="/find/shakaijin" className="hidden lg:inline text-sm font-medium text-white/60 hover:text-white transition-colors">社会人</Link>
              <Link href="/find" className="text-sm font-medium text-white/60 hover:text-white transition-colors">すべて</Link>
              <Link
                href="/register"
                className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors"
              >
                登録
              </Link>
            </nav>
          </div>
        </header>

        {/* ── Hero ── */}
        <section
          className="relative overflow-hidden"
          style={{ height: '95svh', minHeight: '600px', maxHeight: '960px' }}
        >
          <img
            src="/newcomiu/comiu-hero-q85.webp"
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            loading="eager"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: 'center 12%' }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(10,4,2,0.97) 0%, rgba(10,4,2,0.70) 25%, rgba(10,4,2,0.18) 55%, rgba(10,4,2,0) 75%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, rgba(10,4,2,0.3) 0%, rgba(10,4,2,0) 40%, rgba(10,4,2,0) 60%, rgba(10,4,2,0.2) 100%)',
            }}
          />
          <div className="absolute bottom-0 left-0 px-6 pb-10 sm:px-10 sm:pb-16 max-w-xl">
            <p className="mb-4 text-xs font-semibold tracking-widest text-white/45 uppercase">Tokyo Circle Search</p>
            <h1
              className="font-bold text-white"
              style={{
                fontSize: 'clamp(2.4rem, 7vw, 4.4rem)',
                lineHeight: 1.12,
                letterSpacing: '-0.03em',
                textShadow: '0 2px 32px rgba(0,0,0,0.5)',
              }}
            >
              東京のインカレ、
              <br />
              ここで見つかる。
            </h1>
            <p
              className="mt-4 text-white/60"
              style={{ fontSize: 'clamp(0.88rem, 2.2vw, 1.05rem)', fontWeight: 400, lineHeight: 1.6 }}
            >
              初心者歓迎・一人参加OK。<br className="sm:hidden" />LINEでかんたん予約。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {['初心者歓迎', '一人参加OK', 'LINEで予約'].map((tag) => (
                <span
                  key={tag}
                  className="rounded-full px-3 py-1 text-xs font-semibold text-white/70"
                  style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)' }}
                >
                  {tag}
                </span>
              ))}
            </div>
            <div className="mt-6 flex gap-3 flex-wrap">
              <Link
                href="/find/inkare"
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-bold text-white transition hover:brightness-110"
                style={{ background: '#06C755' }}
              >
                インカレを探す
              </Link>
              <Link
                href="/find"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 text-sm font-medium text-white/80 backdrop-blur-sm transition hover:bg-white/10"
              >
                全カテゴリー
              </Link>
            </div>
          </div>
        </section>

        {/* ── Search bar ── */}
        <section style={{ background: 'linear-gradient(to bottom, #0a0402, #0C0C14)' }} className="px-4 py-8 sm:px-6 sm:py-10">
          <div className="mx-auto max-w-xl">
            <p className="mb-3 text-center text-xs text-white/35">サークル名・スポーツ・エリアで検索</p>
            <TopSearchBar />
          </div>
        </section>

        {/* ── Category tiles ── */}
        <section style={{ background: '#0C0C14' }} className="px-4 pb-10 sm:px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="mb-5 text-[11px] font-bold tracking-[0.15em] text-white/30 uppercase">
              カテゴリーから探す
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {CATEGORIES.map((cat) => (
                <Link
                  key={cat.slug}
                  href={`/find/${cat.slug}`}
                  className={`group relative flex flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-br ${cat.gradient} transition hover:scale-[1.02] hover:brightness-110`}
                  style={{ aspectRatio: '1 / 1', padding: '1.5rem' }}
                >
                  <div className="absolute inset-0 opacity-0 transition group-hover:opacity-100" style={{ background: 'rgba(255,255,255,0.06)' }} />
                  <div style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.4))' }}>{cat.icon}</div>
                  <span className="text-sm font-bold text-white drop-shadow-sm">{cat.label}</span>
                  <span className="text-[10px] text-white/50 font-medium">探す →</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── Club listing ── */}
        {featured.length > 0 && (
          <section style={{ background: '#111118' }} className="px-4 py-10 sm:px-6">
            <div className="mx-auto max-w-6xl">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-[11px] font-bold tracking-[0.15em] text-white/30 uppercase">
                  掲載サークル一覧
                </h2>
                <Link
                  href="/find"
                  className="text-xs font-bold text-[#06C755] hover:underline"
                >
                  すべて見る →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {featured.slice(0, 8).map((t) => {
                  const imgSrc = t.linePictureUrl ?? t.iconUrl;
                  return (
                    <Link
                      key={t.id}
                      href={`/e/${t.code}`}
                      className="group flex flex-col overflow-hidden rounded-2xl transition hover:brightness-105"
                      style={{ background: '#1A1A24' }}
                    >
                      {/* 4:5 portrait */}
                      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '4 / 5' }}>
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={t.name}
                            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div
                            className="absolute inset-0 flex items-center justify-center text-5xl font-black text-white/20"
                            style={{ background: 'linear-gradient(135deg, #1f2937, #111827)' }}
                          >
                            {(t.lineDisplayName ?? t.name).slice(0, 1)}
                          </div>
                        )}
                        {/* Category badge */}
                        {t.portalCategory && (
                          <span
                            className="absolute bottom-2 left-2 rounded-full px-2.5 py-1 text-[10px] font-bold text-white"
                            style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)' }}
                          >
                            {t.portalCategory}
                          </span>
                        )}
                      </div>
                      {/* Card body */}
                      <div className="px-3 py-3">
                        <p className="truncate text-sm font-bold text-white/90">
                          {t.lineDisplayName ?? t.name}
                        </p>
                        {t.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/35">
                            {excerpt(t.description)}
                          </p>
                        )}
                        {t.tenantAttributes.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {t.tenantAttributes.slice(0, 2).map((a) => (
                              <span
                                key={a}
                                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                                style={{ background: 'rgba(6,199,85,0.12)', color: '#06C755' }}
                              >
                                {a}
                              </span>
                            ))}
                          </div>
                        )}
                        {(t.soloParticipationRate != null || t.skillLevel != null) && (
                          <div className="mt-2 flex gap-2 text-[10px] text-white/35">
                            {t.soloParticipationRate != null && (
                              <span>👤 {t.soloParticipationRate}%</span>
                            )}
                            {t.skillLevel != null && (
                              <span>⭐ {t.skillLevel}/5</span>
                            )}
                          </div>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ── Latest Guide Articles ── */}
        {latestArticles.length > 0 && (
          <section style={{ background: '#0C0C14' }} className="py-16">
            <div className="mx-auto max-w-6xl px-5">
              <h2 className="text-lg font-bold text-white/80 mb-6">COMIUガイド</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {latestArticles.map((a) => (
                  <Link
                    key={a.slug}
                    href={`/guide/${a.slug}`}
                    className="rounded-xl border border-white/8 bg-white/4 p-5 hover:bg-white/8 transition-colors"
                  >
                    {a.category && (
                      <span className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold mb-2"
                        style={{ background: 'rgba(6,199,85,0.15)', color: '#06C755' }}>
                        {a.category}
                      </span>
                    )}
                    <p className="text-sm font-semibold text-white leading-snug line-clamp-2">{a.title}</p>
                    {a.excerpt && (
                      <p className="mt-2 text-xs text-white/40 line-clamp-2">{a.excerpt}</p>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── How it works ── */}
        <section style={{ background: '#0F0F1A' }} className="py-16 px-4 sm:px-6">
          <div className="mx-auto max-w-5xl">
            <p className="text-[11px] font-bold tracking-[0.15em] text-white/30 uppercase mb-5">COMIUとは</p>
            <h2 className="text-2xl font-bold text-white mb-10">東京のサークル・コミュニティを<br className="sm:hidden" />見つけて参加するまで</h2>
            <div className="grid gap-6 sm:grid-cols-3">
              {[
                { step: '01', title: 'カテゴリーで絞り込む', body: 'バドミントン・バスケ・インカレ・社会人など、興味あるジャンルで検索。初心者歓迎・一人参加率などのデータで比較できます。' },
                { step: '02', title: 'イベントの日程を確認', body: '各サークルの開催スケジュール・参加費・場所を確認。自分のスケジュールに合ったイベントを選べます。' },
                { step: '03', title: 'LINEで簡単に予約', body: '気に入ったサークルはLINEから予約。リマインドも自動で届くので、当日忘れることもありません。' },
              ].map((item) => (
                <div key={item.step} className="rounded-2xl p-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <span className="text-3xl font-black" style={{ color: 'rgba(6,199,85,0.4)' }}>{item.step}</span>
                  <p className="mt-3 font-bold text-white">{item.title}</p>
                  <p className="mt-2 text-sm leading-7 text-white/45">{item.body}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 text-center">
              <Link href="/find" className="inline-flex rounded-lg bg-[#06C755] px-8 py-3 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors">
                サークルを探す →
              </Link>
            </div>
          </div>
        </section>

        {/* ── FAQ section ── */}
        <section className="py-16 px-4 sm:px-6" style={{ background: '#0C0C14', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="mx-auto max-w-5xl">
            <p className="text-[11px] font-bold tracking-[0.15em] text-white/30 uppercase mb-5">FAQ</p>
            <h2 className="text-2xl font-bold text-white mb-10">よくある質問</h2>
            <div className="flex flex-col gap-3">
              {([
                { q: 'COMIUとは何ですか？', a: 'COMIUは東京のサークル・コミュニティを探してLINEで参加予約できるサービスです。バドミントン・バスケ・インカレサークル・社会人サークルなど、初心者歓迎・個人参加OKの団体を一覧で比較できます。' },
                { q: '東京で初心者歓迎のサークルを探すには？', a: 'COMIUのサークル検索ページから、バドミントン・バスケ・インカレ・社会人サークルなどカテゴリー別に探せます。一人参加率・競技レベルなどのデータで自分に合ったサークルを見つけることができます。' },
                { q: '1人でサークルに参加しても大丈夫ですか？', a: 'はい。COMIUに掲載しているサークルは一人参加率データを公開しています。個人参加率が高いサークルは、友達なしでも参加しやすい雰囲気です。上京したての方や「友達を作りたい」という社会人・学生に多く利用されています。' },
                { q: 'サークルへの参加費はいくらですか？', a: '東京のスポーツサークルは1回あたり500〜2,000円程度が一般的です。バドミントンなど用具が必要なスポーツは体育館代・用具レンタル込みで1,000〜1,500円が相場です。各サークルのページで参加費を確認できます。' },
              ] as const).map((item, i) => (
                <details key={i} className="group rounded-xl px-5 py-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <summary className="flex cursor-pointer items-center justify-between font-bold text-white text-sm">
                    {item.q}
                    <span className="ml-2 shrink-0 text-white/30 group-open:rotate-180 transition-transform">▾</span>
                  </summary>
                  <p className="mt-3 text-sm leading-7 text-white/50">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── Footer ── */}
        <footer style={{ background: '#0C0C14', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="mx-auto max-w-6xl px-5 py-12">
            <div className="grid gap-8 sm:grid-cols-4">
              <div>
                <p className="font-bold text-white">COMIU</p>
                <p className="mt-2 text-xs leading-6 text-white/40">
                  東京のサークル・コミュニティを探してLINEで参加予約できるサービスです。
                </p>
                <Link
                  href="/register"
                  className="mt-5 inline-block rounded-lg bg-[#06C755] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors"
                >
                  無料で登録する
                </Link>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/30">
                  サークルを探す
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/50">
                  <li><Link href="/find/badminton" className="hover:text-white transition-colors">バドミントン</Link></li>
                  <li><Link href="/find/basket" className="hover:text-white transition-colors">バスケ</Link></li>
                  <li><Link href="/find/inkare" className="hover:text-white transition-colors">インカレサークル</Link></li>
                  <li><Link href="/find/shakaijin" className="hover:text-white transition-colors">社会人サークル</Link></li>
                  <li><Link href="/find" className="hover:text-white transition-colors">すべてのサークル</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/30">
                  サービス
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/50">
                  <li><Link href="/pricing" className="hover:text-white transition-colors">料金プラン</Link></li>
                  <li><Link href="/organizers" className="hover:text-white transition-colors">主催者向け</Link></li>
                  <li><Link href="/guide" className="hover:text-white transition-colors">運営ガイド</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/30">
                  サポート
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/50">
                  <li><Link href="/contact" className="hover:text-white transition-colors">お問い合わせ</Link></li>
                  <li><Link href="/terms" className="hover:text-white transition-colors">利用規約</Link></li>
                  <li><Link href="/privacy" className="hover:text-white transition-colors">プライバシーポリシー</Link></li>
                  <li><Link href="/tokushouhou" className="hover:text-white transition-colors">特定商取引法</Link></li>
                </ul>
              </div>
            </div>
            <p className="mt-10 text-center text-xs text-white/20">
              © {new Date().getFullYear()} COMIU
            </p>
          </div>
        </footer>

      </main>
    </>
  );
}

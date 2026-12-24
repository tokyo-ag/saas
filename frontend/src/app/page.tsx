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
  { slug: 'inkare',    label: 'インカレ',   sub: '他大学と繋がる' },
  { slug: 'badminton', label: 'バドミントン', sub: '初心者歓迎' },
  { slug: 'basket',    label: 'バスケ',     sub: '一人参加OK' },
  { slug: 'shakaijin', label: '社会人',     sub: '上京・友達作り' },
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

      {/* ─────────────────────────────────────────
          HERO — 全画面写真。テキストは最小限。
      ───────────────────────────────────────── */}
      <section className="relative" style={{ height: '100svh', minHeight: '640px' }}>

        {/* 背景写真 */}
        <img
          src="/newcomiu/comiu-hero-q85.webp"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          loading="eager"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: 'center 10%' }}
        />

        {/* 上部の薄いグラデ（ヘッダー可読性） */}
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 25%)' }}
        />

        {/* 下部グラデ（キャッチコピー可読性） */}
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(to top, rgba(4,2,1,1) 0%, rgba(4,2,1,0.75) 18%, rgba(4,2,1,0) 42%)' }}
        />

        {/* ヘッダー */}
        <header className="absolute top-0 left-0 right-0 z-20">
          <div className="mx-auto flex max-w-6xl items-center px-5 py-5">
            <Link href="/" className="text-base font-bold text-white tracking-tight">COMIU</Link>
            <nav className="ml-auto flex items-center gap-5">
              <Link href="/find/inkare"   className="hidden lg:inline text-sm text-white/60 hover:text-white transition-colors">インカレ</Link>
              <Link href="/find/badminton" className="hidden lg:inline text-sm text-white/60 hover:text-white transition-colors">バドミントン</Link>
              <Link href="/find/basket"   className="hidden lg:inline text-sm text-white/60 hover:text-white transition-colors">バスケ</Link>
              <Link href="/find/shakaijin" className="hidden lg:inline text-sm text-white/60 hover:text-white transition-colors">社会人</Link>
              <Link href="/find"          className="text-sm text-white/60 hover:text-white transition-colors">すべて</Link>
              <Link href="/register"      className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors">登録</Link>
            </nav>
          </div>
        </header>

        {/* キャッチコピー — モバイル: 左下 / PC: 中央下 */}
        <div className="absolute bottom-0 left-0 right-0 flex flex-col items-start sm:items-center px-6 pb-10 sm:px-10 sm:pb-16 sm:text-center">
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.2em] text-white/35 uppercase mb-3">Tokyo Circle Search</p>
          <h1
            className="font-bold text-white"
            style={{
              fontSize: 'clamp(2rem, 5.5vw, 5rem)',
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              textShadow: '0 2px 32px rgba(0,0,0,0.6)',
            }}
          >
            インカレサークル、<br />東京で見つかる。
          </h1>
          <p className="mt-3 text-white/45 text-sm sm:text-base">初心者歓迎・一人参加OK・LINEで予約</p>
          <div className="mt-6 flex gap-3">
            <Link
              href="/find/inkare"
              className="inline-flex items-center rounded-full px-6 py-3 text-sm font-bold text-white transition hover:brightness-110"
              style={{ background: '#06C755' }}
            >
              サークルを探す
            </Link>
            <Link
              href="/find"
              className="inline-flex items-center rounded-full border border-white/20 px-5 py-3 text-sm font-medium text-white/70 backdrop-blur-sm transition hover:bg-white/10"
            >
              カテゴリー一覧
            </Link>
          </div>
          {/* スクロールヒント */}
          <div className="mt-6 flex items-center gap-2 text-white/25">
            <span className="text-[10px] tracking-widest uppercase">Scroll</span>
            <svg className="w-3.5 h-3.5 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────
          MAIN CONTENT — 写真の下から引き上がる
      ───────────────────────────────────────── */}
      <main style={{ background: '#080810' }}>

        {/* 検索 */}
        <section className="px-4 pt-10 pb-6 sm:px-6">
          <div className="mx-auto max-w-xl">
            <TopSearchBar />
          </div>
        </section>

        {/* カテゴリー — 横スクロール（モバイル） / 4列（デスクトップ） */}
        <section className="px-4 pb-10 sm:px-6">
          <div className="mx-auto max-w-5xl">
            <p className="text-[11px] font-bold tracking-[0.15em] text-white/25 uppercase mb-4">カテゴリー</p>
            <div className="flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-4 sm:overflow-visible"
              style={{ scrollbarWidth: 'none' }}>
              {CATEGORIES.map((cat) => (
                <Link
                  key={cat.slug}
                  href={`/find/${cat.slug}`}
                  className="group flex-shrink-0 rounded-2xl transition hover:brightness-110"
                  style={{
                    width: '44vw',
                    maxWidth: '200px',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    padding: '1.25rem',
                  }}
                >
                  <p className="font-bold text-white text-base">{cat.label}</p>
                  <p className="text-xs text-white/35 mt-1">{cat.sub}</p>
                  <p className="text-xs text-[#06C755] mt-3 font-medium">探す →</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* サークル一覧 */}
        {featured.length > 0 && (
          <section className="px-4 py-10 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <div className="mx-auto max-w-6xl">
              <div className="mb-6 flex items-center justify-between">
                <p className="text-[11px] font-bold tracking-[0.15em] text-white/25 uppercase">掲載サークル</p>
                <Link href="/find" className="text-xs font-bold text-[#06C755] hover:underline">すべて見る →</Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {featured.slice(0, 8).map((t) => {
                  const imgSrc = t.linePictureUrl ?? t.iconUrl;
                  return (
                    <Link
                      key={t.id}
                      href={`/e/${t.code}`}
                      className="group flex flex-col overflow-hidden rounded-2xl transition hover:brightness-105"
                      style={{ background: '#13131e' }}
                    >
                      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '1 / 1' }}>
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={t.name}
                            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div
                            className="absolute inset-0 flex items-center justify-center text-4xl font-black text-white/15"
                            style={{ background: 'linear-gradient(135deg, #1a1a2e, #0f0f1a)' }}
                          >
                            {(t.lineDisplayName ?? t.name).slice(0, 1)}
                          </div>
                        )}
                        {t.portalCategory && (
                          <span
                            className="absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                            style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)' }}
                          >
                            {t.portalCategory}
                          </span>
                        )}
                      </div>
                      <div className="px-3 py-3">
                        <p className="truncate text-sm font-bold text-white/90">{t.lineDisplayName ?? t.name}</p>
                        {t.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/30">{excerpt(t.description)}</p>
                        )}
                        {(t.soloParticipationRate != null || t.skillLevel != null) && (
                          <div className="mt-2 flex gap-2 text-[10px] text-white/30">
                            {t.soloParticipationRate != null && <span>一人 {t.soloParticipationRate}%</span>}
                            {t.skillLevel != null && <span>Lv.{t.skillLevel}/5</span>}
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

        {/* ガイド記事 */}
        {latestArticles.length > 0 && (
          <section className="px-4 py-12 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <div className="mx-auto max-w-6xl">
              <p className="text-[11px] font-bold tracking-[0.15em] text-white/25 uppercase mb-4">ガイド</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {latestArticles.map((a) => (
                  <Link
                    key={a.slug}
                    href={`/guide/${a.slug}`}
                    className="rounded-xl p-5 transition hover:brightness-110"
                    style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
                  >
                    {a.category && (
                      <span className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold mb-2"
                        style={{ background: 'rgba(6,199,85,0.12)', color: '#06C755' }}>
                        {a.category}
                      </span>
                    )}
                    <p className="text-sm font-semibold text-white leading-snug line-clamp-2">{a.title}</p>
                    {a.excerpt && <p className="mt-2 text-xs text-white/35 line-clamp-2">{a.excerpt}</p>}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* How it works */}
        <section className="px-4 py-14 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div className="mx-auto max-w-5xl">
            <p className="text-[11px] font-bold tracking-[0.15em] text-white/25 uppercase mb-4">使い方</p>
            <h2 className="text-xl font-bold text-white mb-8">探して、比べて、予約まで。</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { n: '1', t: 'カテゴリーで絞り込む', b: 'インカレ・バドミントン・バスケ・社会人から選ぶ。初心者歓迎・一人参加率で絞れる。' },
                { n: '2', t: 'サークルを比較する', b: '開催日・場所・参加費をまとめて確認。自分のペースで選べる。' },
                { n: '3', t: 'LINEで予約する', b: '気に入ったサークルはそのままLINEで予約。リマインドも自動。' },
              ].map((item) => (
                <div key={item.n} className="rounded-2xl p-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <span className="text-2xl font-black" style={{ color: 'rgba(6,199,85,0.5)' }}>{item.n}</span>
                  <p className="mt-3 font-bold text-white text-sm">{item.t}</p>
                  <p className="mt-2 text-xs leading-6 text-white/40">{item.b}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 text-center">
              <Link href="/find" className="inline-flex rounded-full bg-[#06C755] px-8 py-3 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors">
                サークルを探す →
              </Link>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="px-4 py-14 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div className="mx-auto max-w-3xl">
            <p className="text-[11px] font-bold tracking-[0.15em] text-white/25 uppercase mb-4">FAQ</p>
            <div className="flex flex-col gap-2">
              {([
                { q: 'COMIUとは何ですか？', a: '東京のサークル・コミュニティを探してLINEで参加予約できるサービスです。インカレ・バドミントン・バスケ・社会人サークルなど初心者歓迎・一人参加OKの団体を比較できます。' },
                { q: '1人でサークルに参加しても大丈夫ですか？', a: 'はい。掲載サークルは一人参加率データを公開しています。上京したての方や「友達を作りたい」社会人・学生に多く利用されています。' },
                { q: 'サークルへの参加費はいくらですか？', a: '1回あたり500〜2,000円程度が一般的です。各サークルのページで参加費を確認できます。' },
                { q: '上京したての社会人が友達を作るには？', a: 'スポーツサークルへの参加が効果的です。COMIUでは一人参加率が高いサークルを掲載しており、LINEで気軽に問い合わせができます。' },
              ] as const).map((item, i) => (
                <details key={i} className="group rounded-xl px-5 py-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <summary className="flex cursor-pointer items-center justify-between font-semibold text-white/80 text-sm">
                    {item.q}
                    <span className="ml-2 shrink-0 text-white/25 group-open:rotate-180 transition-transform">▾</span>
                  </summary>
                  <p className="mt-3 text-sm leading-7 text-white/45">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="mx-auto max-w-6xl px-5 py-12">
            <div className="grid gap-8 sm:grid-cols-4">
              <div>
                <p className="font-bold text-white">COMIU</p>
                <p className="mt-2 text-xs leading-6 text-white/35">東京のサークルを探してLINEで予約できるサービス。</p>
                <Link href="/register" className="mt-5 inline-block rounded-lg bg-[#06C755] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors">
                  無料で登録する
                </Link>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/25">サークルを探す</p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/45">
                  <li><Link href="/find/inkare"    className="hover:text-white transition-colors">インカレサークル</Link></li>
                  <li><Link href="/find/badminton" className="hover:text-white transition-colors">バドミントン</Link></li>
                  <li><Link href="/find/basket"    className="hover:text-white transition-colors">バスケ</Link></li>
                  <li><Link href="/find/shakaijin" className="hover:text-white transition-colors">社会人サークル</Link></li>
                  <li><Link href="/find"           className="hover:text-white transition-colors">すべて</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/25">サービス</p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/45">
                  <li><Link href="/pricing"    className="hover:text-white transition-colors">料金プラン</Link></li>
                  <li><Link href="/organizers" className="hover:text-white transition-colors">主催者向け</Link></li>
                  <li><Link href="/guide"      className="hover:text-white transition-colors">運営ガイド</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/25">サポート</p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/45">
                  <li><Link href="/contact"      className="hover:text-white transition-colors">お問い合わせ</Link></li>
                  <li><Link href="/terms"        className="hover:text-white transition-colors">利用規約</Link></li>
                  <li><Link href="/privacy"      className="hover:text-white transition-colors">プライバシーポリシー</Link></li>
                  <li><Link href="/tokushouhou" className="hover:text-white transition-colors">特定商取引法</Link></li>
                </ul>
              </div>
            </div>
            <p className="mt-10 text-center text-xs text-white/20">© {new Date().getFullYear()} COMIU</p>
          </div>
        </footer>

      </main>
    </>
  );
}

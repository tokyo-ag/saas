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
  } catch { return []; }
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
  } catch { return []; }
}

async function fetchPickupItems(): Promise<PickupItem[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/pickup-items`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch { return []; }
}

function excerpt(text: string | null, len = 52): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export const metadata: Metadata = {
  title: '東京のインカレサークル探し・予約｜COMIU',
  description: '東京のインカレサークルを探してLINEで予約。バドミントン・バスケ・社会人サークルも掲載。初心者歓迎・一人参加OKの団体を比較して、そのまま参加申込まで完結。',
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
    description: '東京のインカレサークルを探してLINEで予約。初心者歓迎・一人参加OKの団体を比較できます。',
    images: [`${SITE_URL}/opengraph-image`],
  },
};

const CATEGORIES = [
  { slug: 'inkare',    label: 'インカレ' },
  { slug: 'badminton', label: 'バドミントン' },
  { slug: 'basket',    label: 'バスケ' },
  { slug: 'shakaijin', label: '社会人' },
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
        potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/find?cat={search_term_string}` }, 'query-input': 'required name=search_term_string' },
      },
      {
        '@type': 'Organization',
        name: 'COMIU',
        url: SITE_URL,
        logo: `${SITE_URL}/icon.png`,
        sameAs: [OFFICIAL_LINE_URL],
        description: '東京のインカレサークル・バドミントン・バスケ・社会人サークルを探してLINEで参加予約できるサービスです。',
        contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: SUPPORT_EMAIL, url: OFFICIAL_LINE_URL, availableLanguage: ['ja'] },
      },
      {
        '@type': 'SiteNavigationElement',
        name: 'メインナビゲーション',
        hasPart: [
          { '@type': 'WebPage', name: 'インカレサークル',    url: `${SITE_URL}/find/inkare` },
          { '@type': 'WebPage', name: 'バドミントンサークル', url: `${SITE_URL}/find/badminton` },
          { '@type': 'WebPage', name: 'バスケサークル',      url: `${SITE_URL}/find/basket` },
          { '@type': 'WebPage', name: '社会人サークル',      url: `${SITE_URL}/find/shakaijin` },
          { '@type': 'WebPage', name: 'サークルを探す',      url: `${SITE_URL}/find` },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          { '@type': 'Question', name: 'COMIUとは何ですか？', acceptedAnswer: { '@type': 'Answer', text: 'COMIUは東京のインカレサークルを探してLINEで参加予約できるサービスです。初心者歓迎・一人参加OKの団体を比較できます。' } },
          { '@type': 'Question', name: '1人でサークルに参加しても大丈夫ですか？', acceptedAnswer: { '@type': 'Answer', text: 'はい。掲載サークルは一人参加率データを公開しています。上京したての方に多く利用されています。' } },
          { '@type': 'Question', name: 'サークルへの参加費はいくらですか？', acceptedAnswer: { '@type': 'Answer', text: '1回あたり500〜2,000円程度が一般的です。各サークルのページで参加費を確認できます。' } },
        ],
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      {/* ══════════════════════════════════════════════
          HEADER + HERO
          共通: テキスト左 / 写真右
      ══════════════════════════════════════════════ */}

      {/* ── 共通ヘッダー ── */}
      <header style={{ background: '#09080f', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="mx-auto max-w-7xl flex items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-[16px] font-black tracking-tight text-white">COMIU</span>
          </Link>
          {/* PC nav */}
          <nav className="hidden lg:flex items-center gap-6">
            <Link href="/find"         className="text-[13px] text-white/50 hover:text-white transition-colors">サークルを探す</Link>
            <Link href="/find/inkare"  className="text-[13px] text-white/50 hover:text-white transition-colors">インカレ</Link>
            <Link href="/guide"        className="text-[13px] text-white/50 hover:text-white transition-colors">COMIUとは</Link>
            <Link href="/pricing"      className="text-[13px] text-white/50 hover:text-white transition-colors">料金プラン</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login"    className="hidden lg:block text-[13px] text-white/50 hover:text-white px-3 py-2 transition-colors">ログイン</Link>
            <Link href="/register" className="rounded-full px-4 py-2 text-[12px] font-bold text-white" style={{ background: '#7C3AED' }}>
              <span className="hidden lg:inline">無料で始める →</span>
              <span className="lg:hidden">無料で始める</span>
            </Link>
            {/* モバイルメニューアイコン */}
            <div className="lg:hidden ml-1 p-1">
              <svg width="22" height="22" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1.8" viewBox="0 0 24 24">
                <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </div>
          </div>
        </div>
      </header>

      {/* ── モバイルヒーロー: 写真上(全景) + テキスト下 (lg以上で非表示) ── */}
      <section className="lg:hidden" style={{ background: '#09080f' }}>
        {/* 写真: 4:3で全景表示 → 女性 + 東京タワー両方映る */}
        <div className="relative w-full" style={{ aspectRatio: '4/3' }}>
          <img
            src="/newcomiu/comiu-hero-q85.webp"
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover"
            style={{ objectPosition: 'center center' }}
          />
          {/* 下端グラデ: 写真 → ダークパネルへ */}
          <div className="absolute inset-0 pointer-events-none"
            style={{ background: 'linear-gradient(to bottom, transparent 55%, rgba(9,8,15,0.75) 80%, #09080f 100%)' }} />
        </div>

        {/* テキストパネル */}
        <div className="px-5 pt-4 pb-8">
          <p className="text-[9px] font-semibold tracking-[0.28em] uppercase mb-3" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Tokyo Circle Search
          </p>
          <h1 className="font-black text-white" style={{ fontSize: 'clamp(1.9rem, 8.5vw, 2.6rem)', lineHeight: 1.06, letterSpacing: '-0.035em' }}>
            インカレサークル、<br />東京で見つかる。
          </h1>
          <p className="mt-2.5 text-[11px] leading-6" style={{ color: 'rgba(255,255,255,0.38)' }}>
            大学・学年・学校の枠をこえて、東京でつながる、ひろがる、仲間の輪。
          </p>
          {/* 検索バー */}
          <form action="/find" method="get" className="mt-5 flex items-center rounded-full overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <input
              name="q"
              type="search"
              placeholder="バスケ、交流会、インカレ..."
              className="flex-1 bg-transparent outline-none text-white text-[12px] placeholder:text-white/30 px-4 py-3"
            />
            <button type="submit" className="shrink-0 flex items-center justify-center rounded-full bg-[#06C755] mr-1"
              style={{ width: '36px', height: '36px' }}>
              <svg width="14" height="14" fill="none" stroke="white" strokeWidth="2.2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
            </button>
          </form>
          {/* 特徴 */}
          <div className="mt-3 flex flex-col gap-1.5">
            {[
              { icon: '🗺', text: '東京のサークルが見つかる' },
              { icon: '⚡', text: 'LINEでかんたん予約' },
              { icon: '📅', text: 'イベントで友達ができる' },
            ].map((f) => (
              <div key={f.text} className="flex items-center gap-1.5 text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
                <span>{f.icon}</span>{f.text}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PC ヒーロー: テキスト左 / 写真右 (lg以上で表示) ── */}
      <section className="hidden lg:block" style={{ background: '#09080f' }}>
        <div className="mx-auto max-w-7xl flex items-stretch" style={{ minHeight: 'clamp(500px, 55vw, 680px)' }}>

          {/* 左: テキスト 55% */}
          <div className="flex flex-col justify-center py-16"
            style={{ flex: '0 0 55%', maxWidth: '55%', paddingLeft: 'clamp(2rem, 5vw, 5rem)', paddingRight: '2rem' }}>
            <p className="text-[11px] font-semibold tracking-[0.28em] uppercase mb-6" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Tokyo Circle Search
            </p>
            <h1 className="font-black text-white" style={{ fontSize: 'clamp(2.8rem, 4vw, 5rem)', lineHeight: 1.06, letterSpacing: '-0.04em' }}>
              インカレサークル、<br />東京で見つかる。
            </h1>
            <p className="mt-5 text-[14px] leading-7" style={{ color: 'rgba(255,255,255,0.38)' }}>
              大学・学年・学校の枠をこえて、<br />東京でつながる、ひろがる、仲間の輪。
            </p>
            {/* 検索バー */}
            <form action="/find" method="get" className="mt-8 flex items-center rounded-full overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)' }}>
              <input
                name="q"
                type="search"
                placeholder="サークル・イベントを検索（例：バスケ、交流会、インカレ）"
                className="flex-1 bg-transparent outline-none text-white text-[13px] placeholder:text-white/28 px-5 py-3.5"
              />
              <button type="submit" className="shrink-0 flex items-center justify-center rounded-full bg-[#06C755] mr-1.5"
                style={{ width: '42px', height: '42px' }}>
                <svg width="16" height="16" fill="none" stroke="white" strokeWidth="2.2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                </svg>
              </button>
            </form>
            {/* 特徴 */}
            <div className="mt-5 flex gap-5">
              {[
                { icon: '🗺', text: '東京のサークルが見つかる' },
                { icon: '⚡', text: 'LINEでかんたん予約' },
                { icon: '📅', text: 'イベントで友達ができる' },
              ].map((f) => (
                <div key={f.text} className="flex items-center gap-1.5 text-[11px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
                  <span>{f.icon}</span>{f.text}
                </div>
              ))}
            </div>
          </div>

          {/* 右: 写真 45% */}
          <div className="relative overflow-hidden" style={{ flex: '0 0 45%', maxWidth: '45%' }}>
            <img
              src="/newcomiu/comiu-hero-q85.webp"
              alt=""
              aria-hidden="true"
              fetchPriority="high"
              loading="eager"
              decoding="async"
              className="w-full h-full object-cover"
              style={{ objectPosition: '20% center' }}
            />
            <div className="absolute inset-0 pointer-events-none"
              style={{ background: 'linear-gradient(to right, #09080f 0%, rgba(9,8,15,0.15) 15%, transparent 40%)' }} />
            <div className="absolute bottom-6 right-5 text-right">
              <p className="italic text-[12px] leading-6" style={{ color: 'rgba(255,255,255,0.4)' }}>
                東京で、<br />一緒に遊べる仲間ができた。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          CONTENT
      ══════════════════════════════════════════════ */}
      <main style={{ background: '#09080f' }}>

        {/* カテゴリー */}
        <section className="px-4 py-8 lg:py-10 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="mx-auto max-w-6xl">
            <div className="mb-5 flex items-center justify-between">
              <p className="text-[11px] font-bold tracking-[0.2em] text-white/28 uppercase">人気のカテゴリから探す</p>
              <Link href="/find" className="text-[11px] font-bold text-white/40 hover:text-white transition-colors">すべて見る →</Link>
            </div>
            <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-6">
              {[
                { slug: 'basket',    label: 'バスケ',       emoji: '🏀' },
                { slug: 'badminton', label: 'バドミントン',  emoji: '🏸' },
                { slug: 'inkare',    label: 'インカレ',     emoji: '🎓' },
                { slug: 'shakaijin', label: '社会人',       emoji: '👔' },
                { slug: 'badminton', label: '交流会',       emoji: '🤝' },
                { slug: 'find',      label: 'その他',       emoji: '···' },
              ].map((cat, i) => (
                <Link
                  key={i}
                  href={cat.slug === 'find' ? '/find' : `/find/${cat.slug}`}
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl py-5 transition active:scale-95 hover:brightness-125"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}
                >
                  <span className="text-2xl">{cat.emoji}</span>
                  <span className="text-[11px] text-white/60">{cat.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 掲載サークル */}
        {featured.length > 0 && (
          <section className="px-4 py-10 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <div className="mx-auto max-w-6xl">
              <div className="mb-5 flex items-center justify-between">
                <p className="text-[10px] font-bold tracking-[0.18em] text-white/22 uppercase">掲載サークル</p>
                <Link href="/find" className="text-[11px] font-bold text-[#06C755] hover:underline">すべて見る →</Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {featured.slice(0, 8).map((t) => {
                  const imgSrc = t.linePictureUrl ?? t.iconUrl;
                  return (
                    <Link
                      key={t.id}
                      href={`/e/${t.code}`}
                      className="group flex flex-col overflow-hidden rounded-2xl transition-all hover:brightness-110 active:scale-[0.98]"
                      style={{ background: '#111120' }}
                    >
                      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '1 / 1' }}>
                        {imgSrc ? (
                          <img src={imgSrc} alt={t.name} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center text-5xl font-black text-white/10" style={{ background: 'linear-gradient(135deg, #1a1a2e, #0f0f1a)' }}>
                            {(t.lineDisplayName ?? t.name).slice(0, 1)}
                          </div>
                        )}
                        {t.portalCategory && (
                          <span className="absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)' }}>
                            {t.portalCategory}
                          </span>
                        )}
                      </div>
                      <div className="px-3 py-3">
                        <p className="truncate text-[13px] font-bold text-white/88">{t.lineDisplayName ?? t.name}</p>
                        {t.description && <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-white/28">{excerpt(t.description)}</p>}
                        {(t.soloParticipationRate != null || t.skillLevel != null) && (
                          <div className="mt-2 flex gap-2.5 text-[10px] text-white/28">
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
          <section className="px-4 py-10 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <div className="mx-auto max-w-6xl">
              <p className="text-[10px] font-bold tracking-[0.18em] text-white/22 uppercase mb-4">ガイド</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {latestArticles.map((a) => (
                  <Link key={a.slug} href={`/guide/${a.slug}`} className="rounded-xl p-5 transition hover:brightness-110" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.055)' }}>
                    {a.category && <span className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold mb-2.5" style={{ background: 'rgba(6,199,85,0.1)', color: '#06C755' }}>{a.category}</span>}
                    <p className="text-[13px] font-semibold text-white/85 leading-snug line-clamp-2">{a.title}</p>
                    {a.excerpt && <p className="mt-2 text-[11px] text-white/30 line-clamp-2 leading-5">{a.excerpt}</p>}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 使い方 */}
        <section className="px-4 py-14 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div className="mx-auto max-w-5xl">
            <p className="text-[10px] font-bold tracking-[0.18em] text-white/22 uppercase mb-4">使い方</p>
            <h2 className="text-xl font-bold text-white mb-8" style={{ letterSpacing: '-0.02em' }}>探して、比べて、予約まで。</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { n: '01', t: 'カテゴリーで絞り込む', b: 'インカレ・バドミントン・バスケ・社会人から選ぶ。初心者歓迎・一人参加率で比較できる。' },
                { n: '02', t: 'イベントの日程を確認', b: '開催日・場所・参加費をまとめて確認。自分のスケジュールに合ったイベントを選べる。' },
                { n: '03', t: 'LINEで予約する',     b: 'そのままLINEで予約。リマインドも自動で届く。' },
              ].map((item) => (
                <div key={item.n} className="rounded-2xl p-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.055)' }}>
                  <span className="text-2xl font-black" style={{ color: 'rgba(6,199,85,0.4)' }}>{item.n}</span>
                  <p className="mt-3 font-bold text-white text-[13px]">{item.t}</p>
                  <p className="mt-2 text-[12px] leading-6 text-white/35">{item.b}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 flex justify-center">
              <Link href="/find" className="inline-flex rounded-full bg-[#06C755] px-8 py-3 text-sm font-bold text-white hover:bg-[#05b34a] transition-colors" style={{ boxShadow: '0 4px 20px rgba(6,199,85,0.25)' }}>
                サークルを探す →
              </Link>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="px-4 py-12 sm:px-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div className="mx-auto max-w-3xl">
            <p className="text-[10px] font-bold tracking-[0.18em] text-white/22 uppercase mb-4">FAQ</p>
            <div className="flex flex-col gap-2">
              {([
                { q: 'COMIUとは何ですか？', a: '東京のサークルを探してLINEで参加予約できるサービスです。インカレ・バドミントン・バスケ・社会人サークルなど初心者歓迎・一人参加OKの団体を比較できます。' },
                { q: '1人でサークルに参加しても大丈夫ですか？', a: 'はい。掲載サークルは一人参加率データを公開しています。上京したての方に多く利用されています。' },
                { q: 'サークルへの参加費はいくらですか？', a: '1回あたり500〜2,000円程度が一般的です。各サークルのページで参加費を確認できます。' },
                { q: '上京したての社会人が友達を作るには？', a: 'スポーツサークルへの参加が効果的です。COMIUでは一人参加率が高いサークルを掲載しており、LINEで気軽に問い合わせができます。' },
              ] as const).map((item, i) => (
                <details key={i} className="group rounded-xl px-5 py-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.055)' }}>
                  <summary className="flex cursor-pointer items-center justify-between font-semibold text-white/75 text-[13px]">
                    {item.q}
                    <span className="ml-2 shrink-0 text-white/22 group-open:rotate-180 transition-transform duration-200">▾</span>
                  </summary>
                  <p className="mt-3 text-[13px] leading-7 text-white/40">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer style={{ borderTop: '1px solid rgba(255,255,255,0.055)' }}>
          <div className="mx-auto max-w-6xl px-5 py-12">
            <div className="grid gap-8 sm:grid-cols-4">
              <div>
                <p className="font-bold text-white">COMIU</p>
                <p className="mt-2 text-[12px] leading-6 text-white/30">東京のサークルを探してLINEで予約できるサービス。</p>
                <Link href="/register" className="mt-5 inline-block rounded-lg bg-[#06C755] px-5 py-2.5 text-[13px] font-bold text-white hover:bg-[#05b34a] transition-colors">無料で登録する</Link>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/22">サークルを探す</p>
                <ul className="mt-4 space-y-2.5 text-[13px] text-white/40">
                  <li><Link href="/find/inkare"    className="hover:text-white/80 transition-colors">インカレサークル</Link></li>
                  <li><Link href="/find/badminton" className="hover:text-white/80 transition-colors">バドミントン</Link></li>
                  <li><Link href="/find/basket"    className="hover:text-white/80 transition-colors">バスケ</Link></li>
                  <li><Link href="/find/shakaijin" className="hover:text-white/80 transition-colors">社会人サークル</Link></li>
                  <li><Link href="/find"           className="hover:text-white/80 transition-colors">すべて</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/22">サービス</p>
                <ul className="mt-4 space-y-2.5 text-[13px] text-white/40">
                  <li><Link href="/pricing"    className="hover:text-white/80 transition-colors">料金プラン</Link></li>
                  <li><Link href="/organizers" className="hover:text-white/80 transition-colors">主催者向け</Link></li>
                  <li><Link href="/guide"      className="hover:text-white/80 transition-colors">運営ガイド</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/22">サポート</p>
                <ul className="mt-4 space-y-2.5 text-[13px] text-white/40">
                  <li><Link href="/contact"     className="hover:text-white/80 transition-colors">お問い合わせ</Link></li>
                  <li><Link href="/terms"       className="hover:text-white/80 transition-colors">利用規約</Link></li>
                  <li><Link href="/privacy"     className="hover:text-white/80 transition-colors">プライバシーポリシー</Link></li>
                  <li><Link href="/tokushouhou" className="hover:text-white/80 transition-colors">特定商取引法</Link></li>
                </ul>
              </div>
            </div>
            <p className="mt-10 text-center text-[11px] text-white/18">© {new Date().getFullYear()} COMIU</p>
          </div>
        </footer>
      </main>
    </>
  );
}

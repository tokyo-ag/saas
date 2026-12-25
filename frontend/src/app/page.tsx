import type { Metadata } from 'next';
import Link from 'next/link';

import { SITE_URL, API_URL, OFFICIAL_LINE_URL, SUPPORT_EMAIL } from '@/lib/config';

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

type InkareEvent = {
  id: string;
  tenantCode: string;
  title: string;
  heldAt: string;
  location: string;
  locationHint: string | null;
  price: number | null;
  priceMale: number | null;
  priceFemale: number | null;
  capacity: number | null;
  reservedCount: number;
  iconUrl: string | null;
  imageUrl: string | null;
  category: string;
  tags: string[];
  tenant: {
    id: string;
    code: string;
    name: string;
    lineDisplayName: string | null;
    linePictureUrl: string | null;
    iconUrl: string | null;
  };
};

type OfficialArticleSummary = {
  slug: string;
  title: string;
  category: string | null;
  excerpt: string | null;
};

async function fetchPortalTenants(): Promise<PortalTenant[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/portal-tenants`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch { return []; }
}

async function fetchInkareEvents(): Promise<InkareEvent[]> {
  try {
    const res = await fetch(
      `${API_URL}/api/public/events?typeTags=%E3%82%A4%E3%83%B3%E3%82%AB%E3%83%AC%E3%82%B5%E3%83%BC%E3%82%AF%E3%83%AB`,
      { next: { revalidate } }
    );
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return Array.isArray(data) ? (data as InkareEvent[]) : [];
  } catch { return []; }
}

async function fetchLatestArticles(): Promise<OfficialArticleSummary[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/official-articles?limit=4`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch { return []; }
}

function excerpt(text: string | null, len = 52): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

function formatEventDate(isoString: string): string {
  const d = new Date(isoString);
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const metadata: Metadata = {
  title: 'インカレサークルを探すならCOMIU｜東京のサークル検索・予約',
  description: 'インカレサークルを探すならCOMIU。東京を中心に、大学の枠を超えて参加できるサークルやスポーツイベントを検索できます。活動内容や参加条件を確認して、LINEで簡単に参加予約。',
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: 'インカレサークルを探すならCOMIU｜東京のサークル検索・予約',
    description: 'インカレサークルを探すならCOMIU。東京を中心に、大学の枠を超えて参加できるサークルやスポーツイベントを検索できます。LINEで簡単に参加予約。',
    url: SITE_URL,
    locale: 'ja_JP',
    type: 'website',
    images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'インカレサークルを探すならCOMIU｜東京のサークル検索・予約',
    description: 'インカレサークルを探すならCOMIU。東京を中心に、大学の枠を超えて参加できるサークルやスポーツイベントを検索できます。',
    images: [`${SITE_URL}/opengraph-image`],
  },
};

/* ─── カテゴリーカード定義 ─── */
const CAT_CARDS = [
  { label: 'インカレサークル', href: '/find/inkare',   img: '/newcomiu/category-intercollege.webp',                                    bg: '#1e1b4b' },
  { label: 'バドミントン',     href: '/find/badminton', img: '/newcomiu/category-badminton.webp',                bg: '#1e3a5f' },
  { label: 'バスケ',           href: '/find/basket',    img: '/newcomiu/category-basketball.webp',                bg: '#7c2d12' },
  { label: '社会人サークル',   href: '/find/shakaijin', img: '/newcomiu/category-working-adults.webp',                bg: '#3b0764' },
] as const;

const BLANK_ICON_CODES = new Set(['18285255']);

function getCircleImg(t: PortalTenant): string | null {
  const logoImg = BLANK_ICON_CODES.has(t.code ?? '') ? null : (t.iconUrl || t.linePictureUrl || null);
  if (logoImg) return logoImg;
  const pc = t.portalCategory ?? '';
  const allTags = [...(t.typeTags ?? []), ...(t.activityTags ?? [])];
  if (pc === 'バドミントン' || allTags.includes('バドミントン')) return '/newcomiu/category-badminton.webp';
  if (pc === 'バスケ' || allTags.includes('バスケ')) return '/newcomiu/category-basketball.webp';
  if (pc === 'インカレサークル' || allTags.includes('インカレサークル')) return '/newcomiu/category-intercollege.webp';
  if (pc === '社会人サークル' || allTags.includes('社会人サークル')) return '/newcomiu/category-working-adults.webp';
  return null;
}

const FAQ_ITEMS = [
  { q: 'インカレサークルとは何ですか？', a: '大学の枠を超えて、複数の学校の学生が交流・活動するサークルです。' },
  { q: '他大学の学生でも参加できますか？', a: '大学を問わず参加者を募集している団体もあります。参加条件は各団体の詳細ページをご確認ください。' },
  { q: '一人でも参加できますか？', a: '一人参加を歓迎しているサークルやイベントもあります。募集情報をご確認ください。' },
  { q: '専門学生や短大生でも参加できますか？', a: '専門学生や短大生を対象とする団体もあります。参加できる学校区分や年齢は団体によって異なります。' },
  { q: 'インカレサークルはどうやって探しますか？', a: 'COMIUでは、活動内容や団体情報、開催予定のイベントから自分に合ったサークルを探すことができます。' },
  { q: 'COMIUからどうやって参加予約しますか？', a: '参加したいイベントの詳細ページを開き、案内に従ってLINEから参加予約してください。' },
];

export default async function TopPage() {
  const [allTenants, inkareEvents, latestArticles] = await Promise.all([
    fetchPortalTenants(),
    fetchInkareEvents(),
    fetchLatestArticles(),
  ]);

  const inkareCircles = allTenants
    .filter(t => t.typeTags?.includes('インカレサークル'))
    .slice(0, 6);

  const topInkareEvents = inkareEvents.slice(0, 6);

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
        mainEntity: FAQ_ITEMS.map(f => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      {/* ═══════════════════════════════════════════════════════
          HERO
          PC:     comiu-hero-group.webp / 左40%テキスト+右60%人物
          Mobile: comiu-hero-mobile.webp / フルスクリーンオーバーレイ
      ═══════════════════════════════════════════════════════ */}
      <section
        className="relative overflow-hidden lg:h-[720px]"
        style={{ minHeight: 580, background: '#080C16' }}
      >
        {/* 背景画像: PCとモバイルで切り替え */}
        <picture>
          <source media="(min-width: 1024px)" srcSet="/newcomiu/comiu-hero-group.webp" />
          <img
            src="/newcomiu/comiu-hero-mobile.webp"
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            loading="eager"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover object-[center_38%] lg:object-[center_60%]"
            style={{}}
          />
        </picture>

        {/* PC: 左→右グラデーション (人物の顔エリアには黒被せない) */}
        <div
          className="absolute inset-0 pointer-events-none hidden lg:block"
          style={{
            background: 'linear-gradient(90deg, rgba(8,12,22,0.80) 0%, rgba(8,12,22,0.50) 28%, rgba(8,12,22,0.12) 48%, transparent 65%)',
          }}
        />

        {/* Mobile: 上下グラデーション (顔エリアは透明に保つ) */}
        <div
          className="absolute inset-0 pointer-events-none lg:hidden"
          style={{
            background: 'linear-gradient(180deg, rgba(8,12,22,0.30) 0%, rgba(8,12,22,0.06) 22%, transparent 42%, rgba(8,12,22,0.50) 72%, #080C16 100%)',
          }}
        />

        {/* コンテンツ */}
        <div className="relative z-10 flex flex-col h-full" style={{ minHeight: 580 }}>

          {/* ヘッダー */}
          <header
            className="flex items-center justify-between w-full flex-shrink-0"
            style={{ height: 72, paddingLeft: 'clamp(16px, 4vw, 48px)', paddingRight: 'clamp(16px, 4vw, 48px)' }}
          >
            <Link href="/" className="font-black tracking-tight text-white" style={{ fontSize: 24 }}>
              COMIU
            </Link>

            <nav className="hidden lg:flex items-center gap-7">
              <Link href="/find"        className="text-white/70 hover:text-white transition-colors" style={{ fontSize: 14 }}>サークルを探す</Link>
              <Link href="/find/inkare" className="text-white/70 hover:text-white transition-colors" style={{ fontSize: 14 }}>インカレ</Link>
              <Link href="/guide"       className="text-white/70 hover:text-white transition-colors" style={{ fontSize: 14 }}>COMIUとは</Link>
              <Link href="/pricing"     className="text-white/70 hover:text-white transition-colors" style={{ fontSize: 14 }}>料金プラン</Link>
              <Link href="/login"       className="text-white/70 hover:text-white transition-colors" style={{ fontSize: 14 }}>ログイン</Link>
            </nav>

            <div className="flex items-center gap-3">
              <Link
                href="/register"
                className="rounded-full px-4 py-2 text-white font-bold transition hover:opacity-90"
                style={{ background: '#7C3AED', fontSize: 13 }}
              >
                無料で始める
              </Link>
              <div className="lg:hidden">
                <svg width="22" height="22" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="1.8" viewBox="0 0 24 24">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
              </div>
            </div>
          </header>

          {/* ── PC: 左カラム テキスト + 検索 (垂直中央) ── */}
          <div
            className="hidden lg:flex flex-col justify-center flex-1"
            style={{
              paddingLeft: 'clamp(24px, 5vw, 80px)',
              paddingRight: 32,
              maxWidth: '44%',
            }}
          >
            <h1
              className="font-extrabold text-white"
              style={{
                fontSize: 'clamp(32px, 3.4vw, 52px)',
                fontWeight: 800,
                lineHeight: 1.25,
                letterSpacing: '-0.04em',
              }}
            >
              <span style={{ display: 'block', whiteSpace: 'nowrap' }}>インカレサークル、</span>
              <span style={{ display: 'block', whiteSpace: 'nowrap' }}>東京で見つかる。</span>
            </h1>

            <div style={{ width: 48, height: 3, background: '#7C3AED', marginTop: 18, borderRadius: 9999 }} />

            <p className="mt-4 font-medium" style={{ fontSize: 17, lineHeight: 1.75, color: 'rgba(255,255,255,0.75)' }}>
              大学の枠をこえて、<br />東京でつながる、広がる。
            </p>

            <form
              action="/find"
              method="get"
              className="flex items-center overflow-hidden mt-7"
              style={{
                background: '#fff',
                height: 60,
                maxWidth: 540,
                borderRadius: 9999,
                boxShadow: '0 4px 24px rgba(0,0,0,0.30)',
              }}
            >
              <span className="pl-5 pr-2 text-gray-400 shrink-0">
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                </svg>
              </span>
              <input
                name="q"
                type="search"
                placeholder="サークル・イベントを検索"
                className="flex-1 bg-transparent outline-none text-gray-800 placeholder:text-gray-400"
                style={{ fontSize: 16 }}
              />
              <button
                type="submit"
                className="shrink-0 flex items-center justify-center rounded-full text-white font-bold transition hover:opacity-90"
                style={{ background: '#7C3AED', width: 94, height: 46, margin: '0 7px 0 0', fontSize: 14 }}
              >
                検索
              </button>
            </form>

            <div className="mt-5 flex gap-5">
              {[
                { icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>, text: '東京のサークルが見つかる' },
                { icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.42C1.6 2.35 2.37 1.47 3.44 1.37h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.09a16 16 0 0 0 6 6l.78-.78a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 21.5 15.5v3"/></svg>, text: 'LINEでかんたん予約' },
                { icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>, text: 'イベントで友達ができる' },
              ].map((f) => (
                <div key={f.text} className="flex items-center gap-1.5" style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>
                  <span style={{ color: 'rgba(255,255,255,0.50)' }}>{f.icon}</span>
                  {f.text}
                </div>
              ))}
            </div>
          </div>

          {/* ── Mobile: テキスト → 顔スペーサー → 検索 ── */}
          <div className="lg:hidden flex flex-col flex-1 px-5">
            <div className="pt-5">
              <h1
                className="font-extrabold text-white"
                style={{
                  fontSize: 'clamp(24px, 7vw, 34px)',
                  fontWeight: 800,
                  lineHeight: 1.25,
                  letterSpacing: '-0.04em',
                }}
              >
                <span style={{ display: 'block', whiteSpace: 'nowrap' }}>インカレサークル、</span>
                <span style={{ display: 'block', whiteSpace: 'nowrap' }}>東京で見つかる。</span>
              </h1>
              <div style={{ width: 40, height: 3, background: '#7C3AED', marginTop: 12, borderRadius: 9999 }} />
              <p className="mt-3 font-medium" style={{ fontSize: 14, lineHeight: 1.7, color: 'rgba(255,255,255,0.72)' }}>
                大学の枠をこえて、東京でつながる、広がる。
              </p>
            </div>

            <div className="flex-1" style={{ minHeight: 160 }} />

            <div className="pb-6">
              <form
                action="/find"
                method="get"
                className="flex items-center overflow-hidden"
                style={{
                  background: '#fff',
                  height: 54,
                  borderRadius: 9999,
                  boxShadow: '0 4px 20px rgba(0,0,0,0.30)',
                }}
              >
                <span className="pl-4 pr-2 text-gray-400 shrink-0">
                  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                  </svg>
                </span>
                <input
                  name="q"
                  type="search"
                  placeholder="サークル・イベントを検索"
                  className="flex-1 bg-transparent outline-none text-gray-800 placeholder:text-gray-400"
                  style={{ fontSize: 16 }}
                />
                <button
                  type="submit"
                  className="shrink-0 flex items-center justify-center rounded-full text-white font-bold"
                  style={{ background: '#7C3AED', width: 42, height: 42, margin: '0 6px 0 0', fontSize: 13 }}
                >
                  検索
                </button>
              </form>

              <div className="mt-3 flex gap-3">
                {[
                  { icon: <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>, text: '東京のサークルが見つかる' },
                  { icon: <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.42C1.6 2.35 2.37 1.47 3.44 1.37h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.09a16 16 0 0 0 6 6l.78-.78a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 21.5 15.5v3"/></svg>, text: 'LINEで予約' },
                  { icon: <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>, text: 'イベントで友達' },
                ].map((f) => (
                  <div key={f.text} className="flex items-center gap-1" style={{ fontSize: 11, color: 'rgba(255,255,255,0.58)' }}>
                    <span style={{ color: 'rgba(255,255,255,0.42)' }}>{f.icon}</span>
                    {f.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════
          CONTENT
      ═══════════════════════════════════════════════════════ */}
      <main>

        {/* ── カテゴリーセクション ── */}
        <section className="py-10 lg:py-14" style={{ background: '#F7F5FC' }}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-bold" style={{ fontSize: 20, color: '#17172B' }}>人気のカテゴリから探す</h2>
              <Link href="/find" className="font-semibold" style={{ fontSize: 12, color: '#7C3AED' }}>すべて見る →</Link>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
              {CAT_CARDS.map((cat) => (
                <Link
                  key={cat.label}
                  href={cat.href}
                  className="relative overflow-hidden block transition hover:brightness-105 active:scale-95"
                  style={{ aspectRatio: '16/10', borderRadius: 12, background: cat.bg }}
                >
                  {cat.img && (
                    <img
                      src={cat.img}
                      alt={cat.label}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div
                    className="absolute inset-0"
                    style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.28) 45%, transparent 72%)' }}
                  />
                  <span
                    className="absolute bottom-0 left-0 right-0 text-center text-white font-bold pb-2 px-1"
                    style={{ fontSize: 'clamp(10px, 2.5vw, 14px)' }}
                  >
                    {cat.label}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── 東京で活動するインカレサークル ── */}
        {inkareCircles.length > 0 && (
          <section className="py-10 lg:py-14" style={{ background: '#FFFFFF' }}>
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="font-bold" style={{ fontSize: 20, color: '#17172B' }}>東京で活動するインカレサークル</h2>
                <Link href="/find/inkare" className="font-semibold" style={{ fontSize: 12, color: '#7C3AED' }}>一覧を見る →</Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {inkareCircles.map((t) => {
                  const cardBgImg = getCircleImg(t);
                  const url = t.code ? `/clubs/${t.code}` : '/find/inkare';
                  return (
                    <Link
                      key={t.id}
                      href={url}
                      className="flex flex-col overflow-hidden rounded-xl bg-white transition hover:shadow-md"
                      style={{ border: '1px solid #E5E7EB' }}
                    >
                      <div className="relative bg-gray-100" style={{ aspectRatio: '4/3' }}>
                        {cardBgImg ? (
                          <img src={cardBgImg} alt={t.name} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center" style={{ background: '#F3F0FF' }}>
                            <svg width="32" height="32" fill="none" stroke="#7C3AED" strokeWidth="1.5" viewBox="0 0 24 24">
                              <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                            </svg>
                          </div>
                        )}
                        {t.portalCategory && (
                          <span
                            className="absolute top-2 left-2 rounded-full px-2 py-0.5 text-white font-semibold"
                            style={{ fontSize: 10, background: 'rgba(124,58,237,0.85)' }}
                          >
                            {t.portalCategory}
                          </span>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col">
                        <p className="font-bold leading-snug" style={{ fontSize: 13, color: '#17172B' }}>{t.name}</p>
                        {t.description && (
                          <p className="mt-1 text-xs leading-relaxed" style={{ color: '#64748B' }}>
                            {excerpt(t.description, 42)}
                          </p>
                        )}
                        <div className="mt-auto pt-2 flex flex-wrap gap-1">
                          {t.activityTags.slice(0, 2).map((tag) => (
                            <span key={tag} className="rounded-full px-2 py-0.5 text-xs" style={{ background: '#F3F0FF', color: '#7C3AED' }}>{tag}</span>
                          ))}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ── インカレサークル主催の開催予定イベント ── */}
        {topInkareEvents.length > 0 && (
          <section className="py-10 lg:py-14" style={{ background: '#F7F5FC' }}>
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-bold" style={{ fontSize: 20, color: '#17172B' }}>インカレサークル主催の開催予定イベント</h2>
                <Link href="/find/inkare" className="font-semibold" style={{ fontSize: 12, color: '#7C3AED' }}>もっと見る →</Link>
              </div>
              <p className="mb-6 text-sm leading-relaxed" style={{ color: '#64748B' }}>
                インカレサークルが主催する開催予定のイベントです。参加対象や参加条件は、各イベントの詳細ページをご確認ください。
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {topInkareEvents.map((ev) => {
                  const imgSrc = ev.imageUrl || ev.iconUrl || ev.tenant.iconUrl || ev.tenant.linePictureUrl || null;
                  const priceLabel = ev.price === 0
                    ? '無料'
                    : ev.price != null
                    ? `¥${ev.price.toLocaleString()}`
                    : ev.priceMale != null || ev.priceFemale != null
                    ? `男¥${ev.priceMale ?? '-'} / 女¥${ev.priceFemale ?? '-'}`
                    : null;
                  return (
                    <Link
                      key={ev.id}
                      href={`/e/${ev.tenantCode}/${ev.id}`}
                      className="flex gap-3 rounded-xl bg-white p-3 transition hover:shadow-md"
                      style={{ border: '1px solid #E5E7EB' }}
                    >
                      <div
                        className="flex-shrink-0 rounded-lg overflow-hidden bg-gray-100"
                        style={{ width: 80, height: 80 }}
                      >
                        {imgSrc ? (
                          <img src={imgSrc} alt={ev.title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center" style={{ background: '#F3F0FF' }}>
                            <svg width="24" height="24" fill="none" stroke="#7C3AED" strokeWidth="1.5" viewBox="0 0 24 24">
                              <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                            </svg>
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold leading-snug" style={{ fontSize: 13, color: '#17172B' }}>{ev.title}</p>
                        <p className="mt-1 text-xs font-semibold" style={{ color: '#7C3AED' }}>{formatEventDate(ev.heldAt)}</p>
                        <p className="mt-0.5 text-xs" style={{ color: '#64748B' }}>{ev.tenant.name}</p>
                        <p className="mt-0.5 text-xs truncate" style={{ color: '#94A3B8' }}>{ev.location}</p>
                        {priceLabel && (
                          <span
                            className="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold"
                            style={{
                              background: priceLabel === '無料' ? '#DCFCE7' : '#F3F0FF',
                              color: priceLabel === '無料' ? '#16A34A' : '#7C3AED',
                            }}
                          >
                            {priceLabel}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
              <div className="mt-6 text-center">
                <Link
                  href="/find/inkare"
                  className="inline-flex items-center gap-1 text-sm font-semibold transition hover:opacity-70"
                  style={{ color: '#7C3AED' }}
                >
                  イベント詳細を見る →
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* ── インカレサークルとは？ ── */}
        <section className="py-10 lg:py-14" style={{ background: '#FFFFFF' }}>
          <div className="mx-auto max-w-2xl px-4 sm:px-6">
            <h2 className="font-bold" style={{ fontSize: 'clamp(18px, 3.5vw, 26px)', color: '#17172B' }}>
              インカレサークルとは？
            </h2>
            <p className="mt-4 leading-relaxed" style={{ fontSize: 15, color: '#64748B' }}>
              インカレサークルとは、大学の枠を超えて、さまざまな学校の学生が交流・活動するサークルです。スポーツや交流会などを通じて、普段の大学生活では出会えない仲間とつながることができます。
            </p>
            <p className="mt-3 leading-relaxed" style={{ fontSize: 15, color: '#64748B' }}>
              COMIUでは、東京で活動するインカレサークルや開催予定のイベントを探し、参加条件を確認したうえでLINEから参加予約できます。
            </p>
          </div>
        </section>

        {/* ── インカレサークルに関するよくある質問 ── */}
        <section className="py-10 lg:py-14" style={{ background: '#F7F5FC' }}>
          <div className="mx-auto max-w-2xl px-4 sm:px-6">
            <h2 className="font-bold text-center" style={{ fontSize: 'clamp(18px, 3.5vw, 26px)', color: '#17172B' }}>
              インカレサークルに関するよくある質問
            </h2>
            <div className="mt-8 flex flex-col gap-4">
              {FAQ_ITEMS.map((f) => (
                <div key={f.q} className="rounded-xl bg-white p-5" style={{ border: '1px solid #E5E7EB' }}>
                  <p className="font-bold" style={{ fontSize: 15, color: '#17172B' }}>Q. {f.q}</p>
                  <p className="mt-2 text-sm leading-relaxed" style={{ color: '#64748B' }}>{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── インカレサークル参加ガイド ── */}
        {latestArticles.length > 0 && (
          <section className="py-10 lg:py-14" style={{ background: '#FFFFFF' }}>
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="font-bold" style={{ fontSize: 20, color: '#17172B' }}>インカレサークル参加ガイド</h2>
                <Link href="/guide" className="font-semibold" style={{ fontSize: 12, color: '#7C3AED' }}>もっと見る →</Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {latestArticles.map((a) => (
                  <Link
                    key={a.slug}
                    href={`/guide/${a.slug}`}
                    className="rounded-xl bg-white p-4 transition hover:shadow-sm"
                    style={{ border: '1px solid #E5E7EB' }}
                  >
                    {a.category && (
                      <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: '#F3F0FF', color: '#7C3AED' }}>
                        {a.category}
                      </span>
                    )}
                    <p className="mt-2 font-bold leading-snug" style={{ fontSize: 13, color: '#17172B' }}>{a.title}</p>
                    {a.excerpt && (
                      <p className="mt-1 text-xs leading-relaxed" style={{ color: '#64748B' }}>{excerpt(a.excerpt, 48)}</p>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── COMIUとは ── */}
        <section className="py-10 lg:py-16" style={{ background: '#F7F5FC' }}>
          <div className="mx-auto max-w-4xl px-4 sm:px-6 text-center">
            <h2 className="font-bold" style={{ fontSize: 'clamp(20px, 4vw, 28px)', color: '#17172B' }}>
              COMIUとは
            </h2>
            <p className="mt-4 leading-relaxed" style={{ fontSize: 15, color: '#64748B', maxWidth: 520, margin: '16px auto 0' }}>
              COMIUは東京のサークル・イベントを探して、LINEで簡単に参加申込できるプラットフォームです。
              インカレサークルから社会人サークルまで幅広く掲載。初心者歓迎・一人参加OKの団体を比較できます。
            </p>
            <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-3">
              {[
                { title: '探す', desc: 'カテゴリや地域から自分に合ったサークルを見つけられます。', icon: <svg width="28" height="28" fill="none" stroke="#7C3AED" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg> },
                { title: '比較する', desc: '一人参加率・競技レベル・参加費を比較して選べます。', icon: <svg width="28" height="28" fill="none" stroke="#7C3AED" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> },
                { title: '参加する', desc: 'LINEで友達追加するだけで、かんたんに参加申込できます。', icon: <svg width="28" height="28" fill="none" stroke="#7C3AED" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.42C1.6 2.35 2.37 1.47 3.44 1.37h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.09a16 16 0 0 0 6 6l.78-.78a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 21.5 15.5v3"/></svg> },
              ].map((s) => (
                <div key={s.title} className="flex flex-col items-center rounded-2xl bg-white p-6" style={{ border: '1px solid #E5E7EB' }}>
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: '#F3F0FF' }}>
                    {s.icon}
                  </div>
                  <h3 className="font-bold" style={{ fontSize: 16, color: '#17172B' }}>{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-center" style={{ color: '#64748B' }}>{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── LINEでかんたん予約 ── */}
        <section className="py-10 lg:py-14" style={{ background: '#FFFFFF' }}>
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="font-bold text-center" style={{ fontSize: 'clamp(18px, 3.5vw, 26px)', color: '#17172B' }}>
              LINEでかんたん予約
            </h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-3">
              {[
                { step: '01', title: 'サークルを探す', desc: 'カテゴリや検索でサークルを見つけます。' },
                { step: '02', title: 'LINEで友達追加', desc: 'サークルのLINEアカウントを友達追加します。' },
                { step: '03', title: 'イベントに参加', desc: 'メッセージで参加申込するだけで完了です。' },
              ].map((s) => (
                <div key={s.step} className="flex gap-4 items-start">
                  <div
                    className="flex-shrink-0 flex items-center justify-center rounded-full font-black text-white"
                    style={{ width: 44, height: 44, background: '#7C3AED', fontSize: 14 }}
                  >
                    {s.step}
                  </div>
                  <div>
                    <p className="font-bold" style={{ fontSize: 15, color: '#17172B' }}>{s.title}</p>
                    <p className="mt-1 text-sm leading-relaxed" style={{ color: '#64748B' }}>{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── サークル運営者向け ── */}
        <section className="py-10 lg:py-14" style={{ background: '#F7F5FC' }}>
          <div className="mx-auto max-w-2xl px-4 sm:px-6 text-center">
            <h2 className="font-bold" style={{ fontSize: 'clamp(18px, 3.5vw, 26px)', color: '#17172B' }}>
              サークルを無料掲載しませんか？
            </h2>
            <p className="mt-4 leading-relaxed" style={{ fontSize: 15, color: '#64748B' }}>
              COMIUに団体を掲載して、LINE予約機能を使って参加者を集めましょう。
              掲載は無料からスタートできます。
            </p>
            <Link
              href="/register"
              className="mt-6 inline-flex items-center justify-center rounded-full text-white font-bold transition hover:opacity-90"
              style={{ background: '#7C3AED', height: 52, paddingLeft: 32, paddingRight: 32, fontSize: 15 }}
            >
              無料で掲載を始める
            </Link>
          </div>
        </section>

        {/* ── フッター ── */}
        <footer className="py-10" style={{ background: '#17172B' }}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <Link href="/" className="font-black tracking-tight text-white" style={{ fontSize: 20 }}>COMIU</Link>
                <p className="mt-2 text-sm" style={{ color: 'rgba(255,255,255,0.40)' }}>東京のサークル・イベント検索プラットフォーム</p>
              </div>
              <nav className="flex flex-wrap gap-x-6 gap-y-2">
                {[
                  { label: 'サークルを探す', href: '/find' },
                  { label: 'インカレサークル', href: '/find/inkare' },
                  { label: 'バドミントン',    href: '/find/badminton' },
                  { label: 'バスケ',          href: '/find/basket' },
                  { label: 'ガイド',          href: '/guide' },
                  { label: '料金プラン',      href: '/pricing' },
                  { label: '掲載申込',        href: '/register' },
                  { label: 'ログイン',        href: '/login' },
                ].map((l) => (
                  <Link key={l.href} href={l.href} className="text-sm transition hover:text-white" style={{ color: 'rgba(255,255,255,0.42)' }}>
                    {l.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div
              className="border-t pt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'rgba(255,255,255,0.08)' }}
            >
              <p className="text-xs" style={{ color: 'rgba(255,255,255,0.28)' }}>© 2024 COMIU. All rights reserved.</p>
              <div className="flex gap-4">
                {[
                  { label: 'プライバシーポリシー', href: '/privacy' },
                  { label: '利用規約', href: '/terms' },
                  { label: 'お問い合わせ', href: OFFICIAL_LINE_URL },
                ].map((l) => (
                  <Link key={l.href} href={l.href} className="text-xs transition hover:text-white" style={{ color: 'rgba(255,255,255,0.28)' }}>
                    {l.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </footer>
      </main>
    </>
  );
}

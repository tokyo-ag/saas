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

  const CAT_CARDS = [
    { label: 'バスケ',          href: '/find/basket',    grad: 'linear-gradient(160deg,#c2410c 0%,#f97316 100%)' },
    { label: 'バドミントン',     href: '/find/badminton', grad: 'linear-gradient(160deg,#0369a1 0%,#38bdf8 100%)' },
    { label: 'フットサル',       href: '/find',           grad: 'linear-gradient(160deg,#166534 0%,#4ade80 100%)' },
    { label: '交流会',           href: '/find',           grad: 'linear-gradient(160deg,#5b21b6 0%,#a78bfa 100%)' },
    { label: '季節イベント',     href: '/find',           grad: 'linear-gradient(160deg,#9d174d 0%,#f9a8d4 100%)' },
    { label: 'その他のサークル', href: '/find',           grad: 'linear-gradient(160deg,#374151 0%,#9ca3af 100%)' },
  ] as const;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      {/* ══════════════════════════════════════════
          HERO — 1コンテナ: 写真 + 文字重ね
      ══════════════════════════════════════════ */}
      <section className="relative overflow-hidden" style={{ minHeight: 560, background: '#111827' }}>

        {/* 背景画像: モバイル↔PC切り替え */}
        <picture>
          <source media="(min-width: 1024px)" srcSet="/newcomiu/comiu-hero-desktop.webp" />
          <img
            src="/newcomiu/comiu-hero-mobile.webp"
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            loading="eager"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
            style={{ objectPosition: 'center 35%' }}
          />
        </picture>

        {/* グラデーションオーバーレイ: 上下暗く / 中央(顔エリア)は透明 */}
        <div className="absolute inset-0 pointer-events-none" style={{
          background: 'linear-gradient(180deg, rgba(17,24,39,0.25) 0%, rgba(17,24,39,0.05) 25%, transparent 45%, rgba(17,24,39,0.55) 75%, #111827 100%)',
        }} />
        {/* PC用: 右半分はより透明(写真を見せる) / 左半分は少し暗く(テキスト可読性) */}
        <div className="absolute inset-0 pointer-events-none hidden lg:block" style={{
          background: 'linear-gradient(90deg, rgba(17,24,39,0.45) 0%, rgba(17,24,39,0.15) 40%, transparent 65%)',
        }} />

        {/* コンテンツ */}
        <div className="relative z-10 flex flex-col mx-auto w-full max-w-7xl px-4 lg:px-10" style={{ minHeight: 560 }}>

          {/* ヘッダー (高さ64px) */}
          <header className="flex items-center justify-between" style={{ height: 64 }}>
            <Link href="/" className="text-[17px] font-black tracking-tight text-white">COMIU</Link>
            <nav className="hidden lg:flex items-center gap-6">
              <Link href="/find"         className="text-[13px] text-white/70 hover:text-white transition-colors">サークルを探す</Link>
              <Link href="/find/inkare"  className="text-[13px] text-white/70 hover:text-white transition-colors">インカレ</Link>
              <Link href="/guide"        className="text-[13px] text-white/70 hover:text-white transition-colors">COMIUとは</Link>
              <Link href="/pricing"      className="text-[13px] text-white/70 hover:text-white transition-colors">料金プラン</Link>
              <Link href="/login"        className="text-[13px] text-white/70 hover:text-white transition-colors">ログイン</Link>
            </nav>
            <div className="flex items-center gap-2">
              <Link href="/register"
                className="rounded-full px-4 py-2 text-[12px] lg:text-[13px] font-bold text-white"
                style={{ background: '#7C3AED' }}>
                無料で始める
              </Link>
              <div className="lg:hidden p-1.5">
                <svg width="22" height="22" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="1.8" viewBox="0 0 24 24">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
              </div>
            </div>
          </header>

          {/* キャッチコピー — 写真上部の暗い夜空エリアに重ねる */}
          <div className="pt-4 lg:pt-8 lg:max-w-[52%]">
            <h1 className="font-extrabold text-white" style={{
              fontSize: 'clamp(26px, 7.5vw, 56px)',
              fontWeight: 800,
              lineHeight: 1.2,
              letterSpacing: '-0.04em',
            }}>
              インカレサークル、<br />東京で見つかる。
            </h1>
            {/* 紫アクセントライン */}
            <div style={{ width: 48, height: 3, background: '#7C3AED', marginTop: 14, borderRadius: 9999 }} />
            <p className="hidden lg:block mt-3 font-medium text-white" style={{ fontSize: 14, lineHeight: 1.7, color: 'rgba(255,255,255,0.75)' }}>
              大学の枠をこえて、<br className="lg:hidden" />
              東京でつながる、広がる。
            </p>
          </div>

          {/* スペーサー: 顔エリアを確保 */}
          <div className="flex-1" style={{ minHeight: 'clamp(100px, 20vw, 200px)' }} />

          {/* 検索窓 + 特徴 — ヒーロー下部 */}
          <div className="pb-7 lg:pb-10 lg:max-w-[52%]">
            {/* 検索バー */}
            <form action="/find" method="get"
              className="flex items-center overflow-hidden"
              style={{ background: '#fff', height: 56, borderRadius: 9999, boxShadow: '0 2px 20px rgba(0,0,0,0.25)' }}>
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
              <button type="submit"
                className="shrink-0 flex items-center justify-center rounded-full text-white font-bold"
                style={{ background: '#7C3AED', width: 42, height: 42, margin: '0 7px 0 0', fontSize: 13 }}>
                検索
              </button>
            </form>

            {/* サービスの特徴 — 3項目横並び */}
            <div className="mt-4 flex gap-4 lg:gap-6">
              {[
                {
                  icon: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>,
                  text: '東京のサークルが見つかる',
                },
                {
                  icon: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.42C1.6 2.35 2.37 1.47 3.44 1.37h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.09a16 16 0 0 0 6 6l.78-.78a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 21.5 15.5v3"/></svg>,
                  text: 'LINEでかんたん予約',
                },
                {
                  icon: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
                  text: 'イベントで友達ができる',
                },
              ].map((f) => (
                <div key={f.text} className="flex items-center gap-1.5" style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)' }}>
                  <span style={{ color: 'rgba(255,255,255,0.55)' }}>{f.icon}</span>
                  {f.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════
          CONTENT — ライト背景
      ══════════════════════════════════════════ */}
      <main style={{ background: '#F7F5FC' }}>

        {/* ── カテゴリーセクション ── */}
        <section className="px-4 py-10 lg:py-14 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-[17px] font-bold" style={{ color: '#17172B' }}>人気のカテゴリから探す</h2>
              <Link href="/find" className="text-[12px] font-semibold" style={{ color: '#7C3AED' }}>すべて見る →</Link>
            </div>
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
              {CAT_CARDS.map((cat) => (
                <Link
                  key={cat.label}
                  href={cat.href}
                  className="relative flex flex-col items-center justify-end overflow-hidden transition active:scale-95 hover:brightness-110"
                  style={{ borderRadius: 12, aspectRatio: '3/4', background: cat.grad }}>
                  {/* 下部グラデ + テキスト */}
                  <div className="absolute inset-0 pointer-events-none"
                    style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.65) 0%, transparent 55%)' }} />
                  <span className="relative pb-3 text-center text-white font-bold leading-tight"
                    style={{ fontSize: 'clamp(10px, 2.5vw, 13px)', textShadow: '0 1px 4px rgba(0,0,0,0.5)' }}>
                    {cat.label}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── おすすめサークル ── */}
        {featured.length > 0 && (
          <section className="px-4 py-10 lg:py-12 sm:px-6" style={{ borderTop: '1px solid #e5e0f0' }}>
            <div className="mx-auto max-w-6xl">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-[17px] font-bold" style={{ color: '#17172B' }}>おすすめのサークル</h2>
                <Link href="/find" className="text-[12px] font-semibold" style={{ color: '#7C3AED' }}>すべて見る →</Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {featured.slice(0, 8).map((t) => {
                  const imgSrc = t.linePictureUrl ?? t.iconUrl;
                  return (
                    <Link
                      key={t.id}
                      href={`/e/${t.code}`}
                      className="group flex flex-col overflow-hidden transition-all hover:shadow-lg active:scale-[0.98]"
                      style={{ background: '#fff', borderRadius: 12, border: '1px solid #e9e3f5' }}>
                      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '1 / 1' }}>
                        {imgSrc ? (
                          <img src={imgSrc} alt={t.name} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center text-5xl font-black" style={{ background: 'linear-gradient(135deg,#ede9fe,#ddd6fe)', color: '#7C3AED' }}>
                            {(t.lineDisplayName ?? t.name).slice(0, 1)}
                          </div>
                        )}
                        {t.portalCategory && (
                          <span className="absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(8px)' }}>
                            {t.portalCategory}
                          </span>
                        )}
                      </div>
                      <div className="px-3 py-3">
                        <p className="truncate text-[13px] font-bold" style={{ color: '#17172B' }}>{t.lineDisplayName ?? t.name}</p>
                        {t.description && <p className="mt-1 line-clamp-2 text-[11px] leading-5" style={{ color: '#6b7280' }}>{excerpt(t.description)}</p>}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ── COMIUとは ── */}
        <section className="px-4 py-14 lg:py-20 sm:px-6" style={{ borderTop: '1px solid #e5e0f0', background: '#fff' }}>
          <div className="mx-auto max-w-5xl">
            <div className="lg:flex lg:gap-16 lg:items-center">
              <div className="lg:flex-1">
                <p className="text-[11px] font-bold tracking-widest uppercase mb-3" style={{ color: '#7C3AED' }}>COMIUとは</p>
                <h2 className="text-[22px] lg:text-[32px] font-bold leading-snug mb-5" style={{ color: '#17172B', letterSpacing: '-0.02em' }}>
                  東京の大学サークル・スポーツサークルを探して<br className="hidden lg:block" />LINEで予約できる、学生のためのプラットフォーム
                </h2>
                <ul className="space-y-3">
                  {[
                    '東京の大学サークルをまとめて探せる',
                    'LINEでイベント・活動にすぐ予約',
                    '大学の枠をこえた新しい仲間と出会える',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-3 text-[14px]" style={{ color: '#374151' }}>
                      <span className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: '#ede9fe' }}>
                        <svg width="10" height="10" fill="none" stroke="#7C3AED" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
                <Link href="/register"
                  className="mt-8 inline-flex items-center gap-2 rounded-full px-6 py-3 text-[14px] font-bold text-white"
                  style={{ background: '#7C3AED', boxShadow: '0 4px 16px rgba(124,58,237,0.35)' }}>
                  無料で始める
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                </Link>
              </div>
              <div className="mt-10 lg:mt-0 lg:w-80 xl:w-96">
                <div className="rounded-2xl overflow-hidden shadow-lg" style={{ aspectRatio: '4/3' }}>
                  <img src="/newcomiu/comiu-hero-mobile.webp" alt="COMIUで友達を作ろう" className="w-full h-full object-cover" style={{ objectPosition: 'center 30%' }} />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── LINE予約の使い方 ── */}
        <section className="px-4 py-14 lg:py-16 sm:px-6" style={{ borderTop: '1px solid #e5e0f0' }}>
          <div className="mx-auto max-w-5xl">
            <p className="text-[11px] font-bold tracking-widest uppercase mb-3 text-center" style={{ color: '#7C3AED' }}>使い方</p>
            <h2 className="text-[22px] font-bold text-center mb-10" style={{ color: '#17172B', letterSpacing: '-0.02em' }}>探して、比べて、予約まで。</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { n: '01', t: 'カテゴリーで絞り込む', b: 'インカレ・バドミントン・バスケ・社会人から選ぶ。初心者歓迎・一人参加率で比較できる。' },
                { n: '02', t: 'イベントの日程を確認', b: '開催日・場所・参加費をまとめて確認。自分のスケジュールに合ったイベントを選べる。' },
                { n: '03', t: 'LINEで予約する',     b: 'そのままLINEで予約。リマインドも自動で届く。', isLine: true },
              ].map((item) => (
                <div key={item.n} className="rounded-2xl p-6" style={{ background: '#fff', border: '1px solid #e9e3f5' }}>
                  <span className="text-2xl font-black" style={{ color: item.isLine ? '#06C755' : '#7C3AED' }}>{item.n}</span>
                  <p className="mt-3 font-bold text-[14px]" style={{ color: '#17172B' }}>{item.t}</p>
                  <p className="mt-2 text-[12px] leading-6" style={{ color: '#6b7280' }}>{item.b}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── ガイド記事 ── */}
        {latestArticles.length > 0 && (
          <section className="px-4 py-10 lg:py-12 sm:px-6" style={{ borderTop: '1px solid #e5e0f0' }}>
            <div className="mx-auto max-w-6xl">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-[17px] font-bold" style={{ color: '#17172B' }}>ガイド</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {latestArticles.map((a) => (
                  <Link key={a.slug} href={`/guide/${a.slug}`}
                    className="rounded-xl p-5 transition hover:shadow-md"
                    style={{ background: '#fff', border: '1px solid #e9e3f5' }}>
                    {a.category && (
                      <span className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold mb-2.5"
                        style={{ background: '#ede9fe', color: '#7C3AED' }}>{a.category}</span>
                    )}
                    <p className="text-[13px] font-semibold leading-snug line-clamp-2" style={{ color: '#17172B' }}>{a.title}</p>
                    {a.excerpt && <p className="mt-2 text-[11px] line-clamp-2 leading-5" style={{ color: '#6b7280' }}>{a.excerpt}</p>}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── FAQ ── */}
        <section className="px-4 py-12 lg:py-16 sm:px-6" style={{ borderTop: '1px solid #e5e0f0', background: '#fff' }}>
          <div className="mx-auto max-w-3xl">
            <h2 className="text-[20px] font-bold text-center mb-8" style={{ color: '#17172B' }}>よくある質問</h2>
            <div className="flex flex-col gap-2">
              {([
                { q: 'COMIUとは何ですか？', a: '東京のサークルを探してLINEで参加予約できるサービスです。インカレ・バドミントン・バスケ・社会人サークルなど初心者歓迎・一人参加OKの団体を比較できます。' },
                { q: '1人でサークルに参加しても大丈夫ですか？', a: 'はい。掲載サークルは一人参加率データを公開しています。上京したての方に多く利用されています。' },
                { q: 'サークルへの参加費はいくらですか？', a: '1回あたり500〜2,000円程度が一般的です。各サークルのページで参加費を確認できます。' },
                { q: '上京したての社会人が友達を作るには？', a: 'スポーツサークルへの参加が効果的です。COMIUでは一人参加率が高いサークルを掲載しており、LINEで気軽に問い合わせができます。' },
              ] as const).map((item, i) => (
                <details key={i} className="group rounded-xl px-5 py-4" style={{ background: '#F7F5FC', border: '1px solid #e5e0f0' }}>
                  <summary className="flex cursor-pointer items-center justify-between font-semibold text-[13px]" style={{ color: '#17172B' }}>
                    {item.q}
                    <span className="ml-2 shrink-0 group-open:rotate-180 transition-transform duration-200" style={{ color: '#7C3AED' }}>▾</span>
                  </summary>
                  <p className="mt-3 text-[13px] leading-7" style={{ color: '#6b7280' }}>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── サークル運営者向け ── */}
        <section className="px-4 py-14 lg:py-16 sm:px-6" style={{ borderTop: '1px solid #e5e0f0' }}>
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-[11px] font-bold tracking-widest uppercase mb-3" style={{ color: '#7C3AED' }}>For Organizers</p>
            <h2 className="text-[20px] lg:text-[28px] font-bold mb-4" style={{ color: '#17172B', letterSpacing: '-0.02em' }}>
              サークル運営をもっと楽に
            </h2>
            <p className="text-[14px] leading-7 mx-auto max-w-xl mb-8" style={{ color: '#6b7280' }}>
              LINEでの予約管理・参加者管理・告知をワンストップで。<br />
              COMIUに掲載して、新しいメンバーを集めよう。
            </p>
            <Link href="/pricing"
              className="inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-[14px] font-bold text-white"
              style={{ background: '#7C3AED', boxShadow: '0 4px 16px rgba(124,58,237,0.3)' }}>
              料金プランを見る
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
          </div>
        </section>

        {/* ── フッター ── */}
        <footer style={{ background: '#17172B', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="mx-auto max-w-6xl px-5 py-12">
            <div className="grid gap-8 sm:grid-cols-4">
              <div>
                <p className="font-bold text-white text-[16px]">COMIU</p>
                <p className="mt-2 text-[12px] leading-6 text-white/40">東京のサークルを探してLINEで予約できるサービス。</p>
                <Link href="/register"
                  className="mt-5 inline-block rounded-full px-5 py-2.5 text-[13px] font-bold text-white"
                  style={{ background: '#7C3AED' }}>
                  無料で登録する
                </Link>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">サークルを探す</p>
                <ul className="mt-4 space-y-2.5 text-[13px] text-white/45">
                  <li><Link href="/find/inkare"    className="hover:text-white/80 transition-colors">インカレサークル</Link></li>
                  <li><Link href="/find/badminton" className="hover:text-white/80 transition-colors">バドミントン</Link></li>
                  <li><Link href="/find/basket"    className="hover:text-white/80 transition-colors">バスケ</Link></li>
                  <li><Link href="/find/shakaijin" className="hover:text-white/80 transition-colors">社会人サークル</Link></li>
                  <li><Link href="/find"           className="hover:text-white/80 transition-colors">すべて</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">サービス</p>
                <ul className="mt-4 space-y-2.5 text-[13px] text-white/45">
                  <li><Link href="/pricing"    className="hover:text-white/80 transition-colors">料金プラン</Link></li>
                  <li><Link href="/organizers" className="hover:text-white/80 transition-colors">主催者向け</Link></li>
                  <li><Link href="/guide"      className="hover:text-white/80 transition-colors">運営ガイド</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">サポート</p>
                <ul className="mt-4 space-y-2.5 text-[13px] text-white/45">
                  <li><Link href="/contact"     className="hover:text-white/80 transition-colors">お問い合わせ</Link></li>
                  <li><Link href="/terms"       className="hover:text-white/80 transition-colors">利用規約</Link></li>
                  <li><Link href="/privacy"     className="hover:text-white/80 transition-colors">プライバシーポリシー</Link></li>
                  <li><Link href="/tokushouhou" className="hover:text-white/80 transition-colors">特定商取引法</Link></li>
                </ul>
              </div>
            </div>
            <p className="mt-10 text-center text-[11px] text-white/20">© {new Date().getFullYear()} COMIU</p>
          </div>
        </footer>
      </main>
    </>
  );
}

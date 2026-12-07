import Link from 'next/link';
import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { PublicCmsPage, BlogPostSummary, LiffEvent, TenantReview } from '@/lib/api';
import { imgUrl } from '@/lib/imgUrl';
import { IMAGE_BASE_URL, SITE_URL } from '@/lib/config';

type Props = {
  page: PublicCmsPage;
  reserveEvents: LiffEvent[];
  blogPosts: BlogPostSummary[];
  reviews: TenantReview[];
  tenantCode: string;
};

// ===== SVG Icons =====

function IconBell({ style }: { style?: CSSProperties }) {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <path d="M14 4a7 7 0 0 1 7 7v2l2 3H5l2-3v-2a7 7 0 0 1 7-7z" />
      <path d="M12 21a2 2 0 0 0 4 0" />
    </svg>
  );
}

function IconCalendar({ style }: { style?: CSSProperties }) {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <rect x="4" y="6" width="20" height="18" rx="3" />
      <path d="M9 4v4M19 4v4M4 12h20" />
      <rect x="9" y="16" width="4" height="4" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconStar({ style }: { style?: CSSProperties }) {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <path d="M14 4l2.5 5 5.5.8-4 3.9.9 5.5L14 16.8l-4.9 2.4.9-5.5-4-3.9 5.5-.8L14 4z" />
    </svg>
  );
}

function IconChat({ style }: { style?: CSSProperties }) {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <path d="M24 13.5c0 4.14-4.48 7.5-10 7.5-1.4 0-2.73-.22-3.95-.62L4 22l1.5-4.5C4.56 16.14 4 14.86 4 13.5 4 9.36 8.48 6 14 6s10 3.36 10 7.5z" />
    </svg>
  );
}

function IconHome({ style }: { style?: CSSProperties }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  );
}

function IconCreditCard({ style }: { style?: CSSProperties }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <rect x="1" y="4" width="22" height="16" rx="2" />
      <line x1="1" y1="10" x2="23" y2="10" />
    </svg>
  );
}

function IconUsers({ style }: { style?: CSSProperties }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function IconDoc({ style }: { style?: CSSProperties }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="16" y2="17" />
    </svg>
  );
}

function IconRefresh({ style }: { style?: CSSProperties }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  );
}

function ComiuLogo() {
  return (
    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <defs>
        <linearGradient id="cg" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5BC8A8" />
          <stop offset="100%" stopColor="#F4A0B5" />
        </linearGradient>
        <filter id="cs">
          <feDropShadow dx="0" dy="4" stdDeviation="8" floodColor="rgba(91,200,168,0.38)" />
        </filter>
      </defs>
      <rect x="4" y="4" width="58" height="48" rx="17" fill="url(#cg)" filter="url(#cs)" />
      <path d="M18 52 L28 42 L10 42 Z" fill="url(#cg)" />
      <line x1="33" y1="14" x2="33" y2="42" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
      <text x="17" y="32" fill="white" fontSize="13" fontWeight="800" textAnchor="middle" fontFamily="Arial,sans-serif" opacity="0.95">co</text>
      <text x="49" y="32" fill="white" fontSize="12" fontWeight="800" textAnchor="middle" fontFamily="Arial,sans-serif" opacity="0.95">MIU</text>
    </svg>
  );
}

// ===== Utilities =====

const WEEKDAY = ['日', '月', '火', '水', '木', '金', '土'] as const;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

function formatEventDate(dateStr: string) {
  const d = new Date(dateStr);
  return { month: MONTHS[d.getMonth()], day: d.getDate(), wday: WEEKDAY[d.getDay()] };
}

function formatPostDate(dateStr: string) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function formatPrice(price: number) {
  return price === 0 ? '無料' : `¥${price.toLocaleString()}`;
}

// ===== Simple Markdown renderer =====
function RenderBody({ body }: { body: string }) {
  const lines = body.split('\n');
  const nodes: React.ReactNode[] = [];
  let listBuffer: string[] = [];

  function flushList() {
    if (!listBuffer.length) return;
    nodes.push(
      <ul key={`ul-${nodes.length}`} style={{ padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8, margin: '12px 0' }}>
        {listBuffer.map((item, i) => (
          <li key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: '#2a4052', lineHeight: 1.65 }}>
            <span style={{ display: 'block', width: 6, height: 6, background: 'linear-gradient(135deg,#5BC8A8,#F4A0B5)', borderRadius: '50%', flexShrink: 0, marginTop: 8 }} />
            {item}
          </li>
        ))}
      </ul>
    );
    listBuffer = [];
  }

  lines.forEach((line, i) => {
    const h2 = line.match(/^##\s+(.*)/);
    const h3 = line.match(/^###\s+(.*)/);
    const li = line.match(/^-\s+(.*)/);

    if (h2) {
      flushList();
      nodes.push(<h2 key={i} style={{ fontSize: 15, fontWeight: 700, color: '#1a3040', margin: '20px 0 10px', letterSpacing: '-0.01em' }}>{h2[1]}</h2>);
    } else if (h3) {
      flushList();
      nodes.push(<h3 key={i} style={{ fontSize: 14, fontWeight: 700, color: '#2a4052', margin: '14px 0 8px' }}>{h3[1]}</h3>);
    } else if (li) {
      listBuffer.push(li[1]);
    } else if (!line.trim()) {
      flushList();
      nodes.push(<div key={i} style={{ height: 10 }} />);
    } else {
      flushList();
      nodes.push(<p key={i} style={{ fontSize: 14, lineHeight: 1.8, color: '#2a4052', overflowWrap: 'anywhere' }}>{line}</p>);
    }
  });
  flushList();
  return <>{nodes}</>;
}

// ===== Shared style tokens =====
const glass: CSSProperties = {
  background: 'rgba(255,255,255,0.68)',
  backdropFilter: 'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border: '1px solid rgba(255,255,255,0.82)',
  boxShadow: '0 4px 32px rgba(91,200,168,0.09), 0 1px 8px rgba(0,0,0,0.05), inset 0 1px 0 rgba(255,255,255,0.95)',
  borderRadius: 24,
};

const innerCard: CSSProperties = {
  background: 'rgba(255,255,255,0.55)',
  border: '1px solid rgba(255,255,255,0.72)',
  borderRadius: 16,
};

const sectionTitleStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 15,
  fontWeight: 700,
  color: '#1a3040',
  letterSpacing: '0.02em',
  marginBottom: 16,
};

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 style={sectionTitleStyle}>
      <span style={{ display: 'block', width: 3, height: 16, background: 'linear-gradient(to bottom,#5BC8A8,#F4A0B5)', borderRadius: 2, flexShrink: 0 }} />
      {children}
    </h2>
  );
}

const NAV_ICONS: Record<string, React.ReactNode> = {
  bell: <IconBell style={{ color: '#5BC8A8' }} />,
  calendar: <IconCalendar style={{ color: '#5BC8A8' }} />,
  star: <IconStar style={{ color: '#5BC8A8' }} />,
  chat: <IconChat style={{ color: '#5BC8A8' }} />,
};

// ===== Static content =====

const FEATURES = [
  {
    icon: <IconHome style={{ color: '#5BC8A8' }} />,
    title: '無料ホームページ作成',
    desc: 'サークル専用の公開ページを無料で作成。イベント情報・ブログ・口コミを一元表示。',
    id: 'feature-homepage',
  },
  {
    icon: <IconCalendar style={{ color: '#5BC8A8' }} />,
    title: 'LINE予約システム',
    desc: '参加者はLINEから1クリックで予約。アカウント登録不要でメンバー集客を簡単に。',
    id: 'feature-reserve',
  },
  {
    icon: <IconCreditCard style={{ color: '#5BC8A8' }} />,
    title: 'オンライン決済',
    desc: 'Stripe・PayPay対応。参加費の事前決済でキャンセル率を削減し、当日の集金をゼロに。',
    id: 'feature-payment',
  },
  {
    icon: <IconBell style={{ color: '#5BC8A8' }} />,
    title: '自動リマインド',
    desc: 'イベント前日にLINEで参加者全員へ自動通知。連絡の手間を大幅に削減。',
    id: 'feature-remind',
  },
  {
    icon: <IconUsers style={{ color: '#5BC8A8' }} />,
    title: '会員・参加者管理',
    desc: '参加者名簿・出欠管理・入金状況をダッシュボードでまとめて管理。',
    id: 'feature-members',
  },
  {
    icon: <IconDoc style={{ color: '#5BC8A8' }} />,
    title: '活動ブログ',
    desc: 'SEO対応の活動記事を投稿して、検索からの新規メンバー集客を強化。',
    id: 'feature-blog',
  },
  {
    icon: <IconStar style={{ color: '#5BC8A8' }} />,
    title: '口コミ管理',
    desc: '参加者からのレビューを公開ページに表示。信頼性を高めてサークル集客を促進。',
    id: 'feature-reviews',
  },
  {
    icon: <IconRefresh style={{ color: '#5BC8A8' }} />,
    title: 'サブスクリプション',
    desc: '月額会費の自動請求に対応。毎月の請求作業を自動化してサークル運営を効率化。',
    id: 'feature-subscription',
  },
];

const TARGET_ORGS = [
  'スポーツサークル（バドミントン・バスケ・フットサルなど）',
  '趣味サークル（読書・料理・音楽・ゲームなど）',
  '社会人サークル・コミュニティ',
  'インカレサークル・大学サークル',
  '地域コミュニティ・自治会',
  'オンラインコミュニティ',
];

const HOW_TO_START = [
  { step: '1', title: 'LINEで無料登録', desc: 'COMIU公式LINEを友達追加して、無料でアカウントを作成します。' },
  { step: '2', title: 'ホームページを作成', desc: 'サークル名・説明文・画像を入力するだけで、公開ページが完成します。' },
  { step: '3', title: 'イベントを掲載・集客', desc: 'イベント情報を登録し、参加者にLINEで予約受付URLをシェアします。' },
  { step: '4', title: '運営を自動化', desc: '自動リマインド・決済・出欠管理で、運営の手間を大幅に削減できます。' },
];

const FAQ_ITEMS = [
  {
    q: 'サークルのホームページは無料で作れますか？',
    a: 'はい。無料プランでサークル専用のホームページを作成できます。イベント掲載・LINE予約受付・ブログ投稿もすべて無料プランで利用できます。',
  },
  {
    q: 'LINEで予約受付とはどういう仕組みですか？',
    a: '参加者はCOMIUのLINE公式アカウントから1クリックでイベントに予約できます。アカウント登録や面倒な手続きは一切不要です。運営者にはLINEで予約通知が届きます。',
  },
  {
    q: '参加費のオンライン決済はできますか？',
    a: 'はい。Stripe・PayPayによるオンライン決済に対応しています。参加費の事前徴収ができるため、当日のキャンセルや集金の手間を大幅に削減できます。',
  },
  {
    q: 'どのような団体が使えますか？',
    a: 'スポーツサークル・趣味サークル・社会人サークル・インカレサークル・コミュニティなど、あらゆる団体の運営に対応しています。',
  },
  {
    q: '自動リマインドはどんな機能ですか？',
    a: 'イベント開催前日に、参加申込者全員へLINEで自動的に参加案内を送信します。連絡の手間が省け、当日のドタキャンを減らす効果があります。',
  },
  {
    q: '月額会費の請求も自動化できますか？',
    a: 'はい。サブスクリプション機能で月額会費の自動請求に対応しています。毎月の請求作業を自動化できます。',
  },
  {
    q: '会員・参加者の管理はできますか？',
    a: 'はい。参加者名簿・出欠管理・入金状況をダッシュボードでまとめて管理できます。サークルの出欠管理や会員管理を一元化できます。',
  },
];

// ===== Main Component =====
export function ComiuPublicPage({ page, reserveEvents, blogPosts, reviews, tenantCode }: Props) {
  const sectionCopy = (() => {
    try { return JSON.parse(page.footerText ?? '{}') as Record<string, unknown>; }
    catch { return {} as Record<string, unknown>; }
  })();

  const navHiddenKeys = new Set<string>(
    Array.isArray(sectionCopy.navHiddenKeys) ? sectionCopy.navHiddenKeys as string[] : []
  );

  // Build contact URL from footerText
  const rawContact = typeof sectionCopy.contact === 'string' ? sectionCopy.contact : null;
  const rawLine = typeof sectionCopy.line === 'string' ? sectionCopy.line : null;
  const contactUrl = rawContact
    ? (rawContact.startsWith('http') ? rawContact : `https://${rawContact}`)
    : rawLine
      ? (rawLine.startsWith('http') ? rawLine : `https://lin.ee/${rawLine}`)
      : null;

  const blogLabel = page.blogLabel || 'お知らせ';
  const tenantName = page.tenant.name || page.tenant.lineDisplayName || 'COMIU';
  const iconSrc = imgUrl(page.tenant.iconUrl ?? page.tenant.linePictureUrl, IMAGE_BASE_URL);

  const upcomingEvents = reserveEvents
    .filter((e) => new Date(e.heldAt) > new Date() && e.status === 'open')
    .slice(0, 4);

  const hasBlog = blogPosts.length > 0;
  const hasEvents = upcomingEvents.length > 0;
  const hasReviews = reviews.length > 0;

  // ナビゲーション: お知らせ・予約する・口コミ の3項目のみ（常時表示）
  const NAV_CONFIG = [
    { key: 'news', label: blogLabel, href: `/clubs/${tenantCode}/blog`, icon: 'bell', show: !navHiddenKeys.has('blog') },
    { key: 'reserve', label: page.reserveLabel || '予約する', href: `/e/${tenantCode}`, icon: 'calendar', show: !navHiddenKeys.has('reserve') },
    { key: 'reviews', label: '口コミ', href: `/clubs/${tenantCode}/reviews`, icon: 'star', show: !navHiddenKeys.has('reviews') },
  ];
  const visibleNav = NAV_CONFIG.filter((n) => n.show);

  // JSON-LD
  const canonicalUrl = `${SITE_URL}/clubs/${tenantCode}/${(page as unknown as { slug: string }).slug ?? 'comiu-comiu'}`;
  const softwareAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'COMIU',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any',
    description: 'サークル・コミュニティ運営のためのオールインワンSaaS。LINEから予約・決済・自動リマインドをすべて完結。初期費用¥0。',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY', description: '無料プランあり' },
    url: SITE_URL,
    applicationSubCategory: 'コミュニティ管理',
    featureList: 'LINE連携,イベント予約,オンライン決済,自動リマインド,会員管理,活動ブログ,口コミ,サブスクリプション管理',
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: tenantName, item: canonicalUrl },
    ],
  };
  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'COMIU',
    url: SITE_URL,
    description: 'スポーツ・趣味・社会人サークルのコミュニティ運営SaaS。LINEでかんたんに予約・決済・会員管理ができる。',
    ...(iconSrc ? { logo: iconSrc } : {}),
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', availableLanguage: 'Japanese' },
  };
  const webSiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'COMIU',
    url: SITE_URL,
    description: 'サークル・コミュニティ運営のオールインワンSaaS。ホームページ無料作成・LINE予約・決済・会員管理。',
  };
  const webPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'サークルのホームページを無料作成｜集客・LINE予約・会員管理ならCOMIU',
    description: 'COMIUはサークル・コミュニティのホームページを無料作成し、LINE予約・オンライン決済・自動リマインド・会員管理をまとめて管理できる運営SaaSです。',
    url: canonicalUrl,
    isPartOf: { '@type': 'WebSite', name: 'COMIU', url: SITE_URL },
    inLanguage: 'ja',
    about: { '@type': 'SoftwareApplication', name: 'COMIU', url: SITE_URL },
  };
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map(item => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  // システムフォント優先: 149KBのGoogle Fonts CSSと28リクエストを排除してFCPを改善
  const font = "'Hiragino Kaku Gothic ProN','Yu Gothic',Meiryo,'Noto Sans JP',sans-serif";

  return (
    <main style={{
      fontFamily: font,
      background: 'linear-gradient(145deg, #c4ece0 0%, #e0dcf8 50%, #f8d0e6 100%)',
      minHeight: '100dvh',
    }}>
      {/* JSON-LD 構造化データ */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareAppJsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteJsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webPageJsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />

      <div style={{ maxWidth: 480, margin: '0 auto', paddingBottom: 56 }}>

        {/* ===== HEADER ===== */}
        <header style={{ textAlign: 'center', padding: '48px 24px 20px' }}>
          <div style={{ display: 'inline-flex', marginBottom: 20, filter: 'drop-shadow(0 6px 20px rgba(91,200,168,0.32))' }}>
            {iconSrc ? (
              <Image
                src={iconSrc}
                alt={`${tenantName}のロゴ`}
                width={80}
                height={80}
                priority
                style={{ width: 80, height: 80, objectFit: 'contain', borderRadius: 16 }}
              />
            ) : (
              <img
                src="/comiu-icon.png"
                alt={`${tenantName}のロゴ`}
                width={80}
                height={80}
                fetchPriority="high"
                style={{ width: 80, height: 80, objectFit: 'contain', borderRadius: 16 }}
              />
            )}
          </div>
          <h1 style={{
            fontSize: 26,
            fontWeight: 900,
            letterSpacing: '-0.03em',
            lineHeight: 1.15,
            marginBottom: 10,
            background: 'linear-gradient(135deg,#2a9870 0%,#c05888 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
          }}>
            {page.title}
          </h1>
          {page.subtitle && (
            <p style={{ fontSize: 13, fontWeight: 500, color: '#3a5a70', lineHeight: 1.7, letterSpacing: '0.01em' }}>
              {page.subtitle}
            </p>
          )}
        </header>

        {/* ===== NAV GRID ===== */}
        {visibleNav.length > 0 && (
          <nav style={{ padding: '0 20px 12px' }} aria-label="メインナビゲーション">
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
            }}>
              {visibleNav.map((item, idx) => (
                <Link
                  key={item.key}
                  href={item.href}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '18px 12px 16px',
                    textDecoration: 'none',
                    background: 'rgba(255,255,255,0.72)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    border: '1.5px solid rgba(255,255,255,0.88)',
                    borderRadius: 20,
                    color: '#1a3040',
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.02em',
                    boxShadow: '0 2px 16px rgba(91,200,168,0.14), 0 1px 4px rgba(0,0,0,0.05), inset 0 1px 0 rgba(255,255,255,1)',
                    // 3項目のとき最後の1つは2カラム全幅
                    ...(visibleNav.length % 2 === 1 && idx === visibleNav.length - 1
                      ? { gridColumn: '1 / -1' }
                      : {}),
                  }}
                >
                  {NAV_ICONS[item.icon]}
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        )}

        {/* ===== CONTENT ===== */}
        <div style={{ padding: '8px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* COMIUについて（DBから取得した動的コンテンツ） */}
          {page.body && (
            <article style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-about-db">
              <SectionTitle>COMIUについて</SectionTitle>
              <div id="section-about-db" style={{ display: 'contents' }}>
                <RenderBody body={page.body} />
              </div>
            </article>
          )}

          {/* ===== COMIUとは（静的サービス説明） ===== */}
          <article id="about-comiu" style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-what-is-comiu">
            <SectionTitle>COMIUとは</SectionTitle>
            <p id="section-what-is-comiu" style={{ fontSize: 14, lineHeight: 1.85, color: '#2a4052', marginBottom: 14 }}>
              COMIUはスポーツ・趣味・社会人サークルなど、あらゆるコミュニティの運営者向けオールインワンSaaSです。
              サークルのホームページ無料作成から、LINE予約・オンライン決済・自動リマインド・会員管理・活動ブログ・口コミ収集まで、サークル運営に必要な機能をひとつのツールで提供します。
            </p>
            <p style={{ fontSize: 14, lineHeight: 1.85, color: '#2a4052', marginBottom: 14 }}>
              参加者はLINEから1クリックで予約でき、アカウント登録は一切不要。運営者は管理画面でイベント掲載・出欠確認・入金状況をまとめて管理できます。
              初期費用¥0で始められるため、小規模なサークルでも気軽に導入できます。
            </p>
            <ul style={{ padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }} aria-label="COMIUの主な特徴">
              {[
                'サークルホームページを無料作成・カスタマイズ',
                'LINEでメンバー募集・イベント集客',
                '参加費のオンライン決済でキャッシュレス化',
                'イベント前日の自動リマインドで当日欠席を削減',
                '参加者名簿・出欠管理・入金状況をダッシュボードで一元管理',
              ].map((item, i) => (
                <li key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: '#2a4052', lineHeight: 1.65 }}>
                  <span style={{ display: 'block', width: 6, height: 6, background: 'linear-gradient(135deg,#5BC8A8,#F4A0B5)', borderRadius: '50%', flexShrink: 0, marginTop: 8 }} aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </article>

          {/* ===== 無料ホームページ作成 CTA ===== */}
          <section id="create-homepage" style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-cta-title">
            <SectionTitle>無料でホームページ作成</SectionTitle>
            <p id="section-cta-title" style={{ fontSize: 14, lineHeight: 1.85, color: '#2a4052', marginBottom: 16 }}>
              サークルのホームページを今すぐ無料で作成できます。イベント掲載・メンバー募集・LINE予約受付・ブログ投稿がすべて無料プランで利用可能。
              初期費用¥0・月額費用¥0で始められます。
            </p>
            <a
              href="https://comiu.link/organizers"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '16px',
                background: 'linear-gradient(135deg,#5BC8A8,#7baee0)',
                color: 'white',
                textDecoration: 'none',
                borderRadius: 20,
                fontSize: 15,
                fontWeight: 700,
                letterSpacing: '0.02em',
                boxShadow: '0 4px 20px rgba(91,200,168,0.32), 0 2px 8px rgba(0,0,0,0.08)',
                fontFamily: font,
              }}
            >
              <IconHome style={{ color: 'rgba(255,255,255,0.9)' }} />
              無料でホームページを作成する
            </a>
            <p style={{ marginTop: 10, fontSize: 11, color: '#608090', textAlign: 'center' }}>
              初期費用¥0 ・ アカウント登録無料
            </p>
          </section>

          {/* ===== 主な機能 ===== */}
          <section id="features" style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-features-title">
            <h2 id="section-features-title" style={{ ...sectionTitleStyle }}>
              <span style={{ display: 'block', width: 3, height: 16, background: 'linear-gradient(to bottom,#5BC8A8,#F4A0B5)', borderRadius: 2, flexShrink: 0 }} aria-hidden />
              主な機能
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {FEATURES.map((f) => (
                <div key={f.id} id={f.id} style={{ ...innerCard, padding: '14px 12px' }}>
                  <div style={{ marginBottom: 6 }}>{f.icon}</div>
                  <h3 style={{ fontSize: 12.5, fontWeight: 700, color: '#1a3040', marginBottom: 4, lineHeight: 1.3 }}>{f.title}</h3>
                  <p style={{ fontSize: 11.5, color: '#608090', lineHeight: 1.6 }}>{f.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ===== 予約する（動的コンテンツ） ===== */}
          <section style={{ ...glass, padding: '24px 22px' }} id="reserve" aria-label="予約する">
            <SectionTitle>予約する</SectionTitle>
            {hasEvents ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upcomingEvents.map((event) => {
                  const { month, day, wday } = formatEventDate(event.heldAt);
                  return (
                    <Link
                      key={event.id}
                      href={`/e/${tenantCode}/${event.id}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', ...innerCard, padding: '12px 14px' }}
                    >
                      <div style={{
                        flexShrink: 0, width: 48, textAlign: 'center',
                        background: 'linear-gradient(135deg,#5BC8A8,#7baee8)',
                        borderRadius: 12, padding: '8px 4px', color: 'white',
                      }}>
                        <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.05em', opacity: 0.9 }}>{month}</div>
                        <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.1, margin: '1px 0' }}>{day}</div>
                        <div style={{ fontSize: 9, fontWeight: 600, opacity: 0.9 }}>{wday}</div>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1a3040', marginBottom: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {event.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#608090', display: 'flex', alignItems: 'center', gap: 8 }}>
                          {event.location && <span>{event.location}</span>}
                          <span style={{ display: 'inline-block', background: 'rgba(91,200,168,0.12)', color: '#2a8870', borderRadius: 6, padding: '1px 7px', fontSize: 11, fontWeight: 600 }}>
                            {formatPrice(event.price)}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
                <div style={{ textAlign: 'center', paddingTop: 4 }}>
                  <Link href={`/e/${tenantCode}`} style={{ fontSize: 12.5, color: '#5BC8A8', fontWeight: 600, textDecoration: 'none' }}>
                    すべてのイベントを見る →
                  </Link>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 13.5, color: '#608090', lineHeight: 1.7 }}>
                現在予約受付中のイベントはありません。<br />
                <Link href={`/e/${tenantCode}`} style={{ color: '#5BC8A8', fontWeight: 600, textDecoration: 'none' }}>
                  スケジュール一覧を見る →
                </Link>
              </p>
            )}
          </section>

          {/* ===== お知らせ（動的コンテンツ） ===== */}
          <section style={{ ...glass, padding: '24px 22px' }} id="news" aria-label={blogLabel}>
            <SectionTitle>{blogLabel}</SectionTitle>
            {hasBlog ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {blogPosts.slice(0, 4).map((post) => {
                  const coverUrl = imgUrl(post.coverImageUrl, IMAGE_BASE_URL);
                  return (
                    <Link
                      key={post.id}
                      href={`/clubs/${tenantCode}/blog/${post.slug}`}
                      style={{ display: 'flex', gap: 12, textDecoration: 'none', alignItems: 'center', ...innerCard, padding: '12px 14px' }}
                    >
                      {coverUrl ? (
                        <img src={coverUrl} alt={post.title} width={52} height={52} style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} />
                      ) : (
                        <div style={{ width: 52, height: 52, borderRadius: 10, background: 'linear-gradient(135deg,#c8ede4,#f0d4e8)', flexShrink: 0 }} aria-hidden />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#1a3040', marginBottom: 4, lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {post.title}
                        </div>
                        <div style={{ fontSize: 11, color: '#608090' }}>
                          {formatPostDate(post.publishedAt ?? post.createdAt)}
                        </div>
                      </div>
                    </Link>
                  );
                })}
                {blogPosts.length > 4 && (
                  <div style={{ textAlign: 'center', paddingTop: 4 }}>
                    <Link href={`/clubs/${tenantCode}/blog`} style={{ fontSize: 12.5, color: '#5BC8A8', fontWeight: 600, textDecoration: 'none' }}>
                      すべて見る →
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: 13.5, color: '#608090', lineHeight: 1.7 }}>
                まだ記事はありません。公開されるとここに表示されます。
              </p>
            )}
          </section>

          {/* ===== 口コミ（動的コンテンツ） ===== */}
          <section style={{ ...glass, padding: '24px 22px' }} id="reviews" aria-label="口コミ">
            <SectionTitle>口コミ</SectionTitle>
            {hasReviews ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {reviews.slice(0, 3).map((review) => {
                  const avatarUrl = imgUrl(review.authorIconUrl, IMAGE_BASE_URL);
                  const initial = review.authorName?.charAt(0) ?? '?';
                  return (
                    <div key={review.id} style={{ ...innerCard, padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        {avatarUrl ? (
                          <img src={avatarUrl} alt={`${review.authorName}のアイコン`} width={32} height={32} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#5BC8A8,#F4A0B5)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 13, fontWeight: 700, flexShrink: 0 }} aria-hidden>
                            {initial}
                          </div>
                        )}
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1a3040' }}>{review.authorName}</span>
                      </div>
                      <p style={{ fontSize: 13, lineHeight: 1.75, color: '#2a4052' }}>{review.content}</p>
                    </div>
                  );
                })}
                {reviews.length > 3 && (
                  <div style={{ textAlign: 'center', paddingTop: 4 }}>
                    <Link href={`/clubs/${tenantCode}/reviews`} style={{ fontSize: 12.5, color: '#5BC8A8', fontWeight: 600, textDecoration: 'none' }}>
                      すべての口コミを見る →
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: 13.5, color: '#608090', lineHeight: 1.7 }}>
                まだ口コミはありません。
              </p>
            )}
          </section>

          {/* ===== 対象となる団体 ===== */}
          <section id="target-users" style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-target-title">
            <h2 id="section-target-title" style={sectionTitleStyle}>
              <span style={{ display: 'block', width: 3, height: 16, background: 'linear-gradient(to bottom,#5BC8A8,#F4A0B5)', borderRadius: 2, flexShrink: 0 }} aria-hidden />
              対象となる団体
            </h2>
            <p style={{ fontSize: 13.5, color: '#2a4052', lineHeight: 1.7, marginBottom: 14 }}>
              COMIUはさまざまなコミュニティ運営に対応しています。
            </p>
            <ul style={{ padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {TARGET_ORGS.map((org, i) => (
                <li key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: '#2a4052', lineHeight: 1.65 }}>
                  <span style={{ display: 'block', width: 6, height: 6, background: 'linear-gradient(135deg,#5BC8A8,#F4A0B5)', borderRadius: '50%', flexShrink: 0, marginTop: 8 }} aria-hidden />
                  {org}
                </li>
              ))}
            </ul>
          </section>

          {/* ===== 利用開始までの流れ ===== */}
          <section id="how-to-start" style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-howto-title">
            <h2 id="section-howto-title" style={sectionTitleStyle}>
              <span style={{ display: 'block', width: 3, height: 16, background: 'linear-gradient(to bottom,#5BC8A8,#F4A0B5)', borderRadius: 2, flexShrink: 0 }} aria-hidden />
              利用開始までの流れ
            </h2>
            <ol style={{ padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {HOW_TO_START.map((step) => (
                <li key={step.step} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <span style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                    background: 'linear-gradient(135deg,#5BC8A8,#7baee8)',
                    color: 'white', fontSize: 13, fontWeight: 700,
                  }}>{step.step}</span>
                  <div>
                    <h3 style={{ fontSize: 13.5, fontWeight: 700, color: '#1a3040', marginBottom: 2 }}>{step.title}</h3>
                    <p style={{ fontSize: 12.5, color: '#608090', lineHeight: 1.6 }}>{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* ===== よくある質問 ===== */}
          <section id="faq" style={{ ...glass, padding: '24px 22px' }} aria-labelledby="section-faq-title">
            <h2 id="section-faq-title" style={sectionTitleStyle}>
              <span style={{ display: 'block', width: 3, height: 16, background: 'linear-gradient(to bottom,#5BC8A8,#F4A0B5)', borderRadius: 2, flexShrink: 0 }} aria-hidden />
              よくある質問
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {FAQ_ITEMS.map((item, i) => (
                <details key={i} style={{ ...innerCard, overflow: 'hidden' }}>
                  <summary style={{
                    display: 'flex', cursor: 'pointer', listStyle: 'none',
                    alignItems: 'center', justifyContent: 'space-between',
                    padding: '14px 16px', userSelect: 'none',
                    fontFamily: font,
                  }}>
                    <h3 style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: '#1a3040', margin: 0, lineHeight: 1.5 }}>{item.q}</h3>
                    <span style={{ marginLeft: 8, flexShrink: 0, fontSize: 12, color: '#5BC8A8', fontWeight: 700 }}>▼</span>
                  </summary>
                  <div style={{ borderTop: '1px solid rgba(91,200,168,0.15)', padding: '12px 16px' }}>
                    <p style={{ fontSize: 13, lineHeight: 1.75, color: '#2a4052', margin: 0 }}>{item.a}</p>
                  </div>
                </details>
              ))}
            </div>
          </section>

          {/* ===== お問い合わせ ===== */}
          {contactUrl && !navHiddenKeys.has('contact') && (
            <section style={{ ...glass, padding: '24px 22px' }} id="contact" aria-label="お問い合わせ">
              <SectionTitle>お問い合わせ</SectionTitle>
              <a
                href={contactUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  padding: '17px',
                  background: 'linear-gradient(135deg,#5BC8A8,#7baee0)',
                  color: 'white',
                  textDecoration: 'none',
                  borderRadius: 20,
                  fontSize: 15,
                  fontWeight: 700,
                  letterSpacing: '0.02em',
                  boxShadow: '0 4px 20px rgba(91,200,168,0.32), 0 2px 8px rgba(0,0,0,0.08)',
                  fontFamily: font,
                }}
              >
                <IconChat style={{ color: 'rgba(255,255,255,0.9)' }} />
                公式LINEで問い合わせ
              </a>
            </section>
          )}

        </div>

        {/* Footer */}
        <footer style={{ padding: '20px 20px 8px', textAlign: 'center', color: 'rgba(26,48,64,0.4)', fontSize: 11 }}>
          <nav aria-label="フッターナビゲーション" style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
              <a href="https://comiu.link/organizers" style={{ color: 'rgba(26,48,64,0.5)', textDecoration: 'none', fontSize: 11 }}>運営者向け</a>
              <a href="https://comiu.link/pricing" style={{ color: 'rgba(26,48,64,0.5)', textDecoration: 'none', fontSize: 11 }}>料金プラン</a>
              <a href="https://comiu.link/contact" style={{ color: 'rgba(26,48,64,0.5)', textDecoration: 'none', fontSize: 11 }}>お問い合わせ</a>
              <a href={`/clubs/${tenantCode}/tokushouhou`} style={{ color: 'rgba(26,48,64,0.5)', textDecoration: 'none', fontSize: 11 }}>特定商取引法</a>
            </div>
          </nav>
          <p>Powered by <a href="https://comiu.link" style={{ color: 'rgba(26,48,64,0.5)', fontWeight: 700 }}>COMIU</a></p>
        </footer>

      </div>
    </main>
  );
}

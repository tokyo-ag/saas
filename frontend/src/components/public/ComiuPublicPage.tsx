import Link from 'next/link';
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
  const iconSrc = imgUrl(page.tenant.linePictureUrl ?? page.tenant.iconUrl, IMAGE_BASE_URL);

  const upcomingEvents = reserveEvents
    .filter((e) => new Date(e.heldAt) > new Date() && e.status === 'open')
    .slice(0, 4);

  const hasBlog = blogPosts.length > 0;
  const hasEvents = upcomingEvents.length > 0;
  const hasReviews = reviews.length > 0;

  // ナビゲーション: 予約する・お知らせ・口コミ の3項目のみ（常時表示）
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
    featureList: 'LINE連携,イベント予約,オンライン決済,自動リマインド,会員管理,活動ブログ,口コミ',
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

  const font = "'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic','Meiryo',sans-serif";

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

      {/* Google Font */}
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;600;700;900&display=swap" rel="stylesheet" />

      <div style={{ maxWidth: 480, margin: '0 auto', paddingBottom: 56 }}>

        {/* ===== HEADER ===== */}
        <header style={{ textAlign: 'center', padding: '48px 24px 20px' }}>
          <div style={{ display: 'inline-flex', marginBottom: 20, filter: 'drop-shadow(0 6px 20px rgba(91,200,168,0.32))' }}>
            <img
              src={iconSrc ?? '/comiu-icon.png'}
              alt={tenantName}
              width={80}
              height={80}
              style={{ width: 80, height: 80, objectFit: 'contain', borderRadius: 16 }}
            />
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

          {/* About */}
          {page.body && (
            <article style={{ ...glass, padding: '24px 22px' }} aria-label="COMIUについて">
              <SectionTitle>COMIUについて</SectionTitle>
              <RenderBody body={page.body} />
            </article>
          )}

          {/* 予約する（常時表示） */}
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

          {/* お知らせ（常時表示） */}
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

          {/* 口コミ（常時表示） */}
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
                          <img src={avatarUrl} alt={review.authorName} width={32} height={32} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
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

          {/* Contact */}
          {contactUrl && !navHiddenKeys.has('contact') && (
            <section style={{ ...glass, padding: '24px 22px' }} id="contact">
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
          <p>Powered by COMIU</p>
        </footer>

      </div>
    </main>
  );
}

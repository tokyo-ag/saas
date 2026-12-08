import Link from 'next/link';
import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { PublicCmsPage, BlogPostSummary, LiffEvent, TenantReview } from '@/lib/api';
import { imgUrl } from '@/lib/imgUrl';
import { IMAGE_BASE_URL, SITE_URL } from '@/lib/config';
import { UnifiedReservationSchedule } from '@/components/public/UnifiedReservationSchedule';
import type { UnifiedScheduleEvent } from '@/components/public/UnifiedReservationSchedule';

type Props = {
  page: PublicCmsPage;
  reserveEvents: LiffEvent[];
  blogPosts: BlogPostSummary[];
  reviews: TenantReview[];
  tenantCode: string;
};

const GOLD = '#C9A84C';
const GOLD_LIGHT = '#E8C97A';
const BLACK = '#080808';
const CARD_BG = '#161616';
const BORDER_COLOR = '#2C2C2C';
const TEXT_SUB = '#888888';
const WHITE = '#ffffff';
const GRAY_BG = '#F9F9F9';

const baseFont: CSSProperties = {
  fontFamily: "'Hiragino Kaku Gothic ProN','Yu Gothic',Meiryo,'Noto Sans JP',sans-serif",
};

const minchoFont: CSSProperties = {
  fontFamily: "'Hiragino Mincho ProN','YuMincho','Yu Mincho','MS Mincho',serif",
};

function SectionLabel({ number, text, light }: { number: string; text: string; light?: boolean }) {
  const lineColor = light ? '#E5E7EB' : BORDER_COLOR;
  const textColor = light ? '#888' : GOLD;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
      <span style={{ fontSize: 11, letterSpacing: '0.15em', color: textColor, fontWeight: 600, whiteSpace: 'nowrap' }}>
        {number} — {text}
      </span>
      <div style={{ flex: 1, height: 1, background: lineColor }} />
    </div>
  );
}

function GoldDivider({ light }: { light?: boolean }) {
  const edgeColor = light ? '#E5E7EB' : BORDER_COLOR;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 20px' }}>
      <div style={{ flex: 1, height: 1, background: `linear-gradient(to right, transparent, ${edgeColor})` }} />
      <div style={{ width: 5, height: 5, background: GOLD, transform: 'rotate(45deg)', flexShrink: 0 }} />
      <div style={{ flex: 1, height: 1, background: `linear-gradient(to left, transparent, ${edgeColor})` }} />
    </div>
  );
}

function SectionPhoto({ src, alt, gradientTo = '#ffffff' }: { src: string; alt: string; gradientTo?: string }) {
  return (
    <div style={{ position: 'relative' }}>
      <Image
        src={src}
        alt={alt}
        width={1080}
        height={720}
        sizes="(max-width: 480px) 100vw, 480px"
        style={{ width: '100%', height: 'auto', display: 'block' }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute',
          bottom: 0, left: 0, right: 0,
          height: '45%',
          background: `linear-gradient(to bottom, transparent, ${gradientTo})`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

function formatDate(isoStr: string) {
  const d = new Date(isoStr);
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  return `${d.getMonth() + 1}/${d.getDate()}（${days[d.getDay()]}）${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatPrice(event: LiffEvent) {
  if (event.priceMale != null && event.priceFemale != null) {
    return `男性 ¥${event.priceMale.toLocaleString()} / 女性 ¥${event.priceFemale.toLocaleString()}`;
  }
  if (event.price != null) return `¥${event.price.toLocaleString()}`;
  return null;
}

export function FonePublicPage({ page, reserveEvents, blogPosts, reviews, tenantCode }: Props) {
  const tenantName = page.title?.trim() || page.tenant.lineDisplayName || page.tenant.name || 'f→one';
  const logoUrl = imgUrl(page.orgLogoWordmarkUrl ?? null, IMAGE_BASE_URL);
  const canonicalCode = page.tenant.code ?? tenantCode;
  const reserveHref = `/e/${canonicalCode}`;
  const blogHref = `/clubs/${canonicalCode}/blog`;
  const reviewsHref = `/clubs/${canonicalCode}/reviews`;

  const reserveLabel = page.reserveLabel?.trim() || 'イベント';
  const aboutLabel = page.aboutLabel?.trim() || 'F-ONEについて';
  const blogLabel = page.blogLabel?.trim() || '活動実績';

  let lineHref: string | null = null;
  try {
    const fd = JSON.parse(page.footerText ?? '{}');
    lineHref = (fd.reserveLineUrl ?? fd.line ?? '').trim() || null;
  } catch { /* ignore */ }

  const rawUrls = Array.isArray(page.imageUrls) ? page.imageUrls : [];
  const photo0 = imgUrl(rawUrls[0] ?? null, IMAGE_BASE_URL); // Section 01 直前
  const photo1 = imgUrl(rawUrls[1] ?? null, IMAGE_BASE_URL); // Section 02 直前
  const photo2 = imgUrl(rawUrls[2] ?? null, IMAGE_BASE_URL); // Section 03 直前
  const photo3 = imgUrl(rawUrls[3] ?? null, IMAGE_BASE_URL); // Section 04 直前
  const photo4 = imgUrl(rawUrls[4] ?? null, IMAGE_BASE_URL); // Section 05 直前
  const catchCopy = page.subtitle?.trim() || '日常の、その先へ。';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: tenantName,
    description: page.seoDescription || 'f→oneは、新宿を中心に池袋・渋谷などで月約8回イベントを開催する、学生・20代のイベントコミュニティです。東京の社会人サークル・インカレサークルとして、友達作りや交流会を提供しています。',
    url: `${SITE_URL}/clubs/${canonicalCode}/ibento-komyuniti-f-one`,
    ...(logoUrl ? { image: logoUrl, logo: logoUrl } : {}),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'f→one', item: `${SITE_URL}/clubs/${canonicalCode}/ibento-komyuniti-f-one` },
    ],
  };

  const eventJsonLd = reserveEvents.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'f→oneイベント一覧',
    itemListElement: reserveEvents.slice(0, 10).map((ev, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      item: {
        '@type': 'Event',
        name: ev.title,
        startDate: ev.heldAt,
        location: { '@type': 'Place', name: ev.locationHint || ev.location },
        organizer: { '@type': 'Organization', name: tenantName },
        url: `${SITE_URL}/e/${canonicalCode}/${ev.id}`,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
      },
    })),
  } : null;

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      { '@type': 'Question', name: '一人でも参加できますか？', acceptedAnswer: { '@type': 'Answer', text: '大丈夫です、大歓迎です！参加者の多くが一人参加で、スタッフが必ずお迎えします。はじめてでも安心してご参加ください。' } },
      { '@type': 'Question', name: '初参加でも大丈夫ですか？', acceptedAnswer: { '@type': 'Answer', text: '参加者の多くが初参加・一人参加です。運営スタッフが必ずお迎えし、自然に輪に入れる雰囲気を大切にしています。' } },
      { '@type': 'Question', name: '参加条件はありますか？', acceptedAnswer: { '@type': 'Answer', text: '18歳以上の方ならどなたでも参加できます。学生・社会人・性別問わず歓迎しています。' } },
      { '@type': 'Question', name: '参加費はいくらですか？', acceptedAnswer: { '@type': 'Answer', text: 'イベントによって1,000〜5,000円程度です。各イベントの詳細はLINEで告知されます。' } },
      { '@type': 'Question', name: 'どのように予約しますか？', acceptedAnswer: { '@type': 'Answer', text: '公式LINEを友だち追加→LINEにイベント情報が届く→LINEから申し込みの3ステップです。' } },
      { '@type': 'Question', name: 'キャンセルはできますか？', acceptedAnswer: { '@type': 'Answer', text: 'イベントごとのキャンセルポリシーに従います。詳細は各イベントページをご確認ください。' } },
    ],
  };

  return (
    <main style={{ ...baseFont, background: WHITE, color: '#111', minHeight: '100vh' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      {eventJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd).replace(/</g, '\\u003c') }} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />

      <style>{`
        @keyframes fone-fade-in { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        .fone-fade { animation: fone-fade-in 0.6s ease both; }
        @media (prefers-reduced-motion: reduce) { .fone-fade { animation: none; } }
        .fone-faq-details summary { list-style: none; cursor: pointer; }
        .fone-faq-details summary::-webkit-details-marker { display: none; }
        #fone-nav-cb:checked ~ #fone-nav-overlay { display: flex !important; }
        body:has(#fone-nav-cb:checked) { overflow: hidden; }
        .fone-menu-item { display: flex; align-items: flex-start; padding: 24px 0; border-bottom: 1px solid #2C2C2C; text-decoration: none; gap: 20px; }
        .fone-menu-item:hover .fone-menu-en { color: #E8C97A; }
        .fone-menu-num { font-size: 10px; letter-spacing: 0.15em; color: #555; font-weight: 600; padding-top: 6px; min-width: 24px; }
        .fone-menu-en { font-size: 28px; font-weight: 900; letter-spacing: 0.03em; color: #fff; line-height: 1; display: block; margin-bottom: 4px; transition: color 0.15s; }
        .fone-menu-ja { font-size: 11px; color: #888; display: block; }
      `}</style>

      {/* ===== NAV ===== */}
      <nav
        role="navigation"
        aria-label="メインナビゲーション"
        style={{ position: 'sticky', top: 0, zIndex: 50, background: BLACK, borderBottom: `1px solid ${BORDER_COLOR}` }}
      >
        <div style={{ maxWidth: 480, margin: '0 auto', position: 'relative' }}>
          <input type="checkbox" id="fone-nav-cb" style={{ display: 'none' }} aria-hidden="true" />

          {/* ヘッダー行（常時表示） */}
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', height: 52 }}
          >
            <Link href={`/clubs/${canonicalCode}/ibento-komyuniti-f-one`} style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
              {logoUrl ? (
                <Image
                  src={logoUrl}
                  alt={tenantName}
                  width={96}
                  height={32}
                  priority
                  style={{ objectFit: 'contain', height: 32, width: 'auto', maxWidth: 120 }}
                />
              ) : (
                <span style={{ fontSize: 18, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT }}>F→ONE</span>
              )}
            </Link>

            <label
              htmlFor="fone-nav-cb"
              style={{ cursor: 'pointer', padding: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label="メニューを開く"
            >
              <svg width="22" height="18" viewBox="0 0 22 18" fill="none" aria-hidden="true">
                <line y1="1" x2="22" y2="1" stroke="white" strokeWidth="2" strokeLinecap="round" />
                <line y1="9" x2="22" y2="9" stroke="white" strokeWidth="2" strokeLinecap="round" />
                <line y1="17" x2="22" y2="17" stroke="white" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </label>
          </div>

          {/* フルスクリーンオーバーレイ */}
          <div
            id="fone-nav-overlay"
            style={{
              display: 'none',
              position: 'fixed',
              inset: 0,
              zIndex: 100,
              background: BLACK,
              flexDirection: 'column',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch' as any,
            }}
          >
            {/* オーバーレイ内ヘッダー */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', height: 52, borderBottom: `1px solid ${BORDER_COLOR}`, flexShrink: 0 }}>
              <Link href={`/clubs/${canonicalCode}/ibento-komyuniti-f-one`} style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
                {logoUrl ? (
                  <Image
                    src={logoUrl}
                    alt={tenantName}
                    width={96}
                    height={32}
                    style={{ objectFit: 'contain', height: 32, width: 'auto', maxWidth: 120 }}
                  />
                ) : (
                  <span style={{ fontSize: 18, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT }}>F→ONE</span>
                )}
              </Link>
              <label
                htmlFor="fone-nav-cb"
                style={{ cursor: 'pointer', padding: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                aria-label="メニューを閉じる"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <line x1="2" y1="2" x2="18" y2="18" stroke="white" strokeWidth="2" strokeLinecap="round" />
                  <line x1="18" y1="2" x2="2" y2="18" stroke="white" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </label>
            </div>

            {/* メニュー本体 */}
            <div style={{ padding: '8px 24px 48px', flex: 1 }}>
              {[
                { num: '01', en: 'Events', ja: reserveLabel, href: '#reserve' },
                { num: '02', en: 'Journal', ja: '活動実績・ブログ', href: '#activity' },
                { num: '03', en: 'About us', ja: aboutLabel, href: '#about' },
                { num: '04', en: 'FAQ', ja: 'よくある質問', href: '#faq' },
                { num: '05', en: 'Company', ja: '運営会社', href: '#company' },
              ].map(({ num, en, ja, href }) => (
                <label key={num} htmlFor="fone-nav-cb" style={{ display: 'block', cursor: 'pointer' }}>
                  <Link href={href} className="fone-menu-item">
                    <span className="fone-menu-num">{num}</span>
                    <span>
                      <span className="fone-menu-en">{en}</span>
                      <span className="fone-menu-ja">{ja}</span>
                    </span>
                  </Link>
                </label>
              ))}

              {lineHref ? (
                <div style={{ marginTop: 32, paddingTop: 32, borderTop: `1px solid ${BORDER_COLOR}` }}>
                  <a
                    href={lineHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: BLACK, fontWeight: 700, fontSize: 14, letterSpacing: '0.05em', padding: '16px 32px', borderRadius: 2, textDecoration: 'none' }}
                  >
                    参加方法はこちら
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </nav>

      <div style={{ maxWidth: 480, margin: '0 auto' }}>

        {/* ===== photo[0] → SECTION 01 直前 ===== */}
        {photo0 && <SectionPhoto src={photo0} alt={tenantName} gradientTo={WHITE} />}

        {/* ===== SECTION 01: MAIN VISUAL ===== */}
        <section id="top">
          <div
            className="fone-fade"
            style={{ background: WHITE, padding: photo0 ? '24px 24px 48px' : '64px 24px 48px' }}
          >
            {logoUrl ? (
              <div style={{ marginBottom: 20 }}>
                <Image
                  src={logoUrl}
                  alt={tenantName}
                  width={120}
                  height={40}
                  style={{ objectFit: 'contain', height: 40, width: 'auto' }}
                  priority={!photo0}
                />
              </div>
            ) : (
              <p style={{ fontSize: 24, fontWeight: 900, letterSpacing: '0.08em', color: BLACK, margin: '0 0 20px' }}>F→ONE</p>
            )}
            <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 3, height: 20, background: GOLD, borderRadius: 2, flexShrink: 0 }} />
              <span style={{ fontSize: 10, letterSpacing: '0.2em', color: GOLD, fontWeight: 700, textTransform: 'uppercase' as const }}>
                EVENT COMMUNITY — SINCE 2020
              </span>
            </div>
            <h1 style={{ ...minchoFont, fontSize: 26, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.3, margin: '0 0 12px', color: BLACK }}>
              {catchCopy}
            </h1>
            <p style={{ fontSize: 13, color: '#555', lineHeight: 1.8, margin: '0 0 28px' }}>
              東京の20代が集まる社会人・インカレサークル<br />交流会・スポーツ・友達作りのイベントコミュニティ
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Link
                href={reserveHref}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: BLACK, color: WHITE, fontWeight: 700, fontSize: 14, letterSpacing: '0.05em', padding: '14px 32px', borderRadius: 2, textDecoration: 'none' }}
              >
                {reserveLabel}
              </Link>
              {lineHref ? (
                <a
                  href={lineHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', color: BLACK, fontWeight: 700, fontSize: 13, letterSpacing: '0.05em', padding: '12px 32px', borderRadius: 2, border: `1px solid ${BLACK}`, textDecoration: 'none' }}
                >
                  LINE友だち追加
                </a>
              ) : null}
            </div>
          </div>
        </section>

        {/* ===== photo[1] → SECTION 02 直前 ===== */}
        {photo1 && <SectionPhoto src={photo1} alt={`${tenantName} イベント`} gradientTo={WHITE} />}

        {/* ===== SECTION 02: UPCOMING EVENTS ===== */}
        <section id="reserve" style={{ padding: '56px 24px', background: WHITE }}>
          <SectionLabel number="02" text="UPCOMING EVENTS" light />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 28 }}>
            <h2 style={{ ...minchoFont, fontSize: 22, fontWeight: 700, margin: 0, color: BLACK }}>開催予定のイベント</h2>
            <Link href={reserveHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', letterSpacing: '0.05em', flexShrink: 0 }}>
              すべて見る →
            </Link>
          </div>

          {reserveEvents.length === 0 ? (
            <div style={{ textAlign: 'center', paddingTop: 16 }}>
              <p style={{ fontSize: 13, color: '#888', margin: '0 0 20px', lineHeight: 1.8 }}>現在募集中のイベントを準備中です</p>
              <Link href={reserveHref} style={{ fontSize: 13, color: GOLD, textDecoration: 'none' }}>
                イベント一覧を見る →
              </Link>
            </div>
          ) : (
            <>
              {/* SEO用非表示リスト */}
              <ul style={{ position: 'absolute', left: -9999 }}>
                {reserveEvents.map((ev) => (
                  <li key={ev.id}>
                    <a href={`/e/${canonicalCode}/${ev.id}`}>
                      {ev.title}
                      {ev.heldAt && `　${new Date(ev.heldAt).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })}`}
                      {(ev.locationHint || ev.location) && `　${ev.locationHint || ev.location}`}
                    </a>
                  </li>
                ))}
              </ul>
              <UnifiedReservationSchedule
                events={reserveEvents.slice(0, 3) as UnifiedScheduleEvent[]}
                tenantCode={canonicalCode}
                viewStyle="media"
                accentColor={GOLD}
                cardBg={WHITE}
              />
              <div style={{ marginTop: 28 }}>
                <Link
                  href={reserveHref}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 24px', border: `1px solid ${BLACK}`, borderRadius: 2, color: BLACK, fontSize: 13, fontWeight: 600, textDecoration: 'none', letterSpacing: '0.05em' }}
                >
                  すべてのイベントを見る
                </Link>
              </div>
            </>
          )}
        </section>

        {/* ===== photo[2] → SECTION 03 直前 ===== */}
        {photo2 && <SectionPhoto src={photo2} alt={`${tenantName} 活動実績`} gradientTo={WHITE} />}

        {/* ===== SECTION 03: ACTIVITY & JOURNAL ===== */}
        <section id="activity" style={{ padding: '48px 24px', background: WHITE }}>
          <SectionLabel number="03" text="ACTIVITY & JOURNAL" light />
          <h2 style={{ ...minchoFont, fontSize: 22, fontWeight: 700, margin: '0 0 28px', color: BLACK }}>活動実績</h2>

          {/* 実績数値（縦リスト） */}
          <div style={{ borderLeft: `2px solid ${GOLD}`, paddingLeft: 20, marginBottom: 48 }}>
            {[
              { value: '約10,000人', label: '累計参加者数', sub: '2020年の設立以来' },
              { value: '約300回', label: '累計開催数', sub: '月約8回ペースで継続' },
              { value: '約430名', label: 'LINEオープンチャット', sub: 'アクティブなコミュニティ' },
            ].map(({ value, label, sub }, i) => (
              <div key={label} style={{ marginBottom: i < 2 ? 28 : 0 }}>
                <p style={{ fontSize: 32, fontWeight: 900, color: BLACK, lineHeight: 1, margin: 0 }}>{value}</p>
                <p style={{ fontSize: 12, color: '#555', margin: '4px 0 0' }}>{label} — {sub}</p>
              </div>
            ))}
          </div>

          {/* ブログ */}
          {blogPosts.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
                <h2 style={{ ...minchoFont, fontSize: 20, fontWeight: 700, margin: 0, color: BLACK }}>{blogLabel}</h2>
                <Link href={blogHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', flexShrink: 0 }}>一覧を見る →</Link>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {blogPosts.slice(0, 3).map((post) => {
                  const postImage = post.coverImageUrl ? imgUrl(post.coverImageUrl, IMAGE_BASE_URL) : null;
                  return (
                    <Link
                      key={post.id}
                      href={`/clubs/${canonicalCode}/blog/${post.slug}`}
                      style={{ display: 'flex', gap: 12, textDecoration: 'none', alignItems: 'center', borderBottom: '1px solid #F0F0F0', paddingBottom: 16, marginBottom: 16 }}
                    >
                      {postImage ? (
                        <div style={{ position: 'relative', width: 72, height: 54, flexShrink: 0, borderRadius: 2, overflow: 'hidden' }}>
                          <Image src={postImage} alt="" fill style={{ objectFit: 'cover' }} sizes="72px" />
                        </div>
                      ) : (
                        <div style={{ width: 72, height: 54, flexShrink: 0, borderRadius: 2, background: GRAY_BG }} />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: BLACK, margin: 0, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const }}>
                          {post.title}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
              {blogPosts.length > 3 && (
                <Link
                  href={blogHref}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 24px', border: '1px solid #E5E7EB', borderRadius: 2, color: '#555', fontSize: 13, textDecoration: 'none' }}
                >
                  活動実績をすべて見る
                </Link>
              )}
            </>
          )}
        </section>

        {/* ===== photo[3] → SECTION 04 直前 ===== */}
        {photo3 && <SectionPhoto src={photo3} alt={`${tenantName} 活動風景`} gradientTo={GRAY_BG} />}

        {/* ===== SECTION 04: ABOUT & VOICE ===== */}
        <section id="about" style={{ padding: '48px 24px', background: GRAY_BG }}>
          <SectionLabel number="04" text="ABOUT & VOICE" light />
          <h2 style={{ ...minchoFont, fontSize: 22, fontWeight: 700, margin: '0 0 20px', color: BLACK }}>
            東京の20代向けイベントコミュニティ
          </h2>

          {/* 説明文 */}
          {page.body?.trim() ? (
            <p style={{ fontSize: 14, color: '#444', lineHeight: 1.9, margin: '0 0 32px', whiteSpace: 'pre-wrap' }}>{page.body.trim()}</p>
          ) : (
            <>
              <p style={{ fontSize: 14, color: '#444', lineHeight: 1.9, margin: '0 0 12px' }}>
                大学生も、社会人も。学校や職場だけでは出会えない仲間と、新しい日常を楽しむコミュニティです。
              </p>
              <p style={{ fontSize: 13, color: '#555', lineHeight: 1.9, margin: '0 0 32px' }}>
                東京で友達作りや交流会をお探しの方、社会人サークル・インカレサークルに興味がある方に向け、新宿（メイン）・池袋・渋谷を中心に毎月約8回のイベントを開催しています。参加者の約7割が18〜24歳、約半数が大学生。運営メンバー約40名が毎回サポートします。
              </p>
            </>
          )}

          {/* 活動内容（絵文字なし、テーブルスタイルリスト） */}
          <div style={{ marginBottom: 40 }}>
            {[
              ['交流会・パーティー', '30〜100名規模'],
              ['スポーツ大会', 'バスケ・フットサル他'],
              ['ポーカー大会', 'f→one Pokers（月1）'],
              ['季節イベント', 'BBQ・花見・忘年会'],
            ].map(([name, scale]) => (
              <div key={name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E5E7EB', padding: '14px 0' }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: BLACK }}>{name}</span>
                <span style={{ fontSize: 13, color: '#777' }}>{scale}</span>
              </div>
            ))}
          </div>

          {/* 参加者の声 */}
          {reviews.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
                <h2 style={{ ...minchoFont, fontSize: 20, fontWeight: 700, margin: 0, color: BLACK }}>参加者の声</h2>
                {reviews.length > 4 && (
                  <Link href={reviewsHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', flexShrink: 0 }}>一覧を見る →</Link>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {reviews.slice(0, 4).map((r) => (
                  <div key={r.id} style={{ display: 'flex', gap: 12, background: WHITE, borderRadius: 4, padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', alignItems: 'flex-start' }}>
                    {r.authorIconUrl ? (
                      <Image src={r.authorIconUrl} alt="" width={32} height={32} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#E8DEC8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#8B6914', flexShrink: 0, fontWeight: 700 }}>
                        {r.authorName.slice(0, 1)}
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, color: '#555', margin: '0 0 6px' }}>{r.authorName}</p>
                      <p style={{ fontSize: 13, color: '#444', lineHeight: 1.8, margin: 0, whiteSpace: 'pre-wrap' }}>{r.content}</p>
                    </div>
                  </div>
                ))}
              </div>
              {reviews.length > 4 && (
                <div style={{ marginTop: 16 }}>
                  <Link
                    href={reviewsHref}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 24px', border: '1px solid #E5E7EB', borderRadius: 2, color: '#555', fontSize: 13, textDecoration: 'none' }}
                  >
                    口コミ一覧を見る
                  </Link>
                </div>
              )}
            </>
          )}
        </section>

        {/* ===== photo[4] → SECTION 05 直前 ===== */}
        {photo4 && <SectionPhoto src={photo4} alt={`${tenantName} コミュニティ`} gradientTo={WHITE} />}

        {/* ===== SECTION 05: FAQ ===== */}
        <section id="faq" style={{ padding: '56px 24px', background: WHITE }}>
          <SectionLabel number="05" text="FAQ" light />
          <h2 style={{ ...minchoFont, fontSize: 22, fontWeight: 700, margin: '0 0 28px', color: BLACK }}>よくある質問</h2>
          <div>
            {[
              ['一人でも参加できますか？', '大丈夫です、大歓迎です！参加者の多くが一人参加で、スタッフが必ずお迎えします。はじめてでも安心してご参加ください。'],
              ['初参加でも大丈夫ですか？', '参加者の多くが初参加・一人参加です。運営スタッフが必ずお迎えし、自然に輪に入れる雰囲気を大切にしています。'],
              ['参加条件はありますか？', '18歳以上の方ならどなたでも参加できます。学生・社会人・性別問わず歓迎しています。'],
              ['参加費はいくらですか？', 'イベントによって1,000〜5,000円程度です。各イベントの詳細はLINEで告知されます。'],
              ['どのように予約しますか？', '公式LINEを友だち追加→LINEにイベント情報が届く→LINEから申し込みの3ステップです。'],
              ['キャンセルはできますか？', 'イベントごとのキャンセルポリシーに従います。詳細は各イベントページをご確認ください。'],
            ].map(([q, a], i) => (
              <details key={i} className="fone-faq-details" style={{ borderBottom: '1px solid #EBEBEB' }}>
                <summary style={{ padding: '18px 0', fontSize: 14, fontWeight: 600, color: BLACK, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <span>{q}</span>
                  <span style={{ color: GOLD, fontSize: 18, lineHeight: 1, flexShrink: 0 }}>+</span>
                </summary>
                <div style={{ padding: '0 0 20px', fontSize: 13, color: '#555', lineHeight: 1.9 }}>{a}</div>
              </details>
            ))}
          </div>
        </section>

        {/* ===== SECTION 06: COMPANY ===== */}
        <section id="company" style={{ padding: '56px 24px', background: '#0D0D0D' }}>
          <SectionLabel number="06" text="COMPANY" />
          <h2 style={{ ...minchoFont, fontSize: 22, fontWeight: 700, margin: '0 0 28px', color: WHITE }}>運営会社について</h2>

          {/* 会社情報 */}
          <div style={{ marginBottom: 32 }}>
            {[
              ['会社名', '合同会社Next Value'],
              ['事業内容', 'イベント企画・運営、コミュニティ運営'],
              ['設立', '2020年'],
              ['所在地', '東京都新宿区'],
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', gap: 16, borderBottom: `1px solid ${BORDER_COLOR}`, padding: '14px 0', alignItems: 'flex-start' }}>
                <span style={{ fontSize: 12, color: TEXT_SUB, flexShrink: 0, width: 72 }}>{label}</span>
                <span style={{ fontSize: 13, color: '#ccc' }}>{value}</span>
              </div>
            ))}
          </div>

          {/* リンク */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Link
              href={`/clubs/${canonicalCode}/tokushouhou`}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: `1px solid ${BORDER_COLOR}`, borderRadius: 2, padding: '14px 16px', textDecoration: 'none' }}
            >
              <span style={{ fontSize: 13, color: '#ccc' }}>特定商取引法に基づく表記</span>
              <span style={{ fontSize: 14, color: GOLD }}>→</span>
            </Link>
            <a
              href="https://comiu.link"
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: `1px solid ${BORDER_COLOR}`, borderRadius: 2, padding: '14px 16px', textDecoration: 'none' }}
            >
              <span style={{ fontSize: 13, color: '#ccc' }}>プライバシーポリシー</span>
              <span style={{ fontSize: 14, color: GOLD }}>→</span>
            </a>
          </div>
        </section>

        {/* ===== CTA: JOIN OUR COMMUNITY ===== */}
        <section style={{ padding: '64px 24px', background: BLACK, textAlign: 'center' }}>
          {logoUrl && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
              <Image src={logoUrl} alt={tenantName} width={100} height={34} style={{ objectFit: 'contain', height: 34, width: 'auto' }} />
            </div>
          )}
          <p style={{ fontSize: 11, letterSpacing: '0.2em', color: GOLD, margin: '0 0 16px', textTransform: 'uppercase' as const }}>
            JOIN OUR COMMUNITY
          </p>
          <h2 style={{ ...minchoFont, fontSize: 24, fontWeight: 700, color: WHITE, margin: '0 0 32px', lineHeight: 1.5 }}>
            新しい出会いを、<br />ここから。
          </h2>
          {lineHref ? (
            <a
              href={lineHref}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, padding: '16px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.08em' }}
            >
              参加方法はこちら
            </a>
          ) : (
            <Link
              href={reserveHref}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, padding: '16px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.08em' }}
            >
              参加方法はこちら
            </Link>
          )}
        </section>

        {/* ===== フッター ===== */}
        <footer style={{ borderTop: `1px solid ${BORDER_COLOR}`, padding: '40px 24px', textAlign: 'center', background: BLACK }}>
          {logoUrl ? (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
              <Image src={logoUrl} alt={tenantName} width={100} height={34} style={{ objectFit: 'contain', height: 34, width: 'auto' }} />
            </div>
          ) : (
            <p style={{ fontSize: 22, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT, margin: '0 0 4px' }}>F → ONE</p>
          )}
          <p style={{ fontSize: 11, color: TEXT_SUB, margin: '0 0 4px', letterSpacing: '0.1em' }}>since 2020</p>
          <p style={{ fontSize: 11, color: '#444', margin: '0 0 20px' }}>運営：合同会社Next Value</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 20, marginBottom: 20, flexWrap: 'wrap' }}>
            <Link href={reserveHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>{reserveLabel}</Link>
            <Link href={blogHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>{blogLabel}</Link>
            <Link href={reviewsHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>参加者の声</Link>
            <Link href={`/clubs/${canonicalCode}/tokushouhou`} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>特定商取引法</Link>
          </div>
          <p style={{ fontSize: 11, color: '#444', margin: 0 }}>
            Powered by{' '}
            <a href="https://comiu.link" target="_blank" rel="noopener noreferrer" style={{ color: '#666', textDecoration: 'none', fontWeight: 700 }}>COMIU</a>
          </p>
        </footer>

      </div>

    </main>
  );
}

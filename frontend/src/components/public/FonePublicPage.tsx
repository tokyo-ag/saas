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

  const coverImageUrl = imgUrl(
    page.coverImageUrl ?? (Array.isArray(page.imageUrls) ? page.imageUrls[0] ?? null : null),
    IMAGE_BASE_URL,
  );
  const heroBackground = page.heroImageMode === 'background';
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
      { '@type': 'Question', name: '一人で参加できますか？', acceptedAnswer: { '@type': 'Answer', text: '大丈夫です、大歓迎です！参加者の多くが一人参加で、スタッフが必ずお迎えします。' } },
      { '@type': 'Question', name: '参加費はいくらですか？', acceptedAnswer: { '@type': 'Answer', text: 'イベントによって1,000〜5,000円程度です。各イベントの詳細はLINEで告知されます。' } },
      { '@type': 'Question', name: '開催場所はどこですか？', acceptedAnswer: { '@type': 'Answer', text: '新宿をメインに、池袋・渋谷など都内各地で開催しています。' } },
      { '@type': 'Question', name: '申込方法を教えてください。', acceptedAnswer: { '@type': 'Answer', text: '公式LINEを友だち追加→LINEにイベント情報が届く→LINEから申し込みの3ステップです。' } },
      { '@type': 'Question', name: '社会人でも参加できますか？', acceptedAnswer: { '@type': 'Answer', text: 'はい、参加できます。学生から20代・30代まで幅広く参加しています。参加者の約7割が18〜24歳です。' } },
    ],
  };

  return (
    <main style={{ ...baseFont, background: WHITE, color: '#111', minHeight: '100vh', paddingBottom: 80 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      {eventJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd).replace(/</g, '\\u003c') }} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />

      <style>{`
        @keyframes fone-fade-in { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        .fone-fade { animation: fone-fade-in 0.6s ease both; }
        @media (prefers-reduced-motion: reduce) { .fone-fade { animation: none; } }
        .fone-sticky-cta { display: flex; }
        @media (min-width: 768px) { .fone-sticky-cta { display: none !important; } }
        .fone-faq-details summary { list-style: none; cursor: pointer; }
        .fone-faq-details summary::-webkit-details-marker { display: none; }
        #fone-nav-cb:checked ~ #fone-nav-menu { display: flex !important; }
        #fone-nav-cb:checked ~ #fone-nav-header #fone-ham-close { display: block !important; }
        #fone-nav-cb:checked ~ #fone-nav-header #fone-ham-open { display: none !important; }
        #fone-ham-close { display: none; }
      `}</style>

      {/* ===== NAV ===== */}
      <nav
        role="navigation"
        aria-label="メインナビゲーション"
        style={{ position: 'sticky', top: 0, zIndex: 50, background: BLACK, borderBottom: `1px solid ${BORDER_COLOR}` }}
      >
        <div style={{ maxWidth: 480, margin: '0 auto' }}>
          <input type="checkbox" id="fone-nav-cb" style={{ display: 'none' }} aria-hidden="true" />

          {/* ヘッダー行 */}
          <div
            id="fone-nav-header"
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
              <span id="fone-ham-open" aria-hidden="true">
                <svg width="22" height="18" viewBox="0 0 22 18" fill="none" aria-hidden="true">
                  <line y1="1" x2="22" y2="1" stroke="white" strokeWidth="2" strokeLinecap="round" />
                  <line y1="9" x2="22" y2="9" stroke="white" strokeWidth="2" strokeLinecap="round" />
                  <line y1="17" x2="22" y2="17" stroke="white" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </span>
              <span id="fone-ham-close" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <line x1="2" y1="2" x2="18" y2="18" stroke="white" strokeWidth="2" strokeLinecap="round" />
                  <line x1="18" y1="2" x2="2" y2="18" stroke="white" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </span>
            </label>
          </div>

          {/* ドロップダウン */}
          <div
            id="fone-nav-menu"
            style={{
              display: 'none',
              flexDirection: 'column',
              borderTop: `1px solid ${BORDER_COLOR}`,
              background: CARD_BG,
            }}
          >
            <Link href={`#reserve`} style={{ padding: '14px 24px', fontSize: 14, color: '#fff', textDecoration: 'none', borderBottom: `1px solid ${BORDER_COLOR}` }}>{reserveLabel}</Link>
            <Link href={`#about`} style={{ padding: '14px 24px', fontSize: 14, color: '#fff', textDecoration: 'none', borderBottom: `1px solid ${BORDER_COLOR}` }}>{aboutLabel}</Link>
            <Link href={`#blog`} style={{ padding: '14px 24px', fontSize: 14, color: '#fff', textDecoration: 'none', borderBottom: `1px solid ${BORDER_COLOR}` }}>{blogLabel}</Link>
            {lineHref ? (
              <a
                href={lineHref}
                target="_blank"
                rel="noopener noreferrer"
                style={{ padding: '14px 24px', fontSize: 14, color: GOLD, textDecoration: 'none', fontWeight: 700 }}
              >
                LINE友だち追加
              </a>
            ) : null}
          </div>
        </div>
      </nav>

      <div style={{ maxWidth: 480, margin: '0 auto' }}>

        {/* ===== HERO ===== */}
        {heroBackground && coverImageUrl ? (
          /* 背景モード: 写真を全面背景にテキストをオーバーレイ */
          <section style={{ position: 'relative', minHeight: 480, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
            <Image src={coverImageUrl} alt={tenantName} fill sizes="480px" style={{ objectFit: 'cover' }} priority />
            <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(8,8,8,0.92) 0%, rgba(8,8,8,0.4) 50%, rgba(8,8,8,0.1) 100%)' }} />
            <div className="fone-fade" style={{ position: 'relative', zIndex: 1, padding: '0 24px 48px', width: '100%' }}>
              {logoUrl ? (
                <Image src={logoUrl} alt={tenantName} width={120} height={40} style={{ objectFit: 'contain', height: 36, width: 'auto', marginBottom: 16 }} />
              ) : (
                <p style={{ fontSize: 22, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT, margin: '0 0 16px' }}>F→ONE</p>
              )}
              <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.01em', lineHeight: 1.3, margin: '0 0 12px', color: WHITE }}>{catchCopy}</h1>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)', lineHeight: 1.8, margin: '0 0 28px' }}>
                東京の20代が集まる社会人・インカレサークル<br />交流会・スポーツ・友達作りのイベントコミュニティ
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Link href={reserveHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em', padding: '14px 32px', borderRadius: 2, textDecoration: 'none' }}>
                  {reserveLabel}
                </Link>
                {lineHref ? (
                  <a href={lineHref} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', color: GOLD, fontWeight: 700, fontSize: 13, letterSpacing: '0.05em', padding: '12px 32px', borderRadius: 2, border: `1px solid ${GOLD}66`, textDecoration: 'none' }}>
                    LINE友だち追加
                  </a>
                ) : null}
              </div>
            </div>
          </section>
        ) : (
          /* 固定/スライダーモード: 写真+白テキストエリア */
          <section style={{ background: BLACK }}>
            {coverImageUrl && (
              <div style={{ position: 'relative', aspectRatio: '3 / 2', overflow: 'hidden' }}>
                <Image src={coverImageUrl} alt={tenantName} fill sizes="480px" style={{ objectFit: 'cover' }} priority />
              </div>
            )}
            <div className="fone-fade" style={{ background: WHITE, padding: coverImageUrl ? '28px 24px 40px' : '64px 24px 48px' }}>
              {logoUrl ? (
                <div style={{ marginBottom: 20 }}>
                  <Image
                    src={logoUrl}
                    alt={tenantName}
                    width={120}
                    height={40}
                    style={{ objectFit: 'contain', height: 40, width: 'auto' }}
                    priority={!coverImageUrl}
                  />
                </div>
              ) : (
                <p style={{ fontSize: 24, fontWeight: 900, letterSpacing: '0.08em', color: BLACK, margin: '0 0 20px' }}>F→ONE</p>
              )}
              <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 3, height: 20, background: GOLD, borderRadius: 2, flexShrink: 0 }} />
                <span style={{ fontSize: 10, letterSpacing: '0.2em', color: GOLD, fontWeight: 700, textTransform: 'uppercase' }}>
                  EVENT COMMUNITY — SINCE 2020
                </span>
              </div>
              <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-0.01em', lineHeight: 1.3, margin: '0 0 12px', color: BLACK }}>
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
        )}

        {/* ===== 実績数値（ダーク） ===== */}
        <section style={{ padding: '40px 24px', background: '#0D0D0D' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[
              { value: '約10,000人', label: '累計参加数', sub: '2020年の設立以来' },
              { value: '約300回', label: '累計開催数', sub: '月約8回ペースで継続' },
              { value: '約430名', label: 'LINEオープンチャット', sub: 'アクティブなコミュニティ' },
              { value: '1,000〜5,000円', label: '参加費（イベント別）', sub: 'LINEで都度告知' },
            ].map(({ value, label, sub }) => (
              <div key={label} style={{ background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, padding: '20px 16px', textAlign: 'center' }}>
                <p style={{ fontSize: 20, fontWeight: 900, color: GOLD, margin: '0 0 4px', letterSpacing: '-0.01em' }}>{value}</p>
                <p style={{ fontSize: 12, fontWeight: 700, color: WHITE, margin: '0 0 4px' }}>{label}</p>
                <p style={{ fontSize: 10, color: TEXT_SUB, margin: 0 }}>{sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ===== 開催予定イベント（ライト） ===== */}
        <section id="reserve" style={{ padding: '48px 24px', background: WHITE }}>
          <SectionLabel number="01" text="UPCOMING EVENTS" light />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: BLACK }}>開催予定のイベント</h2>
            <Link href={reserveHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', letterSpacing: '0.05em' }}>
              一覧を見る →
            </Link>
          </div>

          {reserveEvents.length === 0 ? (
            <div style={{ background: GRAY_BG, border: '1px solid #E5E7EB', borderRadius: 4, padding: '32px 20px', textAlign: 'center' }}>
              <p style={{ fontSize: 13, color: '#888', margin: 0 }}>現在募集中のイベントを準備中です</p>
              <Link href={reserveHref} style={{ display: 'inline-block', marginTop: 16, fontSize: 13, color: GOLD, textDecoration: 'none' }}>
                イベント一覧を見る
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
              {reserveEvents.map((ev) => {
                const evImage = ev.imageUrl ? imgUrl(ev.imageUrl, IMAGE_BASE_URL) : null;
                const price = formatPrice(ev);
                return (
                  <Link
                    key={ev.id}
                    href={`/e/${canonicalCode}/${ev.id}`}
                    style={{ display: 'flex', gap: 14, background: WHITE, border: '1px solid #E5E7EB', borderRadius: 4, padding: '14px 16px', textDecoration: 'none', alignItems: 'flex-start', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}
                  >
                    {evImage ? (
                      <div style={{ position: 'relative', width: 72, height: 56, flexShrink: 0, borderRadius: 3, overflow: 'hidden' }}>
                        <Image src={evImage} alt="" fill style={{ objectFit: 'cover' }} sizes="72px" />
                      </div>
                    ) : (
                      <div style={{ width: 72, height: 56, flexShrink: 0, borderRadius: 3, background: GRAY_BG, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontSize: 20 }}>🎉</span>
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: BLACK, margin: '0 0 6px', lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {ev.title}
                      </p>
                      <p style={{ fontSize: 11, color: GOLD, margin: '0 0 3px', fontWeight: 600 }}>{formatDate(ev.heldAt)}</p>
                      <p style={{ fontSize: 11, color: '#888', margin: 0 }}>{ev.locationHint || ev.location}</p>
                      {price && <p style={{ fontSize: 11, color: '#888', margin: '3px 0 0' }}>{price}</p>}
                    </div>
                  </Link>
                );
              })}
              <Link
                href={reserveHref}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 4, padding: '14px', border: `1px solid ${GOLD}`, borderRadius: 4, color: GOLD, fontSize: 13, fontWeight: 700, textDecoration: 'none', letterSpacing: '0.05em' }}
              >
                すべてのイベントを見る
              </Link>
            </div>
          )}
        </section>

        {/* ===== F-ONEとは（ダーク） ===== */}
        <section id="about" style={{ padding: '48px 24px', background: '#0D0D0D' }}>
          <SectionLabel number="02" text="ABOUT US" />
          <h2 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.3, margin: '0 0 12px', color: WHITE }}>
            東京の20代向けイベントコミュニティ
          </h2>
          <p style={{ fontSize: 14, color: TEXT_SUB, lineHeight: 2, margin: '0 0 8px' }}>
            大学生も、社会人も。学校や職場だけでは出会えない仲間と、新しい日常を楽しむコミュニティ。
          </p>
          <p style={{ fontSize: 13, color: TEXT_SUB, lineHeight: 1.9, margin: '0 0 24px' }}>
            東京で友達作りや交流会をお探しの方、社会人サークル・インカレサークルに興味がある方に向け、新宿（メイン）・池袋・渋谷を中心に毎月約8回のイベントを開催しています。参加者の約7割が18〜24歳、約半数が大学生。運営メンバー約40名が毎回サポートします。
          </p>
          <GoldDivider />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {[
              { icon: '🎉', label: '交流会・パーティー', desc: '30〜100名規模' },
              { icon: '⚽', label: 'スポーツ大会', desc: 'バスケ・フットサル他' },
              { icon: '🃏', label: 'ポーカー大会', desc: 'f→one Pokers（月1）' },
              { icon: '🌸', label: '季節イベント', desc: 'BBQ・花見・忘年会' },
            ].map(({ icon, label, desc }) => (
              <div key={label} style={{ background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, padding: '20px 16px', textAlign: 'center' }}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>{icon}</div>
                <p style={{ fontSize: 13, fontWeight: 700, color: WHITE, margin: '0 0 4px' }}>{label}</p>
                <p style={{ fontSize: 11, color: TEXT_SUB, margin: 0 }}>{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ===== 初参加（ライト） ===== */}
        <section style={{ padding: '48px 24px', background: GRAY_BG }}>
          <SectionLabel number="03" text="FIRST TIMERS" light />
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 20px', color: BLACK }}>初参加でも安心の理由</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              { icon: '👤', title: '1人参加 大歓迎', desc: '参加者の多くが一人参加。初めてでも馴染みやすい雰囲気で、スタッフが必ずお迎えします。' },
              { icon: '👥', title: '30〜100名規模', desc: '1回あたり30〜100名が参加。大人数で多様な出会いが生まれます。' },
              { icon: '🤝', title: '運営メンバー約40名', desc: 'イベント当日はスタッフが丁寧にご案内。迷ったときもすぐ相談できます。' },
              { icon: '💰', title: '参加費1,000〜5,000円', desc: 'イベントにより異なります。参加費はLINEで都度告知されます。' },
            ].map(({ icon, title, desc }) => (
              <div key={title} style={{ display: 'flex', gap: 16, background: WHITE, border: '1px solid #E5E7EB', borderRadius: 4, padding: '18px 16px', alignItems: 'flex-start', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <span style={{ fontSize: 24, flexShrink: 0 }}>{icon}</span>
                <div>
                  <p style={{ fontSize: 14, fontWeight: 700, color: BLACK, margin: '0 0 6px' }}>{title}</p>
                  <p style={{ fontSize: 13, color: '#555', lineHeight: 1.7, margin: 0 }}>{desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 24 }}>
            <Link
              href={reserveHref}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: BLACK, color: WHITE, fontWeight: 700, fontSize: 14, padding: '14px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.05em' }}
            >
              イベントに参加してみる
            </Link>
          </div>
        </section>

        {/* ===== 参加者の声（ダーク） ===== */}
        <section id="reviews" style={{ padding: '48px 24px', background: '#0D0D0D' }}>
          <SectionLabel number="04" text="VOICE" />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: WHITE }}>参加者の声</h2>
            {reviews.length > 3 && (
              <Link href={reviewsHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none' }}>一覧を見る →</Link>
            )}
          </div>
          {reviews.length === 0 ? (
            <p style={{ fontSize: 13, color: TEXT_SUB, lineHeight: 1.8 }}>参加者の声を随時掲載予定です。</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {reviews.slice(0, 5).map((r) => (
                <div key={r.id} style={{ display: 'flex', gap: 12, background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, padding: '14px 16px', alignItems: 'flex-start' }}>
                  {r.authorIconUrl ? (
                    <Image src={r.authorIconUrl} alt="" width={32} height={32} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#252525', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: TEXT_SUB, flexShrink: 0 }}>
                      {r.authorName.slice(0, 1)}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 11, color: GOLD, fontWeight: 600, margin: '0 0 6px' }}>{r.authorName}</p>
                    <p style={{ fontSize: 13, color: '#ccc', lineHeight: 1.7, margin: 0, whiteSpace: 'pre-wrap' }}>{r.content}</p>
                  </div>
                </div>
              ))}
              {reviews.length > 5 && (
                <Link href={reviewsHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, color: TEXT_SUB, fontSize: 13, textDecoration: 'none' }}>
                  口コミ一覧を見る
                </Link>
              )}
            </div>
          )}
        </section>

        {/* ===== 活動実績・ブログ（ライト） ===== */}
        <section id="blog" style={{ padding: '48px 24px', background: WHITE }}>
          <SectionLabel number="05" text="ACTIVITY" light />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: BLACK }}>{blogLabel}</h2>
            {blogPosts.length > 0 && (
              <Link href={blogHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none' }}>一覧を見る →</Link>
            )}
          </div>
          {blogPosts.length === 0 ? (
            <p style={{ fontSize: 13, color: '#888', lineHeight: 1.8 }}>活動レポートを随時公開予定です。</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {blogPosts.slice(0, 5).map((post) => {
                const postImage = post.coverImageUrl ? imgUrl(post.coverImageUrl, IMAGE_BASE_URL) : null;
                return (
                  <Link
                    key={post.id}
                    href={`/clubs/${canonicalCode}/blog/${post.slug}`}
                    style={{ display: 'flex', gap: 12, background: WHITE, border: '1px solid #E5E7EB', borderRadius: 4, padding: '12px 14px', textDecoration: 'none', alignItems: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}
                  >
                    {postImage ? (
                      <div style={{ position: 'relative', width: 60, height: 48, flexShrink: 0, borderRadius: 3, overflow: 'hidden' }}>
                        <Image src={postImage} alt="" fill style={{ objectFit: 'cover' }} sizes="60px" />
                      </div>
                    ) : (
                      <div style={{ width: 60, height: 48, flexShrink: 0, borderRadius: 3, background: GRAY_BG }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 600, color: BLACK, margin: 0, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {post.title}
                      </p>
                      {post.excerpt && <p style={{ fontSize: 11, color: '#888', margin: '4px 0 0', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' }}>{post.excerpt}</p>}
                    </div>
                  </Link>
                );
              })}
              {blogPosts.length > 5 && (
                <Link href={blogHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', border: `1px solid #E5E7EB`, borderRadius: 4, color: '#555', fontSize: 13, textDecoration: 'none' }}>
                  活動実績をすべて見る
                </Link>
              )}
            </div>
          )}
        </section>

        {/* ===== FAQ（ダーク） ===== */}
        <section style={{ padding: '48px 24px', background: '#080808' }}>
          <SectionLabel number="06" text="FAQ" />
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 20px', color: WHITE }}>よくある質問</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {[
              { q: '一人で参加できますか？', a: '大丈夫です、大歓迎です！参加者の多くが一人参加で、スタッフが必ずお迎えします。はじめてでも安心してご参加ください。' },
              { q: '参加費はいくらですか？', a: 'イベントによって1,000〜5,000円程度です。各イベントの詳細はLINEで告知されます。' },
              { q: '開催場所はどこですか？', a: '新宿をメインに、池袋・渋谷など都内各地で開催しています。各イベントページで会場をご確認ください。' },
              { q: '申込方法を教えてください。', a: '公式LINEを友だち追加→LINEにイベント情報が届く→LINEから申し込みの3ステップです。' },
              { q: '社会人でも参加できますか？', a: 'はい、参加できます。学生から20代・30代まで幅広く参加しています。参加者の約7割が18〜24歳です。' },
            ].map(({ q, a }, i) => (
              <details key={i} className="fone-faq-details" style={{ background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4 }}>
                <summary style={{ padding: '16px', fontSize: 14, fontWeight: 600, color: WHITE, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <span>Q. {q}</span>
                  <span style={{ color: GOLD, fontSize: 18, lineHeight: 1, flexShrink: 0 }}>+</span>
                </summary>
                <div style={{ padding: '0 16px 16px', fontSize: 13, color: TEXT_SUB, lineHeight: 1.8 }}>{a}</div>
              </details>
            ))}
          </div>
        </section>

        {/* ===== 参加方法（ライト） ===== */}
        <section style={{ padding: '48px 24px', background: WHITE }}>
          <SectionLabel number="07" text="HOW TO JOIN" light />
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 24px', color: BLACK }}>参加方法は3ステップ</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0, position: 'relative' }}>
            <div aria-hidden style={{ position: 'absolute', left: 27, top: 32, bottom: 32, width: 1, background: `linear-gradient(to bottom, ${GOLD}66, #E5E7EB)` }} />
            {[
              { step: '01', title: '公式LINEを友だち追加', desc: '公式LINEを追加するとイベント情報が届きます。まずはLINEの友だち追加から。' },
              { step: '02', title: 'イベント情報がLINEで届く', desc: '開催日・場所・参加費などの情報がLINEで通知されます。気になるイベントをチェックしましょう。' },
              { step: '03', title: 'LINEから申し込む', desc: '参加したいイベントを選んでLINEから申し込み完了。簡単にお申し込みできます。' },
              { step: '04', title: '当日、会場でスタッフがお迎え', desc: '手ぶらでOK。スタッフが笑顔でお迎えします。一人でも安心して来てください！' },
            ].map(({ step, title, desc }) => (
              <div key={step} style={{ display: 'flex', gap: 20, paddingBottom: 32, alignItems: 'flex-start', position: 'relative' }}>
                <div style={{ width: 40, height: 40, borderRadius: '50%', background: GOLD, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 1 }}>
                  <span style={{ fontSize: 11, fontWeight: 900, color: '#000', letterSpacing: '0.05em' }}>{step}</span>
                </div>
                <div style={{ paddingTop: 8 }}>
                  <p style={{ fontSize: 15, fontWeight: 700, color: BLACK, margin: '0 0 6px' }}>{title}</p>
                  <p style={{ fontSize: 13, color: '#555', lineHeight: 1.7, margin: 0 }}>{desc}</p>
                </div>
              </div>
            ))}
          </div>
          {lineHref ? (
            <a
              href={lineHref}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, padding: '16px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.05em' }}
            >
              公式LINEを友だち追加する
            </a>
          ) : (
            <Link
              href={reserveHref}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: BLACK, color: WHITE, fontWeight: 700, fontSize: 14, padding: '16px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.05em' }}
            >
              イベントを見る
            </Link>
          )}
        </section>

        {/* ===== 運営会社（ダーク） ===== */}
        <section style={{ padding: '40px 24px', background: '#0D0D0D' }}>
          <SectionLabel number="08" text="ABOUT COMPANY" />
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 12px', color: WHITE }}>運営会社について</h2>
          <p style={{ fontSize: 13, color: TEXT_SUB, lineHeight: 2, margin: 0 }}>
            f→oneは合同会社Next Valueが運営する、学生・20代向けの東京発イベントコミュニティです。
            交流会・スポーツ・季節イベントなど多彩な企画を通じ、日常に新しい出会いと体験を提供しています。
          </p>
        </section>

        {/* ===== フッター ===== */}
        <footer style={{ borderTop: `1px solid ${BORDER_COLOR}`, padding: '40px 24px', textAlign: 'center', background: BLACK }}>
          <div style={{ marginBottom: 20 }}>
            {logoUrl ? (
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                <Image src={logoUrl} alt={tenantName} width={100} height={34} style={{ objectFit: 'contain', height: 34, width: 'auto' }} />
              </div>
            ) : (
              <p style={{ fontSize: 22, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT, margin: '0 0 4px' }}>F → ONE</p>
            )}
            <p style={{ fontSize: 11, color: TEXT_SUB, margin: '0 0 4px', letterSpacing: '0.1em' }}>since 2020</p>
            <p style={{ fontSize: 11, color: '#444', margin: 0 }}>運営：合同会社Next Value</p>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 20, marginBottom: 20, flexWrap: 'wrap' }}>
            <Link href={reserveHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>{reserveLabel}</Link>
            <Link href={blogHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>{blogLabel}</Link>
            <Link href={reviewsHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>参加者の声</Link>
            <Link href={`/clubs/${canonicalCode}/tokushouhou`} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>特定商取引法に基づく表記</Link>
          </div>
          <p style={{ fontSize: 11, color: '#444', margin: 0 }}>
            Powered by{' '}
            <a href="https://comiu.link" target="_blank" rel="noopener noreferrer" style={{ color: '#666', textDecoration: 'none', fontWeight: 700 }}>COMIU</a>
          </p>
        </footer>

      </div>

      {/* ===== スマートフォン追従CTA ===== */}
      <div
        className="fone-sticky-cta"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          borderTop: `1px solid ${GOLD}55`,
          background: 'rgba(8,8,8,0.95)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          padding: '12px 20px',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {lineHref ? (
          <a
            href={lineHref}
            target="_blank"
            rel="noopener noreferrer"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em', padding: '13px 24px', borderRadius: 2, textDecoration: 'none', width: '100%', maxWidth: 440 }}
          >
            LINE友だち追加してイベントを見る
          </a>
        ) : (
          <Link
            href={reserveHref}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em', padding: '13px 24px', borderRadius: 2, textDecoration: 'none', width: '100%', maxWidth: 440 }}
          >
            イベントを見る
          </Link>
        )}
      </div>

    </main>
  );
}

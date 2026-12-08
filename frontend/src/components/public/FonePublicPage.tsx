import Link from 'next/link';
import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { PublicCmsPage, BlogPostSummary, LiffEvent, TenantReview } from '@/lib/api';
import { imgUrl } from '@/lib/imgUrl';
import { IMAGE_BASE_URL, SITE_URL } from '@/lib/config';
import { UnifiedReservationSchedule } from '@/components/public/UnifiedReservationSchedule';
import type { UnifiedScheduleEvent } from '@/components/public/UnifiedReservationSchedule';
import { FoneNavMenu } from '@/components/public/FoneNavMenu';

/*
 * CMS -> Section mapping:
 *  page.title / tenant.lineDisplayName  -> (1) tenant name (nav / footer)
 *  page.subtitle                        -> (1) catch copy (h1)
 *  page.orgLogoWordmarkUrl              -> (1) logo
 *  page.imageUrls[0]                    -> photo-0  (between (1) and (2))
 *  page.imageUrls[1]                    -> photo-1  (between (2) and (3))
 *  page.imageUrls[2]                    -> photo-2  (between (3) and (4))
 *  page.imageUrls[3]                    -> photo-3  (between (4) and (5))
 *  page.imageUrls[4]                    -> photo-4  (between (5) and (6))
 *  reserveEvents (API)                  -> (2) events (MediaView)
 *  page.blocks (text/feature/media-text)-> (3) activity content blocks
 *  blogPosts (API)                      -> (3) activity blog
 *  page.body                            -> (4) about text
 *  page.blocks (faq type)               -> (5) FAQ (fallback: FALLBACK_FAQ for SEO)
 *  reviews (API)                        -> (6) reviews
 *  footerText.reserveLineUrl/line       -> CTA / line href
 */

type Props = {
  page: PublicCmsPage;
  reserveEvents: LiffEvent[];
  blogPosts: BlogPostSummary[];
  reviews: TenantReview[];
  tenantCode: string;
};

// Design tokens
const BG = '#0D0B17';
const BG_DARK = '#080610';
const GOLD = '#C9A84C';
const TEXT = '#F0EEF8';
const TEXT_SUB = '#9A96B0';
const TEXT_MUTED = '#5E5A72';
const BORDER = '#28243A';
const CARD_BG = '#1A1728';

const base: CSSProperties = {
  fontFamily: "'Hiragino Kaku Gothic ProN','Yu Gothic',Meiryo,'Noto Sans JP',sans-serif",
};
const mincho: CSSProperties = {
  fontFamily: "'Hiragino Mincho ProN','YuMincho','Yu Mincho','MS Mincho',serif",
};

// SEO/AEO: targeted at "社会人サークル 東京" and related queries
const FALLBACK_FAQ: { q: string; a: string }[] = [
  {
    q: 'F-ONEは社会人サークルですか？',
    a: 'F-ONEは社会人と学生が一緒に楽しむ東京のインカレコミュニティです。社会人サークルとしても参加でき、新寿・池袋・渋谷を中心に月複数回イベントを開催しています。',
  },
  {
    q: '社会人と学生が一緒に参加できますか？',
    a: 'はい、F-ONE最大の特徴です。社会人・学生・性別問わず18歳以上なら誤えなく参加できます。「学生と社会人が自然に混ざる」雰囲気がコンセプトです。',
  },
  {
    q: '一人で参加しても大丈夫ですか？',
    a: '大丈夫です！参加者の多くが一人参加です。スタッフが必ずお迎えして自然に輪に入れるサポートをします。社会人サークル初参加の方も安心してください。',
  },
  {
    q: '参加費はいくらですか？',
    a: 'イベントによって1,000～5,000円程度です。月額会費や入会金は不要で、参加したいイベントだけ気軽に申し込めます。',
  },
  {
    q: '東京の社会人サークルを探しています。どんなイベントがありますか？',
    a: '交流パーティー・スポーツ大会・ボードゲーム大会・お散歩イベントなど多種多様です。定期的に開催しているので、LINEを友だち追加すると最新情報が届きます。',
  },
  {
    q: 'どのように参加するのですか？',
    a: '公式LINEを友だち追加→イベント情報が届く→LINEから申し込みの3ステップです。会員登録不要で気軽に参加できます。',
  },
];

function PhotoBand({
  src,
  alt,
  fromBg = BG,
  toBg = BG,
  priority,
}: {
  src: string;
  alt: string;
  fromBg?: string;
  toBg?: string;
  priority?: boolean;
}) {
  return (
    <div style={{ position: 'relative', lineHeight: 0 }}>
      <Image
        src={src}
        alt={alt}
        width={1080}
        height={720}
        priority={priority}
        sizes="(max-width: 480px) 100vw, 480px"
        style={{ width: '100%', height: 'auto', display: 'block' }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '12%',
          background: `linear-gradient(to bottom, ${fromBg}, transparent)`,
          pointerEvents: 'none',
        }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute', bottom: 0, left: 0, right: 0, height: '12%',
          background: `linear-gradient(to top, ${toBg}, transparent)`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

function SectionEyebrow({ en }: { en: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
      <span style={{
        fontSize: 10, letterSpacing: '0.2em', color: GOLD, fontWeight: 700,
        textTransform: 'uppercase' as const, whiteSpace: 'nowrap',
      }}>
        {en}
      </span>
      <div style={{ flex: 1, height: 1, background: BORDER }} />
    </div>
  );
}

export function FonePublicPage({ page, reserveEvents, blogPosts, reviews, tenantCode }: Props) {
  const tenantName =
    page.title?.trim() || page.tenant.lineDisplayName || page.tenant.name || 'F→ONE';
  const logoUrl =
    imgUrl((page as any).orgLogoWordmarkUrl ?? null, IMAGE_BASE_URL) ||
    imgUrl(page.tenant.iconUrl ?? null, IMAGE_BASE_URL) ||
    null;
  const canonicalCode = page.tenant.code ?? tenantCode;
  const reserveHref = `/e/${canonicalCode}`;
  const blogHref = `/clubs/${canonicalCode}/blog`;
  const reviewsHref = `/clubs/${canonicalCode}/reviews`;
  const catchCopy = page.subtitle?.trim() || '';

  let lineHref: string | null = null;
  try {
    const fd = JSON.parse(page.footerText ?? '{}');
    lineHref = (fd.reserveLineUrl ?? fd.line ?? '').trim() || null;
  } catch {
    // ignore
  }

  const rawUrls = Array.isArray(page.imageUrls) ? page.imageUrls : [];
  const photos = rawUrls
    .slice(0, 5)
    .map((u: string) => imgUrl(u, IMAGE_BASE_URL))
    .filter(Boolean) as string[];

  const pageBlocks = (page.blocks as any[]) ?? [];
  const faqBlocks = pageBlocks.filter((b: any) => b.type === 'faq');
  const contentBlocks = pageBlocks.filter((b: any) => b.type !== 'faq' && b.type !== 'sns');

  const cmsHasFaqItems = faqBlocks
    .flatMap((b: any) => (b.faqItems ?? []) as { q: string; a: string }[])
    .some((item) => item.q?.trim() && item.a?.trim());
  const displayFaqItems: { q: string; a: string }[] = cmsHasFaqItems
    ? faqBlocks.flatMap((b: any) =>
        (b.faqItems ?? []).filter(
          (item: any) => item.q?.trim() && item.a?.trim(),
        ) as { q: string; a: string }[],
      )
    : FALLBACK_FAQ;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: tenantName,
    description:
      page.seoDescription ||
      (page.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 150) ||
      '',
    url: `${SITE_URL}/clubs/${canonicalCode}/ibento-komyuniti-f-one`,
    ...(logoUrl ? { image: logoUrl, logo: logoUrl } : {}),
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: SITE_URL },
      {
        '@type': 'ListItem',
        position: 2,
        name: tenantName,
        item: `${SITE_URL}/clubs/${canonicalCode}/ibento-komyuniti-f-one`,
      },
    ],
  };
  const eventJsonLd =
    reserveEvents.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: `${tenantName}イベント一覧`,
          itemListElement: reserveEvents.slice(0, 10).map((ev, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'Event',
              name: ev.title,
              startDate: ev.heldAt,
              location: { '@type': 'Place', name: ev.locationHint || ev.location || tenantName },
              organizer: { '@type': 'Organization', name: tenantName },
              url: `${SITE_URL}/e/${canonicalCode}/${ev.id}`,
              eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
              eventStatus: 'https://schema.org/EventScheduled',
            },
          })),
        }
      : null;

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: displayFaqItems.map((item) => ({
      '@type': 'Question',
      name: item.q.trim(),
      acceptedAnswer: { '@type': 'Answer', text: item.a.trim() },
    })),
  };

  function renderBlock(block: any, i: number) {
    if (block.type === 'feature') {
      const imgSrc = block.imageUrl ? imgUrl(block.imageUrl as string, IMAGE_BASE_URL) : null;
      return (
        <div key={i}>
          {imgSrc && (
            <div style={{ position: 'relative', width: '100%', paddingBottom: '56.25%', marginBottom: 16, borderRadius: 4, overflow: 'hidden' }}>
              <Image src={imgSrc} alt={typeof block.content === 'string' ? block.content.split('\n')[0] || '' : ''} fill style={{ objectFit: 'cover' }} sizes="(max-width: 480px) 100vw, 480px" />
            </div>
          )}
          {typeof block.content === 'string' && block.content.trim() && (
            <p style={{ fontSize: 14, color: TEXT_SUB, lineHeight: 1.9, whiteSpace: 'pre-wrap', margin: 0 }}>
              {block.content}
            </p>
          )}
        </div>
      );
    }
    if (block.type === 'media-text') {
      const imgSrc = block.imageUrl ? imgUrl(block.imageUrl as string, IMAGE_BASE_URL) : null;
      const isLeft = block.imagePosition !== 'right';
      return (
        <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexDirection: isLeft ? 'row' : 'row-reverse' }}>
          {imgSrc && (
            <div style={{ position: 'relative', width: 80, height: 80, flexShrink: 0, borderRadius: 4, overflow: 'hidden' }}>
              <Image src={imgSrc} alt="" fill style={{ objectFit: 'cover' }} sizes="80px" />
            </div>
          )}
          {typeof block.content === 'string' && block.content.trim() && (
            <p style={{ flex: 1, fontSize: 14, color: TEXT_SUB, lineHeight: 1.9, whiteSpace: 'pre-wrap', margin: 0 }}>
              {block.content}
            </p>
          )}
        </div>
      );
    }
    return (
      <div key={i} style={{ fontSize: 14, color: TEXT_SUB, lineHeight: 1.9, whiteSpace: 'pre-wrap' }}>
        {typeof block.content === 'string' ? block.content : ''}
      </div>
    );
  }

  return (
    <main style={{ ...base, background: BG, color: TEXT, minHeight: '100vh', overflowX: 'hidden' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      {eventJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd).replace(/</g, '\\u003c') }} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />

      <style>{`
        .fone-details summary { list-style: none; cursor: pointer; }
        .fone-details summary::-webkit-details-marker { display: none; }
      `}</style>

      {/* NAV - client component handles open/close state and smooth scroll */}
      <nav
        role="navigation"
        aria-label="メインナビゲーション"
        style={{ position: 'sticky', top: 0, zIndex: 50, background: BG, borderBottom: `1px solid ${BORDER}` }}
      >
        <div style={{ maxWidth: 480, margin: '0 auto', position: 'relative' }}>
          <FoneNavMenu
            logoUrl={logoUrl}
            tenantName={tenantName}
            canonicalCode={canonicalCode}
            lineHref={lineHref}
          />
        </div>
      </nav>

      <div style={{ maxWidth: 480, margin: '0 auto' }}>

        {/* (1) MAIN HERO */}
        <section id="top" style={{ padding: '88px 24px 80px' }}>
          <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 2, height: 16, background: GOLD, borderRadius: 1, flexShrink: 0 }} />
            <span style={{ fontSize: 10, letterSpacing: '0.2em', color: GOLD, fontWeight: 700, textTransform: 'uppercase' as const }}>
              EVENT COMMUNITY — SINCE 2020
            </span>
          </div>

          <p style={{ fontSize: 28, fontWeight: 900, letterSpacing: '0.08em', color: TEXT, margin: '0 0 28px' }}>
            F→ONE
          </p>

          {catchCopy ? (
            <h1 style={{ ...mincho, fontSize: 28, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.3, margin: '0 0 20px', color: TEXT }}>
              {catchCopy}
            </h1>
          ) : (
            <h1 className="sr-only">{tenantName}</h1>
          )}

        </section>

        {/* photo-0 + CTA overlay */}
        {photos[0] ? (
          <div style={{ position: 'relative', lineHeight: 0 }}>
            <PhotoBand src={photos[0]} alt={tenantName} priority toBg="transparent" />
            {/* gradient + buttons at the bottom of the main photo */}
            <div style={{
              position: 'absolute', bottom: 0, left: 0, right: 0,
              padding: '60px 24px 28px',
              background: `linear-gradient(to top, ${BG} 40%, transparent)`,
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Link href={reserveHref} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: GOLD, color: '#000', fontWeight: 700, fontSize: 14,
                  letterSpacing: '0.08em', padding: '16px 32px', borderRadius: 2, textDecoration: 'none',
                }}>
                  イベントを見る
                </Link>
                {lineHref && (
                  <a href={lineHref} target="_blank" rel="noopener noreferrer" style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(13,11,23,0.6)', color: TEXT, fontWeight: 700, fontSize: 13,
                    letterSpacing: '0.05em', padding: '14px 32px', borderRadius: 2,
                    border: `1px solid rgba(255,255,255,0.2)`, textDecoration: 'none',
                    backdropFilter: 'blur(4px)',
                  }}>
                    LINE友だち追加
                  </a>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* no photo: show buttons in hero */
          <div style={{ padding: '0 24px 64px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Link href={reserveHref} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: GOLD, color: '#000', fontWeight: 700, fontSize: 14,
              letterSpacing: '0.08em', padding: '16px 32px', borderRadius: 2, textDecoration: 'none',
            }}>
              イベントを見る
            </Link>
            {lineHref && (
              <a href={lineHref} target="_blank" rel="noopener noreferrer" style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'transparent', color: TEXT, fontWeight: 700, fontSize: 13,
                letterSpacing: '0.05em', padding: '14px 32px', borderRadius: 2,
                border: `1px solid ${BORDER}`, textDecoration: 'none',
              }}>
                LINE友だち追加
              </a>
            )}
          </div>
        )}

        {/* (2) UPCOMING EVENTS */}
        <section id="reserve" style={{ padding: '80px 24px' }}>
          <SectionEyebrow en="UPCOMING EVENTS" />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 32 }}>
            <h2 style={{ ...mincho, fontSize: 22, fontWeight: 700, margin: 0, color: TEXT }}>
              開催予定のイベント
            </h2>
            <Link href={reserveHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', flexShrink: 0, marginLeft: 12 }}>
              すべて見る →
            </Link>
          </div>

          {reserveEvents.length > 0 && (
            <ul style={{ position: 'absolute', left: -9999, overflow: 'hidden', width: 1, height: 1 }}>
              {reserveEvents.map((ev) => (
                <li key={ev.id}>
                  <a href={`/e/${canonicalCode}/${ev.id}`}>
                    {ev.title}
                    {ev.heldAt && `　${new Date(ev.heldAt).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })}`}
                    {(ev.locationHint || ev.location) && `　${ev.locationHint || ev.location}`}
                    {ev.priceMale != null && ev.priceFemale != null && `　男性${ev.priceMale}円・女性${ev.priceFemale}円`}
                    {ev.price != null && ev.priceMale == null && `　参加費${ev.price}円`}
                  </a>
                </li>
              ))}
            </ul>
          )}

          <UnifiedReservationSchedule
            events={reserveEvents.slice(0, 3) as UnifiedScheduleEvent[]}
            tenantCode={canonicalCode}
            viewStyle="media"
            accentColor={GOLD}
            cardBg={CARD_BG}
          />

          {reserveEvents.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <Link href={reserveHref} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: '14px 24px', border: `1px solid ${BORDER}`, borderRadius: 2,
                color: TEXT, fontSize: 13, fontWeight: 600, textDecoration: 'none', letterSpacing: '0.05em',
              }}>
                すべてのイベントを見る
              </Link>
            </div>
          )}
        </section>

        {/* photo-1 */}
        {photos[1] && <PhotoBand src={photos[1]} alt={`${tenantName} イベント`} />}

        {/* (3) ACTIVITY & BLOG */}
        <section id="activity" style={{ padding: '80px 24px' }}>
          <SectionEyebrow en="ACTIVITY & JOURNAL" />
          <h2 style={{ ...mincho, fontSize: 22, fontWeight: 700, margin: '0 0 32px', color: TEXT }}>
            活動実績・ブログ
          </h2>

          {contentBlocks.length > 0 && (
            <div style={{ marginBottom: 48, display: 'flex', flexDirection: 'column', gap: 24, borderLeft: `2px solid ${GOLD}`, paddingLeft: 20 }}>
              {contentBlocks.map((block: any, i: number) => renderBlock(block, i))}
            </div>
          )}

          {blogPosts.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
                <h3 style={{ ...mincho, fontSize: 18, fontWeight: 700, margin: 0, color: TEXT }}>活動ブログ</h3>
                <Link href={blogHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', flexShrink: 0, marginLeft: 12 }}>
                  一覧を見る →
                </Link>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {blogPosts.slice(0, 3).map((post) => {
                  const postImg = post.coverImageUrl ? imgUrl(post.coverImageUrl, IMAGE_BASE_URL) : null;
                  return (
                    <Link key={post.id} href={`/clubs/${canonicalCode}/blog/${post.slug}`}
                      style={{ display: 'flex', gap: 12, textDecoration: 'none', alignItems: 'center', borderBottom: `1px solid ${BORDER}`, paddingBottom: 16, marginBottom: 16 }}
                    >
                      {postImg ? (
                        <div style={{ position: 'relative', width: 72, height: 54, flexShrink: 0, borderRadius: 2, overflow: 'hidden' }}>
                          <Image src={postImg} alt="" fill style={{ objectFit: 'cover' }} sizes="72px" />
                        </div>
                      ) : (
                        <div style={{ width: 72, height: 54, flexShrink: 0, borderRadius: 2, background: CARD_BG, border: `1px solid ${BORDER}` }} />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: TEXT, margin: 0, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const }}>
                          {post.title}
                        </p>
                        {post.excerpt && (
                          <p style={{ fontSize: 11, color: TEXT_MUTED, margin: '4px 0 0', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' as const }}>
                            {post.excerpt}
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
              {blogPosts.length > 3 && (
                <Link href={blogHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 24px', border: `1px solid ${BORDER}`, borderRadius: 2, color: TEXT_SUB, fontSize: 13, textDecoration: 'none' }}>
                  活動ブログ一覧を見る
                </Link>
              )}
            </>
          ) : (
            contentBlocks.length === 0 && (
              <p style={{ fontSize: 13, color: TEXT_MUTED, lineHeight: 1.8 }}>
                活動実績・ブログを準備中です。
              </p>
            )
          )}
        </section>

        {/* photo-2 */}
        {photos[2] && <PhotoBand src={photos[2]} alt={`${tenantName} 活動`} />}

        {/* (4) ABOUT */}
        <section id="about" style={{ padding: '80px 24px' }}>
          <SectionEyebrow en="ABOUT F-ONE" />
          <h2 style={{ ...mincho, fontSize: 22, fontWeight: 700, margin: '0 0 24px', color: TEXT }}>
            F-ONEについて
          </h2>
          {page.body?.trim() ? (
            <p style={{ fontSize: 14, color: TEXT_SUB, lineHeight: 1.9, whiteSpace: 'pre-wrap', margin: 0 }}>
              {page.body.trim()}
            </p>
          ) : null}
        </section>

        {/* photo-3 */}
        {photos[3] && <PhotoBand src={photos[3]} alt={`${tenantName} 活動風景`} />}

        {/* (5) FAQ */}
        <section id="faq" style={{ padding: '80px 24px' }}>
          <SectionEyebrow en="FAQ" />
          <h2 style={{ ...mincho, fontSize: 22, fontWeight: 700, margin: '0 0 28px', color: TEXT }}>
            よくある質問
          </h2>
          <div>
            {displayFaqItems.map((item, i) => (
              <details key={i} className="fone-details" style={{ borderBottom: `1px solid ${BORDER}` }}>
                <summary style={{ padding: '18px 0', fontSize: 14, fontWeight: 600, color: TEXT, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <span>{item.q}</span>
                  <span style={{ color: GOLD, fontSize: 18, lineHeight: 1, flexShrink: 0 }}>+</span>
                </summary>
                <div style={{ padding: '0 0 20px', fontSize: 13, color: TEXT_SUB, lineHeight: 1.9 }}>
                  {item.a}
                </div>
              </details>
            ))}
          </div>
        </section>

        {/* photo-4 */}
        {photos[4] && <PhotoBand src={photos[4]} alt={`${tenantName} コミュニティ`} />}

        {/* (6) REVIEWS */}
        <section id="reviews" style={{ padding: '80px 24px' }}>
          <SectionEyebrow en="REVIEWS" />
          <h2 style={{ ...mincho, fontSize: 22, fontWeight: 700, margin: '0 0 28px', color: TEXT }}>
            参加者の声
          </h2>
          {reviews.length === 0 ? (
            <p style={{ fontSize: 13, color: TEXT_MUTED, lineHeight: 1.8 }}>
              まだ口コミはありません。
            </p>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {reviews.slice(0, 4).map((r) => (
                  <div key={r.id} style={{ display: 'flex', gap: 12, background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: 4, padding: 16, alignItems: 'flex-start' }}>
                    {r.authorIconUrl ? (
                      <Image src={r.authorIconUrl} alt="" width={32} height={32}
                        style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#2A2240', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: GOLD, flexShrink: 0, fontWeight: 700 }}>
                        {r.authorName.slice(0, 1)}
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, color: TEXT_MUTED, margin: '0 0 6px' }}>{r.authorName}</p>
                      <p style={{ fontSize: 13, color: TEXT_SUB, lineHeight: 1.8, margin: 0, whiteSpace: 'pre-wrap' }}>{r.content}</p>
                    </div>
                  </div>
                ))}
              </div>
              {reviews.length > 4 && (
                <div style={{ marginTop: 16 }}>
                  <Link href={reviewsHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 24px', border: `1px solid ${BORDER}`, borderRadius: 2, color: TEXT_SUB, fontSize: 13, textDecoration: 'none' }}>
                    口コミ一覧を見る
                  </Link>
                </div>
              )}
            </>
          )}
        </section>

        {/* CTA */}
        <section style={{ padding: '96px 24px', background: BG_DARK, textAlign: 'center' }}>
          {logoUrl && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
              <Image src={logoUrl} alt={tenantName} width={100} height={34}
                style={{ objectFit: 'contain', height: 34, width: 'auto' }} />
            </div>
          )}
          <p style={{ fontSize: 11, letterSpacing: '0.2em', color: GOLD, margin: '0 0 16px', textTransform: 'uppercase' as const }}>
            JOIN OUR COMMUNITY
          </p>
          <h2 style={{ ...mincho, fontSize: 24, fontWeight: 700, color: TEXT, margin: '0 0 36px', lineHeight: 1.6 }}>
            新しい出会いを、<br />ここから。
          </h2>
          {lineHref ? (
            <a href={lineHref} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, padding: '18px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.08em' }}>
              参加方法はこちら
            </a>
          ) : (
            <Link href={reserveHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD, color: '#000', fontWeight: 700, fontSize: 14, padding: '18px 32px', borderRadius: 2, textDecoration: 'none', letterSpacing: '0.08em' }}>
              参加方法はこちら
            </Link>
          )}
        </section>

        {/* FOOTER */}
        <footer style={{ borderTop: `1px solid ${BORDER}`, padding: '48px 24px', background: BG_DARK }}>
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            {logoUrl ? (
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                <Image src={logoUrl} alt={tenantName} width={80} height={28} style={{ objectFit: 'contain', height: 28, width: 'auto' }} />
              </div>
            ) : (
              <p style={{ fontSize: 20, fontWeight: 900, letterSpacing: '0.08em', color: GOLD, margin: '0 0 12px' }}>F→ONE</p>
            )}
            <p style={{ fontSize: 11, color: TEXT_MUTED, margin: '0 0 4px', letterSpacing: '0.1em' }}>since 2020</p>
            <p style={{ fontSize: 11, color: TEXT_MUTED, margin: 0 }}>運営：合同会社Next Value</p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 20, marginBottom: 24, flexWrap: 'wrap' }}>
            <Link href={reserveHref} style={{ fontSize: 12, color: TEXT_MUTED, textDecoration: 'none' }}>イベント</Link>
            <Link href={blogHref} style={{ fontSize: 12, color: TEXT_MUTED, textDecoration: 'none' }}>ブログ</Link>
            <Link href={reviewsHref} style={{ fontSize: 12, color: TEXT_MUTED, textDecoration: 'none' }}>参加者の声</Link>
          </div>

          <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 20, textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
              <Link href={`/clubs/${canonicalCode}/tokushouhou`} style={{ fontSize: 11, color: TEXT_MUTED, textDecoration: 'none' }}>
                特定商取引法に基づく表示
              </Link>
              <a href="https://comiu.link/privacy" target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: TEXT_MUTED, textDecoration: 'none' }}>
                プライバシーポリシー
              </a>
            </div>
            <p style={{ fontSize: 11, color: '#3A3650', margin: 0 }}>
              Powered by{' '}
              <a href="https://comiu.link" target="_blank" rel="noopener noreferrer" style={{ color: '#4A4660', textDecoration: 'none', fontWeight: 700 }}>
                COMIU
              </a>
            </p>
          </div>
        </footer>

      </div>
    </main>
  );
}

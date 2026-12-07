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

const baseFont: CSSProperties = {
  fontFamily: "'Hiragino Kaku Gothic ProN','Yu Gothic',Meiryo,'Noto Sans JP',sans-serif",
};

function GoldDivider() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 20px' }}>
      <div style={{ flex: 1, height: 1, background: `linear-gradient(to right, transparent, ${BORDER_COLOR})` }} />
      <div style={{ width: 5, height: 5, background: GOLD, transform: 'rotate(45deg)' }} />
      <div style={{ flex: 1, height: 1, background: `linear-gradient(to left, transparent, ${BORDER_COLOR})` }} />
    </div>
  );
}

function SectionLabel({ number, text }: { number: string; text: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
      <span style={{ fontSize: 11, letterSpacing: '0.15em', color: GOLD, fontWeight: 600 }}>{number} — {text}</span>
      <div style={{ flex: 1, height: 1, background: BORDER_COLOR }} />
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
  const iconUrl = imgUrl(page.tenant.linePictureUrl ?? page.tenant.iconUrl, IMAGE_BASE_URL);
  const canonicalCode = page.tenant.code ?? tenantCode;
  const reserveHref = `/e/${canonicalCode}`;
  const blogHref = `/clubs/${canonicalCode}/blog`;
  const reviewsHref = `/clubs/${canonicalCode}/reviews`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: tenantName,
    description: page.seoDescription || 'f→oneは、新宿を中心に池袋・渋谷などで月約8回イベントを開催する、学生・20代のイベントコミュニティです。',
    url: `${SITE_URL}/clubs/${canonicalCode}/ibento-komyuniti-f-one`,
    ...(iconUrl ? { image: iconUrl, logo: iconUrl } : {}),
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

  return (
    <main style={{ ...baseFont, background: BLACK, color: '#fff', minHeight: '100vh' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      {eventJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd).replace(/</g, '\\u003c') }} />
      )}

      {/* スクロールアニメーション用 */}
      <style>{`
        @keyframes fone-fade-in { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        .fone-fade { animation: fone-fade-in 0.6s ease both; }
        @media (prefers-reduced-motion: reduce) { .fone-fade { animation: none; } }
      `}</style>

      <div style={{ maxWidth: 480, margin: '0 auto', position: 'relative' }}>

        {/* ===== HERO ===== */}
        <section
          style={{
            position: 'relative',
            minHeight: 480,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '80px 24px 60px',
            overflow: 'hidden',
          }}
        >
          {/* 背景装飾 */}
          <div aria-hidden style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: `radial-gradient(ellipse 60% 40% at 50% 30%, rgba(201,168,76,0.08) 0%, transparent 70%)`,
          }} />
          <div aria-hidden style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: 1,
            background: `linear-gradient(to right, transparent, ${GOLD}66, transparent)`,
          }} />
          <div aria-hidden style={{
            position: 'absolute', bottom: 0, left: 0, right: 0, height: 1,
            background: `linear-gradient(to right, transparent, ${BORDER_COLOR}, transparent)`,
          }} />

          {/* アイコン */}
          {iconUrl && (
            <div className="fone-fade" style={{ marginBottom: 24 }}>
              <Image
                src={iconUrl}
                alt={`${tenantName}のロゴ`}
                width={64}
                height={64}
                priority
                style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: '50%', border: `1px solid ${GOLD}66` }}
              />
            </div>
          )}

          {/* バッジ */}
          <div className="fone-fade" style={{ animationDelay: '0.05s', marginBottom: 20 }}>
            <span style={{
              display: 'inline-block',
              fontSize: 10,
              letterSpacing: '0.2em',
              color: GOLD,
              border: `1px solid ${GOLD}55`,
              padding: '4px 14px',
              borderRadius: 2,
              textTransform: 'uppercase',
            }}>
              EVENT COMMUNITY &mdash; SINCE 2020
            </span>
          </div>

          {/* メインコピー */}
          <h1 className="fone-fade" style={{
            animationDelay: '0.1s',
            fontSize: 34,
            fontWeight: 900,
            letterSpacing: '-0.02em',
            lineHeight: 1.2,
            textAlign: 'center',
            margin: '0 0 16px',
            color: '#fff',
          }}>
            日常の、その先へ。
          </h1>
          <p className="fone-fade" style={{
            animationDelay: '0.15s',
            fontSize: 13,
            color: TEXT_SUB,
            textAlign: 'center',
            lineHeight: 1.8,
            margin: '0 0 36px',
            letterSpacing: '0.03em',
          }}>
            学生と社会人がつながる東京のイベントコミュニティ
          </p>

          {/* CTA */}
          <Link
            href={reserveHref}
            className="fone-fade"
            style={{
              animationDelay: '0.2s',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: GOLD,
              color: '#000',
              fontWeight: 700,
              fontSize: 14,
              letterSpacing: '0.05em',
              padding: '14px 32px',
              borderRadius: 2,
              textDecoration: 'none',
              width: '100%',
              justifyContent: 'center',
              maxWidth: 320,
            }}
          >
            イベントスケジュールを見る
          </Link>
        </section>

        {/* ===== ABOUT ===== */}
        <section id="about" style={{ padding: '48px 24px' }}>
          <SectionLabel number="01" text="ABOUT US" />
          <h2 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.3, margin: '0 0 16px', color: '#fff' }}>
            肩書きを越えた、出会いを。
          </h2>
          <p style={{ fontSize: 14, color: TEXT_SUB, lineHeight: 2, margin: '0 0 24px' }}>
            大学生も、社会人も。学校や職場だけでは出会えない仲間と、新しい日常を楽しむコミュニティ。
          </p>
          <GoldDivider />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {[
              { icon: '🎉', label: '交流会', desc: '1人参加大歓迎' },
              { icon: '⚽', label: 'スポーツ', desc: 'バスケ・フットサル他' },
              { icon: '🌸', label: '季節イベント', desc: 'BBQ・花見・旅行' },
              { icon: '🃏', label: 'ゲーム大会', desc: 'ポーカー・ボドゲ' },
            ].map(({ icon, label, desc }) => (
              <div key={label} style={{
                background: CARD_BG,
                border: `1px solid ${BORDER_COLOR}`,
                borderRadius: 4,
                padding: '20px 16px',
                textAlign: 'center',
              }}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>{icon}</div>
                <p style={{ fontSize: 13, fontWeight: 700, color: '#fff', margin: '0 0 4px' }}>{label}</p>
                <p style={{ fontSize: 11, color: TEXT_SUB, margin: 0 }}>{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ===== EVENTS ===== */}
        <section id="reserve" style={{ padding: '48px 24px', background: '#0D0D0D' }}>
          <SectionLabel number="02" text="UPCOMING EVENTS" />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: '#fff' }}>イベントスケジュール</h2>
            <Link href={reserveHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none', letterSpacing: '0.05em' }}>
              一覧を見る →
            </Link>
          </div>

          {reserveEvents.length === 0 ? (
            <div style={{ background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, padding: '32px 20px', textAlign: 'center' }}>
              <p style={{ fontSize: 13, color: TEXT_SUB, margin: 0 }}>現在募集中のイベントを準備中です</p>
              <Link href={reserveHref} style={{ display: 'inline-block', marginTop: 16, fontSize: 13, color: GOLD, textDecoration: 'none' }}>
                イベント一覧を見る
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* SEO用スクリーンリーダーテキスト */}
              <ul style={{ position: 'absolute', left: -9999 }}>
                {reserveEvents.map((ev) => (
                  <li key={ev.id}>
                    <a href={`/e/${canonicalCode}/${ev.id}`}>
                      {ev.title}
                      {ev.heldAt && `　${new Date(ev.heldAt).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })}`}
                      {(ev.locationHint || ev.location) && `　${ev.locationHint || ev.location}`}
                      {ev.priceMale != null && ev.priceFemale != null && `　男性${ev.priceMale}円・女性${ev.priceFemale}円`}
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
                    style={{ display: 'flex', gap: 14, background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, padding: '14px 16px', textDecoration: 'none', alignItems: 'flex-start' }}
                  >
                    {evImage ? (
                      <div style={{ position: 'relative', width: 72, height: 56, flexShrink: 0, borderRadius: 3, overflow: 'hidden' }}>
                        <Image src={evImage} alt="" fill style={{ objectFit: 'cover' }} sizes="72px" />
                      </div>
                    ) : (
                      <div style={{ width: 72, height: 56, flexShrink: 0, borderRadius: 3, background: '#1E1E1E', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontSize: 20 }}>🎉</span>
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: '#fff', margin: '0 0 6px', lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {ev.title}
                      </p>
                      <p style={{ fontSize: 11, color: GOLD, margin: '0 0 3px' }}>{formatDate(ev.heldAt)}</p>
                      <p style={{ fontSize: 11, color: TEXT_SUB, margin: 0 }}>{ev.locationHint || ev.location}</p>
                      {price && <p style={{ fontSize: 11, color: TEXT_SUB, margin: '3px 0 0' }}>{price}</p>}
                    </div>
                  </Link>
                );
              })}
              <Link
                href={reserveHref}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  marginTop: 4, padding: '14px', border: `1px solid ${GOLD}66`, borderRadius: 4,
                  color: GOLD, fontSize: 13, fontWeight: 700, textDecoration: 'none',
                  letterSpacing: '0.05em',
                }}
              >
                すべてのイベントを見る
              </Link>
            </div>
          )}
        </section>

        {/* ===== COMMUNITY ===== */}
        <section style={{ padding: '48px 24px' }}>
          <SectionLabel number="03" text="COMMUNITY" />
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 16px', color: '#fff' }}>新しい仲間、新しい体験。</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            {[
              { icon: '👥', label: '交流会' },
              { icon: '🏃', label: 'スポーツ' },
              { icon: '🌟', label: '季節イベント' },
            ].map(({ icon, label }) => (
              <Link
                key={label}
                href={reserveHref}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                  background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4,
                  padding: '20px 8px', textDecoration: 'none',
                }}
              >
                <span style={{ fontSize: 24 }}>{icon}</span>
                <span style={{ fontSize: 12, color: '#fff', fontWeight: 600 }}>{label}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* ===== BLOG ===== */}
        <section id="blog" style={{ padding: '48px 24px', background: '#0D0D0D' }}>
          <SectionLabel number="04" text="ACTIVITY" />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: '#fff' }}>活動実績</h2>
            {blogPosts.length > 0 && (
              <Link href={blogHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none' }}>
                一覧を見る →
              </Link>
            )}
          </div>
          {blogPosts.length === 0 ? (
            <p style={{ fontSize: 13, color: TEXT_SUB, lineHeight: 1.8 }}>活動レポートを随時公開予定です。</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {blogPosts.slice(0, 5).map((post) => {
                const postImage = post.coverImageUrl ? imgUrl(post.coverImageUrl, IMAGE_BASE_URL) : null;
                return (
                  <Link
                    key={post.id}
                    href={`/clubs/${canonicalCode}/blog/${post.slug}`}
                    style={{ display: 'flex', gap: 12, background: CARD_BG, border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, padding: '12px 14px', textDecoration: 'none', alignItems: 'center' }}
                  >
                    {postImage ? (
                      <div style={{ position: 'relative', width: 60, height: 48, flexShrink: 0, borderRadius: 3, overflow: 'hidden' }}>
                        <Image src={postImage} alt="" fill style={{ objectFit: 'cover' }} sizes="60px" />
                      </div>
                    ) : (
                      <div style={{ width: 60, height: 48, flexShrink: 0, borderRadius: 3, background: '#1E1E1E' }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 600, color: '#fff', margin: 0, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {post.title}
                      </p>
                      {post.excerpt && <p style={{ fontSize: 11, color: TEXT_SUB, margin: '4px 0 0', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' }}>{post.excerpt}</p>}
                    </div>
                  </Link>
                );
              })}
              {blogPosts.length > 5 && (
                <Link href={blogHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', border: `1px solid ${BORDER_COLOR}`, borderRadius: 4, color: TEXT_SUB, fontSize: 13, textDecoration: 'none' }}>
                  活動実績をすべて見る
                </Link>
              )}
            </div>
          )}
        </section>

        {/* ===== REVIEWS ===== */}
        <section id="reviews" style={{ padding: '48px 24px' }}>
          <SectionLabel number="05" text="VOICE" />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: '#fff' }}>参加者の声</h2>
            {reviews.length > 3 && (
              <Link href={reviewsHref} style={{ fontSize: 11, color: GOLD, textDecoration: 'none' }}>
                一覧を見る →
              </Link>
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

        {/* ===== FOOTER ===== */}
        <footer style={{ borderTop: `1px solid ${BORDER_COLOR}`, padding: '32px 24px', textAlign: 'center' }}>
          <div style={{ marginBottom: 20 }}>
            <p style={{ fontSize: 20, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT, margin: '0 0 4px' }}>
              F &rarr; ONE
            </p>
            <p style={{ fontSize: 11, color: TEXT_SUB, margin: 0, letterSpacing: '0.1em' }}>since 2020</p>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginBottom: 20, flexWrap: 'wrap' }}>
            <Link href={reserveHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>イベント</Link>
            <Link href={blogHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>活動実績</Link>
            <Link href={reviewsHref} style={{ fontSize: 12, color: TEXT_SUB, textDecoration: 'none' }}>参加者の声</Link>
          </div>
          <p style={{ fontSize: 11, color: '#444', margin: 0 }}>
            Powered by{' '}
            <a href="https://comiu.link" target="_blank" rel="noopener noreferrer" style={{ color: '#666', textDecoration: 'none', fontWeight: 700 }}>COMIU</a>
            {' '}·{' '}
            <a href={`/clubs/${canonicalCode}/tokushouhou`} style={{ color: '#555', textDecoration: 'none' }}>特定商取引法に基づく表記</a>
          </p>
        </footer>

      </div>
    </main>
  );
}

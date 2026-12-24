export const revalidate = 60;

import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { ActivityTicker } from '@/components/liff/ActivityTicker';
import {
  type UnifiedScheduleEvent,
} from '@/components/public/UnifiedReservationSchedule';
import { TenantEventsClient } from '@/components/public/TenantEventsClient';
import { SITE_URL, API_URL, IMAGE_BASE_URL } from '@/lib/config';
import { imgUrl } from '@/lib/imgUrl';
import { isFoneTenant, FONE, FONE_CSS } from '@/lib/foneTheme';

type TenantEventsData = {
  id?: string | null;
  code?: string | null;
  name: string;
  description?: string | null;
  eventsSeoTitle?: string | null;
  eventsSeoDescription?: string | null;
  showEventsIntroText?: boolean | null;
  lineDisplayName?: string | null;
  linePictureUrl?: string | null;
  liffId?: string | null;
  liffEventView?: string | null;
  pages?: Array<{ slug: string }>;
  events: UnifiedScheduleEvent[];
  isIndexAllowed?: boolean | null;
  plan?: string | null;
};

// ページ上の表示用：改行はそのまま残し、行内の余分な空白だけ整える。
function shortDescription(description: string | null | undefined): string {
  if (!description) return '';
  return description
    .trim()
    .split('\n')
    .map((line) => line.trim().replace(/[ \t]+/g, ' '))
    .join('\n')
    .slice(0, 300);
}

// meta description用：改行を含め1行に平坦化する。
function flattenForMeta(description: string | null | undefined): string {
  if (!description) return '';
  return description.trim().replace(/\s+/g, ' ').slice(0, 100);
}

// 予約スケジュールページ専用のSEO文言があれば優先し、無ければ団体の紹介文にフォールバックする。
function eventsIntroText(tenant: TenantEventsData): string {
  return shortDescription(tenant.eventsSeoDescription) || shortDescription(tenant.description);
}

function eventsMetaDescriptionSource(tenant: TenantEventsData): string {
  return flattenForMeta(tenant.eventsSeoDescription) || flattenForMeta(tenant.description);
}

type TenantPageStyle = {
  accentColor?: string | null;
  backgroundColor?: string | null;
  backgroundOpacity?: number | null;
  navColor?: string | null;
  navOpacity?: number | null;
  textColor?: string | null;
  footerText?: string | null;
  reserveSettings?: { reserveActionStyle?: string; reserveLineUrl?: string | null } | null;
  designSettings?: Record<string, unknown> | null;
};

function hexToRgba(hex: string, opacityPercent: number) {
  const value = hex.trim().replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return hex;
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return `rgba(${red},${green},${blue},${opacityPercent / 100})`;
}

function parseReservationColors(page: TenantPageStyle | null) {
  let eventCardBg = '#ffffff';
  let reserveButtonColor: string | null = null;
  let reserveActionStyle: string | null = null;
  try {
    const settings: Record<string, unknown> = { ...JSON.parse(page?.footerText ?? '{}'), ...(page?.designSettings ?? {}) };
    if (typeof settings.reserveEventCardBg === 'string' && settings.reserveEventCardBg.trim()) {
      eventCardBg = settings.reserveEventCardBg.trim();
    }
    if (typeof settings.reserveButtonBgColor === 'string' && settings.reserveButtonBgColor.trim()) {
      reserveButtonColor = settings.reserveButtonBgColor.trim();
    }
    // Phase 2-B: 専用カラム reserveSettings を優先
    if (page?.reserveSettings && typeof page.reserveSettings.reserveActionStyle === 'string') {
      reserveActionStyle = page.reserveSettings.reserveActionStyle;
    } else if (typeof settings.reserveActionStyle === 'string') {
      reserveActionStyle = settings.reserveActionStyle;
    }
  } catch {
    // Older pages may contain plain footer text rather than JSON settings.
    if (page?.reserveSettings && typeof page.reserveSettings.reserveActionStyle === 'string') {
      reserveActionStyle = page.reserveSettings.reserveActionStyle;
    }
  }
  return { eventCardBg, reserveButtonColor, reserveActionStyle };
}

async function fetchTenant(tenantCode: string): Promise<TenantEventsData | null> {
  const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}`, {
    next: { revalidate: 60 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Backend error: ${res.status}`);
  return res.json();
}

async function fetchPageStyle(tenantCode: string, slug: string): Promise<TenantPageStyle | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/pages/${slug}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantCode: string }>;
}): Promise<Metadata> {
  const { tenantCode } = await params;
  let tenant: TenantEventsData | null;
  try {
    tenant = await fetchTenant(tenantCode);
  } catch {
    // 一時的なバックエンド障害（502/タイムアウト等）→ robots 指定なし（noindex させない）
    return {};
  }
  if (!tenant) {
    return { title: '団体が見つかりません', robots: { index: false, follow: false } };
  }
  if (tenant.isIndexAllowed === false) {
    return { robots: { index: false, follow: false } };
  }
  const canonicalCode = tenant.code || tenantCode;
  const name = tenant.lineDisplayName || tenant.name;
  const dbSeoTitle = tenant.eventsSeoTitle?.trim();
  const title = dbSeoTitle || `${name}のイベント・予約一覧`;
  const bio = eventsMetaDescriptionSource(tenant);
  const dbSeoDescription = tenant.eventsSeoDescription?.trim();
  const description = dbSeoDescription
    ? dbSeoDescription
    : bio
      ? `${bio}／${name}が開催するイベントの予約スケジュール一覧です。LINEなしでもご覧いただけます。`
      : `${name}が開催するイベントの予約スケジュール一覧です。LINEなしでもご覧いただけます。`;
  const image = imgUrl(tenant.linePictureUrl, IMAGE_BASE_URL) ?? `${SITE_URL}/opengraph-image`;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/e/${canonicalCode}` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/e/${canonicalCode}`,
      locale: 'ja_JP',
      type: 'website',
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

function toJstIso(utcStr: string): string {
  const d = new Date(utcStr);
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().replace('Z', '+09:00');
}

function eventJsonLd(event: UnifiedScheduleEvent, tenantCode: string, tenantName: string, tenantIcon: string | null | undefined, slug?: string | null) {
  const isFull = event.capacity != null && (event.reservedCount ?? 0) >= event.capacity;
  const url = `${SITE_URL}/e/${tenantCode}/${event.id}`;
  const offers =
    event.priceMale != null && event.priceFemale != null
      ? [
          { '@type': 'Offer', name: '男性', price: String(event.priceMale), priceCurrency: 'JPY', availability: isFull ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', url },
          { '@type': 'Offer', name: '女性', price: String(event.priceFemale), priceCurrency: 'JPY', availability: isFull ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', url },
        ]
      : event.price != null
        ? { '@type': 'Offer', price: String(event.price), priceCurrency: 'JPY', availability: isFull ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', url }
        : undefined;
  const image = imgUrl(event.imageUrl, IMAGE_BASE_URL) ?? imgUrl(tenantIcon, IMAGE_BASE_URL) ?? `${SITE_URL}/opengraph-image`;
  const orgId = slug ? `${SITE_URL}/clubs/${tenantCode}/${slug}#organization` : null;

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: toJstIso(event.heldAt),
    ...(event.endAt && { endDate: toJstIso(event.endAt) }),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: {
      '@type': 'Place',
      name: event.locationHint || event.location || tenantName,
    },
    image: [image],
    organizer: orgId
      ? { '@type': 'Organization', '@id': orgId, name: tenantName }
      : { '@type': 'Organization', name: tenantName },
    ...(offers && { offers }),
    url,
  };
}

function breadcrumbJsonLd(tenantCode: string, tenantName: string, slug: string | undefined) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: tenantName, item: slug ? `${SITE_URL}/clubs/${tenantCode}/${slug}` : `${SITE_URL}/e/${tenantCode}` },
      { '@type': 'ListItem', position: 3, name: '予約スケジュール', item: `${SITE_URL}/e/${tenantCode}` },
    ],
  };
}

export default async function TenantEventsPage({
  params,
}: {
  params: Promise<{ tenantCode: string }>;
}) {
  const { tenantCode } = await params;
  const tenant = await fetchTenant(tenantCode);
  if (!tenant) notFound();

  const canonicalCode = tenant.code || tenantCode;
  if (canonicalCode !== tenantCode) permanentRedirect(`/e/${canonicalCode}`);

  const isBell = canonicalCode === '11221185';
  const isFone = isFoneTenant(canonicalCode);
  const slug = tenant.pages?.[0]?.slug;
  const page = slug && !isFone ? await fetchPageStyle(tenantCode, slug) : null;

  const reservationColors = parseReservationColors(isFone ? null : page);
  const accentColor = isFone ? FONE.gold : (reservationColors.reserveButtonColor || page?.accentColor || '#06C755');
  const backgroundBase = isFone ? FONE.bg : (page?.backgroundColor || '#F7F8FA');
  const backgroundColor = isFone ? FONE.bg : hexToRgba(backgroundBase, page?.backgroundOpacity ?? 100);
  const navBase = isFone ? FONE.navBg : (page?.navColor || '#ffffff');
  const navBg = isFone ? FONE.navBg : hexToRgba(navBase, page?.navOpacity ?? 100);
  const textColor = isFone ? FONE.text : (page?.textColor || '#111827');
  const name = tenant.lineDisplayName || tenant.name;
  const icon = tenant.linePictureUrl;
  const events = tenant.events ?? [];
  const eventsJsonLd = events.map((event) => eventJsonLd(event, canonicalCode, name, icon, slug));
  const orgId = slug ? `${SITE_URL}/clubs/${canonicalCode}/${slug}#organization` : null;
  const collectionTitle = tenant.eventsSeoTitle?.trim() || `イベント予約・開催スケジュール｜${name}`;
  const collectionDesc = tenant.eventsSeoDescription?.trim() || tenant.description?.trim() || undefined;
  const collectionPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${SITE_URL}/e/${canonicalCode}`,
    url: `${SITE_URL}/e/${canonicalCode}`,
    name: collectionTitle,
    ...(collectionDesc && { description: collectionDesc }),
    ...(orgId && { about: { '@id': orgId } }),
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: events.slice(0, 20).map((event, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_URL}/e/${canonicalCode}/${event.id}`,
        name: event.title,
      })),
    },
  };
  const tenantFaq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: `${name}のイベントに一人で参加できますか？`,
        acceptedAnswer: { '@type': 'Answer', text: `はい、${name}のイベントは一人参加歓迎です。初めての方も安心してご参加いただけます。` },
      },
      {
        '@type': 'Question',
        name: `${name}の予約方法を教えてください。`,
        acceptedAnswer: { '@type': 'Answer', text: `このページから参加したいイベントを選び、LINEまたはCOMIUアカウントで予約できます。当日参加も受け付けている場合があります。` },
      },
      {
        '@type': 'Question',
        name: `${name}の参加費はいくらですか？`,
        acceptedAnswer: { '@type': 'Answer', text: `イベントごとに参加費が異なります。各イベントの詳細ページでご確認ください。` },
      },
    ],
  };
  const isFreeplan = tenant.plan === 'free';
  const jsonLd = isFreeplan
    ? [breadcrumbJsonLd(canonicalCode, name, slug)]
    : [breadcrumbJsonLd(canonicalCode, name, slug), collectionPageJsonLd, tenantFaq, ...eventsJsonLd];

  return (
    <div className={`min-h-screen w-full min-w-0 max-w-[100vw] overflow-x-hidden sm:bg-gray-200${isFone ? ' fone-theme' : ''}`} style={{ backgroundColor }}>
      {isFone && <style dangerouslySetInnerHTML={{ __html: FONE_CSS }} />}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <div
        className="mx-auto min-h-[100dvh] w-full min-w-0 max-w-[min(480px,100vw)] sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:shadow-2xl"
        style={{ backgroundColor }}
      >
        <header className="sticky top-0 z-10 border-b border-gray-100" style={{ backgroundColor: navBg }}>
          <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-12 sm:pt-4">
            <Link href={slug ? `/clubs/${tenantCode}/${slug}` : '/'} className="-m-2 flex min-w-0 items-center gap-2.5 rounded-xl p-2 active:bg-black/5">
              {icon ? (
                <Image
                  src={imgUrl(icon, API_URL)!}
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-full object-cover"
                  alt=""
                  unoptimized
                />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base" style={{ backgroundColor: `${accentColor}30` }} aria-hidden="true">🎉</span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-[18px] font-bold leading-tight tracking-tight" style={{ color: textColor }}>{name}</span>
                <span className="block text-[10px] leading-tight" style={{ color: textColor }}>{isBell ? 'インカレサークルBELL公式サイト' : '団体説明'}</span>
              </span>
            </Link>
            {reservationColors.reserveActionStyle !== 'line' && (
              <Link
                href={`/liff/${tenantCode}/profile`}
                className="-m-2 flex shrink-0 items-center gap-1.5 rounded-xl p-2 active:bg-black/5"
                aria-label="マイページ"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                </span>
                <span className="text-right" style={{ color: textColor }}>
                  <span className="block text-[15px] font-bold leading-tight">マイページ</span>
                  <span className="block text-[10px] leading-tight">ログインする</span>
                </span>
              </Link>
            )}
          </div>
        </header>

        <div>
          <ActivityTicker tenantId={tenantCode} accentColor={accentColor} />
        </div>

        <h1 className="sr-only">{name}の予約スケジュール</h1>
        {eventsIntroText(tenant) && (
          isBell ? (
            <p className="mx-4 mb-2 mt-3 text-xs leading-relaxed text-gray-500">{eventsIntroText(tenant)}</p>
          ) : (
            <p className="sr-only">{eventsIntroText(tenant)}</p>
          )
        )}

        {events.length > 0 && (
          <ul className="sr-only">
            {events.map((event) => (
              <li key={event.id}>
                <a href={`/e/${tenantCode}/${event.id}`}>
                  {event.title}
                  {event.heldAt && `　${new Date(event.heldAt).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })}`}
                  {(event.locationHint || event.location) && `　${event.locationHint || event.location}`}
                  {event.category && `　${event.category}`}
                  {event.price != null && (event.priceMale == null || event.priceFemale == null) && `　参加費${event.price}円`}
                  {event.priceMale != null && event.priceFemale != null && `　男性${event.priceMale}円・女性${event.priceFemale}円`}
                </a>
              </li>
            ))}
          </ul>
        )}

        <div className="p-2">
          <TenantEventsClient
            accentColor={accentColor}
            cardBg={isFone ? FONE.card : reservationColors.eventCardBg}
            viewStyle={tenant.liffEventView}
            events={events}
            tenantCode={tenantCode}
            liffId={tenant.liffId}
          />
        </div>

      </div>

      <footer className="mt-8 border-t border-gray-100 px-4 py-6 text-center text-xs text-gray-400 space-y-2">
        <p>
          <a href={`/clubs/${tenantCode}/reviews`} className="inline-flex items-center gap-1 font-medium text-gray-500 underline hover:text-gray-700 transition-colors">
            口コミを見る・書く
          </a>
        </p>
        <p>
          <a href={`/clubs/${tenantCode}/tokushouhou`} className="underline hover:text-gray-600 transition-colors">
            特定商取引法に基づく表示
          </a>
        </p>
        <p className="text-[10px]">Powered by COMIU</p>
      </footer>

    </div>
  );
}

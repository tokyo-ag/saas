export const revalidate = 60;

import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import PublicFooter from '@/components/public/PublicFooter';
import { SmartLiffButton } from '@/components/public/SmartLiffButton';
import { SITE_URL, API_URL, IMAGE_BASE_URL, buildLiffUrl } from '@/lib/config';
import { isLightHexColor, readableTextColor } from '@/lib/color';
import { isFoneTenant, FONE, FONE_CSS } from '@/lib/foneTheme';
import { genderCapacityStatus, EventSocialProof } from '@/lib/api';

type EventDetail = {
  id: string;
  title: string;
  description?: string;
  descriptionMale?: string | null;
  descriptionFemale?: string | null;
  heldAt: string;
  endAt?: string | null;
  location: string;
  locationUrl?: string | null;
  locationHint?: string | null;
  price: number;
  priceMale?: number | null;
  priceFemale?: number | null;
  capacity?: number | null;
  capacityMale?: number | null;
  capacityFemale?: number | null;
  reservedCount: number;
  reservedCountMale?: number;
  reservedCountFemale?: number;
  socialProof?: EventSocialProof | null;
  genderCapacityRevealThreshold?: number;
  imageUrl?: string;
  iconUrl?: string;
  category?: string | null;
  tags?: string[];
  tenantCode?: string | null;
  liffId?: string | null;
  tenantName: string;
  tenantIconUrl?: string | null;
  isEnded?: boolean;
  footerText?: string | null;
  reserveSettings?: { reserveActionStyle?: string; reserveLineUrl?: string | null } | null;
  navigationSettings?: Record<string, unknown> | null;
  designSettings?: Record<string, unknown> | null;
  sectionSettings?: Record<string, unknown> | null;
  socialSettings?: Record<string, unknown> | null;
  reserveActionStyle?: string | null;
  collabReadOnly?: boolean | null;
  collabCanonicalEventId?: string | null;
  collabCanonicalTenantCode?: string | null;
  isIndexAllowed?: boolean | null;
};

async function fetchEvent(eventId: string): Promise<EventDetail | null> {
  const res = await fetch(`${API_URL}/api/public/events/${eventId}`, {
    next: { revalidate: 60 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Backend error: ${res.status}`);
  return res.json();
}

const FONT_FAMILIES: Record<string, string> = {
  mincho: '"Yu Mincho", "Hiragino Mincho ProN", serif',
  handwriting: '"Hachi Maru Pop", "Comic Sans MS", "Yu Gothic", cursive',
  marker: '"Arial Rounded MT Bold", "Arial Black", "Yu Gothic", sans-serif',
};

type TenantStyling = {
  backgroundColor: string | null;
  accentColor: string | null;
  fontFamily: string | null;
  buttonRadius: number | null;
  buttonStyle: string | null;
  slug: string | undefined;
};

async function fetchTenantStyling(tenantCode: string): Promise<TenantStyling> {
  const fallback: TenantStyling = { backgroundColor: null, accentColor: null, fontFamily: null, buttonRadius: null, buttonStyle: null, slug: undefined };
  try {
    const tenantRes = await fetch(`${API_URL}/api/public/tenants/${tenantCode}`, { next: { revalidate: 60 } });
    if (!tenantRes.ok) return fallback;
    const tenant = (await tenantRes.json()) as { pages?: Array<{ slug: string }> };
    const slug = tenant.pages?.[0]?.slug;
    if (!slug) return { ...fallback, slug: undefined };
    const pageRes = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/pages/${slug}`, { next: { revalidate: 60 } });
    if (!pageRes.ok) return { ...fallback, slug };
    const page = (await pageRes.json()) as { backgroundColor?: string | null; accentColor?: string | null; fontFamily?: string | null; buttonRadius?: number | null; buttonStyle?: string | null };
    return {
      backgroundColor: page.backgroundColor ?? null,
      accentColor: page.accentColor ?? null,
      fontFamily: page.fontFamily ? (FONT_FAMILIES[page.fontFamily] ?? null) : null,
      buttonRadius: page.buttonRadius ?? null,
      buttonStyle: page.buttonStyle ?? null,
      slug,
    };
  } catch {
    return fallback;
  }
}

function formatEventScheduleParts(heldAt: string, endAt?: string | null) {
  const dateFormatter = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
  const timeFormatter = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const start = new Date(heldAt);
  const end = endAt ? new Date(endAt) : null;
  const startDate = dateFormatter.format(start).replace(/\(([^)]+)\)/, '（$1）');
  const startTime = timeFormatter.format(start);

  if (!end) return { date: startDate, time: startTime, endDate: null };

  const endDate = dateFormatter.format(end).replace(/\(([^)]+)\)/, '（$1）');
  const endTime = timeFormatter.format(end);
  if (startDate === endDate) {
    return { date: startDate, time: `${startTime}〜${endTime}`, endDate: null };
  }

  return { date: startDate, time: `${startTime}〜`, endDate: `${endDate} ${endTime}` };
}

function imgSrc(url?: string | null) {
  if (!url) return null;
  return url.startsWith('/') ? `${IMAGE_BASE_URL}${url}` : url;
}

function priceText(event: EventDetail) {
  if (event.priceMale != null && event.priceFemale != null) {
    return `男性 ¥${event.priceMale.toLocaleString()} / 女性 ¥${event.priceFemale.toLocaleString()}`;
  }
  return event.price === 0 ? '無料' : `¥${event.price.toLocaleString()}`;
}

function offerPrice(event: EventDetail) {
  if (event.priceMale != null && event.priceFemale != null) {
    return Math.min(event.priceMale, event.priceFemale);
  }
  return event.price;
}

function validEndAt(event: EventDetail) {
  if (!event.endAt) return null;
  const heldAtMs = new Date(event.heldAt).getTime();
  const endAtMs = new Date(event.endAt).getTime();
  if (Number.isNaN(heldAtMs) || Number.isNaN(endAtMs) || endAtMs <= heldAtMs) {
    return null;
  }
  return event.endAt;
}

function tagHref(tag: string) {
  const links: Record<string, string> = {
    交流会: '/events/meetup',
    バドミントン: '/sports/badminton',
    バスケ: '/sports/basketball',
    フットサル: '/sports/futsal',
    バレー: '/sports/volleyball',
    卓球: '/sports/tabletennis',
  };
  return links[tag] ?? null;
}

// タイトルタグ用に「9/28開催・池袋」のような短い日付＋エリアの補足を作る。
// イベント名自体（絵文字混じりのSNS向け文言）は変えず、検索向けの文脈だけ足す。
function titleContext(event: EventDetail): string {
  const date = new Date(event.heldAt).toLocaleDateString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Tokyo',
  });
  const area = event.tags && event.tags.length > 0 ? event.tags.slice(0, 2).join('・') : (event.locationHint || event.location || null);
  return area ? `${date}開催・${area}` : `${date}開催`;
}

function toJstIso(utcStr: string): string {
  const d = new Date(utcStr);
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().replace('Z', '+09:00');
}

function buildDescription(event: EventDetail) {
  const base = event.description?.trim() || event.descriptionMale?.trim() || event.descriptionFemale?.trim();
  if (base) {
    return base.slice(0, 150).replace(/\n/g, ' ');
  }
  return `${event.locationHint || event.location}で開催。参加費は${priceText(event)}。COMIUでイベント詳細を確認できます。`;
}

function buildJsonLd(event: EventDetail, tenantSlug: string | undefined) {
  const priceSpec =
    event.priceMale != null && event.priceFemale != null
      ? [
          {
            '@type': 'UnitPriceSpecification',
            price: event.priceMale,
            priceCurrency: 'JPY',
            name: '男性',
          },
          {
            '@type': 'UnitPriceSpecification',
            price: event.priceFemale,
            priceCurrency: 'JPY',
            name: '女性',
          },
        ]
      : {
          '@type': 'UnitPriceSpecification',
          price: event.price,
          priceCurrency: 'JPY',
        };

  const eventUrl = `${SITE_URL}/e/${event.tenantCode}/${event.id}`;
  const image =
    imgSrc(event.imageUrl) ??
    imgSrc(event.iconUrl) ??
    imgSrc(event.tenantIconUrl) ??
    `${SITE_URL}/opengraph-image`;
  const endAt = validEndAt(event);
  const hasGenderCapacity =
    event.capacityMale != null || event.capacityFemale != null;
  const isMaleFull =
    event.capacityMale != null &&
    (event.reservedCountMale ?? 0) >= event.capacityMale;
  const isFemaleFull =
    event.capacityFemale != null &&
    (event.reservedCountFemale ?? 0) >= event.capacityFemale;
  const isSoldOut = hasGenderCapacity
    ? (event.capacityMale == null || isMaleFull) &&
      (event.capacityFemale == null || isFemaleFull)
    : event.capacity != null && event.reservedCount >= event.capacity;
  const inventoryLevel = hasGenderCapacity
    ? Math.max(
        (event.capacityMale != null
          ? event.capacityMale - (event.reservedCountMale ?? 0)
          : 0) +
          (event.capacityFemale != null
            ? event.capacityFemale - (event.reservedCountFemale ?? 0)
            : 0),
        0,
      )
    : event.capacity != null
      ? Math.max(event.capacity - event.reservedCount, 0)
      : undefined;
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Event',
        name: event.title,
        description: buildDescription(event),
        startDate: toJstIso(event.heldAt),
        ...(endAt ? { endDate: toJstIso(endAt) } : {}),
        image: [image],
        location: {
          '@type': 'Place',
          name: event.locationHint || event.location,
          ...(!event.locationHint && event.locationUrl ? { url: event.locationUrl } : {}),
        },
        organizer: tenantSlug
          ? {
              '@type': 'Organization',
              '@id': `${SITE_URL}/clubs/${event.tenantCode}/${tenantSlug}#organization`,
              name: event.tenantName,
              url: `${SITE_URL}/clubs/${event.tenantCode}/${tenantSlug}`,
            }
          : {
              '@type': 'Organization',
              name: event.tenantName,
              ...(event.tenantCode ? { url: `${SITE_URL}/e/${event.tenantCode}` } : {}),
            },
        url: eventUrl,
        eventStatus: event.isEnded
          ? 'https://schema.org/EventCompleted'
          : 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        offers: {
          '@type': 'Offer',
          price: offerPrice(event),
          priceCurrency: 'JPY',
          priceSpecification: priceSpec,
          availability: event.isEnded
            ? 'https://schema.org/SoldOut'
            : isSoldOut
              ? 'https://schema.org/SoldOut'
              : 'https://schema.org/InStock',
          ...(inventoryLevel !== undefined
            ? {
                inventoryLevel: {
                  '@type': 'QuantitativeValue',
                  value: inventoryLevel,
                },
              }
            : {}),
          url: eventUrl,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          ...(event.tenantCode
            ? [
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: event.tenantName,
                  item: tenantSlug ? `${SITE_URL}/clubs/${event.tenantCode}/${tenantSlug}` : `${SITE_URL}/e/${event.tenantCode}`,
                },
              ]
            : []),
          {
            '@type': 'ListItem',
            position: event.tenantCode ? 3 : 2,
            name: event.title,
            item: eventUrl,
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          { '@type': 'Question', name: `このイベントはどこで開催されますか？`, acceptedAnswer: { '@type': 'Answer', text: `で開催されます。` } },
          { '@type': 'Question', name: `参加費はいくらですか？`, acceptedAnswer: { '@type': 'Answer', text: event.priceMale != null && event.priceFemale != null ? `男性円・女性円です。` : `参加費は円です。` } },
          { '@type': 'Question', name: `予約方法を教えてください`, acceptedAnswer: { '@type': 'Answer', text: `このページの予約ボタンからLINEを通じて簡単に予約できます。LINEアカウントがあればすぐに申し込めます。` } },
        ],
      },
    ],
  };

  return ld;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantCode: string; eventId: string }>;
}): Promise<Metadata> {
  const { tenantCode, eventId } = await params;
  let event: EventDetail | null;
  try {
    event = await fetchEvent(eventId);
  } catch {
    // 一時的なバックエンド障害（502/タイムアウト等）→ robots 指定なし（noindex させない）
    return {};
  }
  if (!event || !event.tenantCode || event.tenantCode !== tenantCode) {
    return {
      title: 'イベントが見つかりません',
      robots: { index: false, follow: false },
    };
  }
  if (event.isIndexAllowed === false) {
    return { robots: { index: false, follow: false } };
  }

  const description = buildDescription(event);
  const ogImage = imgSrc(event.imageUrl) ?? imgSrc(event.iconUrl) ?? imgSrc(event.tenantIconUrl) ?? `${SITE_URL}/opengraph-image`;
  const hasPastSearchValue = Boolean(
    event.imageUrl ||
      (event.description && event.description.trim().length >= 80) ||
      ((event.descriptionMale?.trim().length ?? 0) + (event.descriptionFemale?.trim().length ?? 0) >= 80),
  );

  const collabCanonical = event.collabReadOnly && event.collabCanonicalTenantCode && event.collabCanonicalEventId
    ? `${SITE_URL}/e/${event.collabCanonicalTenantCode}/${event.collabCanonicalEventId}`
    : null;

  return {
    title: `${event.title}｜${titleContext(event)}｜${event.tenantName}`,
    description,
    ...(event.collabReadOnly
      ? { robots: { index: false, follow: true } }
      : event.isEnded && !hasPastSearchValue
        ? { robots: { index: false, follow: true } }
        : {}),
    alternates: {
      canonical: collabCanonical ?? `${SITE_URL}/e/${event.tenantCode}/${event.id}`,
    },
    openGraph: {
      title: event.title,
      description,
      url: `${SITE_URL}/e/${event.tenantCode}/${event.id}`,
      locale: 'ja_JP',
      type: 'website',
      images: [{ url: ogImage, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: event.title,
      description,
      images: [ogImage],
    },
  };
}

export default async function PublicEventPage({
  params,
}: {
  params: Promise<{ tenantCode: string; eventId: string }>;
}) {
  const { tenantCode, eventId } = await params;
  let event: EventDetail | null;
  try {
    event = await fetchEvent(eventId);
  } catch {
    throw new Error('Backend temporarily unavailable');
  }

  if (!event || !event.tenantCode || event.tenantCode !== tenantCode) notFound();

  const isFone = isFoneTenant(tenantCode);
  const { backgroundColor: cmsBg, accentColor: tenantAccentColor, fontFamily, buttonRadius, buttonStyle, slug: tenantSlug } = isFone
    ? { backgroundColor: null, accentColor: null, fontFamily: null, buttonRadius: null, buttonStyle: null, slug: undefined }
    : await fetchTenantStyling(tenantCode);
  const backgroundColor = isFone ? FONE.bg : (cmsBg || '#F9FAFB');
  const rawAccentColor = isFone ? FONE.gold : (tenantAccentColor || '#06C755');
  // アクセントカラーが白系だと、カード上のバッジやボタンの塗りに使うと文字ごと
  // 見えなくなるため、その場合は濃色にフォールバックする。
  const accentColor = isLightHexColor(rawAccentColor) ? '#111827' : rawAccentColor;
  const btnBorderRadius = buttonStyle === 'circle' ? 9999 : (buttonRadius ?? 12);
  const btnStyle = buttonStyle === 'double'
    ? { border: `2px solid ${accentColor}`, backgroundColor: 'transparent', color: accentColor }
    : { backgroundColor: accentColor, color: readableTextColor(accentColor) };

  const footerSettings = (() => {
    try {
      const ft = JSON.parse(event.footerText ?? '{}') as {
        reserveActionStyle?: string;
        reserveLineUrl?: string;
        line?: string;
        contact?: string;
      };
      return { ...ft, ...(event.navigationSettings ?? {}), ...(event.designSettings ?? {}), ...(event.sectionSettings ?? {}), ...(event.socialSettings ?? {}) } as typeof ft;
    } catch {
      return {};
    }
  })();
  // Phase 2-B: 専用カラム reserveSettings を優先し、footerText をフォールバックとする
  const resolvedReserveActionStyle = (() => {
    const rs = (event as any).reserveSettings;
    if (rs && typeof rs.reserveActionStyle === 'string') return rs.reserveActionStyle;
    return footerSettings.reserveActionStyle;
  })();
  const resolvedReserveLineUrl = (() => {
    const rs = (event as any).reserveSettings;
    if (rs && typeof rs.reserveLineUrl === 'string' && rs.reserveLineUrl.trim()) return rs.reserveLineUrl.trim();
    return footerSettings.reserveLineUrl?.trim() || footerSettings.line?.trim();
  })();
  const configuredLineUrl = resolvedReserveLineUrl || footerSettings.reserveLineUrl?.trim() || footerSettings.line?.trim();
  // このページはSEO向けの詳細ページ。ボタンからはLINEログインを経由しつつ、
  // ログイン後はこのイベントの予約ページへ直接着地させる。auto=1は
  // 「予約する」のクリックで既に意思表示済みという合図で、遷移先の
  // 予約ページで再度ボタンを押させず自動で予約を確定させる。
  const loginPath = `/liff/${event.tenantCode}/events/${event.id}/reserve?auto=1`;
  const effectiveActionStyle = event.reserveActionStyle || resolvedReserveActionStyle;
  const isExternalLineUrl = effectiveActionStyle === 'line' && !!configuredLineUrl;
  const reserveUrl = isExternalLineUrl
    ? configuredLineUrl!
    : buildLiffUrl(loginPath, {
        liffId: event.liffId,
        endpointPath: '/',
      }) ?? loginPath;
  const hasGenderCapacity =
    event.capacityMale != null || event.capacityFemale != null;
  const isMaleFull =
    event.capacityMale != null &&
    (event.reservedCountMale ?? 0) >= event.capacityMale;
  const isFemaleFull =
    event.capacityFemale != null &&
    (event.reservedCountFemale ?? 0) >= event.capacityFemale;
  const isFull = hasGenderCapacity
    ? (event.capacityMale == null || isMaleFull) &&
      (event.capacityFemale == null || isFemaleFull)
    : event.capacity != null && event.reservedCount >= event.capacity;
  const spotsLeft =
    !hasGenderCapacity && event.capacity != null
      ? event.capacity - event.reservedCount
      : null;
  const isEnded = event.isEnded ?? false;
  const endAt = validEndAt(event);
  const schedule = formatEventScheduleParts(event.heldAt, endAt);

  return (
    <main className={`min-h-screen sm:bg-gray-200${isFone ? ' fone-theme' : ''}`} style={{ backgroundColor, ...(fontFamily ? { fontFamily } : {}) }}>
    {isFone && <style dangerouslySetInnerHTML={{ __html: FONE_CSS }} />}
    <div className="mx-auto w-full max-w-[480px] sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:shadow-2xl" style={{ backgroundColor, minHeight: '100dvh' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildJsonLd(event, tenantSlug)).replace(/</g, '\\u003c'),
        }}
      />

      <header className="sticky top-0 z-10 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between" style={isFone ? { backgroundColor: FONE.navBg, borderColor: FONE.border } : {}}>
        <Link href="/" className="text-[#06C755] font-bold text-lg tracking-tight">
          COMIU
        </Link>
        {!isEnded && (
          <SmartLiffButton
            href={reserveUrl}
            directHref={`${SITE_URL}${loginPath}`}
            className="px-4 py-1.5 text-sm font-semibold hover:opacity-90"
            style={{ ...btnStyle, borderRadius: btnBorderRadius }}
          >
            予約する
          </SmartLiffButton>
        )}
      </header>

      <div className="px-4 py-5 space-y-4">
        {isEnded && (
          <div className="rounded-2xl bg-gray-100 border border-gray-200 px-4 py-3 text-center text-sm text-gray-500">
            このイベントは終了しました
          </div>
        )}

        <section className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
          {event.imageUrl && (
            <div className="relative mb-4 aspect-[4/5] w-full overflow-hidden rounded-2xl bg-gray-100">
              <Image
                src={imgSrc(event.imageUrl)!}
                alt={event.title}
                fill
                sizes="calc(100vw - 48px)"
                className="object-cover"
                priority
              />
            </div>
          )}

          <div className="min-w-0">
            <div>
              {event.category && (
                <span
                  className="inline-block mb-2 rounded-full px-2.5 py-0.5 text-xs font-medium"
                  style={{ backgroundColor: `${accentColor}1a`, color: accentColor }}
                >
                  {event.category}
                </span>
              )}
              <h1 className="text-xl font-bold text-gray-900 leading-snug">
                {event.title}
              </h1>
              <div className="mt-2 flex items-center gap-2">
                {imgSrc(event.tenantIconUrl) && (
                  <Link href={`/clubs/${event.tenantCode}`}>
                    <Image
                      src={imgSrc(event.tenantIconUrl)!}
                      alt={event.tenantName}
                      width={24}
                      height={24}
                      className="w-6 h-6 rounded-full object-cover"
                    />
                  </Link>
                )}
                <Link
                  href={`/clubs/${event.tenantCode}`}
                  className="text-sm text-gray-500 hover:text-[#06C755]"
                >
                  {event.tenantName}
                </Link>
              </div>
              {event.tags && event.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {event.tags.map((tag) => {
                    const href = tagHref(tag);
                    const className =
                      'rounded-full border border-gray-200 bg-white px-2.5 py-0.5 text-xs text-gray-600 hover:border-[#06C755] hover:text-[#06C755]';
                    return href ? (
                      <Link key={tag} href={href} className={className}>
                        {tag}
                      </Link>
                    ) : (
                      <span key={tag} className={className}>
                        {tag}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <h2 className="sr-only">開催情報</h2>
            <div className="mt-4 grid gap-2 rounded-2xl bg-gray-50 p-3 text-sm">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-gray-400">日</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-gray-400">日時</p>
                  <p className="mt-1 font-semibold text-gray-900">{schedule.date}</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums" style={{ color: accentColor }}>
                    {schedule.time}
                  </p>
                  {schedule.endDate && (
                    <p className="mt-0.5 text-sm text-gray-500">終了 {schedule.endDate}</p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-gray-400">場</span>
                <div>
                  <p className="text-xs font-semibold text-gray-400">場所</p>
                  <div className="text-gray-800">
                    {event.locationHint ? (
                      <span>{event.locationHint}</span>
                    ) : event.locationUrl ? (
                      <a
                        href={event.locationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                        style={{ color: accentColor }}
                      >
                        {event.location}
                      </a>
                    ) : (
                      <span>{event.location}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-gray-400">円</span>
                <div>
                  <p className="text-xs font-semibold text-gray-400">参加費</p>
                  <p className="font-semibold text-gray-900">{priceText(event)}</p>
                </div>
              </div>

              {(event.price > 0 || (event.priceMale != null && event.priceMale > 0) || (event.priceFemale != null && event.priceFemale > 0)) && (
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 text-gray-400">💳</span>
                  <div>
                    <p className="text-xs font-semibold text-gray-400">支払方法</p>
                    <p className="text-gray-800 text-sm">クレジットカード（Visa・Mastercard・JCB・American Express）、PayPay</p>
                    <p className="text-xs text-gray-500 mt-0.5">※ 決済は予約確定時に処理されます</p>
                  </div>
                </div>
              )}

              {event.capacity != null && event.capacityMale == null && event.capacityFemale == null && (
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 text-gray-400">人</span>
                  <div>
                    <p className="text-xs font-semibold text-gray-400">定員</p>
                    <p className="text-gray-800">
                      {isEnded ? (
                        <span className="text-gray-500">
                          {event.reservedCount}人が参加しました
                        </span>
                      ) : isFull ? (
                        <span className="font-medium text-red-500">満席</span>
                      ) : (
                        <span>
                          {event.reservedCount} / {event.capacity}人
                          {spotsLeft != null && spotsLeft <= 5 && (
                            <span className="ml-2 font-medium text-amber-500">
                              残り{spotsLeft}名
                            </span>
                          )}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              )}

              {!isEnded && (event.capacityMale != null || event.capacityFemale != null) && (
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 text-gray-400">人</span>
                  <div className="space-y-0.5">
                    {([
                      ['男性', event.capacityMale, event.reservedCountMale],
                      ['女性', event.capacityFemale, event.reservedCountFemale],
                    ] as const).map(([label, capacity, reservedCountForGender]) => {
                      const status = genderCapacityStatus(label, capacity, reservedCountForGender, event.genderCapacityRevealThreshold);
                      if (!status) return null;
                      return (
                        <p
                          key={label}
                          className={`text-sm font-medium ${
                            status.state === 'full'
                              ? 'text-red-500'
                              : status.state === 'low'
                                ? 'text-amber-500'
                                : 'text-gray-500'
                          }`}
                        >
                          {status.label}
                        </p>
                      );
                    })}
                  </div>
                </div>
              )}

              {!isEnded &&
                event.capacity == null &&
                event.capacityMale == null &&
                event.capacityFemale == null &&
                event.socialProof?.text && (
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 text-gray-400">人</span>
                    <div className="space-y-0.5">
                      {event.socialProof.text.split('\n').map((line) => (
                        <p key={line} className="text-sm font-medium text-amber-500">
                          {line}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {(event.description || event.descriptionMale || event.descriptionFemale) && (
              <div className="mt-4 border-t border-gray-100 pt-4">
                <h2 className="mb-2 text-sm font-semibold text-gray-800">
                  イベント詳細
                </h2>
                {event.descriptionMale || event.descriptionFemale ? (
                  <div className="space-y-3">
                    {event.descriptionMale && (
                      <div>
                        <p className="mb-1 text-xs font-semibold text-gray-400">男性の方へ</p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{event.descriptionMale}</p>
                      </div>
                    )}
                    {event.descriptionFemale && (
                      <div>
                        <p className="mb-1 text-xs font-semibold text-gray-400">女性の方へ</p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{event.descriptionFemale}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                    {event.description}
                  </p>
                )}
              </div>
            )}

            {!isEnded && (
              isExternalLineUrl ? (
                <Link
                  href={reserveUrl}
                  className={`mt-5 block w-full py-3.5 text-center text-sm font-bold transition-colors ${
                    isFull ? 'bg-gray-400 text-white pointer-events-none' : 'hover:opacity-90'
                  }`}
                  style={isFull ? { borderRadius: btnBorderRadius } : { ...btnStyle, borderRadius: btnBorderRadius }}
                >
                  {isFull ? '満席のため受付終了' : 'LINEで予約する'}
                </Link>
              ) : (
                <SmartLiffButton
                  href={reserveUrl}
                  directHref={`${SITE_URL}${loginPath}`}
                  className={`mt-5 block w-full py-3.5 text-center text-sm font-bold transition-colors ${
                    isFull ? 'bg-gray-400 text-white pointer-events-none' : 'hover:opacity-90'
                  }`}
                  style={isFull ? { borderRadius: btnBorderRadius } : { ...btnStyle, borderRadius: btnBorderRadius }}
                >
                  {isFull ? '満席のため受付終了' : '予約する'}
                </SmartLiffButton>
              )
            )}

            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 justify-center">
              <Link href={`/clubs/${event.tenantCode}/tokushouhou`} className="text-xs text-gray-400 hover:text-gray-600 hover:underline">
                特定商取引法に基づく表記
              </Link>
              <Link href="/terms" className="text-xs text-gray-400 hover:text-gray-600 hover:underline">
                利用規約
              </Link>
              <Link href="/privacy" className="text-xs text-gray-400 hover:text-gray-600 hover:underline">
                プライバシーポリシー
              </Link>
            </div>
          </div>
        </section>

      </div>
      <PublicFooter />
    </div>
    </main>
  );
}

'use client';

import Link from 'next/link';
import { API_URL, formatEventSchedule, EventSocialProof } from '@/lib/api';
import { isInLineInAppBrowser, buildLiffUrl, SITE_URL } from '@/lib/config';
import { imgUrl } from '@/lib/imgUrl';
import { getDefaultEventImage } from '@/lib/defaultImages';
import { useCalendarMonth } from '@/lib/useCalendarMonth';

export type ReservationShowcaseEvent = {
  id: string;
  title: string;
  heldAt: string;
  endAt?: string | null;
  location?: string | null;
  locationHint?: string | null;
  capacity?: number | null;
  reservedCount?: number | null;
  price?: number | null;
  priceMale?: number | null;
  priceFemale?: number | null;
  imageUrl?: string | null;
  category?: string | null;
  socialProof?: EventSocialProof | null;
};

type ReservationViewShowcaseProps = {
  accentColor: string;
  buttonLabel: string;
  href?: string;
  tenantCode?: string;
  className?: string;
  viewStyle?: string | null;
  events?: ReservationShowcaseEvent[];
  lineMode?: boolean;
  showLocation?: boolean;
  showPrice?: boolean;
  showCapacity?: boolean;
  showDescription?: boolean;
  eventTitleColor?: string;
  eventDateColor?: string;
  eventMetaColor?: string;
  eventCardBg?: string;
  buttonBgColor?: string;
  buttonTextColor?: string;
  buttonBorderColor?: string;
  showButton?: boolean;
  // trueの場合、各イベントカードは公開イベント詳細ページを経由せず、
  // LIFFの予約フローへ直接遷移する（SEO用の予約スケジュール一覧ページなど向け）。
  linkToLiff?: boolean;
  liffId?: string | null;
  // trueの場合、各イベントカードはイベント個別ページではなく、
  // SEO予約一覧ページ（/e/:tenantCode）へ遷移する（団体公開サイトの埋め込み向け）。
  linkToEventList?: boolean;
};

export function ReservationButton({
  buttonLabel,
  href,
  directHref,
  buttonBgColor,
  buttonTextColor,
  buttonBorderColor,
  className = '',
}: {
  buttonLabel: string;
  href?: string;
  directHref?: string;
  buttonBgColor?: string;
  buttonTextColor?: string;
  buttonBorderColor?: string;
  className?: string;
}) {
  const buttonClassName =
    'inline-flex w-full items-center justify-center rounded-xl border px-4 py-4 text-base font-bold shadow-sm transition hover:opacity-90';
  const resolvedButtonBg = buttonBgColor || DEFAULT_ACCENT;
  const buttonStyle = { backgroundColor: resolvedButtonBg, borderColor: buttonBorderColor || resolvedButtonBg, color: buttonTextColor || '#111827' };
  function handleClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (directHref && isInLineInAppBrowser()) {
      e.preventDefault();
      window.location.href = directHref;
    }
  }
  return href ? (
    <Link href={href} onClick={handleClick} className={`${buttonClassName} ${className}`} style={buttonStyle}>
      {buttonLabel}
    </Link>
  ) : (
    <button type="button" className={`${buttonClassName} ${className}`} style={buttonStyle}>
      {buttonLabel}
    </button>
  );
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const DUMMY_EVENT_DAYS = new Set([5, 12]);
const DEFAULT_ACCENT = '#06C755';

function parseHexColor(color: string | null | undefined) {
  const raw = (color || DEFAULT_ACCENT).trim();
  const match = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const hex = match[1].length === 3
    ? match[1].split('').map((c) => c + c).join('')
    : match[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return { hex: `#${hex}`, r, g, b };
}

function readableAccent(color: string | null | undefined) {
  const parsed = parseHexColor(color);
  const accent = parsed?.hex || color || DEFAULT_ACCENT;
  if (!parsed) return { accent, text: '#FFFFFF', border: accent };

  const luminance = (0.299 * parsed.r + 0.587 * parsed.g + 0.114 * parsed.b) / 255;
  const isLight = luminance > 0.72;
  return {
    accent,
    text: isLight ? '#111827' : '#FFFFFF',
    border: isLight ? 'rgba(17,24,39,0.22)' : accent,
  };
}

function eventTime(event: ReservationShowcaseEvent) {
  return new Date(event.heldAt).toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
}

// 日程表示は他のLIFFページ等と揃えて「10/30(金)18:00～21:00」の形に統一する。
function eventFullDateTime(event: ReservationShowcaseEvent) {
  return formatEventSchedule(event.heldAt, event.endAt);
}

function eventStatus(event: ReservationShowcaseEvent) {
  if (!event.capacity) return '募集中';
  const remaining = event.capacity - (event.reservedCount ?? 0);
  if (remaining <= 0) return '満席';
  if (remaining <= 5) return `残り${remaining}席`;
  return '募集中';
}

function eventPrice(event: ReservationShowcaseEvent) {
  if (event.priceMale != null && event.priceFemale != null) {
    return `男性 ¥${event.priceMale.toLocaleString()}　女性 ¥${event.priceFemale.toLocaleString()}`;
  }
  if (event.price == null) return '';
  return event.price === 0 ? '無料' : `¥${event.price.toLocaleString()}`;
}

function eventDetailHref(tenantCode: string | undefined, eventId: string, fallbackHref?: string, linkToEventList?: boolean) {
  if (linkToEventList && tenantCode) return `/e/${tenantCode}`;
  return tenantCode ? `/e/${tenantCode}/${eventId}` : (fallbackHref || '#');
}

function eventReserveLiffPath(tenantCode: string | undefined, eventId: string) {
  return `/liff/${tenantCode}/events/${eventId}/reserve`;
}

function eventReserveHref(tenantCode: string | undefined, eventId: string, liffId?: string | null) {
  const path = eventReserveLiffPath(tenantCode, eventId);
  return buildLiffUrl(path, { liffId, endpointPath: '/' }) ?? path;
}

// LINEアプリ内ブラウザで既にliff.line.meリンクを開くと、LINEが確認を挟んで
// 新しいブラウザ画面を上に重ねて開いてしまうため、既にLINEアプリ内なら
// 直接パスへ遷移させて二重表示を防ぐ（components/public/SmartLiffButtonと同じ対策）。
function handleLiffLinkClick(tenantCode: string | undefined, eventId: string) {
  return (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isInLineInAppBrowser()) {
      e.preventDefault();
      window.location.replace(`${SITE_URL}${eventReserveLiffPath(tenantCode, eventId)}`);
    }
  };
}

function monthLabel(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    timeZone: 'Asia/Tokyo',
  });
}

function EmptyEvents({ accentColor }: { accentColor: string }) {
  const visible = readableAccent(accentColor);
  return (
    <div className="rounded-xl border border-dashed border-gray-200 bg-white px-4 py-8 text-center">
      <p className="text-sm font-bold text-gray-500">現在募集中のイベントはありません</p>
      <p className="mt-1 text-xs text-gray-400">新しい日程が公開されるとここに表示されます</p>
      <span className="mx-auto mt-4 block h-1.5 w-14 rounded-full" style={{ backgroundColor: visible.accent }} />
    </div>
  );
}

function CalendarPreview({
  accentColor,
  events,
  fallbackHref,
  tenantCode,
  eventTitleColor,
  eventDateColor,
  cardBg,
  linkToLiff,
  liffId,
  linkToEventList,
}: {
  accentColor: string;
  events?: ReservationShowcaseEvent[];
  fallbackHref?: string;
  tenantCode?: string;
  eventTitleColor?: string;
  eventDateColor?: string;
  cardBg?: string;
  linkToLiff?: boolean;
  liffId?: string | null;
  linkToEventList?: boolean;
}) {
  const visible = readableAccent(accentColor);
  const actualEvents = events ?? [];
  const { year, month, prevMonth, nextMonth, cells, isToday } = useCalendarMonth(actualEvents[0]?.heldAt);
  const byDate: Record<string, ReservationShowcaseEvent[]> = {};
  for (const event of actualEvents) {
    const date = new Date(event.heldAt);
    if (date.getFullYear() === year && date.getMonth() === month) {
      const key = date.getDate().toString();
      (byDate[key] ??= []).push(event);
    }
  }

  const calendarBody = (
    <>
      <div className="flex items-center justify-between px-4 py-3" style={{ backgroundColor: visible.accent }}>
        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); prevMonth(); }} className="w-7 h-7 flex items-center justify-center rounded-full bg-white/20">
          <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <span className="text-sm font-bold text-white tracking-wide">{year}年 {month + 1}月</span>
        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); nextMonth(); }} className="w-7 h-7 flex items-center justify-center rounded-full bg-white/20">
          <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-100">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={`py-2 text-center text-[11px] font-bold ${i === 0 ? 'text-red-400' : i === 6 ? 'text-blue-400' : 'text-gray-500'}`}>
            {w}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7" style={{ backgroundColor: cardBg || '#ffffff' }}>
        {cells.map((day, i) => {
          const col = i % 7;
          const today = day ? isToday(day) : false;
          const dayEvents = day ? (byDate[day.toString()] ?? []) : [];
          const hasDummyEvent = !events && day ? DUMMY_EVENT_DAYS.has(day) : false;
          return (
            <div
              key={i}
              className={`border-b border-r border-gray-100 p-1 min-h-[56px] ${
                !day ? 'bg-black/[0.03]' : ''
              }`}
              style={today ? { backgroundColor: `${visible.accent}18` } : undefined}
            >
              {day && (
                <>
                  <span
                    className={`flex w-6 h-6 items-center justify-center rounded-full text-[11px] font-semibold mx-auto mb-1 ${
                      today ? 'text-white shadow-sm' : col === 0 ? 'text-red-400' : col === 6 ? 'text-blue-400' : 'text-gray-600'
                    }`}
                    style={today ? { backgroundColor: visible.accent } : undefined}
                  >
                    {day}
                  </span>
                  {dayEvents.map((event) => (
                    <Link
                      key={event.id}
                      href={linkToLiff ? eventReserveHref(tenantCode, event.id, liffId) : eventDetailHref(tenantCode, event.id, fallbackHref, linkToEventList)}
                      onClick={linkToLiff ? handleLiffLinkClick(tenantCode, event.id) : undefined}
                      className="mb-0.5 block rounded px-1 py-0.5"
                      style={{ backgroundColor: visible.accent }}
                    >
                      <p className="truncate text-[8px] font-bold leading-tight" style={{ color: eventTitleColor || visible.text }}>{event.title}</p>
                      <p className="text-[7px] leading-none opacity-75" style={{ color: eventDateColor || visible.text }}>{eventTime(event)}</p>
                    </Link>
                  ))}
                  {hasDummyEvent && (
                    <div className="rounded px-1 py-0.5" style={{ backgroundColor: visible.accent }}>
                      <p className="text-[8px] font-bold text-white truncate leading-tight">イベント</p>
                      <p className="text-[7px] text-white/80 leading-none">19:00</p>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </>
  );

  return (
    <div className="rounded-2xl overflow-hidden" style={{ boxShadow: '0 2px 12px rgba(0,0,0,0.10)' }}>
      {calendarBody}
    </div>
  );
}

type FieldFlags = { showLocation?: boolean; showPrice?: boolean; showCapacity?: boolean; showDescription?: boolean };

function CardMini({
  accentColor, events, fallbackHref, tenantCode,
  eventTitleColor, eventDateColor, eventMetaColor, cardBg,
  showLocation = true, showPrice = true, showCapacity = true,
  linkToLiff, liffId, linkToEventList, horizontalCards,
}: {
  accentColor: string;
  events?: ReservationShowcaseEvent[];
  fallbackHref?: string;
  tenantCode?: string;
  eventTitleColor?: string;
  eventDateColor?: string;
  eventMetaColor?: string;
  cardBg?: string;
  linkToLiff?: boolean;
  liffId?: string | null;
  linkToEventList?: boolean;
  horizontalCards?: boolean;
} & FieldFlags) {
  const visible = readableAccent(accentColor);
  const cardText = readableAccent(cardBg || '#ffffff').text;
  const horizontalCardClass = horizontalCards ? 'w-[calc((100%-0.75rem)/2)] shrink-0 snap-start' : '';
  if (events) {
    if (events.length === 0) return <EmptyEvents accentColor={accentColor} />;
    return (
      <div className={horizontalCards
        ? 'flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
        : 'grid grid-cols-2 gap-3'}>
          {events.map((event) => {
            const image = imgUrl(event.imageUrl, API_URL);
            const status = eventStatus(event);
            const full = status === '満席';
            const price = eventPrice(event);
            const capacityLine = showCapacity && event.capacity
              ? `${event.reservedCount ?? 0}/${event.capacity}人`
              : '';
            const cardBody = (
              <>
                <div className="relative aspect-[3/2] shrink-0 bg-gray-100">
                  {image ? (
                    <img src={image} alt={event.title} className="h-full w-full object-cover" />
                  ) : (
                    <img src={getDefaultEventImage(event.category)} alt={event.title} className="h-full w-full object-cover" />
                  )}
                  <span
                    className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm ${full ? 'bg-white/90 text-gray-400' : ''}`}
                    style={full ? undefined : { backgroundColor: visible.accent, color: visible.text }}
                  >
                    {status}
                  </span>
                </div>
                <div className="min-h-0 flex-1 space-y-1 overflow-hidden p-3">
                  <p className="line-clamp-2 text-sm font-bold leading-snug" style={{ color: eventTitleColor || cardText }}>{event.title}</p>
                  <p className="text-xs font-medium" style={{ color: eventDateColor || cardText, opacity: eventDateColor ? 1 : 0.7 }}>{eventFullDateTime(event)}</p>
                  {showLocation && event.location && <p className="truncate text-xs" style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.6 }}>{event.locationHint || event.location}</p>}
                  {showPrice && price && <p className="text-xs" style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.6 }}>{price}</p>}
                  {capacityLine && <p className="text-xs" style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.6 }}>{capacityLine}</p>}
                  {event.socialProof?.text && (
                    <p className="text-[11px] font-bold" style={{ color: eventMetaColor || accentColor, opacity: eventMetaColor ? 1 : 0.9 }}>
                      {event.socialProof.text.replace('\n', ' ・ ')}
                    </p>
                  )}
                  {linkToLiff && tenantCode && (
                    <Link href={eventDetailHref(tenantCode, event.id)} className="relative z-[1] inline-block text-[11px] underline" style={{ color: eventMetaColor || cardText, opacity: 0.6 }}>
                      詳細を見る
                    </Link>
                  )}
                </div>
              </>
            );
            if (linkToLiff) {
              return (
                <div
                  key={event.id}
                  className={`relative block aspect-[4/5] overflow-hidden rounded-2xl shadow-sm ring-1 ring-gray-100 transition hover:-translate-y-0.5 hover:shadow-md ${horizontalCardClass}`}
                  style={{ backgroundColor: cardBg || '#ffffff' }}
                >
                  <Link
                    href={eventReserveHref(tenantCode, event.id, liffId)}
                    onClick={handleLiffLinkClick(tenantCode, event.id)}
                    className="absolute inset-0 z-0"
                    aria-label={event.title}
                  />
                  <div className="relative flex h-full flex-col">{cardBody}</div>
                </div>
              );
            }
            return (
              <Link
                key={event.id}
                href={eventDetailHref(tenantCode, event.id, fallbackHref, linkToEventList)}
                className={`flex aspect-[4/5] flex-col overflow-hidden rounded-2xl shadow-sm ring-1 ring-gray-100 transition hover:-translate-y-0.5 hover:shadow-md ${horizontalCardClass}`}
                style={{ backgroundColor: cardBg || '#ffffff' }}
              >
                {cardBody}
              </Link>
            );
          })}
      </div>
    );
  }

  return (
    <div className={horizontalCards
      ? 'flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      : 'grid grid-cols-2 gap-3'}>
      {[0, 1].map((i) => (
        <div key={i} className={`flex aspect-[4/5] flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm ${horizontalCardClass}`}>
          <div className="aspect-[3/2] shrink-0" style={{ background: `linear-gradient(135deg, ${visible.accent}, #111827)` }} />
          <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden p-3">
            <div className="h-2 w-5/6 rounded-full bg-gray-200" />
            <div className="h-1.5 w-2/3 rounded-full bg-gray-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ThreadMini({
  accentColor, events, fallbackHref, tenantCode,
  eventTitleColor, eventDateColor, eventMetaColor, cardBg,
  showLocation = true, showPrice = true, showDescription = true,
  linkToLiff, liffId, linkToEventList,
}: {
  accentColor: string;
  events?: ReservationShowcaseEvent[];
  fallbackHref?: string;
  tenantCode?: string;
  eventTitleColor?: string;
  eventDateColor?: string;
  eventMetaColor?: string;
  cardBg?: string;
  linkToLiff?: boolean;
  liffId?: string | null;
  linkToEventList?: boolean;
} & FieldFlags) {
  const visible = readableAccent(accentColor);
  const cardText = readableAccent(cardBg || '#ffffff').text;
  if (events) {
    if (events.length === 0) return <EmptyEvents accentColor={accentColor} />;
    const groups = events.reduce<Record<string, ReservationShowcaseEvent[]>>((acc, event) => {
      const key = monthLabel(event.heldAt);
      (acc[key] ??= []).push(event);
      return acc;
    }, {});

    return (
      <div className="space-y-5">
        {Object.entries(groups).map(([month, monthEvents]) => (
          <section key={month}>
            <div className="mb-2 flex items-center gap-2 px-1">
              <span className="h-4 w-1 rounded-full" style={{ backgroundColor: visible.accent }} />
              <p className="text-sm font-bold text-gray-800">{month}のスケジュール</p>
            </div>
            <div className="space-y-2">
              {monthEvents.map((event) => {
                const status = eventStatus(event);
                const full = status === '満席';
                const price = eventPrice(event);
                // スレッドでは正確な予約人数を出さず、右下の段階的な注目表示だけを使う。
                const metaLine = showPrice ? price : '';
                const rowBody = (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold" style={{ color: eventTitleColor || cardText }}>{event.title}</p>
                      <p className="mt-1 text-xs" style={{ color: eventDateColor || cardText, opacity: eventDateColor ? 1 : 0.7 }}>{eventFullDateTime(event)}</p>
                      {showLocation && event.location && <p className="truncate text-xs" style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.6 }}>{event.locationHint || event.location}</p>}
                      {metaLine && <p className="text-xs" style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.6 }}>{metaLine}</p>}
                      {showDescription && (event as any).description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed" style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.6 }}>{(event as any).description}</p>
                      )}
                      {linkToLiff && tenantCode && (
                        <Link href={eventDetailHref(tenantCode, event.id)} className="relative z-[1] mt-1 inline-block text-[11px] underline" style={{ color: eventMetaColor || cardText, opacity: 0.6 }}>
                          詳細を見る
                        </Link>
                      )}
                    </div>
                    <div className="flex shrink-0 self-stretch flex-col items-end justify-between gap-3">
                      <span className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${full ? 'bg-gray-100 text-gray-400' : ''}`} style={full ? undefined : { backgroundColor: visible.accent, color: visible.text }}>
                        {status}
                      </span>
                      {event.socialProof?.text && (
                        <span
                          className="max-w-[140px] space-y-0.5 text-right text-[10px] font-bold leading-snug"
                          style={{ color: eventMetaColor || cardText, opacity: eventMetaColor ? 1 : 0.72 }}
                        >
                          {event.socialProof.text.split('\n').map((line) => (
                            <span key={line} className="block">{line}</span>
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                );
                if (linkToLiff) {
                  return (
                    <div key={event.id} className="relative block rounded-xl border border-gray-200 px-4 py-3 shadow-sm transition hover:opacity-90" style={{ backgroundColor: cardBg || '#ffffff' }}>
                      <Link
                        href={eventReserveHref(tenantCode, event.id, liffId)}
                        onClick={handleLiffLinkClick(tenantCode, event.id)}
                        className="absolute inset-0 z-0"
                        aria-label={event.title}
                      />
                      <div className="relative">{rowBody}</div>
                    </div>
                  );
                }
                return (
                  <Link
                    key={event.id}
                    href={eventDetailHref(tenantCode, event.id, fallbackHref, linkToEventList)}
                    className="block rounded-xl border border-gray-200 px-4 py-3 shadow-sm transition hover:opacity-90"
                    style={{ backgroundColor: cardBg || '#ffffff' }}
                  >
                    {rowBody}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {[17, 24, 31].map((day, index) => (
        <div key={day} className="rounded-lg border border-gray-100 bg-white px-2 py-1.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-gray-800">7/{day}</span>
            <span
              className="rounded px-1.5 py-0.5 text-[9px] font-bold text-white"
              style={{ backgroundColor: index === 2 ? '#9CA3AF' : visible.accent }}
            >
              {index === 2 ? '満席' : '募集中'}
            </span>
          </div>
          <div className="mt-1 h-1.5 w-3/4 rounded-full bg-gray-200" />
        </div>
      ))}
    </div>
  );
}

function MediaMini({
  accentColor, events, fallbackHref, tenantCode,
  eventTitleColor, eventMetaColor, cardBg,
  showPrice = true, showLocation = true,
  linkToLiff, liffId, linkToEventList,
}: {
  accentColor: string;
  events?: ReservationShowcaseEvent[];
  fallbackHref?: string;
  tenantCode?: string;
  eventTitleColor?: string;
  eventMetaColor?: string;
  cardBg?: string;
  linkToLiff?: boolean;
  liffId?: string | null;
  linkToEventList?: boolean;
} & FieldFlags) {
  const visible = readableAccent(accentColor);
  const cardText = readableAccent(cardBg || '#ffffff').text;

  if (!events || events.length === 0) {
    return events ? <EmptyEvents accentColor={accentColor} /> : (
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <div key={i} className="flex items-start gap-3 overflow-hidden rounded-xl p-3 shadow-sm ring-1 ring-gray-100" style={{ backgroundColor: cardBg || '#ffffff' }}>
            <div className="shrink-0 rounded-lg bg-gray-100" style={{ width: 80, aspectRatio: '4 / 5' }} />
            <div className="flex-1 space-y-2 py-1">
              <div className="h-2 w-5/6 rounded-full bg-gray-200" />
              <div className="h-1.5 w-2/3 rounded-full bg-gray-100" />
              <div className="h-4 w-16 rounded-full" style={{ backgroundColor: `${visible.accent}22` }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {events.map((event, index) => {
        const image = imgUrl(event.imageUrl, API_URL);
        const status = eventStatus(event);
        const full = status === '満席';
        const price = eventPrice(event);
        const imageFirst = index % 2 === 0;

        const imageBlock = (
          <div className="shrink-0" style={{ width: 80 }}>
            <div className="relative overflow-hidden rounded-lg" style={{ aspectRatio: '4 / 5' }}>
              <img
                src={image || getDefaultEventImage(event.category)}
                alt={event.title}
                className="h-full w-full object-contain"
              />
            </div>
          </div>
        );

        const textBlock = (
          <div className="min-w-0 flex-1 space-y-1 py-0.5">
            <p className="line-clamp-2 text-[13px] font-bold leading-snug" style={{ color: eventTitleColor || cardText }}>
              {event.title}
            </p>
            <p className="text-[11px] opacity-70" style={{ color: cardText }}>
              {eventFullDateTime(event)}
            </p>
            {showLocation && event.location && (
              <p className="truncate text-[11px] opacity-60" style={{ color: eventMetaColor || cardText }}>
                {event.locationHint || event.location}
              </p>
            )}
            {showPrice && price && (
              <p className="text-[11px] opacity-60" style={{ color: eventMetaColor || cardText }}>{price}</p>
            )}
            <span
              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${full ? 'bg-gray-100 text-gray-400' : ''}`}
              style={full ? undefined : { backgroundColor: visible.accent, color: visible.text }}
            >
              {status}
            </span>
          </div>
        );

        const rowBody = (
          <>
            {imageFirst ? imageBlock : textBlock}
            {imageFirst ? textBlock : imageBlock}
          </>
        );

        if (linkToLiff) {
          return (
            <div key={event.id} className="relative flex items-start gap-3 overflow-hidden rounded-xl p-3 shadow-sm ring-1 ring-gray-100 transition hover:opacity-90" style={{ backgroundColor: cardBg || '#ffffff' }}>
              <Link
                href={eventReserveHref(tenantCode, event.id, liffId)}
                onClick={handleLiffLinkClick(tenantCode, event.id)}
                className="absolute inset-0 z-0"
                aria-label={event.title}
              />
              <div className="relative flex w-full items-start gap-3">{rowBody}</div>
            </div>
          );
        }
        return (
          <Link
            key={event.id}
            href={eventDetailHref(tenantCode, event.id, fallbackHref, linkToEventList)}
            className="flex items-start gap-3 overflow-hidden rounded-xl p-3 shadow-sm ring-1 ring-gray-100 transition hover:opacity-90"
            style={{ backgroundColor: cardBg || '#ffffff' }}
          >
            {rowBody}
          </Link>
        );
      })}
    </div>
  );
}

export function ReservationViewShowcase({
  accentColor,
  buttonLabel,
  href,
  tenantCode,
  className = '',
  viewStyle = 'calendar',
  events,
  lineMode,
  showLocation,
  showPrice,
  showCapacity,
  showDescription,
  eventTitleColor,
  eventDateColor,
  eventMetaColor,
  eventCardBg,
  buttonBgColor,
  buttonTextColor,
  buttonBorderColor,
  showButton = true,
  linkToLiff,
  liffId,
  linkToEventList,
}: ReservationViewShowcaseProps) {
  const horizontalCards = viewStyle === 'slider';
  const selectedView = viewStyle === 'card' || viewStyle === 'slider' || viewStyle === 'thread' || viewStyle === 'media'
    ? (viewStyle === 'slider' ? 'card' : viewStyle)
    : 'calendar';
  const fieldProps = { showLocation, showPrice, showCapacity, showDescription };
  // LINE mode: cards link to LINE add-friend URL, not LIFF event pages
  const effectiveLinkToLiff = lineMode ? false : linkToLiff;
  const effectiveFallbackHref = lineMode ? href : href;

  return (
    <div className={`space-y-4 ${className}`}>
      {selectedView === 'calendar' ? (
        <CalendarPreview accentColor={accentColor} events={events} fallbackHref={effectiveFallbackHref} tenantCode={lineMode ? undefined : tenantCode} eventTitleColor={eventTitleColor} eventDateColor={eventDateColor} cardBg={eventCardBg} linkToLiff={effectiveLinkToLiff} liffId={liffId} linkToEventList={lineMode ? true : linkToEventList} />
      ) : (
        <div className="rounded-xl">
          {selectedView === 'card' && <CardMini accentColor={accentColor} events={events} fallbackHref={effectiveFallbackHref} tenantCode={lineMode ? undefined : tenantCode} eventTitleColor={eventTitleColor} eventDateColor={eventDateColor} eventMetaColor={eventMetaColor} cardBg={eventCardBg} linkToLiff={effectiveLinkToLiff} liffId={liffId} linkToEventList={lineMode ? true : linkToEventList} horizontalCards={horizontalCards} {...fieldProps} />}
          {selectedView === 'thread' && <ThreadMini accentColor={accentColor} events={events} fallbackHref={effectiveFallbackHref} tenantCode={lineMode ? undefined : tenantCode} eventTitleColor={eventTitleColor} eventDateColor={eventDateColor} eventMetaColor={eventMetaColor} cardBg={eventCardBg} linkToLiff={effectiveLinkToLiff} liffId={liffId} linkToEventList={lineMode ? true : linkToEventList} {...fieldProps} />}
          {selectedView === 'media' && <MediaMini accentColor={accentColor} events={events} fallbackHref={effectiveFallbackHref} tenantCode={lineMode ? undefined : tenantCode} eventTitleColor={eventTitleColor} eventMetaColor={eventMetaColor} cardBg={eventCardBg} linkToLiff={effectiveLinkToLiff} liffId={liffId} linkToEventList={lineMode ? true : linkToEventList} {...fieldProps} />}
        </div>
      )}
      {showButton && selectedView !== 'card' && (
        <ReservationButton
          buttonLabel={buttonLabel}
          href={href}
          buttonBgColor={lineMode ? '#06C755' : buttonBgColor}
          buttonTextColor={lineMode ? '#ffffff' : buttonTextColor}
          buttonBorderColor={lineMode ? '#06C755' : buttonBorderColor}
        />
      )}
    </div>
  );
}

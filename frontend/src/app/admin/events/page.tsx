'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, formatDate } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { EventStatusBadge } from '@/components/ui/StatusBadge';
import type { Event } from '@/lib/api';
import { TenantSeoTextSection } from '@/components/admin/TenantSeoTextSection';

// ========== 変更通知モーダル ==========

type ChangeNotifState =
  | { phase: 'form' }
  | { phase: 'preview'; eventTitle: string; uniqueLineRecipients: number }
  | { phase: 'sending' }
  | { phase: 'done'; result: { sentCount: number; failedCount: number; total: number; isTest: boolean } }
  | { phase: 'history'; rows: { id: string; notification_title: string; reason: string | null; new_location: string | null; new_time: string | null; sent_count: number; failed_count: number; is_test: boolean; sent_at: string }[] };

function ChangeNotificationModal({
  eventId,
  eventTitle,
  onClose,
}: {
  eventId: string;
  eventTitle: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<ChangeNotifState>({ phase: 'form' });
  const [form, setForm] = useState({
    notificationTitle: 'イベント変更のお知らせ',
    reason: '',
    newLocation: '',
    newTime: '',
    newContent: '',
    freeMessage: '',
  });
  const [err, setErr] = useState('');
  const overlayRef = useRef<HTMLDivElement>(null);

  function previewMessage() {
    const lines: string[] = [];
    lines.push(`【変更通知】${eventTitle}`);
    lines.push('');
    if (form.reason) { lines.push(form.reason); lines.push(''); }
    if (form.newLocation) { lines.push(`■変更後の開催場所\n${form.newLocation}`); lines.push(''); }
    if (form.newTime) { lines.push(`■変更後の開催時間\n${form.newTime}`); lines.push(''); }
    if (form.newContent) { lines.push(`■変更後の開催内容\n${form.newContent}`); lines.push(''); }
    if (form.freeMessage) { lines.push(form.freeMessage); lines.push(''); }
    lines.push('ご不便をおかけして申し訳ございません。');
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function goPreview() {
    if (!form.notificationTitle.trim()) { setErr('通知タイトルを入力してください'); return; }
    if (!form.reason && !form.newLocation && !form.newTime && !form.newContent && !form.freeMessage) {
      setErr('変更内容を最低1つ入力してください'); return;
    }
    setErr('');
    try {
      const data = await api.events.changeNotificationPreview(eventId);
      setState({ phase: 'preview', eventTitle: data.eventTitle, uniqueLineRecipients: data.uniqueLineRecipients });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : '取得に失敗しました');
    }
  }

  async function send(isTest: boolean) {
    setState({ phase: 'sending' });
    try {
      const result = await api.events.sendChangeNotification(eventId, { ...form, isTest });
      setState({ phase: 'done', result });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : '送信に失敗しました');
      setState({ phase: 'form' });
    }
  }

  async function loadHistory() {
    try {
      const rows = await api.events.changeNotificationHistory(eventId);
      setState({ phase: 'history', rows });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : '取得に失敗しました');
    }
  }

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"
      onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}
    >
      <div className="relative w-full max-h-[90vh] overflow-y-auto rounded-t-2xl bg-white p-5 sm:max-w-lg sm:rounded-2xl sm:shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-900">変更通知を送る</h2>
          <div className="flex gap-2">
            <button onClick={loadHistory} className="text-xs text-gray-400 hover:text-gray-600 underline">配信履歴</button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
          </div>
        </div>

        <p className="mb-4 text-xs text-gray-500 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          対象：<strong>{eventTitle}</strong> の有効予約者（キャンセル除く）にLINEで送信します。
        </p>

        {err && <p className="mb-3 text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</p>}

        {state.phase === 'form' && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">通知タイトル <span className="text-red-500">*</span></label>
              <input
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                value={form.notificationTitle}
                onChange={(e) => setForm({ ...form, notificationTitle: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">変更理由・経緯</label>
              <textarea
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                rows={2}
                placeholder="例：雨天のため、開催場所を変更いたします。"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">変更後の開催場所</label>
              <input
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="例：〇〇体育館 第3アリーナ"
                value={form.newLocation}
                onChange={(e) => setForm({ ...form, newLocation: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">変更後の開催時間（任意）</label>
              <input
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="例：19:30〜21:30"
                value={form.newTime}
                onChange={(e) => setForm({ ...form, newTime: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">変更後の開催内容</label>
              <textarea
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                rows={2}
                placeholder="例：バスケのみの開催となります。"
                value={form.newContent}
                onChange={(e) => setForm({ ...form, newContent: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">自由記述メッセージ</label>
              <textarea
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                rows={2}
                placeholder="例：お問い合わせはLINEでご連絡ください。"
                value={form.freeMessage}
                onChange={(e) => setForm({ ...form, freeMessage: e.target.value })}
              />
            </div>
            <div className="rounded-lg bg-gray-50 border border-gray-200 p-3">
              <p className="text-xs font-semibold text-gray-600 mb-1">LINEメッセージプレビュー</p>
              <pre className="text-xs text-gray-700 whitespace-pre-wrap font-sans">{previewMessage()}</pre>
            </div>
            <button
              onClick={goPreview}
              className="w-full rounded-xl bg-orange-500 py-3 text-sm font-bold text-white hover:bg-orange-600"
            >
              配信対象を確認する →
            </button>
          </div>
        )}

        {state.phase === 'preview' && (
          <div className="space-y-4">
            <div className="rounded-lg bg-gray-50 border border-gray-200 p-3">
              <p className="text-xs font-semibold text-gray-600 mb-1">LINEメッセージプレビュー</p>
              <pre className="text-xs text-gray-700 whitespace-pre-wrap font-sans">{previewMessage()}</pre>
            </div>
            <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-center">
              <p className="text-sm font-bold text-blue-800">配信対象: <span className="text-2xl">{state.uniqueLineRecipients}</span> 人</p>
              <p className="text-xs text-blue-600 mt-1">キャンセル済みを除く有効予約者（LINE重複排除済み）</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setState({ phase: 'form' })} className="flex-1 rounded-xl border border-gray-300 py-3 text-sm text-gray-600">← 戻る</button>
              <button
                onClick={() => send(false)}
                className="flex-1 rounded-xl bg-red-500 py-3 text-sm font-bold text-white hover:bg-red-600"
              >
                本配信（{state.uniqueLineRecipients}人に送信）
              </button>
            </div>
            <p className="text-center text-xs text-gray-400">送信後は取り消せません</p>
          </div>
        )}

        {state.phase === 'sending' && (
          <div className="flex flex-col items-center gap-3 py-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-200 border-t-orange-500" />
            <p className="text-sm text-gray-500">送信中...</p>
          </div>
        )}

        {state.phase === 'done' && (
          <div className="space-y-4">
            <div className={`rounded-lg p-4 text-center ${state.result.isTest ? 'bg-blue-50 border border-blue-200' : 'bg-green-50 border border-green-200'}`}>
              <p className="text-2xl mb-1">{state.result.isTest ? '🧪' : '✅'}</p>
              <p className="text-sm font-bold text-gray-800">
                {state.result.isTest ? 'テスト配信完了' : '配信完了'}
              </p>
              <p className="text-xs text-gray-600 mt-1">
                送信 {state.result.sentCount}件 / 失敗 {state.result.failedCount}件
              </p>
            </div>
            <div className="flex gap-2">
              {state.result.isTest && (
                <button onClick={() => setState({ phase: 'preview', eventTitle, uniqueLineRecipients: state.result.total })} className="flex-1 rounded-xl border border-gray-300 py-3 text-sm text-gray-600">
                  本配信へ
                </button>
              )}
              <button onClick={onClose} className="flex-1 rounded-xl bg-gray-100 py-3 text-sm font-bold text-gray-700">閉じる</button>
            </div>
          </div>
        )}

        {state.phase === 'history' && (
          <div className="space-y-3">
            {state.rows.length === 0 ? (
              <p className="text-center text-sm text-gray-400 py-4">配信履歴はありません</p>
            ) : (
              state.rows.map((row) => (
                <div key={row.id} className="rounded-lg border border-gray-200 p-3 text-xs">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`rounded px-1.5 py-0.5 font-bold ${row.is_test ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'}`}>
                      {row.is_test ? 'テスト' : '本配信'}
                    </span>
                    <span className="font-semibold text-gray-800">{row.notification_title}</span>
                  </div>
                  {row.reason && <p className="text-gray-500 mb-0.5">{row.reason}</p>}
                  {row.new_location && <p className="text-gray-500">📍 {row.new_location}</p>}
                  {row.new_time && <p className="text-gray-500">🕐 {row.new_time}</p>}
                  <p className="text-gray-400 mt-1">
                    送信 {row.sent_count}件 / 失敗 {row.failed_count}件 · {new Date(row.sent_at).toLocaleString('ja-JP')}
                  </p>
                </div>
              ))
            )}
            <button onClick={() => { setErr(''); setState({ phase: 'form' }); }} className="w-full rounded-xl border border-gray-300 py-3 text-sm text-gray-600">
              ← 戻る
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const reserveViewOptions = [
  { label: 'カレンダー', value: 'calendar' },
  { label: 'カード', value: 'card' },
  { label: 'スレッド', value: 'thread' },
  { label: 'メディア', value: 'media' },
];

type ReservationActionStyle = 'comiu' | 'line';
type DisplayFields = { location: boolean; price: boolean; capacity: boolean; description: boolean };
const DEFAULT_DISPLAY_FIELDS: DisplayFields = { location: true, price: true, capacity: false, description: true };

const reservationActionOptions: { label: string; value: ReservationActionStyle }[] = [
  { label: 'COMIUで予約する', value: 'comiu' },
  { label: 'LINEで予約する', value: 'line' },
];

const displayFieldOptions: { key: keyof DisplayFields; label: string; icon: string }[] = [
  { key: 'location', label: '場所', icon: '📍' },
  { key: 'price', label: '参加費', icon: '💴' },
  { key: 'capacity', label: '定員・残席', icon: '👥' },
  { key: 'description', label: '説明文', icon: '📄' },
];

function parseFooterSettings(raw?: string | null): Record<string, any> {
  try {
    const parsed = JSON.parse(raw ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function parseDisplayFields(settings: Record<string, any>): DisplayFields {
  const df = settings.displayFields;
  if (!df || typeof df !== 'object') return DEFAULT_DISPLAY_FIELDS;
  return {
    location: df.location !== false,
    price: df.price !== false,
    capacity: df.capacity === true,
    description: df.description !== false,
  };
}

function withFooterSettings(
  page: import('@/lib/api').PublicPage,
  actionStyle: ReservationActionStyle,
  displayFields: DisplayFields,
  reserveLineUrl: string,
) {
  return {
    ...page,
    footerText: JSON.stringify({
      ...parseFooterSettings(page.footerText),
      reserveActionStyle: actionStyle,
      reserveLineUrl: reserveLineUrl.trim(),
      displayFields,
    }),
  };
}

type Tab = 'upcoming' | 'past' | 'draft';

const tabs: { key: Tab; label: string }[] = [
  { key: 'upcoming', label: '予定' },
  { key: 'past', label: '過去' },
  { key: 'draft', label: '下書き' },
];

export default function EventsPage() {
  const router = useRouter();
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('upcoming');

  const [tenantId, setTenantId] = useState<string>('');
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [publicPageId, setPublicPageId] = useState<string | null>(null);
  const [publicPageData, setPublicPageData] = useState<import('@/lib/api').PublicPage | null>(null);
  const [reserveViewStyle, setReserveViewStyle] = useState<string>('card');
  const [reservationActionStyle, setReservationActionStyle] = useState<ReservationActionStyle>('comiu');
  const [reservationLineUrl, setReservationLineUrl] = useState('');
  const [displayFields, setDisplayFields] = useState<DisplayFields>(DEFAULT_DISPLAY_FIELDS);
  const [activityTickerEnabled, setActivityTickerEnabled] = useState(true);
  const [reviewCollectEnabled, setReviewCollectEnabled] = useState(false);
  const [reviewCollectTiming, setReviewCollectTiming] = useState('next_19');
  const [savingReviewCollect, setSavingReviewCollect] = useState(false);
  const [savingStyle, setSavingStyle] = useState(false);
  const [reflected, setReflected] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [staffViewEnabled, setStaffViewEnabled] = useState(false);
  const [staffViewToken, setStaffViewToken] = useState<string | null>(null);
  const [savingStaffView, setSavingStaffView] = useState(false);
  const [staffViewCopied, setStaffViewCopied] = useState(false);
  const [changeNotifTarget, setChangeNotifTarget] = useState<{ id: string; title: string } | null>(null);
  const [eventsSeoTitle, setEventsSeoTitle] = useState('');
  const [eventsSeoDescription, setEventsSeoDescription] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // 承認済みの旧申請も、一覧表示前に実イベントと合同名簿へ反映する。
      await api.tenant.syncApprovedCollabRequests().catch(() => null);
      setEvents(await api.events.list());
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    api.tenant.get().then((t) => {
      setTenantId(t.code ?? t.id);
      setReserveViewStyle(
        ['calendar', 'card', 'thread', 'media'].includes(t.liffEventView ?? '')
          ? t.liffEventView!
          : 'card',
      );
      setActivityTickerEnabled(t.activityTickerEnabled !== false);
      setReviewCollectEnabled(t.reviewCollectEnabled ?? false);
      setReviewCollectTiming(t.reviewCollectTiming ?? 'next_19');
      setStaffViewEnabled(!!t.staffViewEnabled);
      setStaffViewToken(t.staffViewToken ?? null);
      setEventsSeoTitle(t.eventsSeoTitle ?? '');
      setEventsSeoDescription(t.eventsSeoDescription ?? '');
    }).catch(() => {});
    api.publicPages.list().then((pages) => {
      const first = pages[0];
      if (first) {
        setPublicPageId(first.id);
        setPublicPageData(first);
        const footerSettings = parseFooterSettings(first.footerText);
        setReservationActionStyle(footerSettings.reserveActionStyle === 'line' ? 'line' : 'comiu');
        setReservationLineUrl((footerSettings.reserveLineUrl ?? footerSettings.line ?? '').trim());
        setDisplayFields(parseDisplayFields(footerSettings));
      }
    }).catch(() => {});
  }, [load]);

  async function saveReserveViewStyle(style: string) {
    setReserveViewStyle(style);
    setSavingStyle(true);
    try {
      const [, updatedPage] = await Promise.all([
        api.tenant.update({ liffEventView: style }),
        publicPageId && publicPageData
          ? api.publicPages.update(publicPageId, { ...publicPageData, reserveViewStyle: style } as any)
          : Promise.resolve(null),
      ]);
      if (updatedPage) setPublicPageData(updatedPage);
      await revalidate(tenantId, publicPageData?.slug);
    } catch { /* silent */ } finally {
      setSavingStyle(false);
      setIframeKey((k) => k + 1);
    }
  }

  async function saveReservationActionStyle(style: ReservationActionStyle) {
    setReservationActionStyle(style);
    if (!publicPageId || !publicPageData) return;
    setSavingStyle(true);
    try {
      const updated = await api.publicPages.update(publicPageId, withFooterSettings(publicPageData, style, displayFields, reservationLineUrl) as any);
      setPublicPageData(updated);
      await revalidate(tenantId, updated.slug || publicPageData.slug);
    } catch { /* silent */ } finally {
      setSavingStyle(false);
      setIframeKey((k) => k + 1);
    }
  }

  async function toggleActivityTicker() {
    const next = !activityTickerEnabled;
    setActivityTickerEnabled(next);
    try {
      await api.tenant.update({ activityTickerEnabled: next });
      setIframeKey((k) => k + 1);
    } catch { /* silent */ }
  }

  async function toggleDisplayField(key: keyof DisplayFields) {
    const next = { ...displayFields, [key]: !displayFields[key] };
    setDisplayFields(next);
    if (!publicPageId || !publicPageData) return;
    try {
      const updated = await api.publicPages.update(publicPageId, withFooterSettings(publicPageData, reservationActionStyle, next, reservationLineUrl) as any);
      setPublicPageData(updated);
    } catch { /* silent */ }
  }

  async function revalidate(tenantCode: string, slug?: string) {
    if (!tenantCode) return;
    const token = getToken();
    await fetch('/api/revalidate-public-page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ tenantCode, ...(slug ? { slug } : {}) }),
    }).catch(() => null);
  }

  async function saveAndReflect() {
    if (!publicPageId || !publicPageData) return;
    setSavingStyle(true);
    try {
      const [, updated] = await Promise.all([
        api.tenant.update({ liffEventView: reserveViewStyle }),
        api.publicPages.update(publicPageId, {
          ...withFooterSettings(publicPageData, reservationActionStyle, displayFields, reservationLineUrl),
          reserveViewStyle,
        } as any),
      ]);
      setPublicPageData(updated);
      await revalidate(tenantId, updated.slug || publicPageData.slug);
      setReflected(true);
      setIframeKey((k) => k + 1);
      setTimeout(() => setReflected(false), 2500);
    } catch { /* silent */ } finally {
      setSavingStyle(false);
    }
  }

  const publicScheduleUrl = tenantId ? `${SITE_URL}/e/${tenantId}` : '';
  // LINE認証後の画面ではなく、Googleなどからそのまま見られるSEOページ
  // (/e/{tenantId})をプレビューに使う。
  const previewUrl = tenantId ? `/e/${tenantId}` : '';

  function copyPublicScheduleUrl() {
    if (!publicScheduleUrl) return;
    navigator.clipboard.writeText(publicScheduleUrl).then(() => {
      setCopiedPublic(true);
      setTimeout(() => setCopiedPublic(false), 2000);
    });
  }

  async function toggleStaffView(enabled: boolean) {
    setSavingStaffView(true);
    try {
      const updated = await api.tenant.toggleStaffView(enabled);
      setStaffViewEnabled(!!updated.staffViewEnabled);
      setStaffViewToken(updated.staffViewToken ?? null);
    } catch {
      alert('運営用リンクの設定に失敗しました');
    } finally {
      setSavingStaffView(false);
    }
  }

  function copyStaffViewUrl() {
    if (!staffViewToken) return;
    navigator.clipboard.writeText(`${SITE_URL}/staff/${staffViewToken}`).then(() => {
      setStaffViewCopied(true);
      setTimeout(() => setStaffViewCopied(false), 2000);
    });
  }

  async function regenerateStaffViewUrl() {
    if (!confirm('新しいリンクを発行しますか？\n今のリンクはこの操作の直後から見られなくなります。既にスタッフへ配布している場合は、新しいリンクを配り直してください。')) return;
    setSavingStaffView(true);
    try {
      const updated = await api.tenant.regenerateStaffView();
      setStaffViewEnabled(!!updated.staffViewEnabled);
      setStaffViewToken(updated.staffViewToken ?? null);
    } catch {
      alert('リンクの再発行に失敗しました');
    } finally {
      setSavingStaffView(false);
    }
  }

  const now = new Date();
  const filtered = events
    .filter((event) => {
      if (tab === 'upcoming') return new Date(event.heldAt) > now && event.status !== 'draft';
      if (tab === 'past') return new Date(event.heldAt) <= now || event.status === 'closed';
      return event.status === 'draft';
    })
    .sort((a, b) => {
      const diff = new Date(a.heldAt).getTime() - new Date(b.heldAt).getTime();
      return tab === 'past' ? -diff : diff;
    });

  async function handleDuplicate(id: string) {
    try {
      const ev = await api.events.get(id);
      const created = await api.events.create({
        title: ev.title,
        description: ev.description,
        heldAt: ev.heldAt,
        endAt: ev.endAt ?? null,
        location: ev.location,
        locationUrl: ev.locationUrl,
        locationHint: ev.locationHint ?? null,
        capacity: ev.capacity ?? null,
        capacityMale: ev.capacityMale ?? null,
        capacityFemale: ev.capacityFemale ?? null,
        status: 'open',
        price: ev.price,
        priceMale: ev.priceMale ?? null,
        priceFemale: ev.priceFemale ?? null,
        paymentRequired: ev.paymentRequired,
        paymentTiming: ev.paymentTiming,
        notifyOnReserve: ev.notifyOnReserve,
        reservationMessageTemplate: ev.reservationMessageTemplate ?? null,
        remindEnabled: ev.remindEnabled,
        remindAt: ev.remindAt ?? null,
        reminderMessageTemplate: ev.reminderMessageTemplate ?? null,
        imageUrl: ev.imageUrl,
        iconUrl: ev.iconUrl,
        category: ev.category ?? null,
        categories: ev.categories ?? [],
        tags: ev.tags ?? [],
        descriptionMale: ev.descriptionMale ?? null,
        descriptionFemale: ev.descriptionFemale ?? null,
        maleDelayMinutes: ev.maleDelayMinutes ?? null,
        bellGenderRatioAuto: ev.bellGenderRatioAuto,
        bellApprovalRequired: ev.bellApprovalRequired,
        levelEnabled: ev.levelEnabled,
        rosterShareEnabled: ev.rosterShareEnabled,
        rosterGenderSort: ev.rosterGenderSort,
        reserveActionStyle: ev.reserveActionStyle ?? null,
      });
      router.push(`/admin/events/${created.id}/edit`);
    } catch (err: any) {
      alert(err.message ?? '複製に失敗しました');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('このイベントを削除しますか？')) return;
    try {
      await api.events.delete(id);
      load();
    } catch {
      alert('削除に失敗しました');
    }
  }

  return (
    <>
    <div className="px-4 py-4 md:px-6 md:py-6 max-w-5xl">

      {/* ヘッダー */}
      <div className="mb-5 flex items-start justify-between gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-gray-900">予約ページ</h1>
        <Link href="/admin/events/new" className="shrink-0 rounded-lg bg-[#06C755] px-4 py-2 text-sm font-bold text-white hover:bg-[#05a847]">
          新規作成
        </Link>
      </div>

      {/* タブ */}
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-gray-200">
        {tabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`shrink-0 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === item.key ? 'border-[#06C755] text-[#06C755]' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* イベント一覧 */}
      {loading ? (
        <p className="text-gray-500">読み込み中...</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-400">イベントがありません</div>
      ) : (
        <div className="space-y-2">
          {filtered.map((event) => (
            <div key={event.id} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3 shadow-sm">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <EventStatusBadge status={event.status} />
                  <Link href={`/admin/events/${event.id}`} className="text-sm font-bold text-gray-900 hover:text-[#06C755] truncate">
                    {event.title}
                  </Link>
                </div>
                <p className="mt-0.5 text-xs text-gray-400">{formatDate(event.heldAt)}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-1.5">
                <Link href={`/admin/events/${event.id}`} className="rounded-lg bg-[#06C755]/10 px-2.5 py-1.5 text-xs font-bold text-[#06C755]">詳細</Link>
                <button
                  onClick={() => setChangeNotifTarget({ id: event.id, title: event.title })}
                  className="rounded-lg bg-orange-50 border border-orange-200 px-2.5 py-1.5 text-xs font-bold text-orange-600 hover:bg-orange-100"
                >
                  変更通知
                </button>
                {event.collabReadOnly ? (
                  <span className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-bold text-gray-400">閲覧専用</span>
                ) : (
                  <>
                    <Link href={`/admin/events/${event.id}/edit`} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-bold text-gray-600">編集</Link>
                    <button onClick={() => handleDuplicate(event.id)} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-bold text-gray-600">複製</button>
                    <button onClick={() => handleDelete(event.id)} className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-500">削除</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 運営用参加者閲覧リンク（閲覧専用） */}
      <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-800">運営用参加者閲覧リンク</h2>
            <p className="mt-1 text-xs leading-relaxed text-gray-400">ONにすると、ログイン不要で予約ページ一覧と各イベントの予約者一覧（人数・男女比を含む）を閲覧できるリンクを発行できます。編集はできません。</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={staffViewEnabled}
            disabled={savingStaffView}
            onClick={() => toggleStaffView(!staffViewEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${staffViewEnabled ? 'bg-[#06C755]' : 'bg-gray-300'}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${staffViewEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>
        {staffViewEnabled && staffViewToken && (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              readOnly
              value={`${SITE_URL}/staff/${staffViewToken}`}
              className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600"
              onFocus={(e) => e.target.select()}
            />
            <button
              onClick={copyStaffViewUrl}
              className="shrink-0 rounded-lg border border-gray-300 px-4 py-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
            >
              {staffViewCopied ? 'コピーしました' : 'コピー'}
            </button>
            <button
              onClick={regenerateStaffViewUrl}
              disabled={savingStaffView}
              className="shrink-0 rounded-lg border border-gray-300 px-4 py-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
            >
              リンクを再発行
            </button>
          </div>
        )}
        {staffViewEnabled && staffViewToken && (
          <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
            再発行すると今のリンクは無効になります。配布済みのスタッフには新しいリンクを共有してください。
          </p>
        )}
      </div>

      {/* 表示スタイル設定 + プレビュー */}
      <div className="mt-6 flex gap-6 items-start">
        {/* 左：設定パネル */}
        <div className="min-w-0 flex-1 space-y-3">

          {/* 表示項目 */}
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <p className="mb-2.5 text-xs font-bold text-gray-500">公開サイトに表示する項目</p>
            <div className="flex flex-wrap gap-2">
              {displayFieldOptions.map(({ key, label, icon }) => {
                const on = displayFields[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleDisplayField(key)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                      on
                        ? 'border-[#06C755] bg-[#06C755]/8 text-[#06C755]'
                        : 'border-gray-200 bg-gray-50 text-gray-400 line-through'
                    }`}
                  >
                    <span>{icon}</span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ライブフィード */}
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-gray-500">ライブフィード</p>
                <p className="mt-0.5 text-[11px] text-gray-400">LIFFホーム画面のヘッダー下に、最近の予約状況を流すテロップを表示します</p>
              </div>
              <button
                type="button"
                onClick={toggleActivityTicker}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  activityTickerEnabled
                    ? 'border-[#06C755] bg-[#06C755]/8 text-[#06C755]'
                    : 'border-gray-200 bg-gray-50 text-gray-400'
                }`}
              >
                {activityTickerEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* 口コミ自動回収（デフォルト設定） */}
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-gray-500">イベント後の感想・口コミ回収</p>
                <p className="mt-0.5 text-[11px] text-gray-400">
                  イベント終了後に参加者へ口コミ投稿を促すLINEを自動送信します。イベント個別に上書き可能。
                  <Link href="/admin/reviews" className="ml-1 text-[#06C755] hover:underline">口コミ管理 →</Link>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewCollectEnabled((v) => !v)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  reviewCollectEnabled
                    ? 'border-[#06C755] bg-[#06C755]/8 text-[#06C755]'
                    : 'border-gray-200 bg-gray-50 text-gray-400'
                }`}
              >
                {reviewCollectEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {reviewCollectEnabled && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-gray-500">送信タイミング</span>
                <div className="flex gap-1 rounded-lg border border-gray-200 p-0.5">
                  {[{ label: '翌日19:00', value: 'next_19' }, { label: '翌日12:00', value: 'next_noon' }, { label: 'イベント後1時間', value: '1h' }].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setReviewCollectTiming(opt.value)}
                      className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                        reviewCollectTiming === opt.value ? 'bg-[#06C755] text-white' : 'text-gray-500 hover:bg-gray-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-3">
              <button
                type="button"
                disabled={savingReviewCollect}
                onClick={async () => {
                  setSavingReviewCollect(true);
                  try {
                    await api.tenant.update({ reviewCollectEnabled, reviewCollectTiming });
                  } catch { /* silent */ } finally {
                    setSavingReviewCollect(false);
                  }
                }}
                className="rounded-lg bg-[#06C755] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#05a847] disabled:opacity-50"
              >
                {savingReviewCollect ? '保存中...' : '保存・反映'}
              </button>
            </div>
          </div>

          {/* 表示スタイル */}
          <div className="rounded-xl border border-gray-200 bg-white">
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="text-xs font-bold text-gray-500">予約ページの表示形式</span>
              <div className="flex gap-1 rounded-lg border border-gray-200 p-0.5">
                {reserveViewOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => saveReserveViewStyle(opt.value)}
                    className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                      reserveViewStyle === opt.value
                        ? 'bg-[#06C755] text-white'
                        : 'text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="ml-0 text-xs font-bold text-gray-500 md:ml-2">予約スタイル</span>
              <div className="flex gap-1 rounded-lg border border-gray-200 p-0.5">
                {reservationActionOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => saveReservationActionStyle(opt.value)}
                    className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                      reservationActionStyle === opt.value
                        ? 'bg-[#06C755] text-white'
                        : 'text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {reservationActionStyle === 'line' && (
                <input
                  type="url"
                  value={reservationLineUrl}
                  onChange={(e) => setReservationLineUrl(e.target.value)}
                  placeholder="予約用LINE URL（https://lin.ee/...）"
                  className="min-w-[240px] flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                />
              )}
              <button
                type="button"
                onClick={saveAndReflect}
                disabled={savingStyle}
                className="rounded-lg bg-[#06C755] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#05a847] disabled:opacity-50"
              >
                {savingStyle ? '処理中...' : reflected ? '反映済み ✓' : '保存・反映'}
              </button>
            </div>
          </div>
        </div>

        {/* 右：モバイルプレビュー */}
        {previewUrl && (
          <div className="shrink-0 hidden lg:block">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-gray-400">🔍 SEOページはこう見えます</p>
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="text-[10px] text-gray-400 hover:text-gray-600 underline"
              >
                再読込
              </button>
            </div>
            <div className="overflow-hidden rounded-[2.5rem] border-[6px] border-gray-800 bg-white shadow-2xl" style={{ width: '220px' }}>
              <div className="flex items-center justify-center gap-2 bg-gray-800 py-2">
                <div className="h-1.5 w-12 rounded-full bg-gray-600" />
              </div>
              <iframe
                key={iframeKey}
                src={previewUrl}
                width="375"
                height="667"
                style={{ zoom: 0.587, border: 'none', display: 'block' }}
                title="モバイルプレビュー"
              />
            </div>
          </div>
        )}
      </div>
    </div>

    {publicScheduleUrl && (
      <div className="px-4 pb-6 md:px-6 max-w-5xl">
        <div className="rounded-xl border border-[#06C755]/30 bg-[#06C755]/5 p-4 md:p-5">
          <p className="mb-1 text-sm font-bold text-[#06C755]">☆ COMIUの運営ポイント</p>
          <p className="mb-3 text-xs font-medium text-gray-700">イベントスケジュールのURL（LINEログイン不要）</p>
          <div className="flex items-center gap-2 mb-3">
            <span className="flex-1 truncate rounded-lg bg-white border border-gray-200 px-3 py-2 text-xs font-mono text-gray-600">
              {publicScheduleUrl}
            </span>
            <button
              type="button"
              onClick={copyPublicScheduleUrl}
              className="shrink-0 rounded-lg bg-[#06C755] px-4 py-2 text-xs font-bold text-white hover:bg-[#05a847]"
            >
              {copiedPublic ? 'コピー済み ✓' : 'コピー'}
            </button>
          </div>
          <p className="text-xs text-gray-500 leading-relaxed">
            このURLリンクを共有または公式LINEのチャットに貼ると、団体の活動スケジュールを直接共有できます！LINEログイン前でも誰でも見られ、GoogleなどのSEOにも反映されるので、SNSのプロフィール欄やホームページでの共有にもおすすめです。<br />
            また外部リンクからのアクセスが多い団体を30日間毎でカウントを行い、COMIU注目の団体！としてCOMIUからPRさせて頂いてます！
          </p>
        </div>
      </div>
    )}

    {/* 予約ページSEO設定 */}
    <div className="px-4 pb-6 md:px-6 max-w-5xl">
      <div className="rounded-xl border border-gray-200 bg-white p-4 md:p-5">
        <p className="mb-1 text-sm font-bold text-gray-700">予約ページのSEO設定</p>
        <p className="mb-4 text-xs leading-relaxed text-gray-500">
          Google検索結果に表示されるタイトル・説明文を設定できます。未入力の場合は「団体名のイベント・予約一覧」が自動で使われます。
          ※実際の検索結果表示はGoogleが決定するため保証はできません。
        </p>
        <TenantSeoTextSection
          field="eventsSeoTitle"
          title="SEOタイトル（予約ページ）"
          helpText="Google検索結果に表示されるタイトルです。最大160文字。未入力の場合は自動生成されます。"
          placeholder="例: イベント予約・開催スケジュール｜インカレサークルBELL"
          initialValue={eventsSeoTitle}
          onSaved={(v) => setEventsSeoTitle(v)}
        />
        <TenantSeoTextSection
          field="eventsSeoDescription"
          title="メタディスクリプション（予約ページ）"
          helpText="Google検索結果に表示される説明文です。最大320文字。未入力の場合は団体説明文が使われます。"
          placeholder="例: インカレサークルBELLのイベント予約ページ。交流会・バスケ・バドミントンなどの開催日程、参加料金、空き状況を確認して参加予約できます。"
          initialValue={eventsSeoDescription}
          onSaved={(v) => setEventsSeoDescription(v)}
        />
      </div>
    </div>

    {changeNotifTarget && (
      <ChangeNotificationModal
        eventId={changeNotifTarget.id}
        eventTitle={changeNotifTarget.title}
        onClose={() => setChangeNotifTarget(null)}
      />
    )}
    </>
  );
}

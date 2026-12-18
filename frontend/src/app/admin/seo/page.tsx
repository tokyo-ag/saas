'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Tenant } from '@/lib/api';
import { SITE_URL } from '@/lib/config';

type Tab = 'website' | 'events';

interface PageSeoState {
  pageId: string | null;
  rawPage: Record<string, unknown> | null;
  seoTitle: string;
  seoDescription: string;
}

interface EventsSeoState {
  seoTitle: string;
  seoDescription: string;
}

function GooglePreview({
  title,
  url,
  description,
  titlePlaceholder,
  descPlaceholder,
}: {
  title: string;
  url: string;
  description: string;
  titlePlaceholder: string;
  descPlaceholder: string;
}) {
  const displayTitle = title.trim() || titlePlaceholder;
  const displayDesc = description.trim() || descPlaceholder;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="mb-2 text-[11px] font-bold text-gray-400">Google検索結果プレビュー</p>
      <div className="max-w-[600px] space-y-0.5">
        <p className="text-[13px] font-normal text-gray-500 leading-tight">{url}</p>
        <p
          className="text-[18px] leading-snug font-normal"
          style={{ color: '#1a0dab' }}
        >
          {displayTitle.slice(0, 70)}{displayTitle.length > 70 ? '...' : ''}
        </p>
        <p className="text-[13px] text-gray-700 leading-relaxed">
          {displayDesc.slice(0, 160)}{displayDesc.length > 160 ? '...' : ''}
        </p>
      </div>
      {!title.trim() && (
        <p className="mt-2 text-[11px] text-orange-500">※ 未設定：自動生成値を表示中</p>
      )}
    </div>
  );
}

function SeoField({
  label,
  helpText,
  value,
  onChange,
  placeholder,
  maxLength,
  multiline,
}: {
  label: string;
  helpText: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  maxLength: number;
  multiline?: boolean;
}) {
  const over = value.length > maxLength;
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-bold text-gray-700">{label}</label>
      <p className="text-[11px] text-gray-500 leading-relaxed">{helpText}</p>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={3}
          maxLength={maxLength + 50}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength + 50}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
        />
      )}
      <p className={`text-right text-[11px] ${over ? 'text-red-500 font-bold' : 'text-gray-400'}`}>
        {value.length}/{maxLength}
        {over && '（超過）'}
      </p>
    </div>
  );
}

export default function AdminSeoPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [tab, setTab] = useState<Tab>('website');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'events') setTab('events');
    }
  }, []);
  const [loading, setLoading] = useState(true);

  const [pageSeo, setPageSeo] = useState<PageSeoState>({
    pageId: null,
    rawPage: null,
    seoTitle: '',
    seoDescription: '',
  });
  const [pageSeoSaved, setPageSeoSaved] = useState<PageSeoState | null>(null);
  const [pageSeoSaving, setPageSeoSaving] = useState(false);
  const [pageSeoError, setPageSeoError] = useState('');
  const [pageSeoSuccess, setPageSeoSuccess] = useState(false);

  const [eventsSeo, setEventsSeo] = useState<EventsSeoState>({ seoTitle: '', seoDescription: '' });
  const [eventsSeoSaved, setEventsSeoSaved] = useState<EventsSeoState | null>(null);
  const [eventsSeoSaving, setEventsSeoSaving] = useState(false);
  const [eventsSeoError, setEventsSeoError] = useState('');
  const [eventsSeoSuccess, setEventsSeoSuccess] = useState(false);

  useEffect(() => {
    Promise.all([api.tenant.get(), api.publicPages.list()])
      .then(([t, pages]) => {
        setTenant(t);
        setEventsSeo({
          seoTitle: (t as any).eventsSeoTitle ?? '',
          seoDescription: (t as any).eventsSeoDescription ?? '',
        });
        setEventsSeoSaved({
          seoTitle: (t as any).eventsSeoTitle ?? '',
          seoDescription: (t as any).eventsSeoDescription ?? '',
        });
        const page = pages[0] ?? null;
        if (page) {
          const ps: PageSeoState = {
            pageId: page.id,
            rawPage: page as unknown as Record<string, unknown>,
            seoTitle: page.seoTitle ?? '',
            seoDescription: page.seoDescription ?? '',
          };
          setPageSeo(ps);
          setPageSeoSaved(ps);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const tenantCode = tenant?.code ?? tenant?.id ?? '';
  const tenantName = tenant?.name ?? tenant?.lineDisplayName ?? '';
  const websiteUrl = tenantCode ? `${SITE_URL}/clubs/${tenantCode}/...` : '';
  const eventsUrl = tenantCode ? `${SITE_URL}/e/${tenantCode}` : '';

  const pageUnsaved =
    pageSeoSaved !== null &&
    (pageSeo.seoTitle !== pageSeoSaved.seoTitle || pageSeo.seoDescription !== pageSeoSaved.seoDescription);
  const eventsUnsaved =
    eventsSeoSaved !== null &&
    (eventsSeo.seoTitle !== eventsSeoSaved.seoTitle || eventsSeo.seoDescription !== eventsSeoSaved.seoDescription);

  async function savePageSeo() {
    if (!pageSeo.pageId || !pageSeo.rawPage) return;
    setPageSeoSaving(true);
    setPageSeoError('');
    setPageSeoSuccess(false);
    try {
      const updated = await api.publicPages.update(pageSeo.pageId, {
        ...(pageSeo.rawPage as any),
        seoTitle: pageSeo.seoTitle.trim(),
        seoDescription: pageSeo.seoDescription.trim(),
      });
      const next: PageSeoState = {
        pageId: updated.id,
        rawPage: updated as unknown as Record<string, unknown>,
        seoTitle: updated.seoTitle ?? '',
        seoDescription: updated.seoDescription ?? '',
      };
      setPageSeo(next);
      setPageSeoSaved(next);
      setPageSeoSuccess(true);
      setTimeout(() => setPageSeoSuccess(false), 3000);
    } catch {
      setPageSeoError('保存に失敗しました。もう一度試してください。');
    } finally {
      setPageSeoSaving(false);
    }
  }

  async function saveEventsSeo() {
    setEventsSeoSaving(true);
    setEventsSeoError('');
    setEventsSeoSuccess(false);
    try {
      await api.tenant.update({
        eventsSeoTitle: eventsSeo.seoTitle.trim(),
        eventsSeoDescription: eventsSeo.seoDescription.trim(),
      } as any);
      setEventsSeoSaved({ ...eventsSeo });
      setEventsSeoSuccess(true);
      setTimeout(() => setEventsSeoSuccess(false), 3000);
    } catch {
      setEventsSeoError('保存に失敗しました。もう一度試してください。');
    } finally {
      setEventsSeoSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-gray-400">読み込み中...</div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-6">
      <div className="mb-6">
        <h1 className="text-lg font-bold text-gray-900">SEO・AEO設定</h1>
        <p className="mt-1 text-sm text-gray-500">
          Google検索に表示されるタイトルと説明文を設定します。構造化データ・canonical・robots はシステムが自動管理します。
        </p>
      </div>

      {/* タブ */}
      <div className="mb-6 flex gap-1 rounded-xl bg-gray-100 p-1">
        {(['website', 'events'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-2 text-sm font-bold transition-all ${
              tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t === 'website' ? '団体WEBサイト' : '予約ページ'}
            {t === 'website' && pageUnsaved && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-orange-400" />
            )}
            {t === 'events' && eventsUnsaved && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-orange-400" />
            )}
          </button>
        ))}
      </div>

      {/* 団体WEBサイト */}
      {tab === 'website' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
            <p className="text-[11px] font-bold text-gray-400">対象URL</p>
            <p className="mt-0.5 break-all text-xs text-gray-600">{websiteUrl || '—'}</p>
            <Link href="/admin/public-page" className="mt-1 text-[11px] text-[#06C755] hover:underline">
              公開サイト設定を開く →
            </Link>
          </div>

          {!pageSeo.pageId && (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-700">
              団体WEBサイトがまだ作成されていません。先に「公開サイト」から設定を保存してください。
            </div>
          )}

          <SeoField
            label="SEOタイトル"
            helpText="Google検索に表示されるページタイトルです。未設定の場合は団体名・エリア・カテゴリから自動生成されます。推奨：32〜70文字"
            value={pageSeo.seoTitle}
            onChange={(v) => setPageSeo((p) => ({ ...p, seoTitle: v }))}
            placeholder={`例: 東京の社会人バドミントンサークル${tenantName}｜初心者・1人参加歓迎`}
            maxLength={160}
          />

          <SeoField
            label="メタディスクリプション"
            helpText="Google検索に表示される説明文です。未設定の場合は団体紹介文から自動生成されます。推奨：80〜160文字"
            value={pageSeo.seoDescription}
            onChange={(v) => setPageSeo((p) => ({ ...p, seoDescription: v }))}
            placeholder={`例: ${tenantName}は東京都内で活動するサークルです。初心者・経験者・1人参加歓迎。`}
            maxLength={300}
            multiline
          />

          <GooglePreview
            title={pageSeo.seoTitle}
            url={websiteUrl}
            description={pageSeo.seoDescription}
            titlePlaceholder={`${tenantName}（自動生成）`}
            descPlaceholder="団体紹介文から自動生成されます"
          />

          {pageUnsaved && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-700">
              未保存の変更があります。保存ボタンを押してください。
            </div>
          )}

          {pageSeoError && (
            <p className="text-sm text-red-600">{pageSeoError}</p>
          )}

          <button
            type="button"
            onClick={savePageSeo}
            disabled={pageSeoSaving || !pageSeo.pageId}
            className="w-full rounded-xl bg-[#06C755] py-3 text-sm font-bold text-white hover:bg-[#05a847] disabled:opacity-50 transition-colors"
          >
            {pageSeoSaving ? '保存中...' : pageSeoSuccess ? '保存しました ✓' : '団体WEBサイトのSEOを保存する'}
          </button>
        </div>
      )}

      {/* 予約ページ */}
      {tab === 'events' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
            <p className="text-[11px] font-bold text-gray-400">対象URL</p>
            <p className="mt-0.5 break-all text-xs text-gray-600">{eventsUrl || '—'}</p>
            <Link href="/admin/events" className="mt-1 text-[11px] text-[#06C755] hover:underline">
              予約ページ設定を開く →
            </Link>
          </div>

          <SeoField
            label="SEOタイトル"
            helpText="予約一覧ページのGoogle検索タイトルです。団体WEBサイトとは独立した設定です。未設定の場合は自動生成されます。推奨：32〜70文字"
            value={eventsSeo.seoTitle}
            onChange={(v) => setEventsSeo((p) => ({ ...p, seoTitle: v }))}
            placeholder="例: イベント予約・開催スケジュール｜サークル名"
            maxLength={160}
          />

          <SeoField
            label="メタディスクリプション"
            helpText="予約一覧ページの検索説明文です。未設定の場合は団体紹介文が使われます。推奨：80〜160文字"
            value={eventsSeo.seoDescription}
            onChange={(v) => setEventsSeo((p) => ({ ...p, seoDescription: v }))}
            placeholder="例: サークル名のイベント予約ページ。開催日程・参加料金・空き状況を確認してイベントへの参加予約ができます。"
            maxLength={300}
            multiline
          />

          <GooglePreview
            title={eventsSeo.seoTitle}
            url={eventsUrl}
            description={eventsSeo.seoDescription}
            titlePlaceholder={`${tenantName}のイベント・予約一覧（自動生成）`}
            descPlaceholder="団体紹介文から自動生成されます"
          />

          {eventsUnsaved && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-700">
              未保存の変更があります。保存ボタンを押してください。
            </div>
          )}

          {eventsSeoError && (
            <p className="text-sm text-red-600">{eventsSeoError}</p>
          )}

          <button
            type="button"
            onClick={saveEventsSeo}
            disabled={eventsSeoSaving}
            className="w-full rounded-xl bg-[#06C755] py-3 text-sm font-bold text-white hover:bg-[#05a847] disabled:opacity-50 transition-colors"
          >
            {eventsSeoSaving ? '保存中...' : eventsSeoSuccess ? '保存しました ✓' : '予約ページのSEOを保存する'}
          </button>
        </div>
      )}

      <div className="mt-8 rounded-xl border border-gray-100 bg-gray-50 p-4 text-[11px] text-gray-400 leading-relaxed">
        <p className="font-bold mb-1">注意事項</p>
        <ul className="list-disc ml-4 space-y-0.5">
          <li>検索結果への反映にはGoogleのインデックス更新（数日〜数週間）が必要です</li>
          <li>Google Search Consoleでインデックスリクエストを送ると反映が早まることがあります</li>
          <li>実際の検索表示はGoogleの判断によるため保証できません</li>
          <li>構造化データ・canonical・robots タグはシステムが自動管理します</li>
        </ul>
      </div>
    </div>
  );
}

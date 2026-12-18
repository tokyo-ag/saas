'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Tenant } from '@/lib/api';
import { SITE_URL } from '@/lib/config';

type Tab = 'website' | 'events' | 'reviews';

interface PageSeoState {
  pageId: string | null;
  rawPage: Record<string, unknown> | null;
  seoTitle: string;
  seoDescription: string;
  slug: string;
}

interface EventsSeoState {
  seoTitle: string;
  seoDescription: string;
}

interface ReviewsSeoState {
  seoDescription: string;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '-')
    .replace(/[^\w\-\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff\u3400-\u4dbf]/g, '')
    .replace(/--+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function CopyableUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    if (!url) return;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }
  return (
    <div className="flex items-center gap-2 mt-1">
      <span className="flex-1 truncate rounded-lg bg-white border border-gray-200 px-3 py-2 text-xs font-mono text-gray-600">
        {url || '—'}
      </span>
      {url && (
        <button
          type="button"
          onClick={copy}
          className="shrink-0 rounded-lg bg-gray-700 px-3 py-2 text-xs font-bold text-white hover:bg-gray-800 transition-colors"
        >
          {copied ? 'コピー済 ✓' : 'コピー'}
        </button>
      )}
    </div>
  );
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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const t = params.get('tab');
      if (t === 'events') setTab('events');
      else if (t === 'reviews') setTab('reviews');
    }
  }, []);

  // 団体WEBサイト
  const [pageSeo, setPageSeo] = useState<PageSeoState>({
    pageId: null, rawPage: null, seoTitle: '', seoDescription: '', slug: '',
  });
  const [pageSeoSaved, setPageSeoSaved] = useState<PageSeoState | null>(null);
  const [pageSeoSaving, setPageSeoSaving] = useState(false);
  const [pageSeoError, setPageSeoError] = useState('');
  const [pageSeoSuccess, setPageSeoSuccess] = useState(false);

  // 予約ページ
  const [eventsSeo, setEventsSeo] = useState<EventsSeoState>({ seoTitle: '', seoDescription: '' });
  const [eventsSeoSaved, setEventsSeoSaved] = useState<EventsSeoState | null>(null);
  const [eventsSeoSaving, setEventsSeoSaving] = useState(false);
  const [eventsSeoError, setEventsSeoError] = useState('');
  const [eventsSeoSuccess, setEventsSeoSuccess] = useState(false);

  // 口コミ
  const [reviewsSeo, setReviewsSeo] = useState<ReviewsSeoState>({ seoDescription: '' });
  const [reviewsSeoSaved, setReviewsSeoSaved] = useState<ReviewsSeoState | null>(null);
  const [reviewsSeoSaving, setReviewsSeoSaving] = useState(false);
  const [reviewsSeoError, setReviewsSeoError] = useState('');
  const [reviewsSeoSuccess, setReviewsSeoSuccess] = useState(false);
  const [reviewStats, setReviewStats] = useState<{ sent: number; failed: number; reviewCount: number } | null>(null);

  useEffect(() => {
    Promise.all([
      api.tenant.get(),
      api.publicPages.list(),
      api.tenant.reviewCollectStats().catch(() => null),
    ])
      .then(([t, pages, stats]) => {
        setTenant(t);
        setEventsSeo({
          seoTitle: (t as any).eventsSeoTitle ?? '',
          seoDescription: (t as any).eventsSeoDescription ?? '',
        });
        setEventsSeoSaved({
          seoTitle: (t as any).eventsSeoTitle ?? '',
          seoDescription: (t as any).eventsSeoDescription ?? '',
        });
        const revDesc = (t as any).reviewsSeoDescription ?? '';
        setReviewsSeo({ seoDescription: revDesc });
        setReviewsSeoSaved({ seoDescription: revDesc });
        if (stats) setReviewStats(stats);
        const page = pages[0] ?? null;
        if (page) {
          const ps: PageSeoState = {
            pageId: page.id,
            rawPage: page as unknown as Record<string, unknown>,
            seoTitle: page.seoTitle ?? '',
            seoDescription: page.seoDescription ?? '',
            slug: (page as any).slug ?? '',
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
  const currentSlug = pageSeo.slug || slugify(tenantName) || tenantCode;
  const websiteUrl = tenantCode ? `${SITE_URL}/clubs/${tenantCode}/${currentSlug}` : '';
  const eventsUrl = tenantCode ? `${SITE_URL}/e/${tenantCode}` : '';
  const reviewsUrl = tenantCode ? `${SITE_URL}/clubs/${tenantCode}/reviews` : '';

  const pageUnsaved =
    pageSeoSaved !== null &&
    (pageSeo.seoTitle !== pageSeoSaved.seoTitle ||
      pageSeo.seoDescription !== pageSeoSaved.seoDescription ||
      pageSeo.slug !== pageSeoSaved.slug);
  const eventsUnsaved =
    eventsSeoSaved !== null &&
    (eventsSeo.seoTitle !== eventsSeoSaved.seoTitle || eventsSeo.seoDescription !== eventsSeoSaved.seoDescription);
  const reviewsUnsaved =
    reviewsSeoSaved !== null && reviewsSeo.seoDescription !== reviewsSeoSaved.seoDescription;

  const slugChanged = pageSeoSaved !== null && pageSeo.slug !== pageSeoSaved.slug && pageSeoSaved.slug !== '';

  async function savePageSeo() {
    if (!pageSeo.pageId || !pageSeo.rawPage) return;
    setPageSeoSaving(true);
    setPageSeoError('');
    setPageSeoSuccess(false);
    try {
      const nextSlug = slugify(pageSeo.slug) || currentSlug;
      const updated = await api.publicPages.update(pageSeo.pageId, {
        ...(pageSeo.rawPage as any),
        seoTitle: pageSeo.seoTitle.trim(),
        seoDescription: pageSeo.seoDescription.trim(),
        slug: nextSlug,
      });
      const next: PageSeoState = {
        pageId: updated.id,
        rawPage: updated as unknown as Record<string, unknown>,
        seoTitle: updated.seoTitle ?? '',
        seoDescription: updated.seoDescription ?? '',
        slug: (updated as any).slug ?? '',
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

  async function saveReviewsSeo() {
    setReviewsSeoSaving(true);
    setReviewsSeoError('');
    setReviewsSeoSuccess(false);
    try {
      await api.tenant.update({
        reviewsSeoDescription: reviewsSeo.seoDescription.trim(),
      } as any);
      setReviewsSeoSaved({ ...reviewsSeo });
      setReviewsSeoSuccess(true);
      setTimeout(() => setReviewsSeoSuccess(false), 3000);
    } catch {
      setReviewsSeoError('保存に失敗しました。もう一度試してください。');
    } finally {
      setReviewsSeoSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-gray-400">読み込み中...</div>
      </div>
    );
  }

  const tabs: { key: Tab; label: string; unsaved: boolean }[] = [
    { key: 'website', label: '団体WEBサイト', unsaved: pageUnsaved },
    { key: 'events', label: '予約ページ', unsaved: eventsUnsaved },
    { key: 'reviews', label: '口コミ', unsaved: reviewsUnsaved },
  ];

  const collectionRate =
    reviewStats && reviewStats.sent > 0
      ? Math.round((reviewStats.reviewCount / reviewStats.sent) * 100)
      : null;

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
        {tabs.map(({ key, label, unsaved }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex-1 rounded-lg py-2 text-sm font-bold transition-all ${
              tab === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {label}
            {unsaved && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-orange-400" />
            )}
          </button>
        ))}
      </div>

      {/* 団体WEBサイト */}
      {tab === 'website' && (
        <div className="space-y-5">
          {/* URL */}
          <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
            <p className="text-[11px] font-bold text-gray-400">公開URL</p>
            <CopyableUrl url={websiteUrl} />
            <Link href="/admin/public-page" className="mt-2 inline-block text-[11px] text-[#06C755] hover:underline">
              公開サイト設定を開く →
            </Link>
          </div>

          {/* slug変更 */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700">URL末尾（スラッグ）</label>
            <p className="text-[11px] text-gray-500 leading-relaxed">
              団体WEBサイトのURLの末尾部分です。変更すると旧URLは新URLに自動転送（308リダイレクト）されます。
            </p>
            <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2">
              <span className="shrink-0 text-xs text-gray-400">/clubs/{tenantCode}/</span>
              <input
                type="text"
                value={pageSeo.slug}
                onChange={(e) => setPageSeo((p) => ({ ...p, slug: e.target.value }))}
                onBlur={(e) => setPageSeo((p) => ({ ...p, slug: slugify(e.target.value) }))}
                placeholder={slugify(tenantName) || tenantCode}
                className="flex-1 min-w-0 text-xs focus:outline-none"
              />
            </div>
            {slugChanged && (
              <p className="text-[11px] text-orange-600">
                ⚠ URLが変更されます。旧URLは308リダイレクトで引き継がれます。
              </p>
            )}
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

          {pageSeoError && <p className="text-sm text-red-600">{pageSeoError}</p>}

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
            <p className="text-[11px] font-bold text-gray-400">公開URL（変更不可）</p>
            <CopyableUrl url={eventsUrl} />
            <Link href="/admin/events" className="mt-2 inline-block text-[11px] text-[#06C755] hover:underline">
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

          {eventsSeoError && <p className="text-sm text-red-600">{eventsSeoError}</p>}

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

      {/* 口コミ */}
      {tab === 'reviews' && (
        <div className="space-y-5">
          {/* 口コミページURL */}
          <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
            <p className="text-[11px] font-bold text-gray-400">口コミ公開URL（変更不可）</p>
            <CopyableUrl url={reviewsUrl} />
            <Link href="/admin/reviews" className="mt-2 inline-block text-[11px] text-[#06C755] hover:underline">
              口コミ管理を開く →
            </Link>
          </div>

          {/* 口コミ統計 */}
          {reviewStats !== null && (
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="mb-3 text-xs font-bold text-gray-700">口コミ収集状況</p>
              <div className="flex flex-wrap gap-3">
                <div className="rounded-lg bg-gray-50 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-gray-400">口コミ投稿数</p>
                  <p className="text-xl font-bold text-gray-900">{reviewStats.reviewCount}</p>
                </div>
                <div className="rounded-lg bg-gray-50 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-gray-400">送信済みLINE</p>
                  <p className="text-xl font-bold text-gray-900">{reviewStats.sent}</p>
                </div>
                {collectionRate !== null && (
                  <div className="rounded-lg bg-[#06C755]/10 px-4 py-2.5 text-center">
                    <p className="text-[11px] text-gray-400">回収率</p>
                    <p className="text-xl font-bold text-[#06C755]">{collectionRate}%</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 構造化データ状況 */}
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-1 text-xs font-bold text-gray-700">構造化データ（JSON-LD）</p>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-gray-600">
                <span className="text-[#06C755] font-bold">✓</span>
                <span>WebPage — 口コミページのエンティティ情報</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-600">
                <span className="text-[#06C755] font-bold">✓</span>
                <span>Organization — 団体エンティティ（サイト全体で共通）</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <span className="font-bold">—</span>
                <span>AggregateRating・Reviewタグ — Googleガイドライン上、自己申告型の評価には不使用</span>
              </div>
            </div>
          </div>

          {/* SEOディスクリプション */}
          <SeoField
            label="口コミページのメタディスクリプション"
            helpText="口コミページのGoogle検索説明文です。未設定の場合は団体紹介文が使われます。推奨：80〜160文字"
            value={reviewsSeo.seoDescription}
            onChange={(v) => setReviewsSeo((p) => ({ ...p, seoDescription: v }))}
            placeholder={`例: ${tenantName}の口コミ・評判ページ。参加者のリアルな体験談を掲載しています。`}
            maxLength={300}
            multiline
          />

          <GooglePreview
            title=""
            url={reviewsUrl}
            description={reviewsSeo.seoDescription}
            titlePlaceholder={`${tenantName}の口コミ・評判（自動生成）`}
            descPlaceholder="団体紹介文から自動生成されます"
          />

          {reviewsUnsaved && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-700">
              未保存の変更があります。保存ボタンを押してください。
            </div>
          )}

          {reviewsSeoError && <p className="text-sm text-red-600">{reviewsSeoError}</p>}

          <button
            type="button"
            onClick={saveReviewsSeo}
            disabled={reviewsSeoSaving}
            className="w-full rounded-xl bg-[#06C755] py-3 text-sm font-bold text-white hover:bg-[#05a847] disabled:opacity-50 transition-colors"
          >
            {reviewsSeoSaving ? '保存中...' : reviewsSeoSuccess ? '保存しました ✓' : '口コミページのSEOを保存する'}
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
'use client';

import { useEffect, useState } from 'react';
import { api, AdminTenantReview, Tenant, formatDate } from '@/lib/api';
import { SITE_URL } from '@/lib/config';

const TIMING_OPTIONS = [
  { label: '翌日19:00', value: 'next_19' },
  { label: '翌日12:00', value: 'next_noon' },
  { label: 'イベント後1時間', value: '1h' },
  { label: 'イベント後3時間', value: '3h' },
];

function LinePreview({ template, buttonText }: { template: string; buttonText: string }) {
  const displayText = template || '先日はイベントにご参加いただきありがとうございました！\nよろしければ、ぜひ感想を教えてください😊';
  const displayBtn = buttonText || '感想を書く';
  return (
    <div className="rounded-xl bg-[#87CEEB]/20 p-3">
      <p className="mb-1 text-[10px] font-bold text-gray-400">LINEプレビュー（イメージ）</p>
      <div className="inline-block max-w-[220px] rounded-xl rounded-tl-none bg-white px-3 py-2.5 shadow-sm">
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-gray-800">{displayText}</p>
        <div className="mt-2 rounded-lg border border-[#06C755] px-3 py-1.5 text-center text-xs font-bold text-[#06C755]">
          {displayBtn}
        </div>
      </div>
    </div>
  );
}

function TenantReviewSection({
  rows,
  loading,
  error,
  onDelete,
}: {
  rows: AdminTenantReview[];
  loading: boolean;
  error: string;
  onDelete: (row: AdminTenantReview) => void;
}) {
  return (
    <div className="mb-8">
      <div className="mb-3">
        <h2 className="text-sm font-bold text-gray-800">サイト全体の口コミ</h2>
        <p className="mt-1 text-xs text-gray-400">LINE連携済みのメンバーが投稿すると、自動で公開サイトの「口コミ」セクションに表示されます。不適切な投稿は削除してください。</p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400">読み込み中...</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-400">
          まだ口コミはありません
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="divide-y divide-gray-100">
            {rows.map((row) => (
              <article key={row.id} className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between md:p-6">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{row.content}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-400">
                    <span>{row.member.name ?? '未入力'}</span>
                    {row.member.grade && <span>{row.member.grade}</span>}
                    <span>{formatDate(row.createdAt)}</span>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => onDelete(row)}
                    className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-bold text-red-500 hover:bg-red-50"
                  >
                    削除
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


export default function AdminReviewsPage() {
  const [rows, setRows] = useState<AdminTenantReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tenantCode, setTenantCode] = useState('');
  const [copied, setCopied] = useState(false);

  // 口コミ自動回収設定
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [rcEnabled, setRcEnabled] = useState(false);
  const [rcTiming, setRcTiming] = useState('next_19');
  const [rcTemplate, setRcTemplate] = useState('');
  const [rcButtonText, setRcButtonText] = useState('');
  const [savingRc, setSavingRc] = useState(false);
  const [rcSaved, setRcSaved] = useState(false);

  // 統計
  const [stats, setStats] = useState<{ sent: number; failed: number; reviewCount: number } | null>(null);

  useEffect(() => {
    let active = true;
    api.tenant.reviews()
      .then((data) => { if (active) setRows(data); })
      .catch((err) => { if (active) setError(err?.message ?? 'サイト全体の口コミの読み込みに失敗しました'); })
      .finally(() => { if (active) setLoading(false); });
    api.tenant.get().then((t) => {
      if (!active) return;
      setTenant(t);
      setTenantCode(t.code ?? t.id);
      setRcEnabled(t.reviewCollectEnabled ?? false);
      setRcTiming(t.reviewCollectTiming ?? 'next_19');
      setRcTemplate(t.reviewCollectTemplate ?? '');
      setRcButtonText(t.reviewCollectButtonText ?? '');
    }).catch(() => {});
    api.tenant.reviewCollectStats().then((s) => { if (active) setStats(s); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const publicReviewsUrl = tenantCode ? `${SITE_URL}/clubs/${tenantCode}/reviews` : '';

  function copyPublicReviewsUrl() {
    if (!publicReviewsUrl) return;
    navigator.clipboard.writeText(publicReviewsUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function saveReviewCollect() {
    setSavingRc(true);
    try {
      const updated = await api.tenant.update({
        reviewCollectEnabled: rcEnabled,
        reviewCollectTiming: rcTiming,
        reviewCollectTemplate: rcTemplate || undefined,
        reviewCollectButtonText: rcButtonText || undefined,
      });
      setTenant(updated);
      setRcSaved(true);
      setTimeout(() => setRcSaved(false), 2500);
    } catch {
      setError('口コミ回収設定の保存に失敗しました');
    } finally {
      setSavingRc(false);
    }
  }

  async function handleDelete(row: AdminTenantReview) {
    if (!confirm('この口コミを削除しますか？元に戻せません。')) return;
    try {
      await api.tenant.deleteReview(row.id);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
    } catch {
      setError('口コミの削除に失敗しました');
    }
  }

  const collectionRate =
    stats && stats.sent > 0
      ? Math.round((stats.reviewCount / stats.sent) * 100)
      : null;

  return (
    <div className="px-4 py-4 md:px-6 md:py-6 max-w-3xl">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-900 md:text-2xl">口コミ</h1>
      </div>

      {publicReviewsUrl && (
        <div className="mb-5 rounded-xl border border-gray-200 bg-gray-50 p-4 md:p-5">
          <p className="mb-3 text-xs font-medium text-gray-700">公開用の口コミURL（LINEログイン不要・SEO対象）</p>
          <div className="flex items-center gap-2">
            <span className="flex-1 truncate rounded-lg bg-white border border-gray-200 px-3 py-2 text-xs font-mono text-gray-600">
              {publicReviewsUrl}
            </span>
            <button
              type="button"
              onClick={copyPublicReviewsUrl}
              className="shrink-0 rounded-lg bg-gray-700 px-4 py-2 text-xs font-bold text-white hover:bg-gray-800"
            >
              {copied ? 'コピー済み ✓' : 'コピー'}
            </button>
          </div>
          <p className="mt-3 text-xs text-gray-500 leading-relaxed">
            公開中の口コミだけをまとめた専用ページです。「団体名 + 評判」「団体名 + 口コミ」などの検索でも見つけてもらえるよう、SEOにも対応しています。
          </p>
        </div>
      )}

      {/* ── 口コミ自動回収設定 ── */}
      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4 md:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">口コミ自動回収</h2>
            <p className="mt-0.5 text-xs text-gray-400">イベント終了後に参加者へ口コミ投稿を促すLINEを自動送信します（テナント全体のデフォルト設定）</p>
          </div>
          <button
            type="button"
            onClick={() => setRcEnabled((v) => !v)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${rcEnabled ? 'bg-[#06C755]' : 'bg-gray-300'}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${rcEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {/* 統計バッジ */}
        {stats !== null && (
          <div className="mb-4 flex flex-wrap gap-3">
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-center">
              <p className="text-[11px] text-gray-400">送信済み</p>
              <p className="text-lg font-bold text-gray-900">{stats.sent}</p>
            </div>
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-center">
              <p className="text-[11px] text-gray-400">送信失敗</p>
              <p className={`text-lg font-bold ${stats.failed > 0 ? 'text-red-500' : 'text-gray-900'}`}>{stats.failed}</p>
            </div>
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-center">
              <p className="text-[11px] text-gray-400">口コミ投稿数</p>
              <p className="text-lg font-bold text-gray-900">{stats.reviewCount}</p>
            </div>
            {collectionRate !== null && (
              <div className="rounded-lg bg-[#06C755]/10 px-3 py-2 text-center">
                <p className="text-[11px] text-gray-400">回収率</p>
                <p className="text-lg font-bold text-[#06C755]">{collectionRate}%</p>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          {/* 送信タイミング */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">送信タイミング（デフォルト）</label>
            <div className="flex flex-wrap gap-1 rounded-lg border border-gray-200 p-0.5 w-fit">
              {TIMING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRcTiming(opt.value)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-bold transition ${
                    rcTiming === opt.value ? 'bg-[#06C755] text-white' : 'text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* LINE配信文章 */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">LINE配信文章</label>
            <textarea
              rows={3}
              value={rcTemplate}
              onChange={(e) => setRcTemplate(e.target.value)}
              placeholder={'先日はイベントにご参加いただきありがとうございました！\nよろしければ、ぜひ感想を教えてください😊'}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
            />
            <p className="mt-1 text-[11px] text-gray-400">空欄の場合はデフォルトのテキストが使用されます</p>
          </div>

          {/* ボタン文言 */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">ボタン文言</label>
            <input
              value={rcButtonText}
              onChange={(e) => setRcButtonText(e.target.value)}
              placeholder="感想を書く"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
            />
          </div>

          {/* プレビュー */}
          <LinePreview template={rcTemplate} buttonText={rcButtonText} />

          {/* 保存ボタン */}
          <button
            type="button"
            disabled={savingRc}
            onClick={saveReviewCollect}
            className="w-full rounded-lg bg-[#06C755] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#05a847] disabled:opacity-50 sm:w-auto"
          >
            {savingRc ? '保存中...' : rcSaved ? '保存しました ✓' : '保存'}
          </button>
        </div>
      </div>

      <TenantReviewSection
        rows={rows}
        loading={loading}
        error={error}
        onDelete={handleDelete}
      />
    </div>
  );
}

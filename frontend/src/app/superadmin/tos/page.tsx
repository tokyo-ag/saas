'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, TosVersion, TosConsentRecord } from '@/lib/api';
import { revalidateTosPage } from './actions';

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('ja-JP', {
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
}

type Tab = '規約バージョン' | '同意概況' | '団体別履歴';
const TABS: Tab[] = ['規約バージョン', '同意概況', '団体別履歴'];

function StatusBadge({ status, isCurrent }: { status: string; isCurrent: boolean }) {
  if (isCurrent) return <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">現行</span>;
  if (status === 'PUBLISHED') return <span className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">公開</span>;
  return <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">下書き</span>;
}

// ─── プレビューモーダル ───────────────────────────────────────────────────────

function PreviewModal({ title, content, onClose }: { title: string; content: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60">
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl mx-4 max-h-[90vh] flex flex-col">
        <div className="mb-4 flex items-center justify-between flex-shrink-0">
          <h2 className="text-base font-bold text-gray-900">プレビュー: {title}</h2>
          <button onClick={onClose} className="text-xs text-gray-400 hover:text-gray-600">閉じる</button>
        </div>
        <div className="overflow-y-auto rounded-lg bg-gray-50 border border-gray-200 p-4 flex-1">
          <pre className="text-xs text-gray-800 whitespace-pre-wrap leading-relaxed">{content}</pre>
        </div>
      </div>
    </div>
  );
}

// ─── 新規作成モーダル ─────────────────────────────────────────────────────────

function CreateVersionModal({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ version: '', title: 'COMIU PAY 利用規約', content: '', changeNote: '', effectiveAt: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  async function handleSave() {
    if (!form.version.trim() || !form.content.trim()) return;
    setSaving(true);
    setError('');
    try {
      await api.superadminTos.createVersion(form);
      onCreated();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '作成に失敗しました');
      setSaving(false);
    }
  }

  return (
    <>
      {showPreview && (
        <PreviewModal title={form.title || '（タイトル未入力）'} content={form.content || '（本文未入力）'} onClose={() => setShowPreview(false)} />
      )}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
        <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl mx-4 max-h-[90vh] overflow-y-auto">
          <h2 className="mb-4 text-base font-bold text-gray-900">新規バージョン作成</h2>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">バージョン番号 <span className="text-red-500">*</span></label>
              <input type="text" placeholder="例: 1.0, 2024-01" value={form.version}
                onChange={(e) => setForm((p) => ({ ...p, version: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">タイトル <span className="text-red-500">*</span></label>
              <input type="text" value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">施行日（任意）</label>
              <input type="date" value={form.effectiveAt}
                onChange={(e) => setForm((p) => ({ ...p, effectiveAt: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none" />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-gray-700">規約本文 <span className="text-red-500">*</span></label>
                <button type="button" onClick={() => setShowPreview(true)}
                  className="text-xs text-blue-600 hover:underline">プレビュー</button>
              </div>
              <textarea rows={12} value={form.content}
                onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:border-gray-500 focus:outline-none" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">変更メモ（任意）</label>
              <input type="text" value={form.changeNote}
                onChange={(e) => setForm((p) => ({ ...p, changeNote: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none" />
            </div>
          </div>
          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
          <div className="mt-4 flex gap-3">
            <button onClick={onCancel} className="flex-1 rounded-lg border border-gray-300 bg-white py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              キャンセル
            </button>
            <button onClick={handleSave} disabled={saving || !form.version.trim() || !form.content.trim()}
              className="flex-1 rounded-lg bg-gray-900 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50">
              {saving ? '作成中...' : '下書きとして保存'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── バージョン詳細モーダル ───────────────────────────────────────────────────

function VersionDetail({
  version, onClose, onRefresh,
}: {
  version: TosVersion;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [publishing, setPublishing] = useState(false);
  const [settingCurrent, setSettingCurrent] = useState(false);
  const [togglingRe, setTogglingRe] = useState(false);
  const [current, setCurrent] = useState(version);
  const [error, setError] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [revalidating, setRevalidating] = useState(false);

  async function handlePublish() {
    setPublishing(true);
    setError('');
    try {
      await api.superadminTos.publishVersion(current.id);
      setRevalidating(true);
      await revalidateTosPage();
      setRevalidating(false);
      onRefresh();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '公開に失敗しました');
      setPublishing(false);
    }
  }

  async function handleSetCurrent() {
    setSettingCurrent(true);
    setError('');
    try {
      await api.superadminTos.setCurrentVersion(current.id);
      setRevalidating(true);
      await revalidateTosPage();
      setRevalidating(false);
      onRefresh();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '現行設定に失敗しました');
      setSettingCurrent(false);
    }
  }

  async function handleToggleRequiresRe(value: boolean) {
    setTogglingRe(true);
    setError('');
    try {
      const updated = await api.superadminTos.setRequiresRe(current.id, value);
      setCurrent(updated);
      onRefresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '再同意設定の変更に失敗しました');
    } finally {
      setTogglingRe(false);
    }
  }

  return (
    <>
      {showPreview && (
        <PreviewModal title={current.title} content={current.content} onClose={() => setShowPreview(false)} />
      )}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
        <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl mx-4 max-h-[90vh] overflow-y-auto">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-gray-900">
              {current.title} <span className="text-sm text-gray-500">v{current.version}</span>
            </h2>
            <StatusBadge status={current.status} isCurrent={current.isCurrent} />
          </div>

          <div className="mb-4 space-y-1 text-xs text-gray-500">
            <p>作成日時: {formatDate(current.createdAt)}</p>
            {current.effectiveAt && <p>施行日: {new Date(current.effectiveAt).toLocaleDateString('ja-JP')}</p>}
            {current.changeNote && <p>変更メモ: {current.changeNote}</p>}
            <p>コンテンツハッシュ(SHA-256): <span className="font-mono break-all">{current.contentHash}</span></p>
          </div>

          {/* 規約本文プレビュー */}
          <div className="mb-4">
            <div className="mb-1 flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">規約本文</p>
              <button onClick={() => setShowPreview(true)} className="text-xs text-blue-600 hover:underline">
                全画面プレビュー
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto rounded-lg bg-gray-50 border border-gray-200 p-3">
              <pre className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed">{current.content}</pre>
            </div>
          </div>

          {/* 公開済み規約の再同意設定 */}
          {current.status === 'PUBLISHED' && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-gray-200 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-800">既存テナントに再同意を必須にする</p>
                <p className="text-xs text-gray-500 mt-0.5">ONにすると未同意テナントへのバナー表示が有効になります</p>
              </div>
              <button
                role="switch"
                aria-checked={current.requiresRe}
                disabled={togglingRe}
                onClick={() => handleToggleRequiresRe(!current.requiresRe)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                  current.requiresRe ? 'bg-gray-900' : 'bg-gray-200'
                }`}
              >
                <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  current.requiresRe ? 'translate-x-5' : 'translate-x-0'
                }`} />
              </button>
            </div>
          )}

          {error && <p className="mb-3 text-xs text-red-600">{error}</p>}
          {revalidating && <p className="mb-3 text-xs text-blue-600">公開ページのキャッシュを再検証中...</p>}

          <div className="flex flex-wrap gap-2">
            {current.status === 'DRAFT' && (
              <button onClick={handlePublish} disabled={publishing}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                {publishing ? '公開中...' : '公開する'}
              </button>
            )}
            {current.status === 'PUBLISHED' && !current.isCurrent && (
              <button onClick={handleSetCurrent} disabled={settingCurrent}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">
                {settingCurrent ? '設定中...' : '現行バージョンに設定'}
              </button>
            )}
            <button onClick={onClose} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              閉じる
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── 団体別同意履歴タブ ───────────────────────────────────────────────────────

function TenantConsentHistory() {
  const [tenantId, setTenantId] = useState('');
  const [searching, setSearching] = useState(false);
  const [records, setRecords] = useState<TosConsentRecord[] | null>(null);
  const [error, setError] = useState('');

  async function handleSearch() {
    if (!tenantId.trim()) return;
    setSearching(true);
    setError('');
    setRecords(null);
    try {
      const r = await api.superadminTos.listConsents(tenantId.trim());
      setRecords(r);
    } catch {
      setError('同意履歴の取得に失敗しました');
    } finally {
      setSearching(false);
    }
  }

  return (
    <div>
      <p className="mb-3 text-sm text-gray-600">テナントIDを入力して同意履歴を検索します。</p>
      <div className="mb-4 flex gap-2">
        <input
          type="text"
          value={tenantId}
          onChange={(e) => setTenantId(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
          placeholder="テナントID"
          className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none"
        />
        <button onClick={handleSearch} disabled={searching || !tenantId.trim()}
          className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50">
          {searching ? '検索中...' : '検索'}
        </button>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {records !== null && (
        records.length === 0 ? (
          <p className="text-sm text-gray-400">このテナントの同意履歴はありません。</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-gray-500">{records.length}件の同意履歴</p>
            {records.map((r) => (
              <div key={r.id} className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-gray-900">{r.adminEmail}</p>
                  <p className="text-xs text-gray-500">{formatDate(r.agreedAt)}</p>
                </div>
                <div className="space-y-1 text-xs text-gray-500">
                  <p>管理者ID: <span className="font-mono">{r.adminAccountId}</span></p>
                  <p>規約バージョンID: <span className="font-mono">{r.tosVersionId}</span></p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[
                      { key: 'consentTerms', label: '規約同意' },
                      { key: 'consentExternal', label: '外部依存' },
                      { key: 'consentRisk', label: 'リスク' },
                      { key: 'consentFee', label: '手数料' },
                    ].map(({ key, label }) => (
                      <span key={key} className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        r[key as keyof TosConsentRecord] ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {label}: {r[key as keyof TosConsentRecord] ? '✓' : '✗'}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

type ConsentOverview = {
  currentVersion: { id: string; version: string; title: string; requiresRe: boolean; effectiveAt: string | null; contentHash: string } | null;
  consentedCount: number;
  requireReconsentNeeded: boolean;
  recentConsents: Array<{ tenantId: string; adminEmail: string; agreedAt: string; tosVersion: { version: string; title: string } }>;
};

export default function TosManagementPage() {
  const [tab, setTab] = useState<Tab>('規約バージョン');
  const [versions, setVersions] = useState<TosVersion[]>([]);
  const [overview, setOverview] = useState<ConsentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<TosVersion | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const [v, o] = await Promise.all([
        api.superadminTos.listVersions(),
        api.superadminTos.consentOverview(),
      ]);
      setVersions(v);
      setOverview(o as ConsentOverview);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, []);

  return (
    <div className="px-4 py-6 md:px-6 md:py-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <Link href="/superadmin" className="text-xs text-gray-400 hover:text-gray-600">← スーパー管理者</Link>
            <h1 className="mt-1 text-xl font-bold text-gray-900">COMIU PAY 利用規約管理</h1>
          </div>
          <button onClick={() => setShowCreate(true)}
            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700">
            新規作成
          </button>
        </div>

        <div className="mb-6 flex gap-1 border-b border-gray-200">
          {TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                tab === t ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}>
              {t}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-sm text-gray-400">読み込み中...</p>
        ) : tab === '規約バージョン' ? (
          <div className="space-y-3">
            {versions.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
                <p className="text-sm font-medium text-amber-800">規約バージョンがありません</p>
                <p className="mt-1 text-xs text-amber-700">「新規作成」から規約下書きを作成してください。現行バージョンを設定するまで、新規Stripe連携の同意チェックは無効です。</p>
              </div>
            ) : (
              versions.map((v) => (
                <button key={v.id} onClick={() => setSelected(v)}
                  className="w-full rounded-xl border border-gray-200 bg-white p-4 text-left hover:border-gray-400 transition-colors">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {v.title} <span className="text-gray-500">v{v.version}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">{formatDate(v.createdAt)}</p>
                      {v.changeNote && <p className="mt-0.5 text-xs text-gray-400">{v.changeNote}</p>}
                      {v.requiresRe && v.status === 'PUBLISHED' && (
                        <span className="mt-0.5 inline-block text-xs text-amber-600">再同意必須</span>
                      )}
                    </div>
                    <StatusBadge status={v.status} isCurrent={v.isCurrent} />
                  </div>
                </button>
              ))
            )}
          </div>
        ) : tab === '同意概況' ? (
          overview && (
            <div className="space-y-4">
              {overview.currentVersion ? (
                <>
                  <div className="rounded-xl border border-gray-200 bg-white p-4">
                    <p className="text-xs font-medium text-gray-500 mb-1">現行バージョン</p>
                    <p className="text-sm font-semibold text-gray-900">
                      {overview.currentVersion.title} v{overview.currentVersion.version}
                    </p>
                    {overview.currentVersion.effectiveAt && (
                      <p className="text-xs text-gray-500 mt-0.5">施行日: {new Date(overview.currentVersion.effectiveAt).toLocaleDateString('ja-JP')}</p>
                    )}
                    {overview.requireReconsentNeeded && (
                      <p className="mt-1 text-xs text-amber-600">再同意必須フラグON</p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-gray-200 bg-white p-4 text-center">
                      <p className="text-2xl font-bold text-gray-900">{overview.consentedCount}</p>
                      <p className="mt-0.5 text-xs text-gray-500">同意済みテナント</p>
                    </div>
                    <div className="rounded-xl border border-gray-200 bg-white p-4 text-center">
                      <p className="text-2xl font-bold text-gray-900">{overview.recentConsents.length}</p>
                      <p className="mt-0.5 text-xs text-gray-500">同意レコード（最新100件）</p>
                    </div>
                  </div>
                  {overview.recentConsents.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-gray-500">最近の同意</p>
                      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-gray-100 bg-gray-50">
                              <th className="px-4 py-2 text-left font-medium text-gray-500">テナントID</th>
                              <th className="px-4 py-2 text-left font-medium text-gray-500">管理者メール</th>
                              <th className="px-4 py-2 text-right font-medium text-gray-500">同意日時</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {overview.recentConsents.map((c, i) => (
                              <tr key={i}>
                                <td className="px-4 py-2 font-mono text-gray-600">{c.tenantId.slice(0, 12)}…</td>
                                <td className="px-4 py-2 text-gray-700">{c.adminEmail}</td>
                                <td className="px-4 py-2 text-right text-gray-500">{formatDate(c.agreedAt)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm text-amber-700">現行バージョンが設定されていません。公開済みバージョンを現行に設定してください。</p>
                  <p className="mt-1 text-xs text-amber-600">現行バージョン未設定の間、新規Stripe連携の同意チェックは無効です。</p>
                </div>
              )}
            </div>
          )
        ) : (
          <TenantConsentHistory />
        )}
      </div>

      {showCreate && (
        <CreateVersionModal
          onCreated={() => { setShowCreate(false); loadData(); }}
          onCancel={() => setShowCreate(false)}
        />
      )}
      {selected && (
        <VersionDetail
          version={selected}
          onClose={() => setSelected(null)}
          onRefresh={() => { setSelected(null); loadData(); }}
        />
      )}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { LineScenario, LineBlast, LineMarketingMember } from '@/lib/api';

type Tab = 'scenarios' | 'blasts' | 'members';

const TRIGGER_LABELS: Record<string, string> = {
  follow: '友だち追加',
  keyword: 'キーワード',
  postback: 'ポストバック',
};

const BLAST_STATUS_LABELS: Record<string, string> = {
  draft: '下書き',
  sending: '送信中',
  sent: '送信済み',
};

export default function LineMarketingPage() {
  const [tab, setTab] = useState<Tab>('scenarios');
  const [scenarios, setScenarios] = useState<LineScenario[]>([]);
  const [blasts, setBlasts] = useState<LineBlast[]>([]);
  const [members, setMembers] = useState<LineMarketingMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [blastsError, setBlastsError] = useState('');
  const [membersError, setMembersError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    setBlastsError('');
    setMembersError('');
    // 独立fetchにより、blasts/membersの失敗がシナリオ表示をブロックしない
    // 各エラーはそれぞれのタブ内に表示する
    api.lineMarketing.scenarios()
      .then(setScenarios)
      .catch((e) => setError(e?.message ?? 'シナリオの取得に失敗しました'))
      .finally(() => setLoading(false));
    api.lineBlast.list()
      .then(setBlasts)
      .catch((e) => setBlastsError(e?.message ?? '配信一覧の取得に失敗しました'));
    api.lineMarketing.members()
      .then(setMembers)
      .catch((e) => setMembersError(e?.message ?? 'メンバー一覧の取得に失敗しました'));
  }, []);

  async function handleDeleteScenario(id: string, name: string) {
    if (!confirm(`シナリオ「${name}」を削除しますか？`)) return;
    try {
      await api.lineMarketing.deleteScenario(id);
      setScenarios((prev) => prev.filter((s) => s.id !== id));
    } catch {
      alert('削除に失敗しました');
    }
  }

  async function handleToggleScenario(s: LineScenario) {
    try {
      const updated = await api.lineMarketing.updateScenario(s.id, { enabled: !s.enabled });
      setScenarios((prev) => prev.map((x) => (x.id === s.id ? updated : x)));
    } catch {
      alert('更新に失敗しました');
    }
  }

  async function handleDeleteBlast(id: string, name: string) {
    if (!confirm(`配信「${name}」を削除しますか？`)) return;
    try {
      await api.lineBlast.remove(id);
      setBlasts((prev) => prev.filter((b) => b.id !== id));
    } catch {
      alert('削除に失敗しました');
    }
  }

  async function handleExecuteBlast(id: string, name: string) {
    if (!confirm(`「${name}」を今すぐ配信しますか？\n\nこの操作は取り消せません。`)) return;
    try {
      const result = await api.lineBlast.execute(id);
      alert(`配信完了: 成功 ${result.sent}件 / 失敗 ${result.failed}件`);
      const updated = await api.lineBlast.list();
      setBlasts(updated);
    } catch (e: unknown) {
      alert(`配信失敗: ${(e as Error)?.message ?? '不明なエラー'}`);
    }
  }

  async function handleToggleConsent(member: LineMarketingMember) {
    try {
      await api.lineMarketing.updateConsent(member.id, !member.lineMarketingConsent);
      setMembers((prev) => prev.map((m) => m.id === member.id ? { ...m, lineMarketingConsent: !m.lineMarketingConsent } : m));
    } catch {
      alert('更新に失敗しました');
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'scenarios', label: 'シナリオ管理' },
    { id: 'blasts', label: '一斉配信' },
    { id: 'members', label: '友だち管理' },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-4 md:px-6 md:py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">LINEマーケティング</h1>
          <p className="mt-1 text-sm text-gray-500">チャットボット・一斉配信・友だち管理</p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="flex gap-1 border-b border-gray-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
              tab === t.id
                ? 'border-[#06C755] text-[#06C755]'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-gray-100" />)}
        </div>
      ) : (
        <>
          {tab === 'scenarios' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <Link
                  href="/admin/line-marketing/scenarios/new"
                  className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-medium text-white hover:bg-[#05a847]"
                >
                  新規シナリオ作成
                </Link>
              </div>
              {scenarios.length === 0 ? (
                <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
                  シナリオがありません。新規作成してください。
                </div>
              ) : (
                <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">名前</th>
                        <th className="px-4 py-3 text-left font-medium">トリガー</th>
                        <th className="px-4 py-3 text-left font-medium">ノード数</th>
                        <th className="px-4 py-3 text-left font-medium">有効</th>
                        <th className="px-4 py-3 text-right font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {scenarios.map((s) => (
                        <tr key={s.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-900">{s.name}</td>
                          <td className="px-4 py-3 text-gray-600">
                            {TRIGGER_LABELS[s.triggerType] ?? s.triggerType}
                            {s.triggerValue && <span className="ml-1 text-gray-400">（{s.triggerValue}）</span>}
                          </td>
                          <td className="px-4 py-3 text-gray-600">{s.nodes.length}</td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleToggleScenario(s)}
                              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${s.enabled ? 'bg-[#06C755]' : 'bg-gray-200'}`}
                            >
                              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${s.enabled ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              href={`/admin/line-marketing/scenarios/${s.id}`}
                              className="mr-2 text-xs font-medium text-blue-600 hover:underline"
                            >
                              編集
                            </Link>
                            <button
                              onClick={() => handleDeleteScenario(s.id, s.name)}
                              className="text-xs font-medium text-red-500 hover:underline"
                            >
                              削除
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'blasts' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <Link
                  href="/admin/line-marketing/blasts/new"
                  className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-medium text-white hover:bg-[#05a847]"
                >
                  新規配信作成
                </Link>
              </div>
              {blastsError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{blastsError}</div>
              ) : blasts.length === 0 ? (
                <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
                  配信がありません。新規作成してください。
                </div>
              ) : (
                <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">名前</th>
                        <th className="px-4 py-3 text-left font-medium">ステータス</th>
                        <th className="px-4 py-3 text-left font-medium">送信数</th>
                        <th className="px-4 py-3 text-left font-medium">送信日時</th>
                        <th className="px-4 py-3 text-right font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {blasts.map((b) => (
                        <tr key={b.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-900">{b.name}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                              b.status === 'sent' ? 'bg-green-100 text-green-700' :
                              b.status === 'sending' ? 'bg-blue-100 text-blue-700' :
                              'bg-gray-100 text-gray-600'
                            }`}>
                              {BLAST_STATUS_LABELS[b.status] ?? b.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-600">
                            {b.sentCount != null ? `${b.sentCount}件` : b.targetCount != null ? `対象 ${b.targetCount}件` : '-'}
                          </td>
                          <td className="px-4 py-3 text-gray-600">
                            {b.sentAt ? new Date(b.sentAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}
                          </td>
                          <td className="px-4 py-3 text-right space-x-2">
                            {b.status === 'draft' && (
                              <button
                                onClick={() => handleExecuteBlast(b.id, b.name)}
                                className="text-xs font-medium text-[#06C755] hover:underline"
                              >
                                配信実行
                              </button>
                            )}
                            {b.status === 'draft' && (
                              <button
                                onClick={() => handleDeleteBlast(b.id, b.name)}
                                className="text-xs font-medium text-red-500 hover:underline"
                              >
                                削除
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'members' && (
            <div className="space-y-4">
              <p className="text-sm text-gray-500">友だち追加済みの全メンバー（予約未完了含む）</p>
              {membersError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{membersError}</div>
              ) : members.length === 0 ? (
                <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
                  メンバーがいません。
                </div>
              ) : (
                <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">表示名</th>
                        <th className="px-4 py-3 text-left font-medium">学年</th>
                        <th className="px-4 py-3 text-left font-medium">性別</th>
                        <th className="px-4 py-3 text-left font-medium">予約数</th>
                        <th className="px-4 py-3 text-left font-medium">配信同意</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {members.map((m) => (
                        <tr key={m.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-900">
                            {m.lineDisplayName ?? m.name ?? '（未設定）'}
                          </td>
                          <td className="px-4 py-3 text-gray-600">{m.grade ?? '-'}</td>
                          <td className="px-4 py-3 text-gray-600">{m.gender ?? '-'}</td>
                          <td className="px-4 py-3 text-gray-600">{m._count.reservations}</td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleToggleConsent(m)}
                              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${m.lineMarketingConsent ? 'bg-[#06C755]' : 'bg-gray-200'}`}
                            >
                              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${m.lineMarketingConsent ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

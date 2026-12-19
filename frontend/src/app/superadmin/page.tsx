'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { api, TenantWithStats, BannedUser, ErrorLog } from '@/lib/api';

export default function SuperadminPage() {
  const [tab, setTab] = useState<'tenants' | 'users' | 'errors'>('tenants');
  const [tenants, setTenants] = useState<TenantWithStats[]>([]);
  const [banned, setBanned] = useState<BannedUser[]>([]);
  const [errors, setErrors] = useState<ErrorLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<TenantWithStats | null>(null);
  const [showBanUserForm, setShowBanUserForm] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([
      api.superadmin.list(),
      api.superadmin.listBannedUsers(),
      api.superadmin.errorLogs(),
    ])
      .then(([t, b, e]) => { setTenants(t); setBanned(b); setErrors(e); })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  async function handleDeactivate(id: string, name: string) {
    if (!confirm(`「${name}」を無効化しますか？\nデータは保持されます。後から復元できます。`)) return;
    await api.superadmin.deactivate(id);
    load();
  }

  async function handleRestore(id: string) {
    try {
      await api.superadmin.restore(id);
      load();
    } catch (e: any) {
      alert(e.message);
    }
  }

  async function handleBanTenant(id: string, name: string) {
    if (!confirm(`「${name}」を永久BANしますか？\n復元できません。データは保持されますが、この団体のサービス利用を永久に停止します。`)) return;
    await api.superadmin.ban(id);
    load();
  }

  async function handlePurge(id: string, name: string) {
    if (!confirm(`「${name}」を完全削除しますか？\nイベント・参加者・予約データがすべて消えます。この操作は取り消せません。`)) return;
    await api.superadmin.purge(id);
    load();
  }

  async function handleUnbanUser(lineUserId: string) {
    if (!confirm(`このユーザーのBANを解除しますか？`)) return;
    await api.superadmin.unbanUser(lineUserId);
    load();
  }

  async function handleBackfillCardColors() {
    if (!confirm('公開サイトのカード背景色（記事カード・予約イベントカード・Q&Aカード）が未設定の団体に、旧デフォルト値を書き込みます。\n一回限りの移行処理です。実行しますか？')) return;
    try {
      const { total, updated } = await api.superadmin.backfillPublicPageCardColors();
      alert(`完了しました。対象 ${total} 件中 ${updated} 件を更新しました。`);
    } catch (e: any) {
      alert(e.message);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      {/* ヘッダー */}
      <div className="bg-white border-b border-gray-200 px-4 sm:px-8 py-4 sm:py-5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-gray-900">COMIU 管理</h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">団体・ユーザーの管理</p>
          </div>
          <div className="flex items-center gap-3">
          <Link href="/superadmin/articles" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">記事管理</Link>
          <Link href="/superadmin/support" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">COMIU サポート</Link>
          <Link href="/superadmin/collab-events" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">コラボイベント</Link>
          <Link href="/superadmin/fees" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">手数料設定</Link>
          <Link href="/superadmin/competitors" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">他社比較</Link>
          <Link href="/superadmin/feature-definitions" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">比較項目</Link>
          <Link href="/superadmin/pickup" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">ピックアップ</Link>
          <Link href="/superadmin/operator-info" className="text-sm text-gray-500 hover:text-gray-700 shrink-0">COMIU事業者情報</Link>
          {tab === 'tenants' ? (
            <button
              onClick={() => setShowCreate(true)}
              className="bg-[#06C755] text-white px-3 sm:px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#05a847] transition-colors shrink-0"
            >
              ＋ 団体を追加
            </button>
          ) : (
            <button
              onClick={() => setShowBanUserForm(true)}
              className="bg-red-500 text-white px-3 sm:px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-600 transition-colors shrink-0"
            >
              🚫 ユーザーをBAN
            </button>
          )}
          </div>
        </div>
      </div>

      {/* タブ */}
      <div className="max-w-5xl mx-auto px-4 sm:px-8 pt-4">
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
          <button
            onClick={() => setTab('tenants')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'tenants' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            団体一覧
          </button>
          <button
            onClick={() => setTab('users')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'users' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            BANユーザー {banned.length > 0 && <span className="ml-1 text-xs bg-red-100 text-red-500 px-1.5 py-0.5 rounded-full">{banned.length}</span>}
          </button>
          <button
            onClick={() => setTab('errors')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'errors' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            エラー {errors.length > 0 && <span className="ml-1 text-xs bg-orange-100 text-orange-500 px-1.5 py-0.5 rounded-full">{errors.length}</span>}
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-4 sm:py-6">
        {loading ? (
          <p className="text-gray-400 text-sm">読み込み中...</p>
        ) : tab === 'errors' ? (
          <ErrorLogTab errors={errors} onClear={async () => { await api.superadmin.clearErrorLogs(); load(); }} />
        ) : tab === 'tenants' ? (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                onClick={handleBackfillCardColors}
                className="text-xs text-gray-400 hover:text-gray-600 underline underline-offset-2"
              >
                【一時】公開サイトのカード背景色を移行
              </button>
            </div>
            {tenants.map((t) => {
              const isBanned = !!t.bannedAt;
              const isDeactivated = !!t.deletedAt && !isBanned;
              return (
                <div key={t.id} className={`bg-white rounded-xl border shadow-sm p-4 sm:p-5 ${isBanned ? 'border-red-300 opacity-70' : isDeactivated ? 'border-orange-200 opacity-70' : 'border-gray-200'}`}>
                  <div className="flex items-start gap-3 sm:gap-4">
                    {(t.linePictureUrl ?? t.iconUrl) ? (
                      <Image src={(t.linePictureUrl ?? t.iconUrl)!} width={48} height={48} className="w-10 h-10 sm:w-12 sm:h-12 rounded-full object-cover border border-gray-200 shrink-0" alt="" unoptimized />
                    ) : (
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#06C755]/10 flex items-center justify-center shrink-0 text-lg font-bold text-[#06C755]">
                        {(t.lineDisplayName ?? t.name).slice(0, 1)}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        <p className="font-semibold text-gray-900 text-sm sm:text-base">{t.lineDisplayName ?? t.name}</p>
                        {t.lineDisplayName && t.lineDisplayName !== t.name && (
                          <span className="text-xs text-gray-400 hidden sm:inline">({t.name})</span>
                        )}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${t.plan === 'standard' ? 'bg-[#06C755]/10 text-[#06C755]' : t.plan === 'pro' ? 'bg-purple-100 text-purple-600' : 'bg-gray-100 text-gray-500'}`}>
                          {t.plan === 'standard' ? 'スタンダード' : t.plan === 'pro' ? 'プロ' : 'フリー'}
                        </span>
                        {isBanned && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-600">🚫 永久BAN</span>
                        )}
                        {isDeactivated && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-orange-100 text-orange-600">無効</span>
                        )}
                      </div>
                      {t.description && <p className="text-xs sm:text-sm text-gray-500 truncate">{t.description}</p>}
                      {t.organizerEmail && <p className="text-xs text-gray-400 truncate mt-0.5">{t.organizerEmail}</p>}
                      <p className="text-xs text-gray-400 mt-1">
                        参加者 {t.memberCount}人 · {new Date(t.createdAt).toLocaleDateString('ja-JP')}登録
                        {isBanned && ` · BAN: ${new Date(t.bannedAt!).toLocaleDateString('ja-JP')}`}
                        {isDeactivated && ` · 無効化: ${new Date(t.deletedAt!).toLocaleDateString('ja-JP')}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 mt-3 pt-3 border-t border-gray-100 flex-wrap">
                    {!t.deletedAt && (
                      <button
                        onClick={async () => {
                          try {
                            const { token } = await api.superadmin.impersonate(t.id);
                            window.open(`/impersonate?token=${encodeURIComponent(token)}`, '_blank');
                          } catch (e: any) {
                            alert(e.message ?? '管理画面を開けませんでした');
                          }
                        }}
                        className="text-sm text-[#06C755] hover:underline"
                      >管理画面 →</button>
                    )}
                    {!t.deletedAt && !isBanned && (
                      <button
                        onClick={async () => {
                          const next = !t.paypayEnabled;
                          if (!confirm(`「${t.name}」のPayPay決済を${next ? '有効' : '無効'}にしますか？\n※有効化してもStripe側でpaypay_payments capabilityが未取得の場合は実際には使用されません。`)) return;
                          try {
                            await api.superadmin.togglePaypay(t.id, next);
                            setTenants(prev => prev.map(x => x.id === t.id ? { ...x, paypayEnabled: next } : x));
                          } catch (e: any) {
                            alert(e.message ?? 'PayPay設定の変更に失敗しました');
                          }
                        }}
                        className={`text-xs px-2 py-0.5 rounded border ${t.paypayEnabled ? 'border-blue-400 text-blue-600 bg-blue-50' : 'border-gray-300 text-gray-400'}`}
                      >PayPay {t.paypayEnabled ? 'ON' : 'OFF'}</button>
                    )}
                    {!isBanned && !t.deletedAt && (
                      <button
                        onClick={async () => {
                          const next = !t.isIndexAllowed;
                          if (!confirm(`「${t.name}」のGoogle検索インデックスを${next ? '許可' : '禁止'}しますか？`)) return;
                          try {
                            await api.superadmin.update(t.id, { isIndexAllowed: next });
                            setTenants(prev => prev.map(x => x.id === t.id ? { ...x, isIndexAllowed: next } : x));
                          } catch (e: any) { alert(e.message); }
                        }}
                        className={`text-xs px-2 py-0.5 rounded border ${t.isIndexAllowed ? 'border-blue-400 text-blue-600 bg-blue-50' : 'border-gray-300 text-gray-400'}`}
                      >Index {t.isIndexAllowed ? 'ON' : 'OFF'}</button>
                    )}
                    {!isBanned && !t.deletedAt && (
                      <button
                        onClick={async () => {
                          const next = !t.portalListed;
                          if (!confirm(`「${t.name}」のCOMIUポータル掲載を${next ? '許可' : '禁止'}しますか？`)) return;
                          try {
                            await api.superadmin.update(t.id, { portalListed: next });
                            setTenants(prev => prev.map(x => x.id === t.id ? { ...x, portalListed: next } : x));
                          } catch (e: any) { alert(e.message); }
                        }}
                        className={`text-xs px-2 py-0.5 rounded border ${t.portalListed ? 'border-green-400 text-green-600 bg-green-50' : 'border-gray-300 text-gray-400'}`}
                      >Portal {t.portalListed ? 'ON' : 'OFF'}</button>
                    )}
                    {!isBanned && <button onClick={() => setEditTarget(t)} className="text-sm text-gray-600 hover:underline">編集</button>}
                    {!isBanned && !t.deletedAt && (
                      <BillingMenu tenantId={t.id} tenantName={t.name} hasSubscription={!!t.stripeSubscriptionId} onChanged={load} />
                    )}
                    {isBanned ? (
                      <button onClick={() => handlePurge(t.id, t.name)} className="text-sm text-red-500 hover:underline">完全削除</button>
                    ) : isDeactivated ? (
                      <>
                        <button onClick={() => handleRestore(t.id)} className="text-sm text-[#06C755] hover:underline">復元</button>
                        <button onClick={() => handleBanTenant(t.id, t.name)} className="text-sm text-red-600 font-medium hover:underline">🚫 永久BAN</button>
                        <button onClick={() => handlePurge(t.id, t.name)} className="text-sm text-red-400 hover:underline">完全削除</button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => handleDeactivate(t.id, t.name)} className="text-sm text-orange-500 hover:underline">無効化</button>
                        <button onClick={() => handleBanTenant(t.id, t.name)} className="text-sm text-red-600 font-medium hover:underline">🚫 永久BAN</button>
                      </>
                    )}
                    <span className="text-xs text-gray-300 hidden sm:inline ml-auto">ID: {t.id}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* BANユーザー一覧 */
          <div>
            {banned.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400 text-sm">
                BANされたユーザーはいません
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
                    <tr>
                      <th className="px-5 py-3 text-left">LINE User ID</th>
                      <th className="px-5 py-3 text-left">理由</th>
                      <th className="px-5 py-3 text-left">BAN日時</th>
                      <th className="px-5 py-3 text-left"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {banned.map((u) => (
                      <tr key={u.id} className="hover:bg-gray-50">
                        <td className="px-5 py-4 font-mono text-xs text-gray-700">{u.lineUserId}</td>
                        <td className="px-5 py-4 text-gray-600">{u.reason ?? '-'}</td>
                        <td className="px-5 py-4 text-gray-500">{new Date(u.bannedAt).toLocaleDateString('ja-JP')}</td>
                        <td className="px-5 py-4">
                          <button onClick={() => handleUnbanUser(u.lineUserId)} className="text-xs text-[#06C755] hover:underline">
                            BAN解除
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
      </div>

      {(showCreate || editTarget) && (
        <TenantModal
          initial={editTarget ?? undefined}
          onClose={() => { setShowCreate(false); setEditTarget(null); }}
          onSaved={() => { setShowCreate(false); setEditTarget(null); load(); }}
        />
      )}

      {showBanUserForm && (
        <BanUserModal
          onClose={() => setShowBanUserForm(false)}
          onSaved={() => { setShowBanUserForm(false); load(); }}
        />
      )}
    </div>
  );
}

function TenantModal({
  initial,
  onClose,
  onSaved,
}: {
  initial?: TenantWithStats;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [plan, setPlan] = useState<'free' | 'standard' | 'pro'>((initial?.plan ?? 'free') as 'free' | 'standard' | 'pro');
  const [createAccount, setCreateAccount] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (initial) {
        await api.superadmin.update(initial.id, {
          name, description, plan,
          ...(email && password ? { email, password } : {}),
        });
      } else {
        await api.superadmin.create({
          name,
          description,
          plan,
          ...(createAccount && { email, password }),
        });
      }
      onSaved();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md p-6">
        <h2 className="text-lg font-bold text-gray-900 mb-5">
          {initial ? '団体を編集' : '新しい団体を追加'}
        </h2>
        {error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm mb-4">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">団体名 <span className="text-red-500">*</span></label>
            <input
              required maxLength={100}
              value={name} onChange={(e) => setName(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              placeholder="例: 〇〇サークル"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">説明</label>
            <textarea
              rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              placeholder="団体の説明"
            />
          </div>
          {initial?.code && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">URLコード（変更不可）</label>
              <p className="text-sm font-mono bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-gray-600">{initial.code}</p>
            </div>
          )}
          {initial ? (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-3">
              <p className="text-sm font-medium text-gray-700">管理者アカウント設定（変更する場合のみ入力）</p>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">メールアドレス</label>
                <input
                  type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                  placeholder={initial.organizerEmail ?? 'admin@example.com'}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">パスワード（8文字以上）</label>
                <input
                  type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                  placeholder="••••••••"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={createAccount}
                  onChange={(e) => setCreateAccount(e.target.checked)}
                  className="mt-0.5 accent-[#06C755]"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-700">管理者アカウントも設定する</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">
                    未選択なら団体だけ作成します。譲渡時に管理画面からメールアドレスとパスワードを登録できます。
                  </span>
                </span>
              </label>

              {createAccount && (
                <div className="mt-3 space-y-3 border-t border-gray-200 pt-3">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700">メールアドレス <span className="text-red-500">*</span></label>
                    <input
                      required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                      placeholder="admin@example.com"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700">パスワード <span className="text-red-500">*</span></label>
                    <input
                      required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                      placeholder="8文字以上"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">プラン</label>
            <div className="flex gap-3">
              {(['free', 'standard', 'pro'] as const).map((p) => (
                <label key={p} className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="plan" value={p} checked={plan === p} onChange={() => setPlan(p)} className="accent-[#06C755]" />
                  <span className="text-sm text-gray-700">{p === 'standard' ? 'スタンダード' : p === 'pro' ? 'プロ' : 'フリー'}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="submit" disabled={saving}
              className="flex-1 bg-[#06C755] text-white py-2.5 rounded-lg text-sm font-medium hover:bg-[#05a847] disabled:opacity-50 transition-colors"
            >
              {saving ? '保存中...' : '保存'}
            </button>
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 text-gray-700 py-2.5 rounded-lg text-sm hover:bg-gray-50 transition-colors">
              キャンセル
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ErrorLogTab({ errors, onClear }: { errors: ErrorLog[]; onClear: () => void }) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (errors.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400 text-sm">
        エラーログはありません
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          onClick={() => { if (confirm('エラーログを全件削除しますか？')) onClear(); }}
          className="text-xs text-red-400 hover:text-red-600 underline"
        >
          全件削除
        </button>
      </div>
      {errors.map((e) => (
        <div key={e.id} className="bg-white rounded-xl border border-orange-200 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold text-red-500">{e.status}</span>
                <span className="text-xs font-mono text-gray-500">{e.method}</span>
                <span className="text-xs font-mono text-gray-700 truncate max-w-xs">{e.url}</span>
              </div>
              <p className="text-xs text-gray-600 mt-1 break-all">{e.message}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-gray-400">{new Date(e.createdAt).toLocaleString('ja-JP')}</p>
              {e.stack && (
                <button
                  onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                  className="text-xs text-blue-400 hover:underline mt-1"
                >
                  {expanded === e.id ? '閉じる' : 'スタック'}
                </button>
              )}
            </div>
          </div>
          {expanded === e.id && e.stack && (
            <pre className="mt-3 text-[10px] text-gray-500 bg-gray-50 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all">
              {e.stack}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}

function BanUserModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [lineUserId, setLineUserId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lineUserId.trim()) return;
    setSaving(true);
    setError('');
    try {
      await api.superadmin.banUser(lineUserId.trim(), reason.trim() || undefined);
      onSaved();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md p-6">
        <h2 className="text-lg font-bold text-gray-900 mb-1">ユーザーを永久BAN</h2>
        <p className="text-xs text-gray-500 mb-5">指定したLINEユーザーIDをすべての団体から追放します</p>
        {error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm mb-4">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">LINE User ID <span className="text-red-500">*</span></label>
            <input
              required
              value={lineUserId} onChange={(e) => setLineUserId(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-400"
              placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">理由（任意）</label>
            <input
              value={reason} onChange={(e) => setReason(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
              placeholder="例: 迷惑行為・利用規約違反"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="submit" disabled={saving}
              className="flex-1 bg-red-500 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-red-600 disabled:opacity-50 transition-colors"
            >
              {saving ? '処理中...' : '🚫 永久BAN'}
            </button>
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 text-gray-700 py-2.5 rounded-lg text-sm hover:bg-gray-50 transition-colors">
              キャンセル
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BillingMenu({
  tenantId,
  tenantName,
  hasSubscription,
  onChanged,
}: {
  tenantId: string;
  tenantName: string;
  hasSubscription: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleGenUrl(plan: 'standard' | 'pro') {
    setLoading(true);
    try {
      const { url } = await api.superadmin.billingCheckout(tenantId, plan);
      if (!url) { alert('URLの取得に失敗しました'); return; }
      await navigator.clipboard.writeText(url);
      alert(`${plan === 'pro' ? 'プロ' : 'スタンダード'}プランの支払いURLをコピーしました。\n\n${url}`);
    } catch (e: any) {
      alert(e.message ?? 'エラーが発生しました');
    } finally {
      setLoading(false);
      setOpen(false);
    }
  }

  async function handleDowngrade() {
    if (!confirm(`「${tenantName}」をフリープランに変更しますか？`)) return;
    setLoading(true);
    try {
      await api.superadmin.update(tenantId, { plan: 'free' });
      onChanged();
    } catch (e: any) {
      alert(e.message ?? 'エラーが発生しました');
    } finally {
      setLoading(false);
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={loading}
        className="text-sm text-purple-600 hover:underline disabled:opacity-50"
      >
        課金管理 ▾
      </button>
      {open && (
        <div className="absolute left-0 top-6 z-10 bg-white border border-gray-200 rounded-xl shadow-lg py-1 min-w-[180px]">
          <button
            onClick={() => handleGenUrl('standard')}
            className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            スタンダード 支払いURL発行
          </button>
          <button
            onClick={() => handleGenUrl('pro')}
            className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            プロ 支払いURL発行
          </button>
          {hasSubscription && (
            <>
              <div className="border-t border-gray-100 my-1" />
              <button
                onClick={handleDowngrade}
                className="w-full text-left px-4 py-2 text-sm text-orange-600 hover:bg-orange-50"
              >
                フリーに変更（停止）
              </button>
            </>
          )}
          <div className="border-t border-gray-100 my-1" />
          <button
            onClick={() => setOpen(false)}
            className="w-full text-left px-4 py-2 text-xs text-gray-400 hover:bg-gray-50"
          >
            閉じる
          </button>
        </div>
      )}
    </div>
  );
}

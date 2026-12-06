'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { api, LiffSubscriptionData } from '@/lib/api';
import { initLiff, loginIfNeeded, syncLiffApiToken } from '@/lib/liff';
import { useLiffTheme, readableTextColor } from '@/components/liff/LiffThemeProvider';

type MySubscription = LiffSubscriptionData['mySubscriptions'][number];

const STATUS_LABEL: Record<string, string> = {
  active: '有効',
  past_due: '支払い遅延',
  cancelled: '解約済み',
  incomplete: '未完了',
};

export default function LiffSubscriptionsPage() {
  const { tenantId } = useParams<{ tenantId: string }>();
  const searchParams = useSearchParams();
  const theme = useLiffTheme();
  const bg = theme.accentColor ?? '#3b82f6';
  const textColor = readableTextColor(bg);

  const [data, setData] = useState<LiffSubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [loginReady, setLoginReady] = useState(false);
  const [genderSelectPlanId, setGenderSelectPlanId] = useState<string | null>(null);
  const [savingGender, setSavingGender] = useState(false);

  const success = searchParams.get('success');
  const highlightPlanId = searchParams.get('plan');

  useEffect(() => {
    initLiff()
      .then(async () => {
        await loginIfNeeded();
        syncLiffApiToken();
        setLoginReady(true);
      })
      .catch(() => {
        setError('LIFF初期化に失敗しました。LINEアプリから開いてください。');
        setLoading(false);
      });
  }, [tenantId]);

  useEffect(() => {
    if (!loginReady) return;
    api.liffSubscriptions.get(tenantId)
      .then(setData)
      .catch(() => setError('データの読み込みに失敗しました。'))
      .finally(() => setLoading(false));
  }, [tenantId, loginReady]);

  useEffect(() => {
    if (success === '1') setToast('加入が完了しました！');
  }, [success]);

  async function handleCheckout(planId: string) {
    const plan = data?.plans.find(p => p.id === planId);
    const needsGender = plan?.monthlyPriceMale != null && plan?.monthlyPriceFemale != null;
    if (needsGender && !data?.memberGender) {
      setGenderSelectPlanId(planId);
      return;
    }
    setCheckingOut(planId);
    try {
      const { url } = await api.liffSubscriptions.checkout(tenantId, planId);
      window.location.href = url;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'エラーが発生しました。';
      alert(msg);
      setCheckingOut(null);
    }
  }

  async function handleGenderSelect(gender: string) {
    if (!genderSelectPlanId) return;
    setSavingGender(true);
    try {
      await api.liff.updateProfile(tenantId, { gender });
      const updated = await api.liffSubscriptions.get(tenantId);
      setData(updated);
      const planId = genderSelectPlanId;
      setGenderSelectPlanId(null);
      setCheckingOut(planId);
      const { url } = await api.liffSubscriptions.checkout(tenantId, planId);
      window.location.href = url;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'エラーが発生しました。';
      alert(msg);
      setCheckingOut(null);
    } finally {
      setSavingGender(false);
    }
  }

  async function handleCancel(sub: MySubscription) {
    if (!confirm(`「${sub.planName}」を解約しますか？\n現在の請求期間終了まで有効です。`)) return;
    setCancelling(sub.planId);
    try {
      await api.liffSubscriptions.cancel(tenantId, sub.planId);
      setToast('解約手続きが完了しました。');
      const updated = await api.liffSubscriptions.get(tenantId);
      setData(updated);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'エラーが発生しました。';
      alert(msg);
    } finally {
      setCancelling(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-500 text-sm">読み込み中...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen p-6">
        <p className="text-red-600 text-sm text-center">{error}</p>
      </div>
    );
  }

  if (!data) return null;

  const { plans, mySubscriptions, activeSubscribedPlanIds } = data;

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      {/* ヘッダー */}
      <div className="px-4 py-5" style={{ backgroundColor: bg }}>
        <h1 className="text-lg font-bold" style={{ color: textColor }}>サブスク会員</h1>
        <p className="text-xs mt-0.5 opacity-80" style={{ color: textColor }}>月額会員プランへの加入・管理</p>
      </div>

      {/* 成功トースト */}
      {toast && (
        <div className="mx-4 mt-4 p-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700 flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast('')} className="text-green-500 ml-3">✕</button>
        </div>
      )}

      {/* 自分のサブスク一覧 */}
      {mySubscriptions.length > 0 && (
        <div className="mx-4 mt-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-2">加入中のプラン</h2>
          <div className="space-y-2">
            {mySubscriptions.map(sub => (
              <div key={sub.id} className="bg-white rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-gray-800 text-sm">{sub.planName}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        sub.status === 'active' ? 'bg-green-100 text-green-700' :
                        sub.status === 'past_due' ? 'bg-yellow-100 text-yellow-700' :
                        'bg-gray-100 text-gray-500'
                      }`}>
                        {STATUS_LABEL[sub.status] ?? sub.status}
                      </span>
                      {sub.currentPeriodEnd && sub.status !== 'cancelled' && (
                        <span className="text-xs text-gray-400">
                          次回更新: {new Date(sub.currentPeriodEnd).toLocaleDateString('ja-JP')}
                        </span>
                      )}
                      {sub.cancelledAt && (
                        <span className="text-xs text-gray-400">
                          解約: {new Date(sub.cancelledAt).toLocaleDateString('ja-JP')}
                        </span>
                      )}
                    </div>
                  </div>
                  {(sub.status === 'active' || sub.status === 'past_due') && (
                    <button
                      onClick={() => handleCancel(sub)}
                      disabled={cancelling === sub.planId}
                      className="text-xs text-red-500 border border-red-200 rounded-lg px-3 py-1.5 hover:bg-red-50 disabled:opacity-50 shrink-0"
                    >
                      {cancelling === sub.planId ? '処理中...' : '解約'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* プラン一覧 */}
      <div className="mx-4 mt-5">
        <h2 className="text-sm font-semibold text-gray-700 mb-2">
          {plans.length > 0 ? '利用可能なプラン' : 'プラン'}
        </h2>

        {plans.length === 0 ? (
          <div className="bg-white rounded-xl border p-6 text-center text-sm text-gray-400">
            現在、利用可能なプランはありません。
          </div>
        ) : (
          <div className="space-y-3">
            {plans.map(plan => {
              const isSubscribed = activeSubscribedPlanIds.includes(plan.id);
              const isHighlighted = highlightPlanId === plan.id;
              return (
                <div key={plan.id} className={`bg-white rounded-xl border p-4 ${isSubscribed ? 'border-green-300 bg-green-50' : isHighlighted ? 'border-2' : ''}`} style={isHighlighted ? { borderColor: bg } : undefined}>
                  {isSubscribed && (
                    <div className="text-xs text-green-700 font-medium mb-2 flex items-center gap-1">
                      <span>✓</span> 加入中
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-800">{plan.name}</p>
                      {plan.description && (
                        <p className="text-xs text-gray-500 mt-0.5 whitespace-pre-line">{plan.description}</p>
                      )}
                      {plan.monthlyPriceMale != null && plan.monthlyPriceFemale != null ? (
                        <div className="mt-2">
                          <p className="text-xs text-gray-500 mb-0.5">月額</p>
                          <p className="text-sm font-bold text-gray-900">男性 ¥{plan.monthlyPriceMale.toLocaleString()}</p>
                          <p className="text-sm font-bold text-gray-900">女性 ¥{plan.monthlyPriceFemale.toLocaleString()}</p>
                        </div>
                      ) : (
                        <p className="text-sm font-bold text-gray-900 mt-2">
                          月額 ¥{plan.monthlyPrice.toLocaleString()}
                        </p>
                      )}
                      {plan.features.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {plan.features.map((f, i) => (
                            <li key={i} className="text-xs text-gray-600 flex items-center gap-1">
                              <span style={{ color: bg }}>✓</span> {f}
                            </li>
                          ))}
                        </ul>
                      )}
                      {(plan.memberEventPriceMale != null || plan.memberEventPriceFemale != null) && (
                        <div className="mt-2 text-xs text-gray-500">
                          会員参加費:
                          {plan.memberEventPriceMale != null && ` 男性 ¥${plan.memberEventPriceMale.toLocaleString()}`}
                          {plan.memberEventPriceFemale != null && ` 女性 ¥${plan.memberEventPriceFemale.toLocaleString()}`}
                        </div>
                      )}
                    </div>
                    {!isSubscribed && (
                      <button
                        onClick={() => handleCheckout(plan.id)}
                        disabled={checkingOut === plan.id}
                        className="shrink-0 text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50"
                        style={{ backgroundColor: bg, color: textColor }}
                      >
                        {checkingOut === plan.id ? '処理中...' : '加入する'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mx-4 mt-6 p-4 bg-white border rounded-xl text-xs text-gray-400 space-y-1">
        <p>• 月額料金はStripeにより自動的に請求されます。</p>
        <p>• 解約後も現在の請求期間終了まで利用できます。</p>
        <p>• 支払い情報の管理はStripeのカスタマーポータルをご利用ください。</p>
      </div>

      {/* 性別選択モーダル */}
      {genderSelectPlanId && (
        <div className="fixed inset-0 bg-black/50 flex items-end z-50">
          <div className="bg-white w-full rounded-t-2xl p-6 pb-10">
            <h3 className="text-base font-bold text-gray-800 mb-1">性別を選択してください</h3>
            <p className="text-sm text-gray-500 mb-5">
              このプランは男女別料金です。性別は一度登録すると変更できません。
            </p>
            <div className="space-y-3">
              <button
                onClick={() => handleGenderSelect('男性')}
                disabled={savingGender}
                className="w-full py-3 rounded-xl text-sm font-medium border-2 border-blue-500 text-blue-600 hover:bg-blue-50 disabled:opacity-50"
              >
                {savingGender ? '処理中...' : '男性'}
              </button>
              <button
                onClick={() => handleGenderSelect('女性')}
                disabled={savingGender}
                className="w-full py-3 rounded-xl text-sm font-medium border-2 border-pink-400 text-pink-600 hover:bg-pink-50 disabled:opacity-50"
              >
                {savingGender ? '処理中...' : '女性'}
              </button>
            </div>
            <button
              onClick={() => setGenderSelectPlanId(null)}
              disabled={savingGender}
              className="w-full mt-4 py-2 text-sm text-gray-400 disabled:opacity-50"
            >
              キャンセル
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

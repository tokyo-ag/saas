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

  // 通常プラン（固定料金）のチェックアウト
  async function handleCheckout(planId: string) {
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

  // 男女別料金プランの料金ボタンタップ → 性別登録（未登録の場合）→ チェックアウト
  async function handleGenderCheckout(planId: string, gender: string) {
    const key = `${planId}:${gender}`;
    setCheckingOut(key);
    try {
      if (!data?.memberGender) {
        await api.liff.updateProfile(tenantId, { gender });
        const updated = await api.liffSubscriptions.get(tenantId);
        setData(updated);
      }
      const { url } = await api.liffSubscriptions.checkout(tenantId, planId);
      window.location.href = url;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'エラーが発生しました。';
      alert(msg);
      setCheckingOut(null);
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
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-800">{plan.name}</p>
                        {plan.description && (
                          <p className="text-xs text-gray-500 mt-0.5 whitespace-pre-line">{plan.description}</p>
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
                      </div>
                      {/* 固定料金プランのみ右側に加入ボタン */}
                      {!isSubscribed && plan.monthlyPriceMale == null && (
                        <button
                          onClick={() => handleCheckout(plan.id)}
                          disabled={!!checkingOut}
                          className="shrink-0 text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50"
                          style={{ backgroundColor: bg, color: textColor }}
                        >
                          {checkingOut === plan.id ? '処理中...' : '加入する'}
                        </button>
                      )}
                      {/* 固定料金プラン（加入済み）の料金表示 */}
                      {plan.monthlyPriceMale == null && (
                        <p className="text-sm font-bold text-gray-900 shrink-0">¥{plan.monthlyPrice.toLocaleString()}<span className="text-xs font-normal text-gray-400">/月</span></p>
                      )}
                    </div>

                    {/* 男女別料金：タップで性別選択+加入 */}
                    {plan.monthlyPriceMale != null && plan.monthlyPriceFemale != null && !isSubscribed && (
                      <div className="mt-3 space-y-2">
                        {(['男性', '女性'] as const).map(g => {
                          const price = g === '男性' ? plan.monthlyPriceMale! : plan.monthlyPriceFemale!;
                          const isMyGender = data.memberGender === g;
                          const isOtherGender = data.memberGender && data.memberGender !== g;
                          const isProcessing = checkingOut === `${plan.id}:${g}`;
                          return (
                            <button
                              key={g}
                              onClick={() => !isOtherGender && handleGenderCheckout(plan.id, g)}
                              disabled={!!checkingOut || !!isOtherGender}
                              className="w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 text-left transition-all"
                              style={
                                isOtherGender
                                  ? { borderColor: '#e5e7eb', opacity: 0.45 }
                                  : isMyGender
                                    ? { borderColor: bg, backgroundColor: `${bg}10` }
                                    : { borderColor: bg }
                              }
                            >
                              <span className={`text-sm font-medium ${isOtherGender ? 'text-gray-400' : 'text-gray-700'}`}>
                                {g}
                                {isMyGender && <span className="ml-1.5 text-xs" style={{ color: bg }}>（あなた）</span>}
                              </span>
                              <span className={`text-sm font-bold ${isOtherGender ? 'text-gray-400' : 'text-gray-900'}`}>
                                {isProcessing ? '処理中...' : `¥${price.toLocaleString()}/月`}
                              </span>
                            </button>
                          );
                        })}
                        {!data.memberGender && (
                          <p className="text-xs text-gray-400 text-center">※ 性別は一度登録すると変更できません</p>
                        )}
                      </div>
                    )}

                    {/* 男女別料金（加入済み）の料金表示 */}
                    {plan.monthlyPriceMale != null && plan.monthlyPriceFemale != null && isSubscribed && (
                      <div className="mt-2 text-xs text-gray-500">
                        男性 ¥{plan.monthlyPriceMale.toLocaleString()} / 女性 ¥{plan.monthlyPriceFemale.toLocaleString()}
                      </div>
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

    </div>
  );
}

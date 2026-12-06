'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, Tenant, TenantFeeDisplayInfo } from '@/lib/api';
import { SaveToast } from '@/components/ui/SaveToast';
import FeeSimulator from '@/components/FeeSimulator';
import PayTosConsentModal from '@/components/admin/PayTosConsentModal';

type ConnectStatus = {
  connected: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsDue: string[];
  displayName?: string | null;
  connectType?: 'express' | 'standard' | 'custom' | null;
  paymentMode: string;
  accountId?: string;
};

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  '1': 'Stripe連携中にエラーが発生しました。再試行してください。',
  invalid_state: '連携URLが無効か期限切れです。もう一度お試しください。',
  already_connected: '既に別のStripeアカウントが連携されています。',
  conflict: 'このStripeアカウントは別の団体に連携済みです。',
};

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  event_advance: 'イベント事前決済',
  payment_link: '手動決済リンク',
  subscription: 'サブスク・月謝',
};


function StatusBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${ok ? 'text-green-700' : 'text-gray-500'}`}>
      <span className={`h-2 w-2 rounded-full inline-block ${ok ? 'bg-green-500' : 'bg-gray-300'}`} />
      {label}
    </span>
  );
}

// ─── 手数料セクション ───────────────────────────────────────────────────────────

function FeeSection() {
  const [info, setInfo] = useState<TenantFeeDisplayInfo | null>(null);
  const [fetchError, setFetchError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.tenant.feeConfigs()
      .then(setInfo)
      .catch(() => setFetchError(true))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
      <h2 className="mb-3 text-sm font-semibold text-gray-900">COMIU手数料（Application Fee）</h2>

      {/* COMIU標準料率 */}
      <div className="mb-4">
        <p className="mb-2 text-xs font-medium text-gray-500">COMIU標準料率</p>
        {!loading && !fetchError && info ? (
          <div className="rounded-lg bg-gray-50 border border-gray-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left px-3 py-2 font-medium text-gray-500">決済種別</th>
                  <th className="text-right px-3 py-2 font-medium text-gray-500">標準料率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {info.configs.map((c) => (
                  <tr key={c.paymentType}>
                    <td className="px-3 py-2 text-gray-700">{PAYMENT_TYPE_LABELS[c.paymentType]}</td>
                    <td className="px-3 py-2 text-right font-medium text-gray-900">
                      {`${(c.standardFeeRate * 100).toFixed(2).replace(/\.?0+$/, '')}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : loading ? (
          <p className="text-xs text-gray-400">読み込み中...</p>
        ) : null}
        <p className="mt-1.5 text-xs text-gray-400">
          COMIUの固定手数料・振込手数料はありません。これとは別にStripe手数料（テナント負担）が発生します。
        </p>
      </div>

      {/* 適用料率（動的） */}
      <div>
        <p className="mb-2 text-xs font-medium text-gray-500">現在の適用料率（この団体）</p>
        {!loading && fetchError && (
          <p className="text-xs text-orange-600 rounded-lg bg-orange-50 border border-orange-200 px-3 py-2">
            適用料率を取得できませんでした。しばらく経ってから再読み込みしてください。
          </p>
        )}
        {!loading && !fetchError && info && (
          <>
            <div className="rounded-lg bg-gray-50 border border-gray-200 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left px-3 py-2 font-medium text-gray-500">決済種別</th>
                    <th className="text-right px-3 py-2 font-medium text-gray-500">適用料率</th>
                    <th className="text-right px-3 py-2 font-medium text-gray-500">徴収</th>
                    <th className="text-right px-3 py-2 font-medium text-gray-500">設定</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {info.configs.map((c) => (
                    <tr key={c.paymentType}>
                      <td className="px-3 py-2 text-gray-700">{PAYMENT_TYPE_LABELS[c.paymentType]}</td>
                      <td className="px-3 py-2 text-right font-medium text-gray-900">
                        {c.enabled ? `${(c.feeRate * 100).toFixed(2).replace(/\.?0+$/, '')}%` : '0%（徴収OFF）'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {c.enabled
                          ? <span className="text-green-700 font-medium">ON</span>
                          : <span className="text-gray-400">OFF</span>}
                      </td>
                      <td className="px-3 py-2 text-right text-gray-400">
                        {c.isCustom ? '個別設定' : 'デフォルト'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-xs text-gray-400">
              ※この料率は新規決済に適用されます。既存契約・発行済みリンクでは異なる場合があります。
            </p>
          </>
        )}
      </div>

      {/* Stripe手数料の説明 */}
      <div className="mt-4 rounded-lg bg-blue-50 border border-blue-100 px-3 py-2.5">
        <p className="text-xs text-blue-800 font-medium mb-0.5">Stripe手数料について</p>
        <p className="text-xs text-blue-700 leading-relaxed">
          Stripe手数料はCOMIU手数料とは別に発生します（テナント負担）。
          決済手段・契約条件によって異なります。詳細は
          <a
            href="https://stripe.com/jp/pricing"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-blue-900"
          >Stripeの料金ページ</a>
          をご確認ください。
        </p>
      </div>

      {!loading && !fetchError && info && (
        <div className="mt-5">
          <FeeSimulator
            applicationFeeRate={
              info.configs.find((c) => c.paymentType === 'event_advance')?.feeRate ?? 0.009
            }
            title="手数料シミュレーター（現在の適用料率）"
          />
        </div>
      )}
    </section>
  );
}

// ─── PayPayセクション ──────────────────────────────────────────────────────────

type PaypayStatus = 'disabled' | 'not_connected' | 'not_requested' | 'pending' | 'available'
  // 旧ステータスとの後方互換
  | 'capability_pending' | 'unavailable' | null;

const PAYPAY_STATUS_CONFIG: Record<Exclude<PaypayStatus, null>, { dot: string; text: string; label: string; desc: string }> = {
  disabled: {
    dot: 'bg-gray-300',
    text: 'text-gray-500',
    label: '無効',
    desc: 'PayPay決済を利用するにはCOMIUスーパー管理者の設定が必要です。詳細はCOMIUサポートにお問い合わせください。',
  },
  not_connected: {
    dot: 'bg-gray-300',
    text: 'text-gray-500',
    label: 'Connect未連携',
    desc: 'Stripe Connect連携を完了するとPayPay決済が利用できます。',
  },
  not_requested: {
    dot: 'bg-amber-400',
    text: 'text-amber-700',
    label: '申請中（自動）',
    desc: 'PayPay利用申請を自動で送信しました。Stripe側の審査が完了次第、自動的に利用可能になります。',
  },
  pending: {
    dot: 'bg-amber-400',
    text: 'text-amber-700',
    label: '審査中',
    desc: 'Stripe側でPayPay利用申請の審査中です。審査完了後、自動的に利用可能になります。',
  },
  available: {
    dot: 'bg-green-500',
    text: 'text-green-700',
    label: '利用可能',
    desc: 'PayPay決済が利用可能です。イベント事前決済・手動決済リンクでPayPayが選択肢として表示されます。',
  },
  // 旧ステータス（後方互換）
  capability_pending: {
    dot: 'bg-amber-400',
    text: 'text-amber-700',
    label: '審査中',
    desc: 'Stripe側でPayPay利用申請の審査中です。審査完了後、自動的に利用可能になります。',
  },
  unavailable: {
    dot: 'bg-amber-400',
    text: 'text-amber-700',
    label: '申請中',
    desc: 'PayPay利用申請を送信しました。Stripe側の審査が完了次第、自動的に利用可能になります。',
  },
};

function PayPaySection({
  paypayStatus,
  paypayWanted,
  onWantedChange,
  saving,
}: {
  paypayStatus: PaypayStatus;
  paypayWanted: boolean;
  onWantedChange: (v: boolean) => void;
  saving: boolean;
}) {
  if (paypayStatus === null) {
    return (
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">PayPay決済</h2>
        <p className="text-xs text-orange-600">PayPay設定情報を取得できませんでした。</p>
      </section>
    );
  }

  const cfg = PAYPAY_STATUS_CONFIG[paypayStatus];

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
      <h2 className="mb-2 text-sm font-semibold text-gray-900">PayPay決済</h2>

      {/* 利用資格ステータス */}
      <div className="flex items-center gap-2 mb-3">
        <span className={`h-2 w-2 rounded-full inline-block ${cfg.dot}`} />
        <span className={`text-sm ${cfg.text}`}>{cfg.label}</span>
      </div>
      <p className="text-xs text-gray-500 leading-relaxed mb-4">{cfg.desc}</p>

      {/* スーパー管理者制限中の場合はトグル非表示 */}
      {paypayStatus === 'disabled' ? (
        <p className="text-xs text-gray-400">PayPay決済はCOMIUにより利用制限されています。</p>
      ) : paypayStatus === 'not_connected' ? (
        <p className="text-xs text-gray-400">Stripe Connectを連携するとPayPay設定が可能になります。</p>
      ) : (
        <>
          {/* PayPay ON/OFF トグル */}
          <div className="flex items-center justify-between py-3 border-t border-gray-100">
            <div>
              <p className="text-sm font-medium text-gray-800">PayPay決済を使用する</p>
              <p className="text-xs text-gray-500 mt-0.5">
                {paypayStatus === 'available'
                  ? 'ONにするとイベント事前決済と手動決済リンクでPayPayが選択肢として表示されます。'
                  : 'Stripe側の利用資格が有効になったときに自動で適用されます。'}
              </p>
            </div>
            <button
              role="switch"
              aria-checked={paypayWanted}
              disabled={saving}
              onClick={() => onWantedChange(!paypayWanted)}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-gray-900 focus:ring-offset-2 disabled:opacity-50 ${
                paypayWanted ? 'bg-gray-900' : 'bg-gray-200'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  paypayWanted ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* 手数料の注記 */}
          {paypayWanted && (
            <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 p-3">
              <p className="text-xs text-amber-800 leading-relaxed">
                PayPayをONにすると、Stripe手数料（PayPay利用条件による）とCOMIU手数料（標準0.9%）が別途発生します。
                既存のカード決済には影響しません。
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ─── Connect セクション ────────────────────────────────────────────────────────

type TosStatus = {
  hasConsented: boolean;
  version: string | null;
  agreedAt: string | null;
};

type TosCurrentVersion = {
  id: string;
  version: string;
  title: string;
};

function ConnectSection() {
  const [status, setStatus] = useState<ConnectStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [starting, setStarting] = useState(false);
  const [activating, setActivating] = useState(false);
  const [actionError, setActionError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [tosStatus, setTosStatus] = useState<TosStatus | null>(null);
  const [tosCurrent, setTosCurrent] = useState<TosCurrentVersion | null>(null);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const searchParams = useSearchParams();
  const oauthErrorCode = searchParams.get('oauth_error');
  const oauthErrorMsg = oauthErrorCode ? (OAUTH_ERROR_MESSAGES[oauthErrorCode] ?? OAUTH_ERROR_MESSAGES['1']) : null;

  function loadStatus() {
    setLoading(true);
    setFetchError(false);
    Promise.all([
      api.tenant.connectStatus(),
      api.payTos.consentStatus().catch(() => null),
      api.payTos.currentVersion().catch(() => null),
    ])
      .then(([connectStatus, tos, tosVer]) => {
        setStatus(connectStatus);
        setTosStatus(tos);
        setTosCurrent(tosVer);
      })
      .catch(() => setFetchError(true))
      .finally(() => setLoading(false));
  }

  useEffect(() => { loadStatus(); }, []);

  async function proceedConnect() {
    setStarting(true);
    setActionError('');
    try {
      const { url } = await api.tenant.connectOAuthUrl();
      window.location.href = url;
    } catch {
      setActionError('Stripe連携の開始に失敗しました。しばらく経ってから再試行してください。');
      setStarting(false);
    }
  }

  async function handleConnect() {
    if (tosStatus?.hasConsented) {
      await proceedConnect();
      return;
    }
    if (tosCurrent) {
      setShowConsentModal(true);
    } else {
      // 現行規約未設定 = COMIU PAY準備中
      setActionError('現在、COMIU PAYの利用開始準備中です。現行の利用規約が設定されるまで、新規のStripe連携はできません。');
    }
  }

  async function handleActivate() {
    setActivating(true);
    setActionError('');
    try {
      await api.tenant.connectActivate();
      loadStatus();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Connect決済の有効化に失敗しました。';
      setActionError(msg);
      setActivating(false);
    }
  }

  function handleRefresh() {
    setRefreshing(true);
    api.tenant.connectStatus()
      .then(setStatus)
      .catch(() => setFetchError(true))
      .finally(() => setRefreshing(false));
  }

  if (loading) {
    return (
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
        <div className="text-sm text-gray-400">読み込み中...</div>
      </section>
    );
  }

  // Stripe API 取得失敗（未連携と誤認させない）
  if (fetchError) {
    return (
      <section className="rounded-xl border border-orange-200 bg-orange-50 p-4 shadow-sm md:p-6">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
        <p className="mb-3 text-sm text-orange-700">
          連携状態の取得に失敗しました。Stripe側の一時的な問題の可能性があります。
        </p>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="rounded-lg border border-orange-300 bg-white px-4 py-2 text-sm font-medium text-orange-700 hover:bg-orange-50 disabled:opacity-50"
        >
          {refreshing ? '確認中...' : '再確認する'}
        </button>
      </section>
    );
  }

  // 未連携
  if (!status?.connected) {
    return (
      <>
        {showConsentModal && tosCurrent && (
          <PayTosConsentModal
            tosVersionId={tosCurrent.id}
            tosTitle={tosCurrent.title}
            onConsented={() => {
              setShowConsentModal(false);
              setTosStatus((p) => p ? { ...p, hasConsented: true } : p);
              proceedConnect();
            }}
            onCancel={() => setShowConsentModal(false)}
          />
        )}
        <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
          <h2 className="mb-1 text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
          {oauthErrorMsg && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {oauthErrorMsg}
            </div>
          )}
          <p className="mb-4 text-xs text-gray-500 leading-relaxed">
            参加費や月会費を受け取るために、Stripeを連携してください。すでにStripeをご利用の方も、新規登録の方も、こちらからお手続きいただけます。
          </p>
          <div className="mb-4 flex items-center gap-2 text-sm text-gray-500">
            <span className="h-2 w-2 rounded-full bg-gray-300 inline-block" />
            未連携
          </div>
          {tosCurrent && !tosStatus?.hasConsented && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              Stripeを連携するには
              <a href="/terms/pay" target="_blank" rel="noopener noreferrer" className="mx-1 font-medium underline hover:text-amber-900">
                COMIU PAY利用規約
              </a>
              への同意が必要です。
            </div>
          )}
          {actionError && <p className="mb-3 text-xs text-red-600">{actionError}</p>}
          <button
            onClick={handleConnect}
            disabled={starting}
            className="rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f49cc] disabled:opacity-50"
          >
            {starting ? '処理中...' : 'Stripeを連携する'}
          </button>
        </section>
      </>
    );
  }

  // 手続き中（onboarding未完了）
  if (!status.detailsSubmitted) {
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm md:p-6">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm text-amber-700">
            <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" />
            手続き中
          </div>
          <button onClick={handleRefresh} disabled={refreshing} className="text-xs text-amber-600 hover:underline disabled:opacity-50">
            {refreshing ? '確認中...' : '状態を更新'}
          </button>
        </div>
        <p className="mb-4 text-xs text-amber-700 leading-relaxed">
          Stripeアカウントの登録手続きが完了していません。Stripeダッシュボードから続きを行ってください。
        </p>
        <a
          href="https://dashboard.stripe.com/account"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-lg border border-[#635BFF] px-4 py-2 text-sm font-medium text-[#635BFF] hover:bg-purple-50"
        >
          Stripeダッシュボードで確認する
        </a>
      </section>
    );
  }

  // 要対応（requirements あり）
  if (status.requirementsDue.length > 0) {
    return (
      <section className="rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm md:p-6">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm text-red-700">
            <span className="h-2 w-2 rounded-full bg-red-500 inline-block" />
            要対応（追加情報の提出が必要です）
          </div>
          <button onClick={handleRefresh} disabled={refreshing} className="text-xs text-red-600 hover:underline disabled:opacity-50">
            {refreshing ? '確認中...' : '状態を更新'}
          </button>
        </div>
        {status.displayName && (
          <p className="mb-2 text-xs text-gray-600">連携先: <span className="font-medium">{status.displayName}</span></p>
        )}
        <p className="mb-3 text-xs text-red-700 leading-relaxed">
          Stripeから追加の情報提出が求められています。対応しないと決済・入金が停止されます。
        </p>
        <div className="mb-4 flex flex-col gap-1">
          <StatusBadge ok={status.chargesEnabled} label={`決済受付: ${status.chargesEnabled ? '有効' : '停止中'}`} />
          <StatusBadge ok={status.payoutsEnabled} label={`入金: ${status.payoutsEnabled ? '有効' : '停止中'}`} />
        </div>
        <a
          href="https://dashboard.stripe.com/account"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Stripeダッシュボードで対応する
        </a>
      </section>
    );
  }

  // 連携済み（全要件クリア）
  const fullyEnabled = status.chargesEnabled && status.payoutsEnabled;
  const connectActive = status.paymentMode === 'connect';
  const needsReconsent = tosCurrent && !tosStatus?.hasConsented;
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
        <button onClick={handleRefresh} disabled={refreshing} className="text-xs text-gray-500 hover:underline disabled:opacity-50">
          {refreshing ? '確認中...' : '状態を更新'}
        </button>
      </div>
      {needsReconsent && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          COMIU PAY利用規約が更新されました。
          <a href="/terms/pay" target="_blank" rel="noopener noreferrer" className="ml-1 font-medium underline hover:text-amber-900">
            規約を確認する
          </a>
          （現在の決済処理への影響はありません）
        </div>
      )}
      {oauthErrorMsg && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {oauthErrorMsg}
        </div>
      )}
      <div className="mb-3 flex items-center gap-2 text-sm text-green-700">
        <span className="h-2 w-2 rounded-full bg-green-500 inline-block" />
        連携済み
      </div>
      {status.displayName && (
        <p className="mb-3 text-xs text-gray-600">連携先: <span className="font-medium">{status.displayName}</span></p>
      )}
      <div className="flex flex-col gap-1 mb-4">
        <StatusBadge ok={status.chargesEnabled} label={`決済受付: ${status.chargesEnabled ? '有効' : '停止中'}`} />
        <StatusBadge ok={status.payoutsEnabled} label={`入金: ${status.payoutsEnabled ? '有効' : '停止中'}`} />
        <StatusBadge ok={connectActive} label={`Connect決済: ${connectActive ? '有効' : '未有効化'}`} />
      </div>
      {actionError && <p className="mb-3 text-xs text-red-600">{actionError}</p>}
      {fullyEnabled && !connectActive && (
        <div className="mb-4">
          <p className="mb-2 text-xs text-gray-500 leading-relaxed">
            Connect決済を有効化すると、イベント事前決済やサブスク会員の受付が可能になります。売上は直接Stripeアカウントへ入金されます。
          </p>
          <button
            onClick={handleActivate}
            disabled={activating}
            className="rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f49cc] disabled:opacity-50"
          >
            {activating ? '有効化中...' : 'Connect決済を有効化する'}
          </button>
        </div>
      )}
      {connectActive && (
        <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-xs text-green-800 leading-relaxed">
          <p className="font-semibold mb-1">Connect決済が有効です</p>
          <p>イベント作成時に「事前決済を必須にする」を選択すると参加者がStripe Checkoutで決済できます。サブスク会員は管理画面のサブスク設定から作成できます。</p>
        </div>
      )}
      {!fullyEnabled && (
        <a
          href="https://dashboard.stripe.com/account"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f49cc]"
        >
          Stripeダッシュボードで確認する
        </a>
      )}
    </section>
  );
}

const tabs = [
  { label: '団体情報', href: '/admin/settings' },
  { label: 'LINE連携', href: '/admin/settings/line' },
  { label: 'Stripe決済', href: '/admin/settings/stripe', active: true },
  { label: 'プラン', href: '/admin/settings/plan' },
];

function SettingsTabs() {
  return (
    <nav className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-gray-200 px-4 md:mx-0 md:px-0">
      {tabs.map((tab) =>
        tab.active ? (
          <span key={tab.href} className="whitespace-nowrap border-b-2 border-[#06C755] px-4 py-2 text-sm font-medium text-[#06C755]">
            {tab.label}
          </span>
        ) : (
          <Link key={tab.href} href={tab.href} className="whitespace-nowrap border-b-2 border-transparent px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700">
            {tab.label}
          </Link>
        ),
      )}
    </nav>
  );
}

export default function StripeSettingsPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [paypayStatus, setPaypayStatus] = useState<PaypayStatus>(null);
  const [paypayWanted, setPaypayWanted] = useState(false);
  const [savingPaypay, setSavingPaypay] = useState(false);

  useEffect(() => {
    api.tenant.get().then(setTenant);
    api.tenant.feeConfigs()
      .then((info) => {
        setPaypayStatus(info.paypayStatus);
        setPaypayWanted(info.paypayWanted ?? false);
      })
      .catch(() => setPaypayStatus(null));
  }, []);

  async function handlePaypayToggle(wanted: boolean) {
    setSavingPaypay(true);
    try {
      await api.tenant.updatePaypay(wanted);
      setPaypayWanted(wanted);
    } catch {
      // 失敗時は元に戻す（state変更なし）
    } finally {
      setSavingPaypay(false);
    }
  }

  if (!tenant) {
    return <div className="px-4 py-12 text-center text-sm text-gray-400">読み込み中...</div>;
  }

  if (tenant.plan !== 'pro') {
    return (
      <div className="px-4 py-4 md:px-6 md:py-6">
        <div className="mx-auto max-w-2xl">
          <h1 className="mb-5 text-2xl font-bold text-gray-900">設定</h1>
          <SettingsTabs />
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
            <p className="mb-1 text-base font-semibold text-amber-800">Stripe事前決済はPROプランの機能です</p>
            <p className="mb-4 text-sm text-amber-700">Stripe連携によるイベント事前決済にはPROプランへのアップグレードが必要です。</p>
            <Link href="/admin/settings/plan" className="inline-block rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-gray-700">
              PROプランを見る
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-4 md:px-6 md:py-6">
      <div className="mx-auto max-w-2xl">
        <h1 className="mb-5 text-2xl font-bold text-gray-900">設定</h1>
        <SettingsTabs />
        <SaveToast show={false} />

        <div className="space-y-5">
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
            <p className="mb-1 font-semibold">Stripe Connect（COMIU Pay）</p>
            <p className="leading-relaxed">
              Stripe Connectを使ったCOMIU標準の決済方式です。APIキーの入力は不要で、
              Stripeアカウントと安全に連携できます。
            </p>
          </div>

          <ConnectSection />
          <FeeSection />
          <PayPaySection
            paypayStatus={paypayStatus}
            paypayWanted={paypayWanted}
            onWantedChange={handlePaypayToggle}
            saving={savingPaypay}
          />
        </div>
      </div>
    </div>
  );
}

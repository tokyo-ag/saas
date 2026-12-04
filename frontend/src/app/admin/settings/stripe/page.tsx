'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, Tenant } from '@/lib/api';
import { SaveToast } from '@/components/ui/SaveToast';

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

function StatusBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${ok ? 'text-green-700' : 'text-gray-500'}`}>
      <span className={`h-2 w-2 rounded-full inline-block ${ok ? 'bg-green-500' : 'bg-gray-300'}`} />
      {label}
    </span>
  );
}

function ConnectSection() {
  const [status, setStatus] = useState<ConnectStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [starting, setStarting] = useState(false);
  const [oauthStarting, setOauthStarting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const searchParams = useSearchParams();
  const oauthErrorCode = searchParams.get('oauth_error');
  const oauthErrorMsg = oauthErrorCode ? (OAUTH_ERROR_MESSAGES[oauthErrorCode] ?? OAUTH_ERROR_MESSAGES['1']) : null;

  function loadStatus() {
    setLoading(true);
    setFetchError(false);
    api.tenant.connectStatus()
      .then(setStatus)
      .catch(() => setFetchError(true))
      .finally(() => setLoading(false));
  }

  useEffect(() => { loadStatus(); }, []);

  async function handleConnect() {
    setStarting(true);
    setActionError('');
    try {
      const { url } = await api.tenant.connectOnboard();
      window.location.href = url;
    } catch {
      setActionError('Stripe連携の開始に失敗しました。しばらく経ってから再試行してください。');
      setStarting(false);
    }
  }

  async function handleOAuthConnect() {
    setOauthStarting(true);
    setActionError('');
    try {
      const { url } = await api.tenant.connectOAuthUrl();
      window.location.href = url;
    } catch {
      setActionError('既存アカウント連携の開始に失敗しました。しばらく経ってから再試行してください。');
      setOauthStarting(false);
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
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
        {oauthErrorMsg && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {oauthErrorMsg}
          </div>
        )}
        <p className="mb-4 text-xs text-gray-500 leading-relaxed">
          参加者からの事前決済を受け取るには、Stripeアカウントとの連携が必要です。
          既存のStripeアカウントをお持ちの方も、新規の方も利用できます。
        </p>
        <div className="mb-4 flex items-center gap-2 text-sm text-gray-500">
          <span className="h-2 w-2 rounded-full bg-gray-300 inline-block" />
          未連携
        </div>
        {actionError && <p className="mb-3 text-xs text-red-600">{actionError}</p>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            onClick={handleConnect}
            disabled={starting || oauthStarting}
            className="rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f49cc] disabled:opacity-50"
          >
            {starting ? '処理中...' : '新規でStripe登録して連携する'}
          </button>
          <button
            onClick={handleOAuthConnect}
            disabled={starting || oauthStarting}
            className="rounded-lg border border-[#635BFF] px-4 py-2 text-sm font-medium text-[#635BFF] hover:bg-purple-50 disabled:opacity-50"
          >
            {oauthStarting ? '処理中...' : '既存のStripeアカウントで連携する'}
          </button>
        </div>
      </section>
    );
  }

  // 手続き中（onboarding未完了）
  if (!status.detailsSubmitted) {
    const isStandard = status.connectType === 'standard';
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
          Stripeアカウントの登録手続きが完了していません。以下から続きを行ってください。
        </p>
        {actionError && <p className="mb-3 text-xs text-red-600">{actionError}</p>}
        {isStandard ? (
          <a
            href="https://dashboard.stripe.com/account"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-lg border border-[#635BFF] px-4 py-2 text-sm font-medium text-[#635BFF] hover:bg-purple-50"
          >
            Stripeダッシュボードで確認する
          </a>
        ) : (
          <button
            onClick={handleConnect}
            disabled={starting}
            className="rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f49cc] disabled:opacity-50"
          >
            {starting ? '処理中...' : '登録手続きを続ける'}
          </button>
        )}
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
        {actionError && <p className="mb-3 text-xs text-red-600">{actionError}</p>}
        <button
          onClick={handleConnect}
          disabled={starting}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
        >
          {starting ? '処理中...' : 'Stripeで要件を確認する'}
        </button>
      </section>
    );
  }

  // 連携済み（全要件クリア）
  const fullyEnabled = status.chargesEnabled && status.payoutsEnabled;
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">Stripe Connect連携</h2>
        <button onClick={handleRefresh} disabled={refreshing} className="text-xs text-gray-500 hover:underline disabled:opacity-50">
          {refreshing ? '確認中...' : '状態を更新'}
        </button>
      </div>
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
      </div>
      {fullyEnabled ? (
        <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-xs text-green-800 leading-relaxed">
          <p className="font-semibold mb-1">連携が完了しています</p>
          <p>次のステップ: イベント作成時に「事前決済を必須にする」を有効にすると、参加者がStripe Checkoutで決済できます。決済切替の有効化は次フェーズで行います。</p>
        </div>
      ) : (
        <div>
          {actionError && <p className="mb-3 text-xs text-red-600">{actionError}</p>}
          <button
            onClick={handleConnect}
            disabled={starting}
            className="rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#4f49cc] disabled:opacity-50"
          >
            {starting ? '処理中...' : 'Stripeで確認する'}
          </button>
        </div>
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

  useEffect(() => {
    api.tenant.get().then(setTenant);
  }, []);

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
              Stripeアカウントと安全に連携できます。手数料はCOMIU側では0%です。
            </p>
          </div>

          <ConnectSection />
        </div>
      </div>
    </div>
  );
}

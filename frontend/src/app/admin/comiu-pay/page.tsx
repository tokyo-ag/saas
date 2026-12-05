'use client';

import { useEffect, useState } from 'react';
import { api, PaymentLink, ComiuPayment, RefundRecord, Event } from '@/lib/api';

type Tab = '概要' | 'イベント事前決済' | '手動決済リンク' | '決済履歴' | '返金管理';
const TABS: Tab[] = ['概要', 'イベント事前決済', '手動決済リンク', '決済履歴', '返金管理'];

function formatAmount(yen: number) {
  return `¥${yen.toLocaleString('ja-JP')}`;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('ja-JP', {
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-200 active:bg-gray-300"
    >
      {copied ? 'コピー済み' : 'URLコピー'}
    </button>
  );
}

type FeeSummary = {
  totalGross: number;
  totalStripeFee: number;
  totalApplicationFee: number;
  totalRefund: number;
  totalFeeRefund: number;
  netReceived: number;
};

function OverviewTab({ links, payments, totalRevenue, feeSummary, loading }: {
  links: PaymentLink[];
  payments: ComiuPayment[];
  totalRevenue: number;
  feeSummary: FeeSummary | null;
  loading: boolean;
}) {
  const activeLinks = links.filter((l) => l.active);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs text-gray-500">決済リンク（有効）</p>
          <p className="mt-1 text-2xl font-bold text-gray-900">{loading ? '…' : `${activeLinks.length}件`}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs text-gray-500">直近50件の売上合計</p>
          <p className="mt-1 text-2xl font-bold text-[#06C755]">{loading ? '…' : formatAmount(totalRevenue)}</p>
        </div>
      </div>
      {feeSummary && (feeSummary.totalGross > 0) && (
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-bold text-gray-700 mb-3">手数料内訳（事前決済）</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500">総売上</span>
              <span className="text-sm font-bold text-gray-900">{formatAmount(feeSummary.totalGross)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500">Stripe手数料</span>
              <span className="text-sm text-gray-600">-{formatAmount(feeSummary.totalStripeFee)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500">COMIU手数料</span>
              <span className="text-sm text-gray-600">-{formatAmount(feeSummary.totalApplicationFee)}</span>
            </div>
            {feeSummary.totalRefund > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500">返金額</span>
                <span className="text-sm text-red-500">-{formatAmount(feeSummary.totalRefund)}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-2 mt-1">
              <span className="text-xs font-bold text-gray-700">純受取額（概算）</span>
              <span className="text-sm font-bold text-[#06C755]">{formatAmount(feeSummary.netReceived)}</span>
            </div>
          </div>
        </div>
      )}
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <p className="text-xs text-gray-500 mb-2">直近の決済（3件）</p>
        {loading ? <p className="text-sm text-gray-400">読み込み中...</p> : payments.slice(0, 3).length === 0 ? (
          <p className="text-sm text-gray-400">決済履歴がありません</p>
        ) : (
          <div className="space-y-2">
            {payments.slice(0, 3).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className="text-sm text-gray-700 truncate">{p.description || '—'}</span>
                <span className="text-sm font-bold text-gray-900 shrink-0">{formatAmount(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AdvancePaymentTab() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.events.list().then((data) => {
      setEvents(data.filter((e) => e.paymentRequired && (e.paymentTiming === 'advance' || e.paymentTiming === 'both')));
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-gray-400">読み込み中...</p>;
  if (events.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">
        事前決済が有効なイベントがありません
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {events.map((e) => (
        <a
          key={e.id}
          href={`/admin/events/${e.id}`}
          className="block rounded-xl border border-gray-200 bg-white p-4 hover:border-[#06C755] transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-gray-900">{e.title}</p>
              <p className="text-xs text-gray-400 mt-0.5">
                {e.heldAt ? formatDate(e.heldAt) : '—'}
              </p>
            </div>
            <div className="text-right shrink-0">
              {e.priceMale != null || e.priceFemale != null ? (
                <p className="text-xs text-[#06C755] font-bold">
                  男{formatAmount(e.priceMale ?? 0)} / 女{formatAmount(e.priceFemale ?? 0)}
                </p>
              ) : e.price != null ? (
                <p className="text-xs text-[#06C755] font-bold">{formatAmount(e.price)}</p>
              ) : null}
              <p className="text-[11px] text-gray-400 mt-0.5">
                {e.paymentTiming === 'advance' ? '事前決済のみ' : '事前・当日'}
              </p>
            </div>
          </div>
        </a>
      ))}
    </div>
  );
}

function ManualLinkTab({ links, loading }: { links: PaymentLink[]; loading: boolean }) {
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [localLinks, setLocalLinks] = useState<PaymentLink[]>(links);

  useEffect(() => {
    setLocalLinks(links);
  }, [links]);

  const activeLinks = localLinks.filter((l) => l.active);
  const inactiveLinks = localLinks.filter((l) => !l.active);

  const isConnectError = createError.includes('Connect未連携') || createError.includes('審査が完了');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    if (!label.trim()) {
      setCreateError('ラベルを入力してください');
      return;
    }
    const amountNum = Number(amount);
    if (!amount || isNaN(amountNum) || amountNum < 100) {
      setCreateError('金額は100円以上で入力してください');
      return;
    }
    if (amountNum % 100 !== 0) {
      setCreateError('金額は100円単位で入力してください');
      return;
    }
    setCreating(true);
    try {
      const link = await api.comiuPay.createLink({ label: label.trim(), amount: amountNum });
      setLocalLinks((prev) => [link, ...prev]);
      setLabel('');
      setAmount('');
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : '作成に失敗しました');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeactivate(linkId: string) {
    if (!confirm('このリンクを無効化しますか？')) return;
    try {
      const updated = await api.comiuPay.deactivateLink(linkId);
      setLocalLinks((prev) => prev.map((l) => l.id === linkId ? updated : l));
    } catch {
      alert('無効化に失敗しました');
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="mb-4 text-sm font-bold text-gray-900">決済リンクを発行する</h2>
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">ラベル（例：12/15バスケ参加費）</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={50}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              placeholder="支払い用途を入力"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">金額（円）</label>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">¥</span>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                min={100}
                step={100}
                className="w-32 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                placeholder="1500"
              />
            </div>
          </div>
          {createError && (
            <div className={`rounded-lg p-3 text-xs ${isConnectError ? 'border border-yellow-200 bg-yellow-50 text-yellow-800' : 'text-red-500'}`}>
              {createError}
              {isConnectError && (
                <a href="/admin/settings/stripe" className="ml-1 font-medium underline">Stripe設定へ →</a>
              )}
            </div>
          )}
          <button
            type="submit"
            disabled={creating}
            className="flex h-10 w-full items-center justify-center rounded-full bg-[#06C755] text-sm font-bold text-white disabled:opacity-50"
          >
            {creating ? '作成中...' : 'リンクを発行する'}
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-bold text-gray-700">有効なリンク</h2>
        {loading ? <p className="text-sm text-gray-400">読み込み中...</p> : activeLinks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">まだリンクがありません</p>
        ) : (
          <div className="space-y-2">
            {activeLinks.map((link) => (
              <div key={link.id} className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-900">{link.label}</p>
                    <p className="text-xs text-[#06C755] font-bold">{formatAmount(link.amount)}</p>
                    <p className="mt-1 truncate text-[11px] text-gray-400">{link.url}</p>
                    <p className="text-[11px] text-gray-300">{formatDate(link.createdAt)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <CopyButton text={link.url} />
                    <button onClick={() => handleDeactivate(link.id)} className="text-[11px] text-gray-400 hover:text-red-500">無効化</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {inactiveLinks.length > 0 && (
        <details className="rounded-xl border border-gray-100 bg-gray-50">
          <summary className="cursor-pointer px-4 py-3 text-xs text-gray-400 hover:text-gray-600">
            無効化済みリンク（{inactiveLinks.length}件）
          </summary>
          <div className="space-y-2 p-3 pt-0">
            {inactiveLinks.map((link) => (
              <div key={link.id} className="rounded-lg border border-gray-200 bg-white px-4 py-3 opacity-50">
                <p className="text-sm font-semibold text-gray-700 line-through">{link.label}</p>
                <p className="text-xs text-gray-400">{formatAmount(link.amount)} · {formatDate(link.createdAt)}</p>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function PaymentHistoryTab({ payments, loading }: { payments: ComiuPayment[]; loading: boolean }) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-bold text-gray-700">直近の決済履歴</h2>
      {loading ? <p className="text-sm text-gray-400">読み込み中...</p> : payments.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">決済履歴がありません</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          {payments.map((p, i) => (
            <div key={p.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${i > 0 ? 'border-t border-gray-100' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-gray-800">{p.description || '—'}</p>
                <p className="text-[11px] text-gray-400">{formatDate(p.createdAt)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-sm font-bold text-gray-900">{formatAmount(p.amount)}</span>
                {p.receiptUrl && (
                  <a href={p.receiptUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-gray-400 hover:text-gray-600 underline">領収書</a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function RefundsTab() {
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [reservationId, setReservationId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    api.refunds.list().then(setRefunds).catch(() => {}).finally(() => setLoading(false));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!reservationId.trim() || !refundAmount || Number(refundAmount) < 1) {
      setError('予約IDと返金額（1円以上）を入力してください');
      return;
    }
    if (!confirm(`¥${Number(refundAmount).toLocaleString('ja-JP')} を返金します。よろしいですか？`)) return;
    setCreating(true);
    try {
      const refund = await api.refunds.create({
        reservationId: reservationId.trim(),
        amount: Number(refundAmount),
        reason: refundReason.trim() || undefined,
      });
      setRefunds((prev) => [refund, ...prev]);
      setReservationId('');
      setRefundAmount('');
      setRefundReason('');
      setSuccess('返金処理が完了しました');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '返金処理に失敗しました');
    } finally {
      setCreating(false);
    }
  }

  const statusLabel: Record<string, string> = {
    succeeded: '成功',
    pending: '処理中',
    failed: '失敗',
    canceled: 'キャンセル',
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="mb-1 text-sm font-bold text-gray-900">返金を処理する</h2>
        <p className="mb-4 text-xs text-gray-500">Stripeを通じて実際の返金処理を行います。取り消しできません。</p>
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">予約ID</label>
            <input
              type="text"
              value={reservationId}
              onChange={(e) => setReservationId(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">返金額（円）</label>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">¥</span>
              <input
                type="number"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                min={1}
                className="w-32 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
                placeholder="1500"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">返金理由（任意）</label>
            <input
              type="text"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              maxLength={100}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
              placeholder="キャンセルによる返金など"
            />
          </div>
          {error && <p className="rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</p>}
          {success && <p className="rounded-lg bg-green-50 p-3 text-xs text-green-700">{success}</p>}
          <button
            type="submit"
            disabled={creating}
            className="flex h-10 w-full items-center justify-center rounded-full bg-red-500 text-sm font-bold text-white disabled:opacity-50 hover:bg-red-600"
          >
            {creating ? '処理中...' : '返金を実行する'}
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-bold text-gray-700">返金履歴</h2>
        {loading ? <p className="text-sm text-gray-400">読み込み中...</p> : refunds.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">返金履歴がありません</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            {refunds.map((r, i) => (
              <div key={r.id} className={`px-4 py-3 ${i > 0 ? 'border-t border-gray-100' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900">{formatAmount(r.amount)}</p>
                    {r.reservation?.event && (
                      <p className="text-xs text-gray-500 truncate">{r.reservation.event.title}</p>
                    )}
                    {r.reservation?.member && (
                      <p className="text-xs text-gray-400">{r.reservation.member.name}</p>
                    )}
                    {r.reason && <p className="text-xs text-gray-400 mt-0.5">{r.reason}</p>}
                    <p className="text-[11px] text-gray-300 mt-0.5">{r.refundedAt ? formatDate(r.refundedAt) : formatDate(r.createdAt)}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${r.status === 'succeeded' ? 'bg-green-100 text-green-700' : r.status === 'failed' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'}`}>
                    {statusLabel[r.status] ?? r.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function ComiuPayPage() {
  const [activeTab, setActiveTab] = useState<Tab>('概要');
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [payments, setPayments] = useState<ComiuPayment[]>([]);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [feeSummary, setFeeSummary] = useState<FeeSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.comiuPay.listLinks(),
      api.comiuPay.listPayments(),
      api.comiuPay.feeSummary().catch(() => null),
    ]).then(([linksData, paymentsData, feeData]) => {
      setLinks(linksData);
      setPayments(paymentsData.payments);
      setTotalRevenue(paymentsData.total);
      setFeeSummary(feeData);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06C755] text-white">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>
          </svg>
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">COMIU PAY</h1>
          <p className="text-xs text-gray-500">決済リンク発行・売上管理</p>
        </div>
      </div>

      {/* タブナビゲーション */}
      <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === '概要' && (
        <OverviewTab links={links} payments={payments} totalRevenue={totalRevenue} feeSummary={feeSummary} loading={loading} />
      )}
      {activeTab === 'イベント事前決済' && <AdvancePaymentTab />}
      {activeTab === '手動決済リンク' && <ManualLinkTab links={links} loading={loading} />}
      {activeTab === '決済履歴' && <PaymentHistoryTab payments={payments} loading={loading} />}
      {activeTab === '返金管理' && <RefundsTab />}
    </div>
  );
}

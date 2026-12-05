'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, AppFeeConfig, AppFeeConfigHistory, RevenueReport, TenantWithStats } from '@/lib/api';

type Tab = '料率設定' | '変更履歴' | '収益レポート';
const TABS: Tab[] = ['料率設定', '変更履歴', '収益レポート'];

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  event_advance: 'イベント事前決済',
  payment_link: '手動決済リンク',
  subscription: 'サブスク',
};

function formatRate(rate: number) {
  return `${(rate * 100).toFixed(2)}%`;
}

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

type FeeConfigsByTenant = {
  tenantId: string | null;
  tenantName: string;
  configs: AppFeeConfig[];
};

function groupByTenant(configs: AppFeeConfig[], tenants: TenantWithStats[]): FeeConfigsByTenant[] {
  const tenantMap = new Map(tenants.map((t) => [t.id, t.name]));
  const grouped = new Map<string | null, AppFeeConfig[]>();

  for (const cfg of configs) {
    const key = cfg.tenantId;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(cfg);
  }

  const result: FeeConfigsByTenant[] = [];

  // グローバルデフォルト先頭
  if (grouped.has(null)) {
    result.push({ tenantId: null, tenantName: 'グローバルデフォルト', configs: grouped.get(null)! });
  }

  for (const [tenantId, cfgs] of grouped.entries()) {
    if (tenantId === null) continue;
    result.push({
      tenantId,
      tenantName: tenantMap.get(tenantId) ?? tenantId,
      configs: cfgs,
    });
  }

  return result;
}

function FeeConfigRow({
  config,
  onSave,
}: {
  config: AppFeeConfig;
  onSave: (id: string, feeRate: number, enabled: boolean) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [rateStr, setRateStr] = useState(String((config.feeRate * 100).toFixed(2)));
  const [enabled, setEnabled] = useState(config.enabled);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    const rate = parseFloat(rateStr) / 100;
    if (isNaN(rate) || rate < 0 || rate > 1) return;
    setSaving(true);
    try {
      await onSave(config.id, rate, enabled);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-gray-800">
          {PAYMENT_TYPE_LABELS[config.paymentType] ?? config.paymentType}
        </p>
        {!editing && (
          <p className="text-xs text-gray-400">
            {formatRate(config.feeRate)}
            <span className={`ml-2 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${config.enabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
              {config.enabled ? '有効' : '無効'}
            </span>
          </p>
        )}
      </div>
      {editing ? (
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={rateStr}
              onChange={(e) => setRateStr(e.target.value)}
              step="0.01"
              min="0"
              max="100"
              className="w-20 rounded border border-gray-300 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#06C755]"
            />
            <span className="text-xs text-gray-500">%</span>
          </div>
          <label className="flex items-center gap-1 text-xs text-gray-600">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-3 w-3 rounded"
            />
            有効
          </label>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded bg-[#06C755] px-2 py-1 text-xs text-white disabled:opacity-50"
          >
            保存
          </button>
          <button
            onClick={() => { setRateStr(String((config.feeRate * 100).toFixed(2))); setEnabled(config.enabled); setEditing(false); }}
            className="rounded bg-gray-100 px-2 py-1 text-xs text-gray-600"
          >
            取消
          </button>
        </div>
      ) : (
        <button
          onClick={() => setEditing(true)}
          className="rounded bg-gray-100 px-2 py-1 text-xs text-gray-600 hover:bg-gray-200"
        >
          編集
        </button>
      )}
    </div>
  );
}

function FeeConfigsTab({
  configs,
  tenants,
  onRefresh,
}: {
  configs: AppFeeConfig[];
  tenants: TenantWithStats[];
  onRefresh: () => void;
}) {
  const [filter, setFilter] = useState('');
  const grouped = groupByTenant(configs, tenants);
  const filtered = filter
    ? grouped.filter((g) => g.tenantName.includes(filter) || g.tenantId === null)
    : grouped;

  async function handleSave(configId: string, feeRate: number, enabled: boolean) {
    const cfg = configs.find((c) => c.id === configId);
    if (!cfg) return;
    await api.superadmin.upsertFeeConfig({
      tenantId: cfg.tenantId ?? '',
      paymentType: cfg.paymentType,
      feeRate,
      enabled,
    });
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <input
        type="text"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="団体名で絞り込み…"
        className="w-full max-w-xs rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
      />
      {filtered.length === 0 && (
        <p className="text-sm text-gray-400">設定がありません</p>
      )}
      {filtered.map((group) => (
        <div key={group.tenantId ?? '__global__'} className="rounded-xl border border-gray-200 bg-white p-4">
          <p className={`mb-2 text-xs font-bold ${group.tenantId === null ? 'text-[#06C755]' : 'text-gray-500'}`}>
            {group.tenantName}
          </p>
          <div className="divide-y divide-gray-100">
            {group.configs.map((cfg) => (
              <FeeConfigRow key={cfg.id} config={cfg} onSave={handleSave} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function HistoryTab({ history }: { history: AppFeeConfigHistory[] }) {
  if (history.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">
        変更履歴がありません
      </p>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {history.map((h, i) => (
        <div key={h.id} className={`px-4 py-3 ${i > 0 ? 'border-t border-gray-100' : ''}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-gray-700">{h.changedBy}</p>
              <div className="mt-0.5 flex flex-wrap gap-2 text-xs text-gray-500">
                {h.oldFeeRate != null && h.newFeeRate != null && h.oldFeeRate !== h.newFeeRate && (
                  <span>
                    料率: {formatRate(h.oldFeeRate)} → {formatRate(h.newFeeRate)}
                  </span>
                )}
                {h.oldEnabled != null && h.newEnabled != null && h.oldEnabled !== h.newEnabled && (
                  <span>
                    状態: {h.oldEnabled ? '有効' : '無効'} → {h.newEnabled ? '有効' : '無効'}
                  </span>
                )}
                {h.reason && <span className="text-gray-400">({h.reason})</span>}
              </div>
            </div>
            <span className="shrink-0 text-[11px] text-gray-300">{formatDate(h.createdAt)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function RevenueReportTab() {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = today.slice(0, 7) + '-01';
  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<RevenueReport | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const r = await api.superadmin.revenueReport(from, to);
      setReport(r);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">開始日</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">終了日</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]"
          />
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="rounded-lg bg-[#06C755] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#05a847] disabled:opacity-50"
        >
          {loading ? '集計中…' : '集計'}
        </button>
      </div>

      {report && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">COMIU手数料収入</p>
              <p className="mt-1 text-xl font-bold text-[#06C755]">{formatAmount(report.totalApplicationFee)}</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">手数料返金額</p>
              <p className="mt-1 text-xl font-bold text-red-500">-{formatAmount(report.totalFeeRefund)}</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">Stripe手数料（参考）</p>
              <p className="mt-1 text-xl font-bold text-gray-600">{formatAmount(report.totalStripeFee)}</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">純収入</p>
              <p className="mt-1 text-xl font-bold text-gray-900">{formatAmount(report.netRevenue)}</p>
            </div>
          </div>

          {report.byPaymentType.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <div className="border-b border-gray-100 px-4 py-3">
                <p className="text-sm font-bold text-gray-900">決済種別内訳</p>
              </div>
              {report.byPaymentType.map((row, i) => (
                <div key={row.paymentType} className={`flex items-center justify-between gap-2 px-4 py-3 ${i > 0 ? 'border-t border-gray-100' : ''}`}>
                  <p className="text-sm text-gray-700">{PAYMENT_TYPE_LABELS[row.paymentType] ?? row.paymentType}</p>
                  <div className="text-right">
                    <p className="text-sm font-bold text-gray-900">{formatAmount(row.applicationFee)}</p>
                    {row.feeRefund > 0 && (
                      <p className="text-xs text-red-400">返金 -{formatAmount(row.feeRefund)}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function FeesPage() {
  const [activeTab, setActiveTab] = useState<Tab>('料率設定');
  const [configs, setConfigs] = useState<AppFeeConfig[]>([]);
  const [history, setHistory] = useState<AppFeeConfigHistory[]>([]);
  const [tenants, setTenants] = useState<TenantWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.all([
      api.superadmin.listFeeConfigs(),
      api.superadmin.feeHistory(),
      api.superadmin.list(),
    ]).then(([cfgs, hist, tts]) => {
      setConfigs(cfgs);
      setHistory(hist);
      setTenants(tts);
    }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <div className="bg-white border-b border-gray-200 px-4 sm:px-8 py-4 sm:py-5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Link href="/superadmin" className="text-sm text-gray-400 hover:text-gray-600">COMIU 管理</Link>
              <span className="text-gray-300">/</span>
              <h1 className="text-lg font-bold text-gray-900">手数料設定</h1>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">Application Fee 料率・収益レポート</p>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-8 pt-4">
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
          {TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${activeTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-8 py-4 sm:py-6">
        {loading && activeTab !== '収益レポート' ? (
          <p className="text-sm text-gray-400">読み込み中...</p>
        ) : activeTab === '料率設定' ? (
          <FeeConfigsTab configs={configs} tenants={tenants} onRefresh={load} />
        ) : activeTab === '変更履歴' ? (
          <HistoryTab history={history} />
        ) : (
          <RevenueReportTab />
        )}
      </div>
    </div>
  );
}

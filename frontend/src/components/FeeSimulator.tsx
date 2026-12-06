'use client';

import { useState } from 'react';

interface FeeSimulatorProps {
  /** 放課後ばすけのアプリケーション手数料率（Stripe決済手数料3.96%税込を除く。例: 0.009 = 0.9%）。
   *  公開ページは標準料率（0.009）固定。管理画面は実際の設定値を渡す。 */
  applicationFeeRate?: number;
  title?: string;
}

interface ServiceEntry {
  name: string;
  totalRatePercent: number;
  fixedJpy?: number;
  withdrawalJpy?: number;
  note: string;
  unconfirmed?: boolean;
}

function computeNet(amount: number, entry: ServiceEntry) {
  const fee = Math.ceil(amount * (entry.totalRatePercent / 100)) + (entry.fixedJpy ?? 0) + (entry.withdrawalJpy ?? 0);
  return { fee, net: amount - fee };
}

export default function FeeSimulator({
  applicationFeeRate = 0.009,
  title = '手数料シミュレーター',
}: FeeSimulatorProps) {
  const [amount, setAmount] = useState(10000);

  // 2026-04-01以降、Stripe手数料は消費税課税対象: 国内カード 3.6%×1.1=3.96%
  const stripeBaseRate = 3.96;
  const appFeePercent = applicationFeeRate * 100;
  const comiuTotal = stripeBaseRate + appFeePercent;

  const services: ServiceEntry[] = [
    {
      name: '放課後ばすけ',
      totalRatePercent: comiuTotal,
      note: `Stripe ${stripeBaseRate}%（税込） + プラットフォーム ${appFeePercent.toFixed(2)}%`,
    },
    {
      name: 'Peatix',
      totalRatePercent: 4.9,
      fixedJpy: 99,
      note: '4.9% + ¥99/件（公式: 2026年調査）',
    },
    {
      name: 'メンバーペイ',
      totalRatePercent: 5.5,
      fixedJpy: 99,
      note: '5.5% + ¥99/件（公式: 2026年調査）',
    },
    {
      name: 'SelectType',
      totalRatePercent: 4.6,
      note: '4.6%（有料プラン・公式: 2026年調査）',
    },
    {
      name: 'STORES予約',
      totalRatePercent: 3.3,
      note: '3.3%（スタンダードプラン・公式: 2026年調査）',
    },
    {
      name: 'hacomono',
      totalRatePercent: 3.6,
      note: '3.6%（参考値・要確認）',
      unconfirmed: true,
    },
  ];

  const presets = [1000, 3000, 5000, 10000, 30000, 50000, 100000];

  return (
    <div className="bg-white rounded-xl border p-6 space-y-5">
      <h3 className="text-lg font-semibold">{title}</h3>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">売上金額（円）</label>
        <div className="flex items-center gap-3">
          <input
            type="number"
            min={0}
            step={100}
            value={amount}
            onChange={(e) => setAmount(Math.max(0, parseInt(e.target.value) || 0))}
            className="w-40 border rounded-lg px-3 py-2 text-sm"
          />
          <span className="text-sm text-gray-500">円</span>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          {presets.map((p) => (
            <button
              key={p}
              onClick={() => setAmount(p)}
              className={`px-3 py-1 rounded-full text-xs border ${
                amount === p ? 'bg-indigo-600 text-white border-indigo-600' : 'text-gray-600 border-gray-300 hover:bg-gray-50'
              }`}
            >
              ¥{p.toLocaleString()}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b">
              <th className="pb-2 font-medium">サービス</th>
              <th className="pb-2 font-medium text-right">手数料</th>
              <th className="pb-2 font-medium text-right">振込額</th>
              <th className="pb-2 font-medium text-right hidden sm:table-cell">合計率</th>
              <th className="pb-2 font-medium hidden md:table-cell">内訳</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {services.map((svc) => {
              const { fee, net } = computeNet(amount, svc);
              const isComiu = svc.name === '放課後ばすけ';
              return (
                <tr key={svc.name} className={isComiu ? 'bg-indigo-50' : ''}>
                  <td className={`py-3 font-medium ${isComiu ? 'text-indigo-700' : ''} ${svc.unconfirmed ? 'text-gray-400' : ''}`}>
                    {svc.name}
                    {svc.unconfirmed && <span className="ml-1 text-xs text-orange-400">（要確認）</span>}
                  </td>
                  <td className="py-3 text-right tabular-nums text-red-600">¥{fee.toLocaleString()}</td>
                  <td className={`py-3 text-right tabular-nums font-semibold ${isComiu ? 'text-indigo-700' : 'text-gray-800'}`}>
                    ¥{net.toLocaleString()}
                  </td>
                  <td className="py-3 text-right text-gray-500 hidden sm:table-cell">
                    {amount > 0 ? `${((fee / amount) * 100).toFixed(1)}%` : '-'}
                  </td>
                  <td className="py-3 text-xs text-gray-400 hidden md:table-cell">{svc.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-400">
        ※ 手数料は概算です。「要確認」と表示されるサービスは公式情報を調査中です。
        放課後ばすけのStripe手数料は2026年4月1日以降の消費税込み料率（3.6%×1.1=3.96%）に基づきます。
        各サービスの最新情報は公式サイトでご確認ください。
      </p>
    </div>
  );
}

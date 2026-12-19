'use client';

import { useState } from 'react';
import type { CompetitorFeeEntry } from '@/lib/competitor-fees';

interface FeeSimulatorProps {
  /**
   * 放課後ばすけのアプリケーション手数料率（Stripe手数料3.96%税込を除く）。
   * 公開ページは標準料率（0.009 = 0.9%）固定。管理画面は実際の設定値を渡す。
   */
  applicationFeeRate?: number;
  title?: string;
  /** CMS（スーパー管理画面）から取得した公開済み競合サービスの手数料エントリ */
  competitorServices?: CompetitorFeeEntry[];
}

interface ServiceEntry {
  name: string;
  planName?: string;
  monthlyFeeJpy?: number | null;
  totalRatePercent: number;
  fixedJpy?: number;
  withdrawalJpy?: number;
  applicableCondition?: string;
  taxIncluded?: boolean;
  note: string;
  isComiu?: boolean;
}

function computeNet(amount: number, entry: ServiceEntry) {
  const fee =
    Math.ceil(amount * (entry.totalRatePercent / 100)) +
    (entry.fixedJpy ?? 0) +
    (entry.withdrawalJpy ?? 0);
  return { fee, net: amount - fee };
}

export default function FeeSimulator({
  applicationFeeRate = 0.009,
  title = '手数料シミュレーター',
  competitorServices,
}: FeeSimulatorProps) {
  const [amount, setAmount] = useState(10000);

  // 2026-04-01以降、Stripe手数料は消費税課税対象: 国内カード 3.6%×1.1=3.96%
  const stripeBaseRate = 3.96;
  const appFeePercent = applicationFeeRate * 100;
  const comiuTotal = stripeBaseRate + appFeePercent;

  const comiuEntry: ServiceEntry = {
    name: 'サンプルサークル',
    totalRatePercent: comiuTotal,
    note: `Stripe ${stripeBaseRate}%（税込）+ プラットフォーム ${appFeePercent.toFixed(2)}%`,
    isComiu: true,
  };

  // CMS から渡された競合データを ServiceEntry に変換（下書き・未確認は除外済み）
  const competitorEntries: ServiceEntry[] =
    competitorServices?.map((c) => ({
      name: c.name,
      planName: c.planName,
      monthlyFeeJpy: c.monthlyFeeJpy,
      totalRatePercent: c.totalRatePercent,
      fixedJpy: c.fixedJpy,
      applicableCondition: c.applicableCondition,
      taxIncluded: c.taxIncluded,
      note: c.note,
    })) ?? [];

  const services: ServiceEntry[] = [comiuEntry, ...competitorEntries];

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
                amount === p
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'text-gray-600 border-gray-300 hover:bg-gray-50'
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
              <th className="pb-2 font-medium hidden md:table-cell">内訳・適用条件</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {services.map((svc, i) => {
              const { fee, net } = computeNet(amount, svc);
              return (
                <tr key={i} className={svc.isComiu ? 'bg-indigo-50' : ''}>
                  <td className={`py-3 font-medium ${svc.isComiu ? 'text-indigo-700' : ''}`}>
                    <div>{svc.name}</div>
                    {svc.planName && (
                      <div className="text-xs text-gray-400 font-normal">
                        {svc.planName}
                        {svc.monthlyFeeJpy != null
                          ? `（月額¥${svc.monthlyFeeJpy.toLocaleString()}${svc.taxIncluded != null ? (svc.taxIncluded ? '・税込' : '・税抜') : ''}）`
                          : ''}
                      </div>
                    )}
                    {svc.applicableCondition && (
                      <div className="text-xs text-orange-500 font-normal">{svc.applicableCondition}</div>
                    )}
                  </td>
                  <td className="py-3 text-right tabular-nums text-red-600">
                    ¥{fee.toLocaleString()}
                    {svc.fixedJpy ? <span className="text-xs text-gray-400 ml-1">+¥{svc.fixedJpy}/件</span> : null}
                  </td>
                  <td
                    className={`py-3 text-right tabular-nums font-semibold ${
                      svc.isComiu ? 'text-indigo-700' : 'text-gray-800'
                    }`}
                  >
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
        {competitorEntries.length === 0 && (
          <p className="text-xs text-gray-400 mt-3 text-center">
            競合データを読み込み中、または公開済みデータがありません。
          </p>
        )}
      </div>

      <p className="text-xs text-gray-400">
        ※ 手数料は概算です。COMIUのStripe手数料は2026年4月1日以降の消費税込み料率（3.6%×1.1=3.96%）に基づきます。
        競合他社の手数料は各社公式情報を元にした参考値です（税込/税抜の表記は各行を参照）。
        ご契約の条件・国際カード・PayPay等により実際の手数料率が異なる場合があります。
        各サービスの最新情報は公式サイトでご確認ください。
      </p>
    </div>
  );
}

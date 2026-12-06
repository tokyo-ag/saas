import type { Competitor } from './api';

/** FeeSimulatorに渡す競合サービス手数料エントリ */
export interface CompetitorFeeEntry {
  name: string;
  /** 対象プラン名 */
  planName?: string;
  /** プランの月額費用（円） */
  monthlyFeeJpy?: number | null;
  /** 合計手数料率（%） */
  totalRatePercent: number;
  /** 固定手数料（円/件） */
  fixedJpy?: number;
  /** 適用条件 */
  applicableCondition?: string;
  /** 税込表示か */
  taxIncluded?: boolean;
  /** 備考・出典 */
  note: string;
}

/**
 * 公開済み競合リストから「イベント事前決済（event_advance / card）」の
 * 手数料エントリを抽出する。
 *
 * - 下書き・非公開・未確認（feeRate null/0）データは除外
 * - 同一競合で複数プランがある場合は月額が最も低いプランを採用
 */
export function extractEventAdvanceFees(
  competitors: Competitor[],
): CompetitorFeeEntry[] {
  const entries: CompetitorFeeEntry[] = [];

  for (const c of competitors) {
    if (c.status !== 'published') continue;

    let best: CompetitorFeeEntry | null = null;
    let bestMonthly = Infinity;

    for (const plan of c.plans ?? []) {
      for (const fee of plan.paymentFees ?? []) {
        if (!['event_advance', 'card'].includes(fee.paymentType)) continue;

        const rawRate = fee.feeRate;
        if (rawRate == null) continue;
        const rate = typeof rawRate === 'string' ? parseFloat(rawRate) : Number(rawRate);
        if (!isFinite(rate) || rate <= 0) continue;

        const monthly = plan.monthlyFeeJpy ?? 0;
        const entry: CompetitorFeeEntry = {
          name: c.name,
          planName: plan.planName,
          monthlyFeeJpy: plan.monthlyFeeJpy,
          totalRatePercent: rate * 100,
          fixedJpy: fee.fixedFeeJpy ?? undefined,
          applicableCondition: fee.applicableCondition ?? undefined,
          taxIncluded: fee.taxIncluded ?? undefined,
          note: fee.notes
            ? `${fee.notes}（出典: ${c.surveyedAt ?? '調査日不明'}）`
            : `${c.name} 公式（${c.surveyedAt ?? '調査日不明'} 調査）`,
        };

        if (monthly < bestMonthly) {
          best = entry;
          bestMonthly = monthly;
        }
      }
    }

    if (best) entries.push(best);
  }

  return entries;
}

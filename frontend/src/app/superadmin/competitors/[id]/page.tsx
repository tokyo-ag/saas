'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  api,
  Competitor,
  CompetitorPlan,
  CompetitorFeature,
  CompetitorFeatureCategory,
  FeatureStatus,
  CompetitorStatus,
  PlanType,
  PaymentTypeKey,
} from '@/lib/api';
import { getToken } from '@/lib/auth';
import { revalidateComparePages } from '../actions';

type Tab = 'info' | 'plans' | 'features' | 'articles';

const STATUS_LABELS: Record<CompetitorStatus, string> = { draft: '下書き', published: '公開', archived: 'アーカイブ' };
const PLAN_TYPE_LABELS: Record<PlanType, string> = { free: '無料', paid: '有料', enterprise: 'エンタープライズ' };
const FEATURE_STATUS_LABELS: Record<FeatureStatus, string> = {
  support: '対応', unsupported: '非対応', conditional: '条件付き', unconfirmed: '未確認',
};
const FEATURE_STATUS_COLORS: Record<FeatureStatus, string> = {
  support: 'bg-green-100 text-green-800',
  unsupported: 'bg-red-100 text-red-700',
  conditional: 'bg-yellow-100 text-yellow-800',
  unconfirmed: 'bg-gray-100 text-gray-500',
};

export default function CompetitorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('info');
  const [competitor, setCompetitor] = useState<Competitor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    api.superadmin.getCompetitor(id)
      .then(setCompetitor)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="p-6 text-gray-500">読み込み中...</div>;
  if (error || !competitor) return <div className="p-6 text-red-600">{error ?? '競合サービスが見つかりません'}</div>;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'info', label: '基本情報' },
    { key: 'plans', label: '料金プラン' },
    { key: 'features', label: '機能比較' },
    { key: 'articles', label: '関連記事' },
  ];

  return (
    <div className="max-w-5xl mx-auto p-6">
      <div className="flex items-center gap-4 mb-6">
        <button onClick={() => router.push('/superadmin/competitors')} className="text-sm text-gray-500 hover:text-gray-700">← 一覧に戻る</button>
        <h1 className="text-2xl font-bold">{competitor.name}</h1>
        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
          competitor.status === 'published' ? 'bg-green-100 text-green-800' :
          competitor.status === 'draft' ? 'bg-yellow-100 text-yellow-800' :
          'bg-gray-100 text-gray-600'
        }`}>{STATUS_LABELS[competitor.status]}</span>
      </div>

      <div className="flex gap-1 mb-6 border-b">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 ${
              tab === t.key ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'info' && <InfoTab competitor={competitor} onSaved={load} />}
      {tab === 'plans' && <PlansTab competitor={competitor} onSaved={load} />}
      {tab === 'features' && <FeaturesTab competitor={competitor} onSaved={load} />}
      {tab === 'articles' && <ArticlesTab slug={competitor.slug} />}
    </div>
  );
}

function InfoTab({ competitor, onSaved }: { competitor: Competitor; onSaved: () => void }) {
  const [form, setForm] = useState({
    slug: competitor.slug,
    name: competitor.name,
    officialUrl: competitor.officialUrl ?? '',
    logoUrl: competitor.logoUrl ?? '',
    tagline: competitor.tagline ?? '',
    summary: competitor.summary ?? '',
    targetAudience: competitor.targetAudience ?? '',
    status: competitor.status,
    surveyedAt: competitor.surveyedAt ? competitor.surveyedAt.slice(0, 10) : '',
    sortOrder: competitor.sortOrder,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(field: string, value: string | number) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.superadmin.updateCompetitor(competitor.id, {
        slug: form.slug,
        name: form.name,
        officialUrl: form.officialUrl || undefined,
        logoUrl: form.logoUrl || undefined,
        tagline: form.tagline || undefined,
        summary: form.summary || undefined,
        targetAudience: form.targetAudience || undefined,
        status: form.status as CompetitorStatus,
        surveyedAt: form.surveyedAt || undefined,
        sortOrder: form.sortOrder,
      });
      onSaved();
      const token = getToken();
      if (token) {
        const result = await revalidateComparePages(token, form.slug);
        if (!result.ok) {
          setError(`保存しましたが、キャッシュ再検証に失敗しました: ${result.error}`);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 bg-white rounded-xl border p-6">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">スラッグ *</label>
          <input required pattern="[a-z0-9-]+" value={form.slug} onChange={(e) => set('slug', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">サービス名 *</label>
          <input required value={form.name} onChange={(e) => set('name', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">公式URL</label>
        <input type="url" value={form.officialUrl} onChange={(e) => set('officialUrl', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">ロゴURL</label>
        <input value={form.logoUrl} onChange={(e) => set('logoUrl', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">キャッチコピー</label>
        <input value={form.tagline} onChange={(e) => set('tagline', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">概要</label>
        <textarea rows={4} value={form.summary} onChange={(e) => set('summary', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">対象ユーザー</label>
        <input value={form.targetAudience} onChange={(e) => set('targetAudience', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ステータス</label>
          <select value={form.status} onChange={(e) => set('status', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm">
            <option value="draft">下書き</option>
            <option value="published">公開</option>
            <option value="archived">アーカイブ</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">調査日</label>
          <input type="date" value={form.surveyedAt} onChange={(e) => set('surveyedAt', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">並び順</label>
          <input type="number" min={0} value={form.sortOrder} onChange={(e) => set('sortOrder', parseInt(e.target.value) || 0)} className="w-full border rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving} className="bg-indigo-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
          {saving ? '保存中...' : '保存する'}
        </button>
      </div>
    </form>
  );
}

function PlansTab({ competitor, onSaved }: { competitor: Competitor; onSaved: () => void }) {
  const [addingPlan, setAddingPlan] = useState(false);
  const [planForm, setPlanForm] = useState({ planName: '', planType: 'free' as PlanType, initialFeeJpy: '', monthlyFeeJpy: '', contractPeriod: '', taxIncluded: true, notes: '', sourceUrl: '', confirmedAt: '', sortOrder: 0 });
  const [savingPlan, setSavingPlan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedPlan, setExpandedPlan] = useState<string | null>(null);

  async function triggerRevalidate() {
    const token = getToken();
    if (!token) return;
    const result = await revalidateComparePages(token, competitor.slug);
    if (!result.ok) {
      setError(`保存しましたが、キャッシュ再検証に失敗しました: ${result.error}`);
    }
  }

  async function handleAddPlan(e: React.FormEvent) {
    e.preventDefault();
    setSavingPlan(true);
    setError(null);
    try {
      await api.superadmin.createPlan(competitor.id, {
        planName: planForm.planName,
        planType: planForm.planType,
        initialFeeJpy: planForm.initialFeeJpy ? parseInt(planForm.initialFeeJpy) : null,
        monthlyFeeJpy: planForm.monthlyFeeJpy ? parseInt(planForm.monthlyFeeJpy) : null,
        contractPeriod: planForm.contractPeriod || undefined,
        taxIncluded: planForm.taxIncluded,
        notes: planForm.notes || undefined,
        sourceUrl: planForm.sourceUrl || undefined,
        confirmedAt: planForm.confirmedAt || undefined,
        sortOrder: planForm.sortOrder,
      });
      setAddingPlan(false);
      setPlanForm({ planName: '', planType: 'free', initialFeeJpy: '', monthlyFeeJpy: '', contractPeriod: '', taxIncluded: true, notes: '', sourceUrl: '', confirmedAt: '', sortOrder: 0 });
      onSaved();
      await triggerRevalidate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleDeletePlan(planId: string) {
    if (!confirm('このプランを削除しますか？')) return;
    setError(null);
    try {
      await api.superadmin.deletePlan(competitor.id, planId);
      onSaved();
      await triggerRevalidate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '削除に失敗しました');
    }
  }

  return (
    <div className="space-y-4">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}

      {competitor.plans.map((plan) => (
        <div key={plan.id} className="bg-white rounded-xl border">
          <div className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="font-medium">{plan.planName}</span>
              <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{PLAN_TYPE_LABELS[plan.planType]}</span>
              {plan.monthlyFeeJpy != null && <span className="text-sm text-gray-500">月額 ¥{plan.monthlyFeeJpy.toLocaleString()}</span>}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setExpandedPlan(expandedPlan === plan.id ? null : plan.id)} className="text-sm text-indigo-600 hover:underline">
                {expandedPlan === plan.id ? '閉じる' : '手数料を管理'}
              </button>
              <button onClick={() => handleDeletePlan(plan.id)} className="text-sm text-red-500 hover:underline">削除</button>
            </div>
          </div>
          {expandedPlan === plan.id && <PaymentFeeSection competitor={competitor} plan={plan} onSaved={onSaved} onRevalidate={triggerRevalidate} />}
        </div>
      ))}

      {!addingPlan ? (
        <button onClick={() => setAddingPlan(true)} className="w-full border-2 border-dashed border-gray-300 rounded-xl py-3 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-600">
          + プランを追加
        </button>
      ) : (
        <form onSubmit={handleAddPlan} className="bg-white rounded-xl border p-6 space-y-4">
          <h3 className="font-medium">新規プラン追加</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">プラン名 *</label>
              <input required value={planForm.planName} onChange={(e) => setPlanForm((p) => ({ ...p, planName: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">プランタイプ</label>
              <select value={planForm.planType} onChange={(e) => setPlanForm((p) => ({ ...p, planType: e.target.value as PlanType }))} className="w-full border rounded px-2 py-1.5 text-sm">
                <option value="free">無料</option>
                <option value="paid">有料</option>
                <option value="enterprise">エンタープライズ</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">初期費用（円）</label>
              <input type="number" value={planForm.initialFeeJpy} onChange={(e) => setPlanForm((p) => ({ ...p, initialFeeJpy: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">月額費用（円）</label>
              <input type="number" value={planForm.monthlyFeeJpy} onChange={(e) => setPlanForm((p) => ({ ...p, monthlyFeeJpy: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">契約期間</label>
              <input value={planForm.contractPeriod} onChange={(e) => setPlanForm((p) => ({ ...p, contractPeriod: e.target.value }))} placeholder="1ヶ月" className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">出典URL</label>
              <input value={planForm.sourceUrl} onChange={(e) => setPlanForm((p) => ({ ...p, sourceUrl: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">確認日</label>
              <input type="date" value={planForm.confirmedAt} onChange={(e) => setPlanForm((p) => ({ ...p, confirmedAt: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">備考</label>
            <textarea rows={2} value={planForm.notes} onChange={(e) => setPlanForm((p) => ({ ...p, notes: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="taxIncluded" checked={planForm.taxIncluded} onChange={(e) => setPlanForm((p) => ({ ...p, taxIncluded: e.target.checked }))} />
            <label htmlFor="taxIncluded" className="text-sm text-gray-700">税込</label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={savingPlan} className="bg-indigo-600 text-white px-4 py-1.5 rounded text-sm hover:bg-indigo-700 disabled:opacity-50">
              {savingPlan ? '保存中...' : '追加'}
            </button>
            <button type="button" onClick={() => setAddingPlan(false)} className="border px-4 py-1.5 rounded text-sm text-gray-600 hover:bg-gray-50">キャンセル</button>
          </div>
        </form>
      )}
    </div>
  );
}

function PaymentFeeSection({ competitor, plan, onSaved, onRevalidate }: { competitor: Competitor; plan: CompetitorPlan; onSaved: () => void; onRevalidate: () => Promise<void> }) {
  const [addingFee, setAddingFee] = useState(false);
  const [feeForm, setFeeForm] = useState({
    paymentType: 'card' as PaymentTypeKey,
    paymentMethod: '',
    feeRate: '',
    fixedFeeJpy: '',
    withdrawalFeeJpy: '',
    minFeeJpy: '',
    feePaidBy: '',
    applicableCondition: '',
    taxIncluded: true,
    sourceUrl: '',
    confirmedAt: '',
    notes: '',
    sortOrder: 0,
  });
  const [saving, setSaving] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.superadmin.createPaymentFee(competitor.id, plan.id, {
        paymentType: feeForm.paymentType,
        paymentMethod: feeForm.paymentMethod || undefined,
        feeRate: feeForm.feeRate ? parseFloat(feeForm.feeRate) : null,
        fixedFeeJpy: feeForm.fixedFeeJpy ? parseInt(feeForm.fixedFeeJpy) : null,
        withdrawalFeeJpy: feeForm.withdrawalFeeJpy ? parseInt(feeForm.withdrawalFeeJpy) : null,
        minFeeJpy: feeForm.minFeeJpy ? parseInt(feeForm.minFeeJpy) : null,
        feePaidBy: feeForm.feePaidBy || undefined,
        applicableCondition: feeForm.applicableCondition || undefined,
        taxIncluded: feeForm.taxIncluded,
        sourceUrl: feeForm.sourceUrl || undefined,
        confirmedAt: feeForm.confirmedAt || undefined,
        notes: feeForm.notes || undefined,
        sortOrder: feeForm.sortOrder,
      });
      setAddingFee(false);
      onSaved();
      await onRevalidate();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteFee(feeId: string) {
    if (!confirm('この手数料情報を削除しますか？')) return;
    try {
      await api.superadmin.deletePaymentFee(competitor.id, plan.id, feeId);
      onSaved();
      await onRevalidate();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '削除に失敗しました');
    }
  }

  const PAYMENT_TYPE_LABELS: Record<PaymentTypeKey, string> = {
    event_advance: 'イベント前払い', payment_link: '決済リンク', subscription: 'サブスク', card: 'カード', paypay: 'PayPay', other: 'その他',
  };

  return (
    <div className="border-t px-6 py-4 space-y-3">
      <h4 className="text-sm font-medium text-gray-700">決済手数料</h4>
      {plan.paymentFees.length > 0 ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th className="pb-1">種別</th><th className="pb-1">方法</th><th className="pb-1">手数料率</th><th className="pb-1">固定手数料</th><th className="pb-1">振込手数料</th><th></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {plan.paymentFees.map((fee) => (
              <tr key={fee.id}>
                <td className="py-1">{PAYMENT_TYPE_LABELS[fee.paymentType]}</td>
                <td className="py-1 text-gray-500">{fee.paymentMethod ?? '-'}</td>
                <td className="py-1">{fee.feeRate != null ? `${(parseFloat(fee.feeRate) * 100).toFixed(2)}%` : '-'}</td>
                <td className="py-1">{fee.fixedFeeJpy != null ? `¥${fee.fixedFeeJpy}` : '-'}</td>
                <td className="py-1">{fee.withdrawalFeeJpy != null ? `¥${fee.withdrawalFeeJpy}` : '-'}</td>
                <td className="py-1 text-right">
                  <button onClick={() => handleDeleteFee(fee.id)} className="text-red-500 hover:underline text-xs">削除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-gray-400">手数料情報がありません</p>
      )}

      {!addingFee ? (
        <button onClick={() => setAddingFee(true)} className="text-sm text-indigo-600 hover:underline">+ 手数料を追加</button>
      ) : (
        <form onSubmit={handleAdd} className="space-y-3 bg-gray-50 rounded-lg p-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-gray-600 mb-1">決済種別 *</label>
              <select value={feeForm.paymentType} onChange={(e) => setFeeForm((f) => ({ ...f, paymentType: e.target.value as PaymentTypeKey }))} className="w-full border rounded px-2 py-1.5 text-sm">
                {(Object.keys(PAYMENT_TYPE_LABELS) as PaymentTypeKey[]).map((k) => (
                  <option key={k} value={k}>{PAYMENT_TYPE_LABELS[k]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">決済方法</label>
              <input value={feeForm.paymentMethod} onChange={(e) => setFeeForm((f) => ({ ...f, paymentMethod: e.target.value }))} placeholder="Visa/Mastercard" className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">手数料率 (例: 0.036)</label>
              <input type="number" step="0.0001" min="0" max="1" value={feeForm.feeRate} onChange={(e) => setFeeForm((f) => ({ ...f, feeRate: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-gray-600 mb-1">固定手数料（円）</label>
              <input type="number" value={feeForm.fixedFeeJpy} onChange={(e) => setFeeForm((f) => ({ ...f, fixedFeeJpy: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">振込手数料（円）</label>
              <input type="number" value={feeForm.withdrawalFeeJpy} onChange={(e) => setFeeForm((f) => ({ ...f, withdrawalFeeJpy: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">最低手数料（円）</label>
              <input type="number" value={feeForm.minFeeJpy} onChange={(e) => setFeeForm((f) => ({ ...f, minFeeJpy: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-600 mb-1">手数料負担者</label>
              <input value={feeForm.feePaidBy} onChange={(e) => setFeeForm((f) => ({ ...f, feePaidBy: e.target.value }))} placeholder="事業者 / 購入者" className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">適用条件</label>
              <input value={feeForm.applicableCondition} onChange={(e) => setFeeForm((f) => ({ ...f, applicableCondition: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-600 mb-1">出典URL</label>
              <input value={feeForm.sourceUrl} onChange={(e) => setFeeForm((f) => ({ ...f, sourceUrl: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">確認日</label>
              <input type="date" value={feeForm.confirmedAt} onChange={(e) => setFeeForm((f) => ({ ...f, confirmedAt: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">備考</label>
            <input value={feeForm.notes} onChange={(e) => setFeeForm((f) => ({ ...f, notes: e.target.value }))} className="w-full border rounded px-2 py-1.5 text-sm" />
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="feeTaxIncluded" checked={feeForm.taxIncluded} onChange={(e) => setFeeForm((f) => ({ ...f, taxIncluded: e.target.checked }))} />
            <label htmlFor="feeTaxIncluded" className="text-xs text-gray-700">税込</label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="bg-indigo-600 text-white px-3 py-1.5 rounded text-sm hover:bg-indigo-700 disabled:opacity-50">{saving ? '保存中...' : '追加'}</button>
            <button type="button" onClick={() => setAddingFee(false)} className="border px-3 py-1.5 rounded text-sm text-gray-600 hover:bg-gray-50">キャンセル</button>
          </div>
        </form>
      )}
    </div>
  );
}

function FeaturesTab({ competitor, onSaved }: { competitor: Competitor; onSaved: () => void }) {
  const [categories, setCategories] = useState<CompetitorFeatureCategory[]>([]);
  const [featureMap, setFeatureMap] = useState<Record<string, { status: FeatureStatus; note: string }>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.publicCompetitors.featureDefinitions().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    const map: Record<string, { status: FeatureStatus; note: string }> = {};
    for (const f of competitor.features) {
      map[f.featureKey] = { status: f.status, note: f.note ?? '' };
    }
    setFeatureMap(map);
  }, [competitor.features]);

  function getFeature(key: string): { status: FeatureStatus; note: string } {
    return featureMap[key] ?? { status: 'unconfirmed', note: '' };
  }

  function setFeatureStatus(key: string, status: FeatureStatus) {
    setFeatureMap((prev) => ({ ...prev, [key]: { ...getFeature(key), status } }));
  }

  function setFeatureNote(key: string, note: string) {
    setFeatureMap((prev) => ({ ...prev, [key]: { ...getFeature(key), note } }));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const features = Object.entries(featureMap).map(([featureKey, v]) => ({
        featureKey,
        status: v.status,
        note: v.note || undefined,
        planId: null,
      }));
      await api.superadmin.upsertFeatures(competitor.id, features);
      onSaved();
      const token = getToken();
      if (token) {
        const result = await revalidateComparePages(token, competitor.slug);
        if (!result.ok) {
          setError(`保存しましたが、キャッシュ再検証に失敗しました: ${result.error}`);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  if (categories.length === 0) return <div className="text-gray-500 py-8 text-center">機能定義を読み込み中...</div>;

  return (
    <div className="space-y-6">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
      {categories.map((cat) => (
        <div key={cat.id} className="bg-white rounded-xl border">
          <div className="px-6 py-3 border-b bg-gray-50 rounded-t-xl">
            <h3 className="font-medium text-gray-800">{cat.label}</h3>
          </div>
          <div className="divide-y">
            {cat.definitions.map((def) => {
              const f = getFeature(def.key);
              return (
                <div key={def.key} className="flex items-center gap-4 px-6 py-3">
                  <div className="w-40 flex-shrink-0">
                    <div className="text-sm font-medium">{def.label}</div>
                    {def.description && <div className="text-xs text-gray-400">{def.description}</div>}
                  </div>
                  <select
                    value={f.status}
                    onChange={(e) => setFeatureStatus(def.key, e.target.value as FeatureStatus)}
                    className={`text-xs rounded-full px-2 py-1 font-medium border-0 ${FEATURE_STATUS_COLORS[f.status]}`}
                  >
                    {(Object.entries(FEATURE_STATUS_LABELS) as [FeatureStatus, string][]).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <input
                    value={f.note}
                    onChange={(e) => setFeatureNote(def.key, e.target.value)}
                    placeholder="補足メモ"
                    className="flex-1 border rounded px-2 py-1 text-sm"
                  />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="sticky bottom-4">
        <button onClick={handleSave} disabled={saving} className="bg-indigo-600 text-white px-8 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-lg">
          {saving ? '保存中...' : '機能比較を一括保存'}
        </button>
      </div>
    </div>
  );
}

function ArticlesTab({ slug }: { slug: string }) {
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl p-6">
      <h3 className="font-medium text-blue-800 mb-2">関連比較記事について</h3>
      <p className="text-sm text-blue-700">
        areaTags に <code className="bg-blue-100 px-1 py-0.5 rounded font-mono">compare</code> または{' '}
        <code className="bg-blue-100 px-1 py-0.5 rounded font-mono">compare:{slug}</code> を設定した公式記事がここに表示されます。
      </p>
      <p className="text-sm text-blue-600 mt-2">
        記事の紐付けは公式記事（OfficialArticle）管理画面の areaTags から設定してください。
      </p>
    </div>
  );
}

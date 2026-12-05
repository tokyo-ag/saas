'use client';

import { useEffect, useState } from 'react';
import { api, SubscriptionPlan, SubscriptionPlanInput, MemberSubscriptionRecord, Tenant, InvoiceRecord } from '@/lib/api';
import { buildLiffUrl } from '@/lib/config';
import { SaveToast } from '@/components/ui/SaveToast';

type Tab = 'plans' | 'members' | 'invoices';

const STATUS_LABEL: Record<string, string> = {
  active: '有効',
  past_due: '支払い遅延',
  cancelled: '解約済み',
  incomplete: '未完了',
};

function PlanForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: SubscriptionPlan;
  onSave: (data: SubscriptionPlanInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [monthlyPrice, setMonthlyPrice] = useState(String(initial?.monthlyPrice ?? ''));
  const [memberEventPriceMale, setMemberEventPriceMale] = useState(
    initial?.memberEventPriceMale != null ? String(initial.memberEventPriceMale) : '',
  );
  const [memberEventPriceFemale, setMemberEventPriceFemale] = useState(
    initial?.memberEventPriceFemale != null ? String(initial.memberEventPriceFemale) : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const price = parseInt(monthlyPrice, 10);
    if (!name.trim()) { setError('プラン名を入力してください。'); return; }
    if (isNaN(price) || price < 100) { setError('月額料金は100円以上で入力してください。'); return; }
    if (price % 100 !== 0) { setError('月額料金は100円単位で入力してください。'); return; }
    if (memberEventPriceMale !== '') {
      const v = parseInt(memberEventPriceMale, 10);
      if (isNaN(v) || v < 0) { setError('会員イベント参加費（男性）は0円以上で入力してください。'); return; }
      if (v % 100 !== 0) { setError('会員イベント参加費（男性）は100円単位で入力してください。'); return; }
    }
    if (memberEventPriceFemale !== '') {
      const v = parseInt(memberEventPriceFemale, 10);
      if (isNaN(v) || v < 0) { setError('会員イベント参加費（女性）は0円以上で入力してください。'); return; }
      if (v % 100 !== 0) { setError('会員イベント参加費（女性）は100円単位で入力してください。'); return; }
    }
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim() || undefined,
        monthlyPrice: price,
        memberEventPriceMale: memberEventPriceMale !== '' ? parseInt(memberEventPriceMale, 10) : undefined,
        memberEventPriceFemale: memberEventPriceFemale !== '' ? parseInt(memberEventPriceFemale, 10) : undefined,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'エラーが発生しました。';
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-white border rounded-xl p-5">
      <h3 className="font-semibold text-gray-800">{initial ? 'プランを編集' : '新しいプランを作成'}</h3>
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">プラン名 <span className="text-red-500">*</span></label>
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="例: プレミアム会員"
          required
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">説明（任意）</label>
        <textarea
          value={description}
          onChange={e => setDescription(e.target.value)}
          className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
          rows={4}
          placeholder="例: 優先予約権&#10;イベント参加費割引&#10;（改行で複数の特典を記載できます）"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">月額料金（円） <span className="text-red-500">*</span></label>
        <input
          type="number"
          value={monthlyPrice}
          onChange={e => setMonthlyPrice(e.target.value)}
          className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          min={100}
          step={100}
          placeholder="例: 1000"
          required
          disabled={!!initial}
        />
        {initial && <p className="text-xs text-gray-500 mt-1">月額料金は作成後に変更できません（Stripe仕様）。</p>}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">会員イベント参加費・男性（円）</label>
          <input
            type="number"
            value={memberEventPriceMale}
            onChange={e => setMemberEventPriceMale(e.target.value)}
            className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            min={0}
            step={100}
            placeholder="空白 = 通常料金"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">会員イベント参加費・女性（円）</label>
          <input
            type="number"
            value={memberEventPriceFemale}
            onChange={e => setMemberEventPriceFemale(e.target.value)}
            className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            min={0}
            step={100}
            placeholder="空白 = 通常料金"
          />
        </div>
      </div>
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? '保存中...' : initial ? '更新する' : 'プランを作成'}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">
          キャンセル
        </button>
      </div>
    </form>
  );
}

function PlansTab() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toastShow, setToastShow] = useState(false);

  function showToast() {
    setToastShow(true);
    setTimeout(() => setToastShow(false), 2500);
  }

  function loadPlans() {
    setLoading(true);
    api.subscriptions.listPlans()
      .then(setPlans)
      .catch(() => setError('プランの読み込みに失敗しました。'))
      .finally(() => setLoading(false));
  }

  useEffect(() => { loadPlans(); }, []);

  async function handleCreate(data: SubscriptionPlanInput) {
    await api.subscriptions.createPlan(data);
    setCreating(false);
    showToast();
    loadPlans();
  }

  async function handleUpdate(id: string, data: SubscriptionPlanInput) {
    await api.subscriptions.updatePlan(id, data);
    setEditingId(null);
    showToast();
    loadPlans();
  }

  async function handleDelete(plan: SubscriptionPlan) {
    if (!confirm(`「${plan.name}」を削除しますか？有効な加入者がいる場合は削除できません。`)) return;
    try {
      await api.subscriptions.deletePlan(plan.id);
      showToast();
      loadPlans();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'エラーが発生しました。';
      alert(msg);
    }
  }

  if (loading) return <p className="text-sm text-gray-500 py-4">読み込み中...</p>;
  if (error) return <p className="text-red-600 text-sm py-4">{error}</p>;

  return (
    <div className="space-y-4">
      {plans.length === 0 && !creating && (
        <div className="text-center py-8 text-gray-500 text-sm">
          <p>サブスクプランがまだありません。</p>
          <p className="mt-1">「プランを作成」ボタンから最初のプランを作成してください。</p>
        </div>
      )}

      {plans.map(plan =>
        editingId === plan.id ? (
          <PlanForm
            key={plan.id}
            initial={plan}
            onSave={data => handleUpdate(plan.id, data)}
            onCancel={() => setEditingId(null)}
          />
        ) : (
          <div key={plan.id} className="bg-white border rounded-xl p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-gray-800">{plan.name}</h3>
                  {!plan.active && (
                    <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">非表示</span>
                  )}
                </div>
                {plan.description && <p className="text-sm text-gray-500 mt-0.5">{plan.description}</p>}
                <p className="text-sm font-medium text-gray-800 mt-1">月額 ¥{plan.monthlyPrice.toLocaleString()}</p>
                {plan.features.length > 0 && (
                  <ul className="mt-2 space-y-0.5">
                    {plan.features.map((f, i) => (
                      <li key={i} className="text-xs text-gray-600 flex items-center gap-1">
                        <span className="text-green-500">✓</span> {f}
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
                <div className="mt-2 text-xs text-gray-400">
                  加入者数: {plan.activeSubscriberCount ?? 0}人
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  onClick={() => setEditingId(plan.id)}
                  className="text-xs px-3 py-1.5 border rounded-lg text-gray-700 hover:bg-gray-50"
                >
                  編集
                </button>
                <button
                  onClick={() => handleDelete(plan)}
                  className="text-xs px-3 py-1.5 border border-red-200 rounded-lg text-red-600 hover:bg-red-50"
                >
                  削除
                </button>
              </div>
            </div>
          </div>
        )
      )}

      {creating ? (
        <PlanForm
          onSave={handleCreate}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <button
          onClick={() => setCreating(true)}
          className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-sm text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors"
        >
          + プランを作成
        </button>
      )}

      <SaveToast show={toastShow} />
    </div>
  );
}

type MemberFilter = 'all' | 'active' | 'past_due' | 'cancelled';

const FILTER_LABEL: Record<MemberFilter, string> = {
  all: 'すべて',
  active: '有効',
  past_due: '未払い',
  cancelled: '解約済み',
};

function MembersTab() {
  const [records, setRecords] = useState<MemberSubscriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<MemberFilter>('all');

  useEffect(() => {
    api.subscriptions.listMembers()
      .then(setRecords)
      .catch(() => setError('データの読み込みに失敗しました。'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-gray-500 py-4">読み込み中...</p>;
  if (error) return <p className="text-red-600 text-sm py-4">{error}</p>;

  const activeRecords = records.filter(r => r.status === 'active');
  const pastDueRecords = records.filter(r => r.status === 'past_due');
  const mrr = activeRecords.reduce((sum, r) => sum + (r.monthlyPrice ?? 0), 0);
  const filteredRecords = filter === 'all' ? records : records.filter(r => r.status === filter);

  if (records.length === 0) return (
    <div className="text-center py-8 text-gray-500 text-sm">
      <p>まだ加入者がいません。</p>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border rounded-xl p-4">
          <p className="text-xs text-gray-500">月間収益 (MRR)</p>
          <p className="text-xl font-bold text-gray-900 mt-1">¥{mrr.toLocaleString()}</p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-xs text-gray-500">有効会員数</p>
          <p className="text-xl font-bold text-gray-900 mt-1">{activeRecords.length}人</p>
        </div>
        <button
          onClick={() => setFilter(f => f === 'past_due' ? 'all' : 'past_due')}
          className={`bg-white border rounded-xl p-4 text-left transition-colors ${pastDueRecords.length > 0 ? 'hover:border-yellow-300' : ''} ${filter === 'past_due' ? 'border-yellow-400 bg-yellow-50' : ''}`}
        >
          <p className="text-xs text-gray-500">未払い会員</p>
          <p className={`text-xl font-bold mt-1 ${pastDueRecords.length > 0 ? 'text-yellow-700' : 'text-gray-900'}`}>{pastDueRecords.length}人</p>
        </button>
      </div>

      <div className="flex gap-1 flex-wrap">
        {(Object.keys(FILTER_LABEL) as MemberFilter[]).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 text-xs rounded-full border transition-colors ${
              filter === f ? 'bg-gray-800 text-white border-gray-800' : 'text-gray-500 border-gray-200 hover:border-gray-400'
            }`}
          >
            {FILTER_LABEL[f]}
            {f !== 'all' && <span className="ml-1 opacity-60">({records.filter(r => r.status === f).length})</span>}
          </button>
        ))}
      </div>

      {filteredRecords.length === 0 ? (
        <p className="text-sm text-gray-400 py-4 text-center">該当する会員がいません</p>
      ) : (
        <div className="bg-white border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">メンバー</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">プラン</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">ステータス</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">次回更新</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredRecords.map(r => (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-800">{r.memberName}</td>
                  <td className="px-4 py-3 text-gray-600">{r.planName}<span className="ml-1 text-xs text-gray-400">¥{r.monthlyPrice.toLocaleString()}/月</span></td>
                  <td className="px-4 py-3">
                    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${
                      r.status === 'active' ? 'bg-green-100 text-green-700' :
                      r.status === 'past_due' ? 'bg-yellow-100 text-yellow-700' :
                      'bg-gray-100 text-gray-500'
                    }`}>
                      {STATUS_LABEL[r.status] ?? r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {r.currentPeriodEnd
                      ? new Date(r.currentPeriodEnd).toLocaleDateString('ja-JP')
                      : r.cancelledAt
                      ? `解約: ${new Date(r.cancelledAt).toLocaleDateString('ja-JP')}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function InvoicesTab() {
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.subscriptions.listInvoices()
      .then(setInvoices)
      .catch(() => setError('請求履歴の読み込みに失敗しました。'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-gray-500 py-4">読み込み中...</p>;
  if (error) return <p className="text-red-600 text-sm py-4">{error}</p>;

  if (invoices.length === 0) return (
    <div className="text-center py-8 text-gray-500 text-sm">
      <p>請求履歴がありません。</p>
      <p className="mt-1 text-xs text-gray-400">Stripe Connect連携後、会員から月額料金が請求されると表示されます。</p>
    </div>
  );

  return (
    <div className="bg-white border rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 border-b">
          <tr>
            <th className="text-left px-4 py-3 font-medium text-gray-600">日付</th>
            <th className="text-left px-4 py-3 font-medium text-gray-600">金額</th>
            <th className="text-left px-4 py-3 font-medium text-gray-600">ステータス</th>
            <th className="text-left px-4 py-3 font-medium text-gray-600">領収書</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {invoices.map((inv) => (
            <tr key={inv.id} className="hover:bg-gray-50">
              <td className="px-4 py-3 text-gray-700">
                {new Date(inv.created * 1000).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })}
              </td>
              <td className="px-4 py-3 font-medium text-gray-900">
                ¥{inv.amount_paid.toLocaleString()}
              </td>
              <td className="px-4 py-3">
                <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${
                  inv.status === 'paid' ? 'bg-green-100 text-green-700' :
                  inv.status === 'open' ? 'bg-yellow-100 text-yellow-700' :
                  'bg-gray-100 text-gray-500'
                }`}>
                  {inv.status === 'paid' ? '支払済' : inv.status === 'open' ? '未払い' : inv.status ?? '—'}
                </span>
              </td>
              <td className="px-4 py-3">
                {inv.hosted_invoice_url ? (
                  <a href={inv.hosted_invoice_url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline text-xs">
                    表示
                  </a>
                ) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SubscriptionsSettingsPage() {
  const [tab, setTab] = useState<Tab>('plans');
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [joinUrlCopied, setJoinUrlCopied] = useState(false);

  useEffect(() => {
    api.tenant.get().then(setTenant).catch(() => {});
  }, []);

  const liffJoinUrl = tenant?.liffId && tenant?.id
    ? buildLiffUrl(`/liff/${tenant.id}/subscriptions`, {
        liffId: tenant.liffId,
        endpointPath: '/',
      })
    : null;

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">サブスク会員</h1>
        <p className="text-sm text-gray-500 mt-1">
          月額会員プランの設定と加入者管理。Connect決済の有効化が必要です。
        </p>
      </div>

      {liffJoinUrl ? (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <p className="text-sm font-medium text-blue-800 mb-2">会員加入ページURL</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs bg-white border rounded-lg px-3 py-2 text-blue-700 truncate">{liffJoinUrl}</code>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(liffJoinUrl);
                setJoinUrlCopied(true);
                setTimeout(() => setJoinUrlCopied(false), 2000);
              }}
              className="shrink-0 px-3 py-2 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              {joinUrlCopied ? 'コピー済み' : 'コピー'}
            </button>
          </div>
          <p className="text-xs text-blue-600 mt-1">このURLをLINEで会員に共有すると加入できます</p>
        </div>
      ) : tenant && !tenant.liffId && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
          <p className="text-sm font-medium text-yellow-800 mb-1">LIFF ID が未設定です</p>
          <p className="text-xs text-yellow-700">
            会員加入URLを生成するには、LINE設定でLIFF IDを登録してください。
            スーパー管理者に設定を依頼してください。
          </p>
        </div>
      )}

      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        {(['plans', 'members', 'invoices'] as Tab[]).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
              tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t === 'plans' ? 'プラン設定' : t === 'members' ? '加入者一覧' : '請求履歴'}
          </button>
        ))}
      </div>

      {tab === 'plans' && <PlansTab />}
      {tab === 'members' && <MembersTab />}
      {tab === 'invoices' && <InvoicesTab />}
    </div>
  );
}

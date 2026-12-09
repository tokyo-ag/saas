'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { UpsertBusinessInfoInput, Tenant } from '@/lib/api';

const LEGAL_TYPES = [
  { value: 'individual', label: '個人' },
  { value: 'corporation', label: '株式会社・合同会社' },
  { value: 'npo', label: 'NPO法人・一般社団法人' },
  { value: 'other', label: 'その他' },
] as const;

const PREFECTURES = [
  '北海道','青森県','岩手県','宮城県','秋田県','山形県','福島県',
  '茨城県','栃木県','群馬県','埼玉県','千葉県','東京都','神奈川県',
  '新潟県','富山県','石川県','福井県','山梨県','長野県','岐阜県',
  '静岡県','愛知県','三重県','滋賀県','京都府','大阪府','兵庫県',
  '奈良県','和歌山県','鳥取県','島根県','岡山県','広島県','山口県',
  '徳島県','香川県','愛媛県','高知県','福岡県','佐賀県','長崎県',
  '熊本県','大分県','宮崎県','鹿児島県','沖縄県',
];

const emptyForm: UpsertBusinessInfoInput = {
  legalType: 'individual',
  companyName: null,
  representativeName: '',
  postalCode: '',
  prefecture: '東京都',
  address1: '',
  address2: null,
  phone: '',
  email: '',
  representativeNamePublic: true,
  addressPublic: true,
  phonePublic: true,
  businessCategory: '',
  serviceDescription: '',
  deliveryInfo: null,
  returnPolicy: null,
};

function VisibilityToggle({
  label, checked, onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="mt-2 flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors
          ${checked ? 'bg-blue-600' : 'bg-gray-300'}`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform
            ${checked ? 'translate-x-4' : 'translate-x-0'}`}
        />
      </button>
      <span className="text-xs text-gray-500">{label}</span>
    </div>
  );
}

export default function BusinessRegistrationPage() {
  const [form, setForm] = useState<UpsertBusinessInfoInput>(emptyForm);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [hasExistingRecord, setHasExistingRecord] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [visibilitySaved, setVisibilitySaved] = useState(false);
  const [visibilityError, setVisibilityError] = useState('');
  // 公開設定は独立したstateで管理（フォームのrequiredバリデーションから分離）
  const [visibility, setVisibility] = useState({
    representativeNamePublic: true,
    addressPublic: true,
    phonePublic: true,
  });

  useEffect(() => {
    api.tenant.get().then(setTenant).catch(() => {});
    // 事業者情報とTenantの公開設定を並行取得
    Promise.all([
      api.businessInfo.get(),
      api.businessInfo.getVisibility(),
    ]).then(([data, vis]) => {
      if (data) {
        setHasExistingRecord(true);
        const { id: _id, tenantId: _tid, createdAt: _c, updatedAt: _u, ...rest } = data as typeof data & { id: string; tenantId: string; createdAt: string; updatedAt: string };
        void _id; void _tid; void _c; void _u;
        setForm(rest);
      }
      // 公開設定はTenantから取得（BusinessInfo未登録でも読める）
      if (vis) {
        setVisibility({
          representativeNamePublic: vis.representativeNamePublic,
          addressPublic: vis.addressPublic,
          phonePublic: vis.phonePublic,
        });
      }
    }).catch(() => {});
  }, []);

  function update(field: keyof UpsertBusinessInfoInput, value: string | null) {
    setForm((prev) => ({ ...prev, [field]: value || null }));
    setSaved(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.representativeName.trim()) { setError('代表者名は必須です'); return; }
    if (!form.postalCode.trim()) { setError('郵便番号は必須です'); return; }
    if (!form.address1.trim()) { setError('住所は必須です'); return; }
    if (!form.phone.trim()) { setError('電話番号は必須です'); return; }
    if (!form.email.trim()) { setError('メールアドレスは必須です'); return; }
    if (!form.serviceDescription.trim()) { setError('サービス内容は必須です'); return; }
    setSaving(true);
    setError('');
    try {
      await api.businessInfo.upsert(form);
      setHasExistingRecord(true);
      // 念のためNext.jsページキャッシュを再検証（no-store化後は冗長だが保険として維持）
      if (tenant?.code) {
        await fetch('/api/revalidate-tokushouhou', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenantCode: tenant.code }),
        }).catch(() => {});
      }
      setSaved(true);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  async function handleVisibilitySave() {
    setVisibilityError('');
    setVisibilitySaved(false);
    setVisibilitySaving(true);
    try {
      await api.businessInfo.updateVisibility(visibility);
      // 念のためNext.jsページキャッシュを再検証（no-store化後は冗長だが保険として維持）
      if (tenant?.code) {
        await fetch('/api/revalidate-tokushouhou', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenantCode: tenant.code }),
        }).catch(() => {});
      }
      setVisibilitySaved(true);
    } catch (e: unknown) {
      setVisibilityError((e as Error)?.message ?? '保存に失敗しました');
    } finally {
      setVisibilitySaving(false);
    }
  }

  const tenantCode = tenant?.code;
  const tokushouhouUrl = tenantCode ? `/clubs/${tenantCode}/tokushouhou` : null;
  const comiuPublicUrl = tenantCode ? `https://comiu.link/clubs/${tenantCode}` : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">事業者登録</h1>
        <p className="mt-1 text-sm text-gray-500">
          特定商取引法に基づく表示ページ・COMIU PAY審査に使用します。
        </p>
      </div>

      {(tokushouhouUrl || comiuPublicUrl) && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-4 text-sm text-blue-700 space-y-2">
          {comiuPublicUrl && (
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">公開ホームページ</span>
              <a href={comiuPublicUrl} target="_blank" rel="noopener noreferrer" className="underline font-medium text-xs break-all">
                {comiuPublicUrl} ↗
              </a>
            </div>
          )}
          {tokushouhouUrl && (
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">特商法ページ</span>
              <a href={tokushouhouUrl} target="_blank" rel="noopener noreferrer" className="underline font-medium text-xs break-all">
                {tokushouhouUrl} ↗
              </a>
            </div>
          )}
          <p className="text-[10px] text-blue-500">保存後に特商法ページが自動更新されます</p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}
      {saved && (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">保存しました</div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        <fieldset className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
          <legend className="text-sm font-semibold text-gray-900 px-1">事業者情報</legend>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">事業者形態 *</label>
            <select
              value={form.legalType}
              onChange={(e) => update('legalType', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              {LEGAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>

          {form.legalType !== 'individual' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">法人名・団体名</label>
              <input
                value={form.companyName ?? ''}
                onChange={(e) => update('companyName', e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="例: 株式会社COMIU"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">代表者名 *</label>
            <input
              value={form.representativeName}
              onChange={(e) => update('representativeName', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="例: 山田 太郎"
              required
            />
          </div>
        </fieldset>

        <fieldset className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
          <legend className="text-sm font-semibold text-gray-900 px-1">住所・連絡先</legend>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">郵便番号 *</label>
              <input
                value={form.postalCode}
                onChange={(e) => update('postalCode', e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="123-4567"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">都道府県 *</label>
              <select
                value={form.prefecture}
                onChange={(e) => update('prefecture', e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              >
                {PREFECTURES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">住所1（市区町村・番地） *</label>
            <input
              value={form.address1}
              onChange={(e) => update('address1', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="例: 渋谷区道玄坂1-2-3"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">住所2（建物名・部屋番号）</label>
            <input
              value={form.address2 ?? ''}
              onChange={(e) => update('address2', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="例: COMIUビル 4F"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">電話番号 *</label>
            <input
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="03-1234-5678"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">メールアドレス *</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="info@example.com"
              required
            />
          </div>

          {comiuPublicUrl && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">事業者ウェブサイト（自動設定）</label>
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500 break-all">
                {comiuPublicUrl}
                <span className="ml-2 text-[10px] text-gray-400">（COMIU公開ページが自動的に使用されます）</span>
              </div>
            </div>
          )}
        </fieldset>

        <fieldset className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
          <legend className="text-sm font-semibold text-gray-900 px-1">サービス情報（特商法表示）</legend>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">業種・カテゴリ *</label>
            <input
              value={form.businessCategory}
              onChange={(e) => update('businessCategory', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="例: スポーツスクール・バスケットボール教室"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">サービス・商品説明 *</label>
            <textarea
              value={form.serviceDescription}
              onChange={(e) => update('serviceDescription', e.target.value)}
              rows={4}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm resize-none"
              placeholder="提供するサービス・商品の内容を記載してください"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">引渡し時期・提供時期</label>
            <textarea
              value={form.deliveryInfo ?? ''}
              onChange={(e) => update('deliveryInfo', e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm resize-none"
              placeholder="例: 予約確定後、イベント当日にサービスを提供します"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">返品・キャンセルポリシー</label>
            <textarea
              value={form.returnPolicy ?? ''}
              onChange={(e) => update('returnPolicy', e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm resize-none"
              placeholder="例: イベント開催7日前までキャンセル可能。返金はStripeを通じて行います。"
            />
          </div>
        </fieldset>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-gray-900 px-6 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-60"
          >
            {saving ? '保存中...' : '保存する'}
          </button>
        </div>
      </form>

      {/* 公開設定：フォームのrequiredバリデーションから完全に分離 */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">特商法ページ 公開設定</h2>
          <p className="mt-1 text-xs text-gray-500">
            OFFにした項目は「請求があった場合、遅滞なく開示いたします。」と表示されます。
          </p>
        </div>

        {!hasExistingRecord && (
          <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            事業者情報未登録でも「すべて公開」の設定は保存できます。非公開にする場合は先に事業者情報（メールアドレス含む）を登録してください。
          </p>
        )}

        <div className="space-y-3">
          <VisibilityToggle
            label="代表者名を公開する"
            checked={visibility.representativeNamePublic}
            onChange={(v) => setVisibility((prev) => ({ ...prev, representativeNamePublic: v }))}
          />
          <VisibilityToggle
            label="所在地を公開する"
            checked={visibility.addressPublic}
            onChange={(v) => setVisibility((prev) => ({ ...prev, addressPublic: v }))}
          />
          <VisibilityToggle
            label="電話番号を公開する"
            checked={visibility.phonePublic}
            onChange={(v) => setVisibility((prev) => ({ ...prev, phonePublic: v }))}
          />
        </div>

        {visibilityError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{visibilityError}</div>
        )}
        {visibilitySaved && (
          <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-700">公開設定を保存しました</div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={visibilitySaving}
            onClick={handleVisibilitySave}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60"
          >
            {visibilitySaving ? '保存中...' : '公開設定を保存'}
          </button>
        </div>
      </div>
    </div>
  );
}

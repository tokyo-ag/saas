'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, OperatorInfo, OperatorInfoInput } from '@/lib/api';

const DISCLOSURE = '請求があった場合、遅滞なく開示いたします。';

function VisibilityToggle({
  label, checked, onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3">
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
      <span className="text-sm text-gray-700">{label}</span>
    </div>
  );
}

export default function OperatorInfoPage() {
  const [info, setInfo] = useState<OperatorInfo | null>(null);
  const [form, setForm] = useState<OperatorInfoInput>({
    operatorName: '',
    operatorPhone: '',
    inquiryEmail: '',
    operatorNamePublic: true,
    operatorAddressPublic: true,
    operatorPhonePublic: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.superadmin.getOperatorInfo()
      .then((data) => {
        setInfo(data);
        setForm({
          operatorName: data.operatorName ?? '',
          operatorPhone: data.operatorPhone ?? '',
          inquiryEmail: data.inquiryEmail ?? '',
          operatorNamePublic: data.operatorNamePublic,
          operatorAddressPublic: data.operatorAddressPublic,
          operatorPhonePublic: data.operatorPhonePublic,
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const updated = await api.superadmin.updateOperatorInfo(form);
      setInfo(updated);
      setSaved(true);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="px-4 py-6 md:px-6 md:py-8">
        <p className="text-sm text-gray-400">読み込み中...</p>
      </div>
    );
  }

  const hasUndisclosed = form.operatorNamePublic === false
    || form.operatorAddressPublic === false
    || form.operatorPhonePublic === false;

  return (
    <div className="px-4 py-6 md:px-6 md:py-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6">
          <Link href="/superadmin" className="text-xs text-gray-400 hover:text-gray-600">← スーパー管理者</Link>
          <h1 className="mt-1 text-xl font-bold text-gray-900">COMIU事業者情報</h1>
          <p className="mt-1 text-sm text-gray-500">
            特定商取引法ページ（/tokushouhou）に表示されるCOMIU運営元の情報を管理します。
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}
        {saved && (
          <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">保存しました。特商法ページは次回ISRキャッシュ更新（最大1時間）で反映されます。</div>
        )}

        <div className="space-y-5">
          {/* 事業者情報 */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-gray-900">運営者情報</h2>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                販売事業者・運営統括責任者名
              </label>
              <input
                value={form.operatorName ?? ''}
                onChange={(e) => { setForm((p) => ({ ...p, operatorName: e.target.value })); setSaved(false); }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="例: 山田 太郎"
              />
              {!form.operatorNamePublic && (
                <p className="mt-1 text-xs text-amber-600">
                  非公開設定中。特商法ページには「{DISCLOSURE}」と表示されます。
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                電話番号
              </label>
              <input
                value={form.operatorPhone ?? ''}
                onChange={(e) => { setForm((p) => ({ ...p, operatorPhone: e.target.value })); setSaved(false); }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="例: 080-1234-5678"
              />
              {!form.operatorPhonePublic && (
                <p className="mt-1 text-xs text-amber-600">
                  非公開設定中。特商法ページには「{DISCLOSURE}」と表示されます。
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                問い合わせメールアドレス <span className="text-gray-400">（非公開設定時は必須）</span>
              </label>
              <input
                type="email"
                value={form.inquiryEmail ?? ''}
                onChange={(e) => { setForm((p) => ({ ...p, inquiryEmail: e.target.value })); setSaved(false); }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="例: info@comiu.link"
              />
              <p className="mt-1 text-xs text-gray-400">
                メールアドレスは常に公開されます（開示請求窓口として）
              </p>
            </div>
          </div>

          {/* 公開設定 */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">特商法ページ 公開設定</h2>
              <p className="mt-1 text-xs text-gray-500">
                OFFにした項目は「請求があった場合、遅滞なく開示いたします。」と表示されます。
              </p>
            </div>

            {hasUndisclosed && !form.inquiryEmail?.trim() && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                非公開設定時はメールアドレスの入力が必須です。
              </div>
            )}

            <div className="space-y-3">
              <VisibilityToggle
                label="販売事業者名・運営統括責任者名を公開する"
                checked={form.operatorNamePublic ?? true}
                onChange={(v) => { setForm((p) => ({ ...p, operatorNamePublic: v })); setSaved(false); }}
              />
              <VisibilityToggle
                label="事業所在地を公開する"
                checked={form.operatorAddressPublic ?? true}
                onChange={(v) => { setForm((p) => ({ ...p, operatorAddressPublic: v })); setSaved(false); }}
              />
              <VisibilityToggle
                label="電話番号を公開する"
                checked={form.operatorPhonePublic ?? true}
                onChange={(v) => { setForm((p) => ({ ...p, operatorPhonePublic: v })); setSaved(false); }}
              />
            </div>
          </div>

          {/* プレビュー */}
          {info && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 space-y-2">
              <h2 className="text-sm font-semibold text-gray-900">現在の公開値（保存済み）</h2>
              <div className="text-xs text-gray-600 space-y-1">
                <p><span className="font-medium">販売事業者名:</span> {info.operatorNamePublic ? (info.operatorName ?? '未設定') : DISCLOSURE}</p>
                <p><span className="font-medium">電話番号:</span> {info.operatorPhonePublic ? (info.operatorPhone ?? '未設定') : DISCLOSURE}</p>
                <p><span className="font-medium">メールアドレス:</span> {info.inquiryEmail ?? '未設定'}</p>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving || (hasUndisclosed && !form.inquiryEmail?.trim())}
              onClick={handleSave}
              className="rounded-lg bg-gray-900 px-6 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-60"
            >
              {saving ? '保存中...' : '保存する'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

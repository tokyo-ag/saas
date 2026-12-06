'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

type Props = {
  tosVersionId: string;
  tosTitle: string;
  onConsented: () => void;
  onCancel: () => void;
};

export default function PayTosConsentModal({ tosVersionId, tosTitle, onConsented, onCancel }: Props) {
  const [checks, setChecks] = useState({
    consentTerms: false,
    consentExternal: false,
    consentRisk: false,
    consentFee: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const allChecked = Object.values(checks).every(Boolean);

  async function handleSubmit() {
    if (!allChecked) return;
    setSubmitting(true);
    setError('');
    try {
      await api.payTos.recordConsent({ tosVersionId, ...checks });
      onConsented();
    } catch {
      setError('同意の記録に失敗しました。しばらく経ってから再試行してください。');
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-lg rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
        <h2 className="mb-1 text-base font-bold text-gray-900">COMIU PAY 利用規約への同意</h2>
        <p className="mb-4 text-xs text-gray-500">
          Stripeとの連携を開始する前に、以下の規約と条件をご確認ください。
        </p>

        {/* 規約リンク */}
        <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
          <p className="text-xs text-gray-600">
            <a
              href="/terms/pay"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-blue-600 underline hover:text-blue-800"
            >
              {tosTitle}
            </a>
            をお読みください。
          </p>
        </div>

        {/* チェックボックス */}
        <div className="mb-4 space-y-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={checks.consentTerms}
              onChange={(e) => setChecks((p) => ({ ...p, consentTerms: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-gray-900"
            />
            <span className="text-xs text-gray-800 leading-relaxed">
              COMIU PAY利用規約（上記リンク）を読み、内容に同意します。
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={checks.consentExternal}
              onChange={(e) => setChecks((p) => ({ ...p, consentExternal: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-gray-900"
            />
            <span className="text-xs text-gray-800 leading-relaxed">
              本サービスはStripe, Inc.（米国）が提供する外部決済サービスを利用しており、
              Stripeの利用規約・プライバシーポリシーが別途適用されることを理解しました。
              <a
                href="https://stripe.com/jp/legal/connect-account"
                target="_blank"
                rel="noopener noreferrer"
                className="ml-1 text-blue-600 underline"
              >
                Stripeサービス規約
              </a>
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={checks.consentRisk}
              onChange={(e) => setChecks((p) => ({ ...p, consentRisk: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-gray-900"
            />
            <span className="text-xs text-gray-800 leading-relaxed">
              Stripeによるアカウント審査・利用制限・停止の可能性があること、
              また決済処理はCOMIUを経由せずStripeと直接行われることを理解しました。
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={checks.consentFee}
              onChange={(e) => setChecks((p) => ({ ...p, consentFee: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-gray-900"
            />
            <span className="text-xs text-gray-800 leading-relaxed">
              Stripe手数料（3.6%+消費税相当、実質3.96%）はテナント負担であり、
              COMIUのApplication Feeとは別に発生することを確認しました。
            </span>
          </label>
        </div>

        {error && (
          <p className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={submitting}
            className="flex-1 rounded-lg border border-gray-300 bg-white py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            キャンセル
          </button>
          <button
            onClick={handleSubmit}
            disabled={!allChecked || submitting}
            className="flex-1 rounded-lg bg-gray-900 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? '記録中...' : 'すべてに同意してStripeを連携する'}
          </button>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { API_URL } from '@/lib/config';

type Props = {
  eventId: string;
  tenantId: string;
  hasMalePrice: boolean;
  hasFemalePrice: boolean;
  paypayAvailable: boolean;
  style?: React.CSSProperties;
  borderRadius?: number;
};

export function GuestCheckoutButton({
  eventId,
  tenantId,
  hasMalePrice,
  hasFemalePrice,
  paypayAvailable,
  style,
  borderRadius = 12,
}: Props) {
  const [step, setStep] = useState<'idle' | 'gender' | 'loading' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const needsGender = hasMalePrice && hasFemalePrice;

  async function startCheckout(gender?: 'male' | 'female') {
    setStep('loading');
    setErrorMsg('');
    try {
      const res = await fetch(`${API_URL}/api/public/events/${eventId}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(data.message ?? '決済の準備に失敗しました');
      }
      const { url } = (await res.json()) as { url: string };
      window.location.href = url;
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : '決済の準備に失敗しました');
      setStep('error');
    }
  }

  function handleClick() {
    if (needsGender) {
      setStep('gender');
    } else {
      void startCheckout();
    }
  }

  const btnRadius = `${borderRadius}px`;

  return (
    <div className="mt-3">
      {step === 'gender' && (
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 text-sm">
          <p className="mb-3 font-medium text-gray-700 text-center">性別を選択してください</p>
          <div className="flex gap-2">
            <button
              onClick={() => void startCheckout('male')}
              className="flex-1 py-2.5 text-sm font-semibold rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
            >
              男性
            </button>
            <button
              onClick={() => void startCheckout('female')}
              className="flex-1 py-2.5 text-sm font-semibold rounded-xl border border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100 transition-colors"
            >
              女性
            </button>
          </div>
          <button
            onClick={() => setStep('idle')}
            className="mt-2 w-full text-xs text-gray-400 hover:text-gray-600"
          >
            キャンセル
          </button>
        </div>
      )}

      {step !== 'gender' && (
        <button
          onClick={handleClick}
          disabled={step === 'loading'}
          className="w-full py-3 text-sm font-semibold text-gray-700 border border-gray-300 rounded-xl bg-white hover:bg-gray-50 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          style={{ borderRadius: btnRadius }}
        >
          {step === 'loading' ? (
            <span className="text-gray-500">処理中...</span>
          ) : (
            <>
              <span>LINEなしで決済する</span>
              <span className="text-xs text-gray-400 flex gap-1">
                <span>カード</span>
                {paypayAvailable && <span>/ PayPay</span>}
              </span>
            </>
          )}
        </button>
      )}

      {step === 'error' && (
        <p className="mt-1.5 text-xs text-red-500 text-center">{errorMsg}</p>
      )}

      <p className="mt-1.5 text-xs text-gray-400 text-center">
        ※ 決済完了後、別途LINEで参加登録が必要な場合があります
      </p>
    </div>
  );
}

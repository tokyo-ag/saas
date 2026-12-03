'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export default function StripeConnectReturnPage() {
  const router = useRouter();
  const [status, setStatus] = useState<'checking' | 'done' | 'pending'>('checking');

  useEffect(() => {
    api.tenant.connectStatus().then((s) => {
      setStatus(s.chargesEnabled && s.payoutsEnabled ? 'done' : 'pending');
      setTimeout(() => router.push('/admin/settings/stripe'), 2000);
    }).catch(() => router.push('/admin/settings/stripe'));
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center shadow-sm max-w-sm w-full">
        {status === 'checking' && <p className="text-sm text-gray-500">確認中...</p>}
        {status === 'done' && (
          <>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-600 text-2xl">✓</div>
            <p className="font-semibold text-gray-900">Stripe連携が完了しました</p>
            <p className="mt-1 text-xs text-gray-500">設定ページに戻ります...</p>
          </>
        )}
        {status === 'pending' && (
          <>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-600 text-2xl">⏳</div>
            <p className="font-semibold text-gray-900">審査中です</p>
            <p className="mt-1 text-xs text-gray-500">Stripeの審査完了後に決済が使えるようになります。設定ページに戻ります...</p>
          </>
        )}
      </div>
    </div>
  );
}

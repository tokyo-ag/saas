'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export default function StripeConnectRefreshPage() {
  const router = useRouter();

  useEffect(() => {
    api.tenant.connectRefresh().then(({ url }) => {
      window.location.href = url;
    }).catch(() => router.push('/admin/settings/stripe'));
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <p className="text-sm text-gray-500">リダイレクト中...</p>
    </div>
  );
}

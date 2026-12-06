import type { Metadata } from 'next';
import Link from 'next/link';
import PublicFooter from '@/components/public/PublicFooter';
import { SITE_URL, API_URL } from '@/lib/config';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'COMIU PAY 利用規約',
  description: 'COMIU PAY（Stripe Connect連携決済）の利用規約です。',
  alternates: { canonical: `${SITE_URL}/terms/pay` },
  openGraph: {
    title: 'COMIU PAY 利用規約 | COMIU',
    description: 'COMIU PAY（Stripe Connect連携決済）の利用規約です。',
    url: `${SITE_URL}/terms/pay`,
    locale: 'ja_JP',
    type: 'website',
  },
};

type TosVersion = {
  id: string;
  version: string;
  title: string;
  content: string;
  contentHash: string;
  effectiveAt: string | null;
  createdAt: string;
};

async function fetchCurrentTos(): Promise<TosVersion | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/tos/current`, {
      next: { revalidate: 3600 },
    });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function PayTermsPage() {
  const tos = await fetchCurrentTos();

  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-2xl px-4 py-10 md:px-6 md:py-16">
        <nav className="mb-8 text-xs text-gray-400">
          <Link href="/" className="hover:text-gray-600">COMIU</Link>
          <span className="mx-1.5">›</span>
          <Link href="/terms" className="hover:text-gray-600">利用規約</Link>
          <span className="mx-1.5">›</span>
          <span className="text-gray-600">COMIU PAY 利用規約</span>
        </nav>

        {tos ? (
          <>
            <h1 className="mb-2 text-2xl font-bold text-gray-900">{tos.title}</h1>
            <div className="mb-6 flex flex-wrap gap-3 text-xs text-gray-500">
              <span>バージョン: {tos.version}</span>
              {tos.effectiveAt && (
                <span>施行日: {new Date(tos.effectiveAt).toLocaleDateString('ja-JP')}</span>
              )}
            </div>
            <div className="prose prose-sm max-w-none text-gray-800 leading-relaxed whitespace-pre-wrap">
              {tos.content}
            </div>
            <div className="mt-10 border-t border-gray-200 pt-6 text-xs text-gray-400">
              <p>コンテンツハッシュ（SHA-256）: <span className="font-mono break-all">{tos.contentHash}</span></p>
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-8 text-center">
            <h1 className="mb-2 text-xl font-bold text-gray-700">COMIU PAY 利用規約</h1>
            <p className="text-sm text-gray-500">現在公開中の規約はありません。</p>
          </div>
        )}

        <div className="mt-10">
          <Link href="/terms" className="text-sm text-blue-600 hover:underline">
            ← 利用規約トップに戻る
          </Link>
        </div>
      </div>
      <PublicFooter />
    </div>
  );
}

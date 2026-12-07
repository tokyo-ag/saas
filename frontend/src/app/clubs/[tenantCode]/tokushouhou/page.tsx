import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';

import { SITE_URL, API_URL } from '@/lib/config';

export const revalidate = 3600;

type TenantBasic = {
  name: string;
  code: string;
};

async function fetchTenant(tenantCode: string): Promise<TenantBasic | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.tenant ?? data ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantCode: string }>;
}): Promise<Metadata> {
  const { tenantCode } = await params;
  const tenant = await fetchTenant(tenantCode);
  const name = tenant?.name ?? '団体';
  return {
    title: `特定商取引法に基づく表記 | ${name}`,
    description: `${name}の特定商取引法に基づく表記です。`,
    alternates: { canonical: `${SITE_URL}/clubs/${tenantCode}/tokushouhou` },
    robots: { index: true, follow: true },
  };
}

const ROWS: { label: string; value: string }[] = [
  { label: '販売事業者', value: '北川元大' },
  { label: '運営統括責任者', value: '北川元大' },
  {
    label: '事業所在地',
    value:
      '開示請求をいただいた場合は、遅滞なく開示いたします。開示請求は下記電話番号またはメールアドレスにてお受けします。',
  },
  { label: '電話番号', value: '080-4328-8132' },
  { label: 'メールアドレス', value: 'comiunoreply@gmail.com' },
  {
    label: '問い合わせ方法',
    value: '上記電話番号・メールアドレスにてお受けします。',
  },
  {
    label: 'サービス概要',
    value: 'スポーツ・交流イベントの参加申込および参加費の決済。',
  },
  {
    label: 'イベント参加費',
    value: '各イベントページに記載の金額となります。男女別料金が設定されている場合はそちらに従います。',
  },
  {
    label: '支払方法',
    value: 'クレジットカード（Visa・Mastercard・JCB・American Express）、PayPay',
  },
  {
    label: '支払時期',
    value: '決済完了時に即時請求されます。',
  },
  {
    label: 'サービス提供時期',
    value: '決済完了後、直ちにイベント参加権が確定します。',
  },
  {
    label: 'キャンセル・返金条件',
    value:
      '各イベントページに記載のキャンセルポリシーに従います。原則として、イベント開催3日前までにキャンセルされた場合は全額返金いたします。それ以降のキャンセルは返金対象外となります。詳細は各イベントページをご確認ください。',
  },
];

export default async function TokushouhouPage({
  params,
}: {
  params: Promise<{ tenantCode: string }>;
}) {
  const { tenantCode } = await params;
  const tenant = await fetchTenant(tenantCode);
  if (!tenant) notFound();

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="mb-8">
          <Link
            href={`/e/${tenantCode}`}
            className="text-sm text-[#06C755] hover:underline"
          >
            ← {tenant.name} トップへ
          </Link>
          <h1 className="text-2xl font-bold text-gray-900 mt-4">
            特定商取引法に基づく表記
          </h1>
          <p className="text-sm text-gray-700 mt-1 font-medium">{tenant.name}</p>
          <p className="text-sm text-gray-500 mt-0.5">最終更新日：2026年12月7日</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <tbody>
              {ROWS.map((row, i) => (
                <tr key={row.label} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <th className="w-36 py-3 px-4 text-left font-medium text-gray-700 align-top whitespace-nowrap">
                    {row.label}
                  </th>
                  <td className="py-3 px-4 text-gray-600 leading-relaxed">
                    {row.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-sm text-gray-500 mt-6 text-center">
          ご不明な点は{' '}
          <a href="tel:080-4328-8132" className="text-[#06C755] hover:underline">
            080-4328-8132
          </a>{' '}
          または{' '}
          <a href="mailto:comiunoreply@gmail.com" className="text-[#06C755] hover:underline">
            comiunoreply@gmail.com
          </a>{' '}
          までお問い合わせください。
        </p>
      </div>

      <footer className="border-t border-gray-100 bg-white py-6 text-center text-xs text-gray-400">
        Powered by{' '}
        <a href="https://comiu.link" className="font-bold hover:underline">
          COMIU
        </a>
      </footer>
    </div>
  );
}

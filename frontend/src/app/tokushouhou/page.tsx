import type { Metadata } from 'next';
import Link from 'next/link';

import PublicFooter from '@/components/public/PublicFooter';
import { SITE_URL, API_URL } from '@/lib/config';

export const metadata: Metadata = {
  title: '特定商取引法に基づく表記',
  description: 'COMIU（コミュ）の特定商取引法に基づく表記です。',
  alternates: { canonical: `${SITE_URL}/tokushouhou` },
  openGraph: {
    title: '特定商取引法に基づく表記 | COMIU',
    description: 'COMIU（コミュ）の特定商取引法に基づく表記です。',
    url: `${SITE_URL}/tokushouhou`,
    locale: 'ja_JP',
    type: 'website',
  },
};

// 個人情報保護のため動的レンダリング（キャッシュなし）
export const dynamic = 'force-dynamic';

const DISCLOSURE = '請求があった場合、遅滞なく開示いたします。';

interface PublicOperatorInfo {
  operatorName: string | null;
  operatorPhone: string | null;
  inquiryEmail: string | null;
  operatorNamePublic: boolean;
  addressPublic: boolean;
  phonePublic: boolean;
  hasUndisclosedItems: boolean;
}

async function fetchOperatorInfo(): Promise<PublicOperatorInfo | null> {
  try {
    const res = await fetch(`${API_URL}/public/operator-info`, { cache: 'no-store' });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export default async function TokushouhouPage() {
  const op = await fetchOperatorInfo();

  const operatorName = op?.operatorName ?? DISCLOSURE;
  const operatorPhone = op?.operatorPhone ?? null;
  const inquiryEmail = op?.inquiryEmail ?? null;
  const addressValue = op?.addressPublic === false
    ? '開示請求をいただいた場合は、遅滞なく開示いたします。開示請求は下記電話番号またはメールアドレスにてお受けします。'
    : '開示請求をいただいた場合は、遅滞なく開示いたします。開示請求は下記電話番号またはメールアドレスにてお受けします。';

  const ROWS: { label: string; value: string }[] = [
    { label: 'サービス名', value: 'COMIU（コミュ）' },
    { label: '販売事業者', value: operatorName },
    { label: '運営統括責任者', value: operatorName },
    { label: '事業所在地', value: addressValue },
    { label: '電話番号', value: operatorPhone ?? DISCLOSURE },
    { label: 'メールアドレス', value: inquiryEmail ?? DISCLOSURE },
    {
      label: '問い合わせ方法',
      value: '上記電話番号・メールアドレスにてお受けします。受付時間は事業者の対応可能な時間帯となります。',
    },
    { label: 'サービス概要', value: 'イベント・サークル管理および参加費決済サービス（COMIU / COMIU PAY）' },
    {
      label: 'サービス料金',
      value:
        '各プランの月額料金は料金ページに記載のとおりです（https://comiu.link/pricing）。イベント参加費は各イベントページに記載の金額となります。',
    },
    {
      label: '支払方法',
      value: 'クレジットカード（Visa・Mastercard・JCB・American Express）、PayPay',
    },
    {
      label: '支払時期',
      value: 'クレジットカード：決済完了時に即時請求。PayPay：決済完了時に即時請求。',
    },
    {
      label: '商品・サービスの引き渡し時期',
      value: '決済完了後、直ちにサービスの利用が可能となります（イベント参加権の付与等）。',
    },
    {
      label: 'キャンセル・返金条件',
      value:
        '各イベントページおよびキャンセルポリシーに記載の条件に従います。月額サブスクリプションの解約はサービス管理画面からいつでも行えます。解約後は当月末日までご利用いただけます。',
    },
    {
      label: '動作環境',
      value: 'スマートフォン・タブレット・PC（最新ブラウザ推奨）。LINE連携機能にはLINEアプリが必要です。',
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="mb-8">
          <Link href="/" className="text-sm text-[#06C755] hover:underline">
            ← ホームへ
          </Link>
          <h1 className="text-2xl font-bold text-gray-900 mt-4">
            特定商取引法に基づく表記
          </h1>
          <p className="text-sm text-gray-500 mt-1">最終更新日：2026年12月7日</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <tbody>
              {ROWS.map((row, i) => (
                <tr
                  key={row.label}
                  className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                >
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

        {(operatorPhone || inquiryEmail) && (
          <p className="text-sm text-gray-500 mt-6 text-center">
            ご不明な点は
            {operatorPhone && (
              <>
                {' '}
                <a href={`tel:${operatorPhone}`} className="text-[#06C755] hover:underline">
                  {operatorPhone}
                </a>
              </>
            )}
            {operatorPhone && inquiryEmail && ' または'}
            {inquiryEmail && (
              <>
                {' '}
                <a href={`mailto:${inquiryEmail}`} className="text-[#06C755] hover:underline">
                  {inquiryEmail}
                </a>
              </>
            )}
            {' '}までお問い合わせください。
          </p>
        )}
      </div>
      <PublicFooter />
    </div>
  );
}

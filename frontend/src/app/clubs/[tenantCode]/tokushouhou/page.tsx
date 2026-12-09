import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import type { PublicBusinessInfo } from '@/lib/api';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'https://api.comiu.link';

async function getBusinessInfo(tenantCode: string): Promise<PublicBusinessInfo | null> {
  try {
    const res = await fetch(`${API_BASE}/public/business-info/${tenantCode}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata(
  { params }: { params: Promise<{ tenantCode: string }> }
): Promise<Metadata> {
  const { tenantCode } = await params;
  const info = await getBusinessInfo(tenantCode);
  const name = info?.companyName ?? info?.representativeName ?? '';
  return {
    title: `特定商取引法に基づく表示 | ${name}`,
    robots: { index: false },
  };
}

const LEGAL_TYPE_LABELS: Record<string, string> = {
  individual: '個人',
  corporation: '法人（株式会社・合同会社）',
  npo: 'NPO法人・一般社団法人',
  other: 'その他',
};

export default async function TokushouhouPage(
  { params }: { params: Promise<{ tenantCode: string }> }
) {
  const { tenantCode } = await params;
  const info = await getBusinessInfo(tenantCode);
  if (!info) notFound();

  const isFone = tenantCode === '45801967';

  const DISCLOSURE = '請求があった場合、遅滞なく開示いたします。';

  // 住所の組み立て：address1 が開示請求テキストの場合はそのまま表示
  const addressValue = info.addressPublic
    ? `〒${info.postalCode} ${info.prefecture}${info.address1}${info.address2 ? ' ' + info.address2 : ''}`
    : DISCLOSURE;

  const rows: { label: string; value: string | null | undefined }[] = [
    { label: '販売事業者', value: info.companyName ?? info.representativeName },
    { label: '代表者', value: info.representativeNamePublic !== false ? info.representativeName : DISCLOSURE },
    { label: '事業者形態', value: LEGAL_TYPE_LABELS[info.legalType] ?? info.legalType },
    { label: '所在地', value: addressValue },
    { label: '電話番号', value: info.phonePublic !== false ? info.phone : DISCLOSURE },
    { label: 'メールアドレス', value: info.email },
    { label: 'ウェブサイト', value: info.websiteUrl },
    { label: '業種・取扱商品', value: info.businessCategory },
    { label: 'サービス・商品内容', value: info.serviceDescription },
    { label: '販売価格', value: 'イベントページに記載' },
    { label: '支払方法', value: 'クレジットカード（Stripe）・PayPay' },
    { label: '支払時期', value: '予約時にお支払いいただきます' },
    { label: '提供時期', value: info.deliveryInfo ?? '予約確定後、イベント当日にサービスを提供します' },
    { label: 'キャンセル・返品', value: info.returnPolicy ?? 'イベント開催7日前までキャンセル可。詳細は各イベントページをご確認ください。' },
  ];

  const foneStyle = isFone ? {
    bg: '#080808', text: '#ffffff', sub: '#888888',
    card: '#161616', border: '#2C2C2C', accent: '#C9A84C',
  } : null;

  return (
    <main style={foneStyle ? { background: foneStyle.bg, minHeight: '100vh' } : undefined}
      className={foneStyle ? '' : 'min-h-screen bg-white'}>
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-xl font-bold mb-2" style={{ color: foneStyle ? foneStyle.text : undefined }}>
          特定商取引法に基づく表示
        </h1>
        <p className="text-xs mb-8" style={{ color: foneStyle ? foneStyle.sub : '#9CA3AF' }}>
          特定商取引法（特商法）に基づき、以下の通り表示します。
        </p>

        <table className="w-full text-sm">
          <tbody>
            {rows.map((row) => row.value ? (
              <tr key={row.label} style={{ borderBottom: `1px solid ${foneStyle ? foneStyle.border : '#F3F4F6'}` }}>
                <th className="py-3 pr-4 text-left text-xs font-semibold w-36 align-top whitespace-nowrap"
                  style={{ color: foneStyle ? foneStyle.sub : '#6B7280' }}>
                  {row.label}
                </th>
                <td className="py-3 leading-relaxed" style={{ color: foneStyle ? foneStyle.text : '#1F2937' }}>
                  {row.label === 'ウェブサイト' ? (
                    <a href={row.value} className="underline break-all" target="_blank" rel="noopener noreferrer"
                      style={{ color: foneStyle ? foneStyle.accent : '#2563EB' }}>
                      {row.value}
                    </a>
                  ) : (
                    <span className="whitespace-pre-wrap break-words">{row.value}</span>
                  )}
                </td>
              </tr>
            ) : null)}
          </tbody>
        </table>

        {info.hasUndisclosedItems && (
          <div className="mt-8 p-4 rounded-lg border text-sm"
            style={{
              borderColor: foneStyle ? foneStyle.border : '#E5E7EB',
              background: foneStyle ? foneStyle.card : '#F9FAFB',
              color: foneStyle ? foneStyle.text : '#1F2937',
            }}>
            <p className="font-semibold mb-1">開示請求について</p>
            <p className="leading-relaxed mb-2">
              一部の項目は「請求があった場合、遅滞なく開示いたします。」と記載しています。
              開示をご希望の方は以下のメールアドレスまでご連絡ください。
            </p>
            <p>
              <span className="text-xs" style={{ color: foneStyle ? foneStyle.sub : '#6B7280' }}>お問い合わせ先: </span>
              <span>{info.inquiryEmail || info.email}</span>
            </p>
          </div>
        )}

        <p className="mt-10 text-xs" style={{ color: foneStyle ? foneStyle.sub : '#9CA3AF' }}>
          本ページの内容は事業者の登録情報をもとに自動生成されています。
          お問い合わせは上記メールアドレスまでご連絡ください。
        </p>
      </div>
    </main>
  );
}

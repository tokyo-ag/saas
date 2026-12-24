import type { Metadata } from "next";

import ComiuLandingPage, { type TrialBanner } from "./OrganizersLanding";
import { API_URL, SITE_URL } from "@/lib/config";

export const revalidate = 60;

const DEFAULT_TITLE = "イベント・サークルの集客・無料で団体ページを作成";
const DEFAULT_DESCRIPTION =
  "掲載用のホームページなら、もういらない。団体ページ、イベント募集、予約管理、活動ブログ、公式LINE連携をまとめて、Webサイトを育てるWebアプリケーションへ。";

type OfficialSite = {
  status: "draft" | "published";
  heroTitle: string;
  heroLead: string;
  primaryCtaHref: string;
  seoTitle: string | null;
  seoDescription: string | null;
};

async function fetchOfficialSite(): Promise<OfficialSite | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/official-site`, { next: { revalidate } });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const site = await fetchOfficialSite();
  const title = site?.seoTitle || DEFAULT_TITLE;
  const description = site?.seoDescription || DEFAULT_DESCRIPTION;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/organizers` },
    openGraph: {
      title: `${title} | COMIU`,
      description,
      url: `${SITE_URL}/organizers`,
      locale: 'ja_JP',
      type: 'website',
      images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | COMIU`,
      description,
      images: [`${SITE_URL}/opengraph-image`],
    },
  };
}

const FAQ_ITEMS = [
  { q: 'COMIUは無料で使えますか？', a: 'はい。団体ページ作成・イベント掲載・予約管理・LINEリマインドなど基本機能は無料でご利用いただけます。上位プランではポータル掲載・SEO強化などの機能が追加されます。' },
  { q: 'サークル・コミュニティの団体ページを作るには？', a: 'COMIUに登録するだけで団体ページが自動的に作成されます。写真・活動説明・イベントスケジュールをCMSで管理し、LINEでの予約受付もすぐに開始できます。' },
  { q: 'LINEでの予約受付はどうやって設定しますか？', a: 'COMIUの管理画面でLINE公式アカウントを連携するだけで、参加者がLINEから直接予約できるようになります。リマインドも自動送信されます。' },
  { q: 'COMIUポータルに掲載されると何が変わりますか？', a: 'comiu.linkのカテゴリーページに団体情報が掲載され、検索経由の新規参加者を集めやすくなります。初心者・一人参加率などのデータも公開して信頼性を高められます。' },
  { q: 'スマートフォンだけで管理できますか？', a: 'はい。COMIUはスマートフォン・タブレット・PCのどこからでも管理画面にアクセスできます。イベント作成・参加者確認・メッセージ送信はスマホだけで完結します。' },
];

export default async function OrganizersPage() {
  const site = await fetchOfficialSite();
  const banner: TrialBanner | null =
    site?.status === "published" && site.heroTitle
      ? { heroTitle: site.heroTitle, heroLead: site.heroLead, primaryCtaHref: site.primaryCtaHref }
      : null;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        url: `${SITE_URL}/organizers`,
        name: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        inLanguage: 'ja',
        isPartOf: { '@type': 'WebSite', url: SITE_URL, name: 'COMIU' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: '主催者向け', item: `${SITE_URL}/organizers` },
        ],
      },
      {
        '@type': 'SoftwareApplication',
        name: 'COMIU',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: SITE_URL,
        description: DEFAULT_DESCRIPTION,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY', name: '無料プラン' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\u003c') }} />
      <ComiuLandingPage banner={banner} />
      <section style={{ background: '#F7F8FA', borderTop: '1px solid #E5E7EB' }}>
        <div style={{ maxWidth: '800px', margin: '0 auto', padding: '56px 20px' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '24px', color: '#111827' }}>よくある質問</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {FAQ_ITEMS.map((f, i) => (
              <div key={i} style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '12px', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '16px 20px' }}>
                  <span style={{ flexShrink: 0, background: '#06C755', color: '#fff', borderRadius: '9999px', padding: '0 8px', fontSize: '12px', fontWeight: 700, lineHeight: '24px', marginTop: '2px' }}>Q</span>
                  <p style={{ fontWeight: 700, color: '#111827', margin: 0 }}>{f.q}</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '16px 20px', background: '#F9FAFB', borderTop: '1px solid #F3F4F6' }}>
                  <span style={{ flexShrink: 0, border: '1px solid #06C755', color: '#06C755', borderRadius: '9999px', padding: '0 8px', fontSize: '12px', fontWeight: 700, lineHeight: '24px', marginTop: '2px' }}>A</span>
                  <p style={{ fontSize: '14px', lineHeight: '1.75', color: '#4B5563', margin: 0 }}>{f.a}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

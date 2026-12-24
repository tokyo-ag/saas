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
        mainEntity: [
          { '@type': 'Question', name: 'COMIUは無料で使えますか？', acceptedAnswer: { '@type': 'Answer', text: 'はい。団体ページ作成・イベント掲載・予約管理・LINEリマインドなど基本機能は無料でご利用いただけます。' } },
          { '@type': 'Question', name: 'サークル・コミュニティの団体ページを作るには？', acceptedAnswer: { '@type': 'Answer', text: 'COMIUに登録するだけで団体ページが自動的に作成されます。写真・活動説明・イベントスケジュールをCMSで管理し、LINEでの予約受付もすぐに開始できます。' } },
        ],
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <ComiuLandingPage banner={banner} />
    </>
  );
}

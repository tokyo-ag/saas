import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { API_URL, SITE_URL } from '@/lib/config';

export const revalidate = 60;

type PortalTenant = {
  id: string;
  code: string | null;
  name: string;
  lineDisplayName: string | null;
  linePictureUrl: string | null;
  iconUrl: string | null;
  description: string | null;
  activityTags: string[];
  tenantAttributes: string[];
  typeTags: string[];
  tags: string[];
  portalCategory: string | null;
  tenantAreaTags: string[];
  plan: string;
  soloParticipationRate: number | null;
  skillLevel: number | null;
};

async function fetchPortalTenants(): Promise<PortalTenant[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/portal-tenants`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

// fetchPickupItems() は削除済み
// 理由: バックエンドの pickup_items.itemType カラムが存在せずAPIエラーになっていた
// 影響: /find ページのPICKUPセクションを廃止（インカレ専門化に合わせて不要）

const PORTAL_CATEGORIES = [
  { label: 'バドミントン', slug: 'badminton' },
  { label: 'バスケ', slug: 'basket' },
  { label: '交流会', slug: 'meetup' },
] as const;

function excerpt(text: string | null, len = 100): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; tag?: string }>;
}): Promise<Metadata> {
  void searchParams;

  const title = '東京のインカレサークル一覧・募集情報｜COMIU';
  const description = '東京のインカレサークルを探すならCOMIU。大学を問わず参加できるバドミントン・バスケ・交流会のインカレサークルを一覧比較。新歓・一人参加OK・初心者歓迎の団体を掲載しています。';

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/find` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/find`,
      type: 'website',
      locale: 'ja_JP',
      images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image' as const,
      images: [`${SITE_URL}/opengraph-image`],
    },
    robots: { index: true, follow: true },
  };
}

export default async function FindPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; tag?: string }>;
}) {
  void searchParams;
  const allTenants = await fetchPortalTenants();

  // インカレ専門化: typeTags または portalCategory でインカレサークルを判定
  const filtered = allTenants.filter(
    (t) => t.typeTags?.includes('インカレサークル') || t.portalCategory === 'インカレサークル'
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'インカレサークル一覧', item: `${SITE_URL}/find` },
        ],
      },
      {
        '@type': 'ItemList',
        name: '東京のインカレサークル一覧',
        description: '東京のインカレサークルをバドミントン・バスケ・交流会のカテゴリーで比較できます。',
        url: `${SITE_URL}/find`,
        numberOfItems: filtered.length,
        itemListElement: filtered.slice(0, 10).map((t, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: t.code ? `${SITE_URL}/e/${t.code}` : `${SITE_URL}/find`,
          name: t.lineDisplayName ?? t.name,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'インカレサークルとは何ですか？',
            acceptedAnswer: { '@type': 'Answer', text: '特定の大学に属さず、複数の大学の学生が集まるサークルです。自分の大学を超えた友達・人脈が作れるのが最大の魅力です。' },
          },
          {
            '@type': 'Question',
            name: '他大学の学生でも参加できますか？',
            acceptedAnswer: { '@type': 'Answer', text: 'はい。インカレサークルは大学を問わず参加できるコミュニティです。新歓期には特に新入生を積極的に募集しています。' },
          },
          {
            '@type': 'Question',
            name: '一人でサークルに参加できますか？',
            acceptedAnswer: { '@type': 'Answer', text: 'COMIUに掲載しているインカレサークルはほとんどが一人参加歓迎です。団体ページで一人参加率のデータも確認できます。' },
          },
          {
            '@type': 'Question',
            name: 'インカレサークルの参加費はどのくらいですか？',
            acceptedAnswer: { '@type': 'Answer', text: '活動内容によって異なりますが、1回500〜1,500円程度が一般的です。詳細は各団体のページでご確認ください。COMIUへの登録・閲覧は無料です。' },
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
    <main className="min-h-screen bg-[#F7F8FA] text-gray-900">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <Image src="/icon.png" alt="" width={32} height={32} className="rounded-lg" />
            COMIU
          </Link>
          <nav className="ml-auto flex items-center gap-4 text-sm font-bold text-gray-500">
            <Link href="/guide" className="hover:text-gray-900">ガイド</Link>
            <Link
              href="/register"
              className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-bold text-white hover:opacity-90"
            >
              コミュニティを登録
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
          <nav className="mb-3 flex items-center gap-2 text-xs text-gray-400">
            <Link href="/" className="hover:text-gray-600">COMIU</Link>
            <span>›</span>
            <span className="text-gray-600">インカレサークル一覧</span>
          </nav>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
            東京のインカレサークル一覧
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-500">
            他大学の友達が作れるインカレサークルを掲載。バドミントン・バスケ・交流会のカテゴリーから、一人参加歓迎・初心者OKの団体を比較できます。
          </p>

          {/* Activity category filter */}
          <div className="mt-6">
            <p className="mb-2 text-xs font-bold text-gray-400 uppercase tracking-wide">カテゴリーで絞り込む</p>
            <div className="flex flex-wrap gap-2 text-sm">
              {PORTAL_CATEGORIES.map((c) => (
                <Link
                  key={c.slug}
                  href={`/find/${c.slug}`}
                  className="rounded-full border border-gray-200 bg-white px-4 py-1.5 font-medium text-gray-600 transition hover:border-[#7C3AED] hover:text-[#7C3AED]"
                >
                  {c.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Circle list */}
      <section className="mx-auto max-w-6xl px-5 py-8">
        <p className="mb-4 text-sm text-gray-400">{filtered.length}件のインカレサークル</p>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center text-sm text-gray-400">
            掲載中のインカレサークルが準備中です。しばらくお待ちください。
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((t) => {
              const imgSrc = t.linePictureUrl ?? t.iconUrl;
              return (
                <Link
                  key={t.id}
                  href={`/e/${t.code}`}
                  className="group relative flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="flex items-center gap-3">
                    {imgSrc ? (
                      <img src={imgSrc} alt={t.name} className="h-12 w-12 rounded-xl object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#06C755]/10 text-lg font-bold text-[#06C755]">
                        {t.name.slice(0, 1)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-bold text-gray-900">{t.lineDisplayName ?? t.name}</p>
                      {/* カテゴリーを主として表示、なければactivityTags */}
                      <p className="mt-0.5 truncate text-xs text-gray-400">
                        {t.portalCategory ?? t.activityTags.slice(0, 2).join(' · ')}
                      </p>
                    </div>
                  </div>
                  {t.description && (
                    <p className="mt-3 line-clamp-3 flex-1 text-sm leading-7 text-gray-500">
                      {excerpt(t.description, 120)}
                    </p>
                  )}
                  {/* 主催者設定タグ */}
                  {t.tenantAttributes.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {t.tenantAttributes.slice(0, 3).map((a) => (
                        <span key={a} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600">
                          {a}
                        </span>
                      ))}
                    </div>
                  )}
                  {/* 活動地域 */}
                  {t.tenantAreaTags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {t.tenantAreaTags.slice(0, 2).map((a) => (
                        <span key={a} className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-500">
                          📍 {a}
                        </span>
                      ))}
                    </div>
                  )}
                  {/* 参加者データ */}
                  {(t.soloParticipationRate != null || t.skillLevel != null) && (
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-500">
                      {t.soloParticipationRate != null && (
                        <span>👤 一人参加率 <strong className="text-gray-700">{t.soloParticipationRate}%</strong></span>
                      )}
                      {t.skillLevel != null && (
                        <span>⭐ レベル <strong className="text-gray-700">{t.skillLevel}/5</strong></span>
                      )}
                    </div>
                  )}
                  <p className="mt-4 text-xs font-bold text-[#06C755] group-hover:underline">
                    詳細を見る →
                  </p>
                </Link>
              );
            })}
          </div>
        )}

        {/* CTA for organizers */}
        <div className="mt-10 rounded-xl border border-[#06C755]/20 bg-[#06C755]/5 px-6 py-8 text-center">
          <p className="text-lg font-bold text-gray-900">
            コミュニティを運営していますか？
          </p>
          <p className="mt-2 text-sm leading-7 text-gray-600">
            COMIUでコミュニティを管理すると、このページに掲載されて参加者が見つけやすくなります。
            予約受付・LINEリマインド・参加費管理もまとめて無料で始められます。
          </p>
          <Link
            href="/register"
            className="mt-5 inline-flex rounded-lg bg-[#06C755] px-6 py-3 text-sm font-bold text-white hover:opacity-90"
          >
            無料でコミュニティを登録する
          </Link>
        </div>
      </section>

      {/* FAQ section */}
      <section className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-10">
          <h2 className="text-lg font-bold text-gray-900 mb-5">インカレサークルについてよくある質問</h2>
          <div className="flex flex-col gap-3">
            {[
              { q: 'インカレサークルとは何ですか？', a: '特定の大学に属さず、複数の大学の学生が集まるサークルです。自分の大学を超えた友達・人脈が作れるのが最大の魅力です。' },
              { q: '他大学の学生でも参加できますか？', a: 'はい。インカレサークルは大学を問わず参加できるコミュニティです。新歓期には特に新入生を積極的に募集しています。' },
              { q: '一人でサークルに参加できますか？', a: 'COMIUに掲載しているインカレサークルはほとんどが一人参加歓迎です。団体ページで一人参加率のデータも確認できます。' },
              { q: 'インカレサークルの参加費はどのくらいですか？', a: '活動内容によって異なりますが、1回500〜1,500円程度が一般的です。詳細は各団体のページでご確認ください。COMIUへの登録・閲覧は無料です。' },
            ].map((item, i) => (
              <details key={i} className="group rounded-xl border border-gray-200 bg-white px-5 py-4">
                <summary className="flex cursor-pointer items-center justify-between font-bold text-gray-900 text-sm">
                  {item.q}
                  <span className="ml-2 shrink-0 text-gray-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <p className="mt-3 text-sm leading-7 text-gray-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Guide link */}
      <section className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-8">
          <p className="text-sm font-bold text-gray-700">関連ガイド</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <Link href="/guide/daigaku-circle-tsukurikata" className="text-[#06C755] hover:underline">
              サークルの立ち上げ方
            </Link>
            <Link href="/guide/shakaijin-circle-kanri" className="text-[#06C755] hover:underline">
              社会人サークルの管理方法
            </Link>
            <Link href="/guide/event-shukyaku-jidouka" className="text-[#06C755] hover:underline">
              集客を自動化する方法
            </Link>
          </div>
        </div>
      </section>
    </main>
    </>
  );
}

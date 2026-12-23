import type { Metadata } from 'next';
import Link from 'next/link';

import { SITE_URL, API_URL, OFFICIAL_LINE_URL, SUPPORT_EMAIL } from '@/lib/config';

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
  portalCategory: string | null;
  tenantAreaTags: string[];
  plan: string;
  soloParticipationRate: number | null;
  skillLevel: number | null;
};

type PickupItem = {
  id: string;
  itemType: string;
  itemId: string | null;
  sortOrder: number;
  tenant: { id: string; code: string | null; name: string; linePictureUrl: string | null; iconUrl: string | null } | null;
};

async function fetchPortalTenants(): Promise<PortalTenant[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/portal-tenants`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

async function fetchPickupItems(): Promise<PickupItem[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/pickup-items`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

function excerpt(text: string | null, len = 80): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export const metadata: Metadata = {
  title: '東京のサークル・コミュニティを探す',
  description:
    'バドミントン・バスケ・インカレサークル・社会人サークルなど、東京の一人参加歓迎サークルをCOMIUで探せます。LINEでかんたんに予約・参加できます。',
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: '東京のサークル・コミュニティを探す | COMIU',
    description: 'バドミントン・バスケ・インカレサークル・社会人サークルなど、東京の一人参加歓迎サークルをCOMIUで探せます。',
    url: SITE_URL,
    locale: 'ja_JP',
    type: 'website',
    images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '東京のサークル・コミュニティを探す | COMIU',
    description: 'バドミントン・バスケ・インカレサークル・社会人サークルなど、東京の一人参加歓迎サークルをCOMIUで探せます。',
    images: [`${SITE_URL}/opengraph-image`],
  },
};

const MAIN_CATEGORIES = [
  {
    slug: 'badminton',
    label: 'バドミントン',
    emoji: '🏸',
    desc: '初心者歓迎・ラケット貸出あり・一人参加OK',
    color: '#E8F5E9',
    textColor: '#1B5E20',
  },
  {
    slug: 'basketball',
    label: 'バスケ',
    emoji: '🏀',
    desc: '初心者から社会人経験者まで・一人参加OK',
    color: '#FFF3E0',
    textColor: '#E65100',
  },
  {
    slug: 'incircle',
    label: 'インカレサークル',
    emoji: '🎓',
    desc: '大学の垣根を超えた友達作り・出会い',
    color: '#E3F2FD',
    textColor: '#0D47A1',
  },
  {
    slug: 'shakaijin',
    label: '社会人サークル',
    emoji: '💼',
    desc: '社会人向け・友達作り・趣味でつながる',
    color: '#F3E5F5',
    textColor: '#4A148C',
  },
] as const;

export default async function TopPage() {
  const [allTenants, pickupItems] = await Promise.all([
    fetchPortalTenants(),
    fetchPickupItems(),
  ]);

  const pickupTenants = pickupItems
    .filter((p) => p.itemType === 'tenant' && p.tenant)
    .slice(0, 6)
    .map((p) => p.tenant!);

  const featured = pickupTenants.length > 0
    ? allTenants.filter((t) => pickupTenants.some((p) => p.id === t.id))
    : allTenants.filter((t) => t.portalCategory).slice(0, 6);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'COMIU',
        url: SITE_URL,
        inLanguage: 'ja',
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/find?cat={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Organization',
        name: 'COMIU',
        url: SITE_URL,
        logo: `${SITE_URL}/icon.png`,
        sameAs: [OFFICIAL_LINE_URL],
        description: '東京のサークル・コミュニティを探してLINEで参加予約できるサービスです。',
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: SUPPORT_EMAIL,
          url: OFFICIAL_LINE_URL,
          availableLanguage: ['ja'],
        },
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
            <Link href="/" className="text-base font-bold text-gray-900">COMIU</Link>
            <nav className="ml-auto flex items-center gap-5 text-sm font-bold text-gray-500">
              <Link href="/sports/badminton" className="hidden lg:inline hover:text-gray-900">バドミントン</Link>
              <Link href="/sports/basketball" className="hidden lg:inline hover:text-gray-900">バスケ</Link>
              <Link href="/sports/incircle" className="hidden lg:inline hover:text-gray-900">インカレ</Link>
              <Link href="/sports/shakaijin" className="hidden lg:inline hover:text-gray-900">社会人</Link>
              <Link href="/find" className="hover:text-gray-900">すべて</Link>
              <Link
                href="/register"
                className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-bold text-white hover:opacity-90"
              >
                登録
              </Link>
            </nav>
          </div>
        </header>

        {/* Hero */}
        <section className="bg-white border-b border-gray-100">
          <div className="mx-auto max-w-4xl px-5 py-14 sm:py-20 text-center">
            <p className="text-xs font-bold tracking-widest text-[#06C755] uppercase">COMIU</p>
            <h1 className="mt-4 text-3xl font-bold leading-snug sm:text-5xl sm:leading-tight">
              東京のサークルを探す・
              <br className="sm:hidden" />
              比較する・参加する
            </h1>
            <p className="mt-5 text-sm leading-8 text-gray-500 sm:text-base">
              バドミントン・バスケ・インカレ・社会人サークルなど、一人参加歓迎のオープンなコミュニティを掲載。
              <br className="hidden sm:block" />
              実際の参加者データで比較して、自分に合ったサークルを見つけましょう。
            </p>
            <div className="mt-8 flex justify-center gap-3">
              <Link
                href="/find"
                className="rounded-xl bg-[#06C755] px-7 py-3.5 text-sm font-bold text-white shadow-sm hover:opacity-90"
              >
                サークルを探す
              </Link>
              <Link
                href="/register"
                className="rounded-xl border border-gray-200 bg-white px-7 py-3.5 text-sm font-bold text-gray-700 hover:border-gray-300"
              >
                サークルを登録
              </Link>
            </div>
          </div>
        </section>

        {/* Main categories */}
        <section className="mx-auto max-w-5xl px-5 py-12">
          <h2 className="mb-6 text-center text-lg font-bold text-gray-900">カテゴリーから探す</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MAIN_CATEGORIES.map((cat) => (
              <Link
                key={cat.slug}
                href={`/sports/${cat.slug}`}
                className="group flex flex-col rounded-2xl border border-gray-100 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <span className="text-3xl">{cat.emoji}</span>
                <span
                  className="mt-3 inline-block self-start rounded-full px-3 py-0.5 text-xs font-bold"
                  style={{ backgroundColor: cat.color, color: cat.textColor }}
                >
                  {cat.label}
                </span>
                <p className="mt-2 text-sm leading-6 text-gray-500">{cat.desc}</p>
                <p className="mt-4 text-xs font-bold text-[#06C755] group-hover:underline">
                  サークルを見る →
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* Featured clubs */}
        {featured.length > 0 && (
          <section className="bg-white border-t border-b border-gray-100">
            <div className="mx-auto max-w-6xl px-5 py-10">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-900">注目のサークル</h2>
                <Link href="/find" className="text-sm font-bold text-[#06C755] hover:underline">
                  すべて見る →
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {featured.slice(0, 6).map((t) => {
                  const imgSrc = t.linePictureUrl ?? t.iconUrl;
                  return (
                    <Link
                      key={t.id}
                      href={`/e/${t.code}`}
                      className="group flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 hover:border-[#06C755]/40 hover:bg-white transition"
                    >
                      {imgSrc ? (
                        <img src={imgSrc} alt={t.name} className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#06C755]/10 text-lg font-bold text-[#06C755]">
                          {(t.lineDisplayName ?? t.name).slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-gray-900">{t.lineDisplayName ?? t.name}</p>
                        <p className="mt-0.5 truncate text-xs text-gray-400">{t.portalCategory ?? t.activityTags[0] ?? ''}</p>
                        {t.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-gray-500">
                            {excerpt(t.description, 80)}
                          </p>
                        )}
                        {t.tenantAttributes.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {t.tenantAttributes.slice(0, 2).map((a) => (
                              <span key={a} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600">
                                {a}
                              </span>
                            ))}
                          </div>
                        )}
                        {(t.soloParticipationRate != null || t.skillLevel != null) && (
                          <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-gray-500">
                            {t.soloParticipationRate != null && <span>👤 一人参加率 <strong>{t.soloParticipationRate}%</strong></span>}
                            {t.skillLevel != null && <span>⭐ レベル <strong>{t.skillLevel}/5</strong></span>}
                          </div>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Value props */}
        <section className="mx-auto max-w-4xl px-5 py-12">
          <h2 className="mb-8 text-center text-lg font-bold text-gray-900">COMIUで探す3つの理由</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              {
                icon: '👤',
                title: '一人参加OK',
                desc: '一人参加歓迎のコミュニティのみ掲載。友達がいなくても安心して参加できます。',
              },
              {
                icon: '📊',
                title: '参加者データで比較',
                desc: '実際の参加者による一人参加率・競技レベルデータで、自分に合ったサークルを選べます。',
              },
              {
                icon: '📱',
                title: 'LINEで予約完結',
                desc: 'アプリ不要。LINEから直接予約・確認・リマインドを受け取れます。',
              },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                <span className="text-2xl">{item.icon}</span>
                <p className="mt-3 font-bold text-gray-900">{item.title}</p>
                <p className="mt-2 text-sm leading-6 text-gray-500">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Organizer CTA */}
        <section className="bg-white border-t border-gray-100">
          <div className="mx-auto max-w-2xl px-5 py-12 text-center">
            <p className="text-xs font-bold tracking-widest text-[#06C755] uppercase">FOR ORGANIZERS</p>
            <h2 className="mt-3 text-xl font-bold text-gray-900">サークルを運営していますか？</h2>
            <p className="mt-3 text-sm leading-7 text-gray-500">
              COMIUに無料登録すると、このポータルに掲載されて参加者が見つけやすくなります。
              予約受付・LINEリマインド・参加費管理もまとめて管理できます。
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/register"
                className="rounded-xl bg-[#06C755] px-7 py-3 text-sm font-bold text-white hover:opacity-90"
              >
                無料で登録する
              </Link>
              <Link
                href="/pricing"
                className="rounded-xl border border-gray-200 px-7 py-3 text-sm font-bold text-gray-700 hover:border-gray-300"
              >
                料金プラン
              </Link>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-gray-100 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-10">
            <div className="grid gap-8 sm:grid-cols-4">
              <div>
                <p className="font-bold text-gray-900">COMIU</p>
                <p className="mt-2 text-xs leading-6 text-gray-500">
                  東京のサークル・コミュニティを探してLINEで参加予約できるサービスです。
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-400">サークルを探す</p>
                <ul className="mt-3 space-y-2 text-sm text-gray-600">
                  <li><Link href="/sports/badminton" className="hover:underline">バドミントン</Link></li>
                  <li><Link href="/sports/basketball" className="hover:underline">バスケ</Link></li>
                  <li><Link href="/sports/incircle" className="hover:underline">インカレサークル</Link></li>
                  <li><Link href="/sports/shakaijin" className="hover:underline">社会人サークル</Link></li>
                  <li><Link href="/find" className="hover:underline">すべてのサークル</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-400">サービス</p>
                <ul className="mt-3 space-y-2 text-sm text-gray-600">
                  <li><Link href="/pricing" className="hover:underline">料金プラン</Link></li>
                  <li><Link href="/organizers" className="hover:underline">主催者向け</Link></li>
                  <li><Link href="/guide" className="hover:underline">運営ガイド</Link></li>
                  <li><Link href="/register" className="hover:underline">無料登録</Link></li>
                </ul>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-400">サポート</p>
                <ul className="mt-3 space-y-2 text-sm text-gray-600">
                  <li><Link href="/contact" className="hover:underline">お問い合わせ</Link></li>
                  <li><Link href="/terms" className="hover:underline">利用規約</Link></li>
                  <li><Link href="/privacy" className="hover:underline">プライバシーポリシー</Link></li>
                  <li><Link href="/tokushouhou" className="hover:underline">特定商取引法</Link></li>
                </ul>
              </div>
            </div>
            <p className="mt-8 text-center text-xs text-gray-400">© {new Date().getFullYear()} COMIU</p>
          </div>
        </footer>
      </main>
    </>
  );
}

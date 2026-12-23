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

type PickupTenantItem = {
  id: string;
  itemType: string;
  itemId: string | null;
  sortOrder: number;
  tenant: { id: string; code: string | null; name: string; linePictureUrl: string | null; iconUrl: string | null } | null;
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

async function fetchPickupItems(): Promise<PickupTenantItem[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/pickup-items`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

const PORTAL_CATEGORIES = ['バドミントン', 'バスケ', 'インカレサークル', '社会人サークル'] as const;

// カテゴリー別の検索タグ
const SEARCH_TAGS_BY_CATEGORY: Record<string, string[]> = {
  'バドミントン': ['初心者歓迎', 'ラケット貸出あり', '個人参加型'],
  'バスケ': ['初心者歓迎', '個人参加型'],
  'インカレサークル': ['個人参加型'],
  '社会人サークル': ['個人参加型'],
};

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
  const { cat, tag } = await searchParams;
  const isFiltered = !!(cat || tag);

  const title = cat
    ? `${cat}のコミュニティを探す`
    : 'コミュニティを探す';

  const description =
    'COMIUに掲載されているスポーツ・インカレサークルを探せます。バドミントン・バスケ・インカレサークルなど、一人参加歓迎のコミュニティを比較できます。';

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
    },
    // 絞り込み結果ページはNOINDEX
    ...(isFiltered && { robots: { index: false, follow: true } }),
  };
}

export default async function FindPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; tag?: string }>;
}) {
  const { cat, tag } = await searchParams;
  const [allTenants, pickupItems] = await Promise.all([
    fetchPortalTenants(),
    fetchPickupItems(),
  ]);

  const activeCat = (PORTAL_CATEGORIES as readonly string[]).includes(cat ?? '') ? cat! : null;
  const availableTags = activeCat ? (SEARCH_TAGS_BY_CATEGORY[activeCat] ?? []) : [];
  const activeTag = availableTags.includes(tag ?? '') ? tag! : null;

  const filtered = allTenants.filter((t) => {
    if (activeCat && t.portalCategory !== activeCat) return false;
    if (activeTag && !t.tenantAttributes.includes(activeTag)) return false;
    return true;
  });

  const pickupTenantIds = new Set(
    pickupItems
      .filter((p) => p.itemType === 'tenant' && p.tenant)
      .map((p) => p.tenant!.id),
  );

  const pickupTenants = pickupItems
    .filter((p) => p.itemType === 'tenant' && p.tenant)
    .map((p) => p.tenant!);

  return (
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
          <p className="text-sm font-bold text-[#06C755]">COMIU FIND</p>
          <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
            コミュニティを探す・比較する
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-500">
            バドミントン・バスケ・インカレサークルなど、一人参加歓迎のオープンなコミュニティを掲載。
            実際の参加者データで比較できます。
          </p>

          {/* Category filter */}
          <div className="mt-6">
            <p className="mb-2 text-xs font-bold text-gray-400 uppercase tracking-wide">カテゴリー</p>
            <div className="flex flex-wrap gap-2 text-sm">
              <Link
                href="/find"
                className={`rounded-full px-4 py-1.5 font-medium transition ${!activeCat ? 'bg-[#06C755] text-white' : 'border border-gray-200 bg-white text-gray-600 hover:border-[#06C755]'}`}
              >
                すべて
              </Link>
              {PORTAL_CATEGORIES.map((c) => (
                <Link
                  key={c}
                  href={activeCat === c ? '/find' : `/find?cat=${encodeURIComponent(c)}`}
                  className={`rounded-full px-4 py-1.5 font-medium transition ${activeCat === c ? 'bg-[#06C755] text-white' : 'border border-gray-200 bg-white text-gray-600 hover:border-[#06C755]'}`}
                >
                  {c}
                </Link>
              ))}
            </div>
          </div>

          {/* Search tag filter (shown only when category is selected) */}
          {activeCat && availableTags.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold text-gray-400 uppercase tracking-wide">絞り込み</p>
              <div className="flex flex-wrap gap-2 text-sm">
                {availableTags.map((t) => (
                  <Link
                    key={t}
                    href={activeTag === t
                      ? `/find?cat=${encodeURIComponent(activeCat)}`
                      : `/find?cat=${encodeURIComponent(activeCat)}&tag=${encodeURIComponent(t)}`}
                    className={`rounded-full px-4 py-1.5 font-medium transition ${activeTag === t ? 'bg-gray-800 text-white' : 'border border-gray-200 bg-white text-gray-600 hover:border-gray-800'}`}
                  >
                    {t}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Pickup */}
      {pickupTenants.length > 0 && !activeCat && !activeTag && (
        <section className="border-b border-gray-200 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-6">
            <p className="text-xs font-bold text-[#06C755] uppercase tracking-wide">PICKUP</p>
            <div className="mt-3 flex gap-4 overflow-x-auto pb-2">
              {pickupTenants.slice(0, 6).map((t) => {
                const imgSrc = t.linePictureUrl ?? t.iconUrl;
                return (
                  <Link
                    key={t.id}
                    href={`/e/${t.code}`}
                    className="flex min-w-[160px] flex-col items-center rounded-xl border border-gray-200 bg-gray-50 p-4 text-center hover:border-[#06C755]/50"
                  >
                    {imgSrc ? (
                      <img src={imgSrc} alt={t.name} className="h-14 w-14 rounded-xl object-cover" />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#06C755]/10 text-xl font-bold text-[#06C755]">
                        {t.name.slice(0, 1)}
                      </div>
                    )}
                    <p className="mt-2 line-clamp-2 text-xs font-bold text-gray-900">{t.name}</p>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Community list */}
      <section className="mx-auto max-w-6xl px-5 py-8">
        <p className="mb-4 text-sm text-gray-400">
          {filtered.length}件のコミュニティ
          {activeCat ? ` ／ ${activeCat}` : ''}
          {activeTag ? ` ／ ${activeTag}` : ''}
        </p>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center text-sm text-gray-400">
            条件に合うコミュニティが見つかりませんでした。
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((t) => {
              const isPickup = pickupTenantIds.has(t.id);
              const imgSrc = t.linePictureUrl ?? t.iconUrl;
              return (
                <Link
                  key={t.id}
                  href={`/e/${t.code}`}
                  className="group relative flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  {isPickup && (
                    <span className="absolute right-3 top-3 rounded-full bg-[#06C755]/10 px-2 py-0.5 text-[10px] font-bold text-[#06C755]">
                      PICKUP
                    </span>
                  )}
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
  );
}

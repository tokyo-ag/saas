import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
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

// 団体属性 (第1軸)
const ATTRIBUTE_META: Record<string, {
  slug: string;
  label: string;
  portalCategory: string;
}> = {
  'inkare': { slug: 'inkare', label: 'インカレサークル', portalCategory: 'インカレサークル' },
  'shakaijin': { slug: 'shakaijin', label: '社会人サークル', portalCategory: '社会人サークル' },
};

// カテゴリ (第2軸)
const SPORT_META: Record<string, {
  slug: string;
  label: string;
  activityTag: string;
}> = {
  'badminton': { slug: 'badminton', label: 'バドミントン', activityTag: 'バドミントン' },
  'basket': { slug: 'basket', label: 'バスケ', activityTag: 'バスケ' },
  'meetup': { slug: 'meetup', label: '交流会', activityTag: '交流会' },
};

type FaqItem = { q: string; a: string };

const COMBO_FAQ: Record<string, Record<string, FaqItem[]>> = {
  'inkare': {
    'badminton': [
      { q: 'インカレサークルのバドミントンは初心者でも参加できますか？', a: 'はい。ほとんどのインカレバドミントンサークルは初心者歓迎・ラケット貸出ありです。大学を問わず参加でき、他大学の友達も作れます。' },
      { q: 'インカレバドミントンサークルに1人で参加しても大丈夫ですか？', a: 'COMIUに掲載しているサークルは一人参加率データを公開しています。インカレサークルは他大学の学生も多いため、一人で参加しても馴染みやすい環境です。' },
      { q: 'インカレバドミントンサークルの参加費はいくらですか？', a: '1回500〜1,500円程度が目安です。体育館代込みの料金設定が多く、ラケット貸出が無料の団体も多いです。' },
    ],
    'basket': [
      { q: 'インカレのバスケサークルは初心者でも入れますか？', a: 'はい。初心者歓迎を明記しているインカレバスケサークルも多くあります。他大学の学生と一緒に基礎から楽しく上達できます。' },
      { q: 'インカレバスケサークルに1人で参加しても大丈夫ですか？', a: 'インカレサークルは他大学の学生が集まるため、一人参加が当たり前の環境です。はじめての方も自然と輪に入れます。' },
      { q: 'インカレバスケサークルの活動頻度はどのくらいですか？', a: '週1〜2回の活動が多いです。大学の授業に合わせて平日夜や週末に開催しているサークルがほとんどです。' },
    ],
    'meetup': [
      { q: 'インカレサークルの交流会はどんな内容ですか？', a: 'バドミントンやバスケなどのスポーツを通じて他大学の学生と交流するイベントです。試合形式や練習形式で楽しく参加できます。' },
      { q: 'インカレの交流会に1人で参加しても大丈夫ですか？', a: 'はい。交流会は一人参加が多く、知り合いゼロでも参加しやすいです。インカレなので他大学の友達が自然に増えます。' },
      { q: 'インカレ交流会の参加費はいくらですか？', a: '1回500〜1,000円程度が目安です。施設利用料込みで設定されている団体が多いです。' },
    ],
  },
  'shakaijin': {
    'badminton': [
      { q: '社会人バドミントンサークルは初心者でも参加できますか？', a: 'はい。社会人向けのバドミントンサークルは初心者歓迎が多く、ラケット貸出ありの団体がほとんどです。仕事帰りに気軽に参加できます。' },
      { q: '社会人バドミントンサークルは平日夜に活動していますか？', a: 'はい。社会人が参加しやすいよう平日夜や土日に活動するサークルが多いです。勤務後や週末に参加できます。' },
      { q: '上京したての社会人でもバドミントンサークルに参加しやすいですか？', a: 'はい。一人参加率が高いサークルが多く、知り合いゼロでも参加しやすい環境です。COMIUで一人参加率データを確認してみましょう。' },
    ],
    'basket': [
      { q: '社会人バスケサークルは初心者でも入れますか？', a: 'はい。社会人向けのバスケサークルは初心者歓迎・個人参加OKの団体が多いです。ゆるく楽しむスタンスのサークルがほとんどです。' },
      { q: '社会人バスケサークルは仕事と両立できますか？', a: 'はい。平日夜や土日に活動するサークルが多いため、仕事と両立しやすいです。月1〜週1回程度の活動頻度が一般的です。' },
      { q: '社会人バスケサークルで友達はできますか？', a: 'はい。社会人サークルは仕事以外のコミュニティを作る場として活用されています。バスケを通じて同世代の仲間と自然につながれます。' },
    ],
    'meetup': [
      { q: '社会人サークルの交流会はどんな内容ですか？', a: 'バドミントンやバスケなどのスポーツを通じて社会人同士が交流するイベントです。仕事以外の友達が作れる場として人気です。' },
      { q: '社会人交流会に1人で参加しても大丈夫ですか？', a: 'はい。社会人の交流会は一人参加率が高く、上京したての方や友達を作りたい方に特におすすめです。' },
      { q: '社会人交流会の参加費はいくらですか？', a: '1回500〜1,500円程度が一般的です。飲み会なしのスポーツのみの交流会が多く、コスパよく参加できます。' },
    ],
  },
};

const COMBO_ABOUT: Record<string, Record<string, string>> = {
  'inkare': {
    'badminton': 'インカレバドミントンサークルは、複数の大学の学生が集まってバドミントンを楽しむサークルです。自分の大学のサークルとは違う出会いがあり、他大学の友達・先輩・後輩とつながりたい学生に人気です。初心者からガチ勢まで幅広く受け入れているサークルが多く、ラケット貸出ありで手ぶらで参加できます。新歓期（4〜5月）には新入生を積極的に募集しています。',
    'basket': 'インカレバスケサークルは、異なる大学の学生が集まってバスケットボールを楽しむコミュニティです。試合志向からゆる系まで様々なレベルがあり、初心者でも楽しめます。他大学のつながりが広がるのが最大の魅力で、将来の友達・ビジネスパートナーに出会える場としても注目されています。',
    'meetup': 'インカレサークルの交流会は、複数の大学の学生が集まって交流するスポーツイベントです。バドミントンやバスケなどを楽しみながら、自然と他大学の友達が増えます。一人参加率が高く、新しい環境でもすぐに馴染めるのが特徴です。春の新歓シーズンや夏・冬の特別イベントとして開催されることが多いです。',
  },
  'shakaijin': {
    'badminton': '社会人バドミントンサークルは、仕事終わりや週末に気軽にバドミントンを楽しめるコミュニティです。上京したての18〜30代や仕事以外の友達が欲しい社会人に人気で、ラケット貸出ありで手ぶらで参加できます。一人参加率が高く、知り合いゼロでも参加しやすい環境が整っています。',
    'basket': '社会人バスケサークルは、仕事と両立しながらバスケを楽しめる場です。平日夜や土日に活動するサークルが多く、上京したての20代から30代まで幅広い層が参加しています。ゆるく楽しむスタンスのサークルが多く、久しぶりにバスケをやりたい方や初心者でも安心して参加できます。',
    'meetup': '社会人サークルの交流会は、スポーツを通じて仕事以外のコミュニティを作れるイベントです。上京したての方や「仕事以外の友達が少ない」と感じている社会人に特に人気で、一人参加率が高いため知り合いゼロでも参加しやすいです。バドミントンやバスケなどを楽しみながら、自然と同世代の友達が増えます。',
  },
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

function excerpt(text: string | null, len = 120): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export async function generateStaticParams() {
  const params: { category: string; sport: string }[] = [];
  for (const category of Object.keys(ATTRIBUTE_META)) {
    for (const sport of Object.keys(SPORT_META)) {
      params.push({ category, sport });
    }
  }
  return params;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; sport: string }>;
}): Promise<Metadata> {
  const { category, sport } = await params;
  const attr = ATTRIBUTE_META[category];
  const sp = SPORT_META[sport];
  if (!attr || !sp) return {};

  const title = `東京の${attr.label} ${sp.label}｜初心者歓迎・一人参加OK`;
  const description = `東京で${attr.label}の${sp.label}を探すならCOMIU。初心者歓迎・一人参加OKの団体を掲載。${attr.label}で${sp.label}を通じて友達が作れるコミュニティを比較できます。`;
  const canonical = `${SITE_URL}/find/${category}/${sport}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
      locale: 'ja_JP',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    // inkare/* と shakaijin/* のコンボページはnoindex（掲載団体数が少なく重複コンテンツのリスクがある）
    robots: { index: false, follow: true },
  };
}

export default async function ComboPage({
  params,
}: {
  params: Promise<{ category: string; sport: string }>;
}) {
  const { category, sport } = await params;
  const attr = ATTRIBUTE_META[category];
  const sp = SPORT_META[sport];
  if (!attr || !sp) notFound();

  const allTenants = await fetchPortalTenants();
  const tenants = allTenants.filter(
    (t) =>
      t.portalCategory === attr.portalCategory &&
      (t.activityTags.includes(sp.activityTag) || t.typeTags.includes(sp.activityTag))
  );

  const faqs = COMBO_FAQ[category]?.[sport] ?? [];
  const about = COMBO_ABOUT[category]?.[sport] ?? '';
  const h1 = `東京の${attr.label}・${sp.label}`;
  const lead = `${attr.label}の中から${sp.label}を楽しめるサークルを掲載。初心者歓迎・一人参加OKで気軽に参加できます。`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemList',
        name: h1,
        url: `${SITE_URL}/find/${category}/${sport}`,
        numberOfItems: tenants.length,
        itemListElement: tenants.map((t, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: t.code ? `${SITE_URL}/e/${t.code}` : `${SITE_URL}/find/${category}/${sport}`,
          name: t.lineDisplayName ?? t.name,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'サークルを探す', item: `${SITE_URL}/find` },
          { '@type': 'ListItem', position: 3, name: attr.label, item: `${SITE_URL}/find/${category}` },
          { '@type': 'ListItem', position: 4, name: sp.label, item: `${SITE_URL}/find/${category}/${sport}` },
        ],
      },
      ...(faqs.length > 0 ? [{
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      }] : []),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\u003c') }}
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
              <Link href="/find" className="hover:text-gray-900">すべて見る</Link>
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
              <Link href="/find" className="hover:text-gray-600">サークルを探す</Link>
              <span>›</span>
              <Link href={`/find/${category}`} className="hover:text-gray-600">{attr.label}</Link>
              <span>›</span>
              <span className="text-gray-600">{sp.label}</span>
            </nav>
            <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{h1}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-500">{lead}</p>

            {/* フィルタ表示 */}
            <div className="mt-6 flex flex-wrap gap-2 items-center">
              <span className="rounded-full bg-[#7C3AED] px-4 py-1.5 text-sm font-medium text-white">
                {attr.label}
              </span>
              <span className="text-gray-400">×</span>
              <span className="rounded-full bg-[#06C755] px-4 py-1.5 text-sm font-medium text-white">
                {sp.label}
              </span>
            </div>

            {/* 他のカテゴリ組み合わせ */}
            <div className="mt-4">
              <p className="mb-2 text-xs text-gray-400">他のカテゴリで絞り込む</p>
              <div className="flex flex-wrap gap-2">
                {Object.values(SPORT_META).filter((s) => s.slug !== sport).map((s) => (
                  <Link
                    key={s.slug}
                    href={`/find/${category}/${s.slug}`}
                    className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 hover:border-[#06C755] hover:text-[#06C755] transition"
                  >
                    {attr.label} × {s.label}
                  </Link>
                ))}
                {Object.values(ATTRIBUTE_META).filter((a) => a.slug !== category).map((a) => (
                  <Link
                    key={a.slug}
                    href={`/find/${a.slug}/${sport}`}
                    className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 hover:border-[#7C3AED] hover:text-[#7C3AED] transition"
                  >
                    {a.label} × {sp.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* List */}
        <section className="mx-auto max-w-6xl px-5 py-8">
          <p className="mb-4 text-sm text-gray-400">{tenants.length}件のコミュニティ ／ {attr.label} × {sp.label}</p>

          {tenants.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center">
              <p className="text-sm text-gray-400 mb-4">この組み合わせの掲載コミュニティは準備中です。</p>
              <div className="flex justify-center gap-3 flex-wrap">
                <Link href={`/find/${category}`} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:border-[#7C3AED] hover:text-[#7C3AED] transition">
                  {attr.label}をすべて見る
                </Link>
                <Link href={`/find/${sport}`} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:border-[#06C755] hover:text-[#06C755] transition">
                  {sp.label}をすべて見る
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tenants.map((t) => {
                const imgSrc = t.iconUrl || t.linePictureUrl;
                return (
                  <Link
                    key={t.id}
                    href={`/e/${t.code}`}
                    className="group flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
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
                        <p className="mt-0.5 truncate text-xs text-gray-400">
                          {t.portalCategory ?? t.activityTags.slice(0, 2).join(' · ')}
                        </p>
                      </div>
                    </div>
                    {t.description && (
                      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-7 text-gray-500">
                        {excerpt(t.description)}
                      </p>
                    )}
                    {t.tenantAttributes.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {t.tenantAttributes.slice(0, 3).map((a) => (
                          <span key={a} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                    {t.tenantAreaTags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {t.tenantAreaTags.slice(0, 2).map((a) => (
                          <span key={a} className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-500">
                            📍 {a}
                          </span>
                        ))}
                      </div>
                    )}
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

          {/* FAQ */}
          {faqs.length > 0 && (
            <div className="mt-10">
              <h2 className="mb-4 text-lg font-bold text-gray-900">{h1}についてよくある質問</h2>
              <div className="flex flex-col gap-3">
                {faqs.map((f, i) => (
                  <div key={i} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                    <div className="flex items-start gap-3 px-5 py-4">
                      <span className="mt-0.5 shrink-0 rounded-full bg-[#06C755] px-2 text-xs font-bold leading-6 text-white">Q</span>
                      <p className="font-bold text-gray-900">{f.q}</p>
                    </div>
                    <div className="flex items-start gap-3 border-t border-gray-100 bg-gray-50 px-5 py-4">
                      <span className="mt-0.5 shrink-0 rounded-full border border-[#06C755] px-2 text-xs font-bold leading-6 text-[#06C755]">A</span>
                      <p className="text-sm leading-7 text-gray-600">{f.a}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* About */}
          {about && (
            <div className="mt-10 rounded-xl border border-gray-200 bg-white px-6 py-6">
              <h2 className="text-base font-bold text-gray-900">{h1}とは？</h2>
              <p className="mt-3 text-sm leading-7 text-gray-600">{about}</p>
            </div>
          )}

          {/* 親ページへのリンク */}
          <div className="mt-8">
            <p className="mb-3 text-sm font-bold text-gray-500">関連するカテゴリ</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Link
                href={`/find/${category}`}
                className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:border-[#7C3AED] hover:text-[#7C3AED] transition"
              >
                {attr.label}をすべて見る →
              </Link>
              <Link
                href={`/find/${sport}`}
                className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:border-[#06C755] hover:text-[#06C755] transition"
              >
                {sp.label}をすべて見る →
              </Link>
              {Object.values(ATTRIBUTE_META).filter((a) => a.slug !== category).map((a) => (
                <Link
                  key={a.slug}
                  href={`/find/${a.slug}/${sport}`}
                  className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:border-gray-400 transition"
                >
                  {a.label} × {sp.label} →
                </Link>
              ))}
              {Object.values(SPORT_META).filter((s) => s.slug !== sport).map((s) => (
                <Link
                  key={s.slug}
                  href={`/find/${category}/${s.slug}`}
                  className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:border-gray-400 transition"
                >
                  {attr.label} × {s.label} →
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-8 rounded-xl border border-[#06C755]/20 bg-[#06C755]/5 px-6 py-8 text-center">
            <p className="text-lg font-bold text-gray-900">コミュニティを運営していますか？</p>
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
      </main>
    </>
  );
}

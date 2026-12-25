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

const CATEGORY_META: Record<string, {
  slug: string;
  label: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  about: string;
  tips: string[];
}> = {
  'inkare': {
    slug: 'inkare',
    label: 'インカレサークル',
    title: '東京のインカレサークル一覧｜COMIU',
    description: '東京のインカレサークルを探すならCOMIU。大学を問わず参加できるバドミントン・バスケのインカレサークルを一覧比較。新歓・一人参加OK・初心者歓迎の団体を掲載。',
    h1: '東京のインカレサークル',
    lead: '他大学の友達が作れるインカレサークルを掲載。新歓期も通年も、一人参加・初心者歓迎の団体を比較できます。',
    about: 'インカレサークルとは、特定の大学に属さず複数の大学の学生が集まるサークルです。東京には50〜200人規模の活発なインカレサークルも多く、バドミントン・バスケなど種目別に選べます。自分の大学のサークルとは違う出会いがあり、他大学の友達・先輩・後輩とつながりたい学生に人気です。LINEから気軽に問い合わせできる団体がほとんどで、新歓期は特に新入生を歓迎しています。',
    tips: ['新歓期（4〜5月）は体験参加・見学のみOKの団体が多い', '公式LINEやオープンチャットに参加するだけで活動情報が届く', 'インカレなので他大学の人脈が自然に広がるのが魅力'],
  },
  'badminton': {
    slug: 'badminton',
    label: 'バドミントン',
    title: '東京のインカレバドミントンサークル一覧｜COMIU',
    description: '東京でインカレバドミントンサークルを探すならCOMIU。大学を問わず参加できる・ラケット貸出あり・一人参加OKの団体を掲載。活動日・参加費・雰囲気を比較して自分に合ったサークルを見つけよう。',
    h1: '東京のインカレバドミントンサークル',
    lead: '他大学の友達が作れるインカレバドミントンサークルを掲載。初心者歓迎・ラケット貸出あり・一人参加OKの団体を比較できます。',
    about: 'インカレバドミントンサークルは、複数の大学の学生が集まってバドミントンを楽しむサークルです。週1〜2回の活動が多く、体育館や公共施設を借りて活動しています。ラケットや羽根はレンタルできる団体がほとんどなので、未経験者でも手ぶらで参加できます。自分の大学のサークルとは違う出会いがあり、一人参加率が高いサークルが多く、他大学の友達を作りたい方に特におすすめです。',
    tips: ['ラケットは多くのサークルで無料貸出あり、手ぶらでOK', '体験参加・見学のみもほとんどのサークルで歓迎している', '参加費は1回500〜1,500円が一般的で、体育館代込みが多い'],
  },
  'basket': {
    slug: 'basket',
    label: 'バスケ',
    title: '東京のインカレバスケサークル一覧｜COMIU',
    description: '東京でインカレバスケサークルを探すならCOMIU。大学を問わず参加できる初心者歓迎・個人参加OKの団体を掲載中。活動頻度・参加費・雰囲気を比較して自分に合ったサークルを見つけよう。',
    h1: '東京のインカレバスケサークル',
    lead: '他大学の友達が作れるインカレバスケサークルを掲載。初心者歓迎・個人参加OKで気軽に参加できます。',
    about: 'インカレバスケサークルは、異なる大学の学生が集まってバスケットボールを楽しむコミュニティです。ゆるく楽しむ初心者向けから、ガチ試合志向まで様々なレベルがあります。公共の体育館や室内コートで週1〜2回活動している団体が多く、一人参加OKのサークルも多いです。他大学のつながりが広がるのが最大の魅力です。',
    tips: ['シューズのみ持参すれば参加できる団体が多い', '初参加時はドリブル・シュートの基礎から教えてもらえる', '1回の参加費は500〜1,500円程度が相場'],
  },
  'shakaijin': {
    slug: 'shakaijin',
    label: '社会人サークル',
    title: '東京の社会人サークル｜上京・友達作り・一人参加OK',
    description: '東京で社会人サークルを探すならCOMIU。バドミントン・バスケなど初心者歓迎・一人参加OKの団体を比較。上京したての18〜30代、仕事以外の友達が欲しい方に。',
    h1: '東京の社会人サークル',
    lead: 'バドミントン・バスケなど初心者歓迎・一人参加OKのスポーツサークルを掲載。上京したての方・友達を作りたい社会人におすすめです。',
    about: '東京の社会人サークルは、仕事終わりや週末に気軽に参加できるコミュニティです。上京したての18〜30代や「仕事以外の友達が少ない」と感じている社会人に特に人気で、スポーツを通じて自然に友達が作れます。バドミントン・バスケなど種目も豊富で、初心者歓迎・一人参加OKの団体がほとんど。平日夜や土日に活動するサークルが多いため、仕事と両立しやすいのも魅力です。',
    tips: ['平日夜・土日開催が多く、仕事帰りに参加しやすい', '一人参加率が高いため、知り合いゼロでも参加しやすい', '上京したての20代が多く集まるサークルも多数'],
  },
  'meetup': {
    slug: 'meetup',
    label: '交流会',
    title: '東京のインカレ交流会・学生交流イベント一覧｜COMIU',
    description: '東京のインカレ交流会・学生向けスポーツ交流イベントを探すならCOMIU。初心者歓迎・一人参加OKの交流イベントを掲載。他大学の友達を作りたい学生に。',
    h1: '東京のインカレ交流会',
    lead: 'スポーツを通じて他大学の友達が作れる交流会を掲載。初心者歓迎・一人参加OKで気軽に参加できます。',
    about: 'インカレの交流会は、複数の大学の学生が集まってスポーツを楽しみながら交流するイベントです。バドミントンやバスケなどの種目を楽しみながら、同世代とつながれる機会が豊富。一人参加率が高く、新しい友達を作りたい大学生に特におすすめです。春の新歓シーズンや季節の特別イベントとして定期的に開催されています。',
    tips: ['一人参加率が高いので知り合いゼロでも参加しやすい', '1回限りの参加もOKな団体が多く、気軽に試せる', 'スポーツが目的なので自然に会話が生まれやすい'],
  },
  'futsal': {
    slug: 'futsal',
    label: 'フットサル',
    title: '東京のフットサルサークル・チーム一覧｜COMIU',
    description: '東京のフットサルサークルを探すならCOMIU。個人参加・初心者歓迎のフットサルチームを掲載。',
    h1: '東京のフットサルサークル',
    lead: 'フットサルを楽しめるサークル・チームを掲載。個人参加・初心者歓迎の団体が見つかります。',
    about: 'フットサルは少人数でも楽しめるスポーツとして人気が高まっています。個人参加OKの練習会やゲーム会も多く、チームに入らなくても気軽に参加できます。',
    tips: ['個人参加OKの練習会・ゲーム会が多い', '初心者向けから経験者向けまで幅広い', 'フットサルシューズがあると安心'],
  },
};

const SLUG_TO_ARTICLE_CATEGORY: Record<string, string> = {
  'inkare': 'インカレサークル',
  'badminton': 'バドミントン',
  'basket': 'バスケ',
  'shakaijin': '社会人サークル',
  'meetup': '交流会',
};

type FaqItem = { q: string; a: string };

const CATEGORY_FAQ: Record<string, FaqItem[]> = {
  'badminton': [
    { q: '東京のバドミントンサークルは初心者でも参加できますか？', a: 'はい。COMIUに掲載しているバドミントンサークルの多くは初心者歓迎・ラケット貸出ありです。まずはLINEで気軽に問い合わせてみましょう。' },
    { q: 'バドミントンサークルに1人で参加しても大丈夫ですか？', a: 'COMIUでは一人参加率を公開しています。一人参加率が高いサークルなら、友達なしでも気軽に参加できます。' },
    { q: 'バドミントンサークルの参加費はどのくらいですか？', a: '東京のバドミントンサークルは体育館の利用料などを割り勘することが多く、1回500〜1,000円程度が目安です。サークルごとに異なるため、事前に確認しましょう。' },
  ],
  'basket': [
    { q: '東京のバスケサークルは初心者でも入れますか？', a: 'はい。初心者歓迎を明記しているサークルも多く、基礎から教えてもらえます。COMIUで初心者向けのサークルを絞り込んで探せます。' },
    { q: 'バスケサークルに1人で参加しても大丈夫ですか？', a: 'COMIUでは一人参加率データを公開しているサークルがあります。個人参加OKのサークルを選べば、友達なしでも安心して参加できます。' },
    { q: '東京のバスケサークルはどこで活動していますか？', a: '区の体育館や民間のスポーツ施設を使用しているサークルが多いです。都心から郊外まで様々な場所で活動しているため、自分の自宅や職場の近くで探してみましょう。' },
    { q: 'バスケ経験なしでもサークルに入れますか？', a: 'もちろんです。東京には未経験者を積極的に受け入れているバスケサークルが多くあります。まずはCOMIUで初心者歓迎のサークルを探してみてください。' },
    { q: '社会人でもバスケサークルに参加できますか？', a: 'はい。COMIUに掲載しているバスケサークルは学生・社会人問わず参加できる団体が中心です。仕事帰りに参加できる平日夜開催のサークルもあります。' },
  ],
  'inkare': [
    { q: 'インカレサークルとは何ですか？', a: 'インカレサークルとは、特定の大学に属さず複数の大学の学生が参加できるサークルのことです。他大学の学生と交流できるのが魅力で、バドミントン・バスケ・テニスなど様々な種目があります。' },
    { q: 'インカレサークルは大学に入学したばかりでも参加できますか？', a: 'はい。春の新歓期にはインカレサークルも新入生を積極的に募集しています。1年生から参加できるサークルがほとんどです。' },
    { q: '東京のインカレサークルは怪しくないですか？', a: 'COMIUでは安全なサークルのみを掲載しています。活動実績・参加者のデータを公開しているため、安心して比較・選択できます。見学のみでの参加も可能な団体が多いです。' },
    { q: 'インカレサークルは大学生以外も参加できますか？', a: '多くのインカレサークルは大学生を対象としていますが、社会人枠を設けている団体や、大学を卒業した社会人も歓迎している団体もあります。各サークルの募集要項を確認してみてください。' },
  ],
  'shakaijin': [
    { q: '東京の社会人サークルはどうやって探せばいいですか？', a: 'COMIUでは東京の社会人向けスポーツサークルをまとめて比較できます。バドミントン・バスケなど種目別に絞り込めます。' },
    { q: '上京したての社会人でも参加しやすいサークルはありますか？', a: 'はい。COMIUに掲載しているサークルは個人参加率データを公開しており、1人参加率が高いサークルは上京したての方でも参加しやすい環境です。' },
    { q: '社会人サークルの活動頻度はどのくらいですか？', a: '月1〜週1回程度まで様々です。週末や平日夜に活動するサークルが多く、仕事と両立しやすいのが特徴です。' },
    { q: '社会人サークルで友達はできますか？', a: 'はい。社会人サークルは仕事以外のコミュニティを作る場として活用されています。同世代の仲間と出会い、充実した休日を過ごせます。' },
  ],
  'meetup': [
    { q: '交流会とはどんなイベントですか？', a: '交流会はスポーツを通じて参加者同士が気軽に交流できるイベントです。バドミントンやバスケなどを楽しみながら、自然に友達が作れます。' },
    { q: '交流会に1人で参加しても大丈夫ですか？', a: 'はい。交流会は一人参加率が高く、知り合いゼロでも参加しやすい雰囲気です。COMIUでは一人参加率データを公開しているサークルもあります。' },
    { q: '交流会の参加費はいくらですか？', a: '1回500〜1,500円程度が一般的です。施設利用料込みで設定されている団体が多いです。' },
    { q: '交流会は初心者でも参加できますか？', a: 'はい。交流会は「楽しく体を動かす」ことを目的にしているため、初心者・未経験者でも安心して参加できます。' },
  ],
};

const SLUG_TO_PORTAL_CATEGORY: Record<string, string> = {
  'inkare': 'インカレサークル',
  'badminton': 'バドミントン',
  'basket': 'バスケ',
  'shakaijin': '社会人サークル',
  'meetup': '交流会',
};

// 属性ページ（inkare/shakaijin）に表示するカテゴリ絞り込みリンク
const ATTRIBUTE_SPORT_LINKS: Record<string, { label: string; slug: string }[]> = {
  'inkare': [
    { label: 'バドミントン', slug: 'badminton' },
    { label: 'バスケ', slug: 'basket' },
    { label: '交流会', slug: 'meetup' },
  ],
  'shakaijin': [
    { label: 'バドミントン', slug: 'badminton' },
    { label: 'バスケ', slug: 'basket' },
    { label: '交流会', slug: 'meetup' },
  ],
};

type OfficialArticle = {
  slug: string;
  title: string;
  category: string | null;
  updatedAt: string;
};

async function fetchArticlesByCategory(category: string): Promise<OfficialArticle[]> {
  try {
    const enc = encodeURIComponent(category);
    const res = await fetch(`${API_URL}/api/public/official-articles?category=${enc}`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    const all = await res.json() as OfficialArticle[];
    return all.filter((a) => a.category === category).slice(0, 5);
  } catch {
    return [];
  }
}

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

export async function generateStaticParams() {
  return Object.keys(CATEGORY_META).map((slug) => ({ category: slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = CATEGORY_META[category];
  if (!meta) return {};

  // Strip 【COMIU】 from title - Next.js template adds "| COMIU" automatically
  const cleanTitle = meta.title.replace(/【COMIU】$/, '').trim();

  return {
    title: cleanTitle,
    description: meta.description,
    alternates: { canonical: `${SITE_URL}/find/${meta.slug}` },
    openGraph: {
      title: cleanTitle,
      description: meta.description,
      url: `${SITE_URL}/find/${meta.slug}`,
      type: 'website',
      locale: 'ja_JP',
      images: [{ url: `${SITE_URL}/find/${meta.slug}/opengraph-image`, width: 1200, height: 630, alt: cleanTitle }],
    },
    twitter: {
      card: 'summary_large_image',
      title: cleanTitle,
      description: meta.description,
      images: [`${SITE_URL}/find/${meta.slug}/opengraph-image`],
    },
    // shakaijinはnoindex（掲載団体数が少なく、インカレ専門戦略に合わせて非公開）
    robots: (category === 'shakaijin' || category === 'futsal')
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

function categoryJsonLd(meta: typeof CATEGORY_META[string], count: number, siteUrl: string, faqs: FaqItem[], tenants: PortalTenant[]) {
  const graph: object[] = [
    {
      '@type': 'ItemList',
      name: meta.h1,
      description: meta.description,
      url: `${siteUrl}/find/${meta.slug}`,
      numberOfItems: count,
      itemListElement: tenants.map((t, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: t.code ? `${siteUrl}/e/${t.code}` : `${siteUrl}/find/${meta.slug}`,
        name: t.lineDisplayName ?? t.name,
      })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'COMIU', item: siteUrl },
        { '@type': 'ListItem', position: 2, name: 'サークルを探す', item: `${siteUrl}/find` },
        { '@type': 'ListItem', position: 3, name: meta.label, item: `${siteUrl}/find/${meta.slug}` },
      ],
    },
  ];
  if (faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

function excerpt(text: string | null, len = 120): string {
  if (!text) return '';
  const clean = text.replace(/\n+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len) + '…' : clean;
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const meta = CATEGORY_META[category];
  if (!meta) notFound();

  const portalCategory = SLUG_TO_PORTAL_CATEGORY[category];
  const articleCategory = SLUG_TO_ARTICLE_CATEGORY[category];
  const [allTenants, articles] = await Promise.all([
    fetchPortalTenants(),
    fetchArticlesByCategory(articleCategory),
  ]);
  const ACTIVITY_TAG: Record<string, string> = { basket: 'バスケ', badminton: 'バドミントン' };
  const activityTag = ACTIVITY_TAG[category];
  const tenants = category === 'meetup'
    // 交流会: portalCategory=インカレサークルの団体のうち交流会activityTagsを持つもの
    ? allTenants.filter((t) => t.portalCategory === 'インカレサークル' && t.activityTags.includes('交流会'))
    : allTenants.filter((t) =>
        // 主カテゴリーが一致かつインカレ属性あり（SHUTTLES！など社会人専門を除外）
        (t.portalCategory === portalCategory && t.typeTags.includes('インカレサークル')) ||
        // オールラウンド型インカレ（portalCategory=インカレサークル）が活動タグで対象カテゴリを持つ
        (activityTag != null && t.portalCategory === 'インカレサークル' && t.activityTags.includes(activityTag))
      );
  const faqs = CATEGORY_FAQ[category] ?? [];

  const jsonLd = categoryJsonLd(meta, tenants.length, SITE_URL, faqs, tenants);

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
            <span className="text-gray-600">{meta.label}</span>
          </nav>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{meta.h1}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-500">{meta.lead}</p>

          {/* 団体属性フィルタ（インカレ専門のため社会人は非表示） */}
          {/* カテゴリフィルタ */}
          <div className="mt-3">
            <p className="mb-2 text-xs font-bold text-gray-400 uppercase tracking-wider">カテゴリ</p>
            <div className="flex flex-wrap gap-2 text-sm">
              {(['badminton', 'basket', 'meetup'] as const).map((slug) => (
                <Link
                  key={slug}
                  href={`/find/${slug}`}
                  className={`rounded-full px-4 py-1.5 font-medium transition ${
                    slug === category
                      ? 'bg-[#06C755] text-white'
                      : 'border border-gray-200 bg-white text-gray-600 hover:border-[#06C755]'
                  }`}
                >
                  {CATEGORY_META[slug].label}
                </Link>
              ))}
            </div>
          </div>
          {/* 属性ページの場合はカテゴリ絞り込みリンクを表示 */}
          {ATTRIBUTE_SPORT_LINKS[category] && (
            <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
              <p className="mb-2 text-xs font-bold text-gray-500">カテゴリで絞り込む</p>
              <div className="flex flex-wrap gap-2">
                {ATTRIBUTE_SPORT_LINKS[category].map((s) => (
                  <Link
                    key={s.slug}
                    href={`/find/${category}/${s.slug}`}
                    className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:border-[#06C755] hover:text-[#06C755] transition"
                  >
                    {meta.label} × {s.label} →
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* List */}
      <section className="mx-auto max-w-6xl px-5 py-8">
        <p className="mb-4 text-sm text-gray-400">{tenants.length}件のコミュニティ ／ {meta.label}</p>

        {tenants.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center text-sm text-gray-400">
            掲載中のコミュニティが準備中です。しばらくお待ちください。
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tenants.map((t) => {
              const imgSrc = t.linePictureUrl ?? t.iconUrl;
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

        {articles.length > 0 && (
          <div className="mt-10">
            <p className="mb-4 text-sm font-bold text-gray-700">{meta.label}に関するガイド</p>
            <div className="flex flex-col gap-3">
              {articles.map((a) => (
                <Link
                  key={a.slug}
                  href={`/guide/${a.slug}`}
                  className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-5 py-4 text-sm font-medium text-gray-800 transition hover:border-[#06C755]/50 hover:text-[#06C755]"
                >
                  <span className="line-clamp-1">{a.title}</span>
                  <svg viewBox="0 0 20 20" fill="none" className="ml-3 h-4 w-4 shrink-0" aria-hidden="true">
                    <path d="M4 10h12M11 5l5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </Link>
              ))}
            </div>
          </div>
        )}

        {faqs.length > 0 && (
          <div className="mt-10">
            <h2 className="mb-4 text-lg font-bold text-gray-900">{meta.label}についてよくある質問</h2>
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

        {/* About section */}
        <div className="mt-10 rounded-xl border border-gray-200 bg-white px-6 py-6">
          <h2 className="text-base font-bold text-gray-900">{meta.label}とは？</h2>
          <p className="mt-3 text-sm leading-7 text-gray-600">{meta.about}</p>
          {meta.tips.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">参加のヒント</p>
              <ul className="space-y-1.5">
                {meta.tips.map((tip, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                    <span className="mt-0.5 shrink-0 text-[#06C755]">✓</span>
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Related categories */}
        <div className="mt-8">
          <p className="mb-3 text-sm font-bold text-gray-500">他のカテゴリーも探す</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.values(CATEGORY_META).filter((c) => c.slug !== category && c.slug !== 'shakaijin' && c.slug !== 'futsal').map((c) => (
              <Link
                key={c.slug}
                href={`/find/${c.slug}`}
                className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:border-[#06C755] hover:text-[#06C755] transition"
              >
                {c.label} →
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

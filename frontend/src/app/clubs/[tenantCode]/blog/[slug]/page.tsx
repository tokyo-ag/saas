import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import Script from 'next/script';
import { API_URL, SITE_URL, IMAGE_BASE_URL } from '@/lib/config';
import { imgUrl } from '@/lib/imgUrl';
import { DEFAULT_EVENT_IMAGE } from '@/lib/defaultImages';
import type { BlogPost, BlogPostSummary, LiffEvent } from '@/lib/api';
import { EventCardMini, RelatedArticleCard, buildOfficialRelated, type OfficialArticle, type RelatedArticle } from '@/app/guide/_hub/hubPage';

export const revalidate = 60;

function detectContentLanguage(title: string, body: string): string {
  const sample = `${title} ${body.slice(0, 600)}`;
  if (/[\uAC00-\uD7A3\u1100-\u11FF]/.test(sample)) return 'ko';
  if (/[\u1EA0-\u1EF9]/.test(sample)) return 'vi';
  if (/[\u0E00-\u0E7F]/.test(sample)) return 'th';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  if (/[\u0400-\u04FF]/.test(sample)) return 'ru';
  return 'ja';
}

async function fetchPost(tenantCode: string, slug: string): Promise<BlogPost | null> {
  const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/blog/${slug}`, {
    next: { revalidate },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Backend error: ${res.status}`);
  return res.json();
}

const RELATED_LIMIT = 6;

async function fetchSameTenantPosts(tenantCode: string, excludeId: string): Promise<BlogPostSummary[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/blog`, { next: { revalidate } });
    if (!res.ok) return [];
    const posts: BlogPostSummary[] = await res.json();
    return posts.filter((p) => p.id !== excludeId).slice(0, RELATED_LIMIT);
  } catch {
    return [];
  }
}

async function fetchOfficialArticles(): Promise<OfficialArticle[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/official-articles?limit=${RELATED_LIMIT}`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

async function fetchTenantHome(tenantCode: string): Promise<string> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}`, { next: { revalidate } });
    if (!res.ok) return `/clubs/${tenantCode}`;
    const tenant: { pages?: Array<{ slug: string }> } = await res.json();
    const primarySlug = tenant.pages?.[0]?.slug;
    return primarySlug ? `/clubs/${tenantCode}/${primarySlug}` : `/clubs/${tenantCode}`;
  } catch {
    return `/clubs/${tenantCode}`;
  }
}

async function fetchUpcomingEvents(tenantCode: string): Promise<LiffEvent[]> {
  try {
    const res = await fetch(`${API_URL}/api/liff/${tenantCode}/events`, { next: { revalidate } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

function firstImageFromBody(body: string): string | null {
  const match = body.match(/!\[[^\]]*\]\(([^)]+)\)/);
  return match?.[1] ?? null;
}

function firstImageAltFromBody(body: string): string {
  const match = body.match(/!\[([^\]]*)\]\([^)]+\)/);
  return match?.[1]?.trim() ?? '';
}

// The one image a post can have is promoted to the eyecatch slot at the top of the article,
// so it's dropped from its original spot in the body to avoid showing it twice.
function stripFirstImageLine(body: string): string {
  return body
    .split('\n')
    .filter((line) => !IMAGE_RE.test(line.trim()))
    .join('\n');
}

function cleanDescription(text: string): string {
  return text
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/#{1,6}\s*/g, '')
    .replace(/[*_~`>|\\]/g, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantCode: string; slug: string }>;
}): Promise<Metadata> {
  const { tenantCode, slug } = await params;
  let post: BlogPost | null;
  try {
    post = await fetchPost(tenantCode, slug);
  } catch {
    // 一時的なバックエンド障害（502/タイムアウト等）→ robots 指定なし（noindex させない）
    return {};
  }
  if (!post) return { robots: { index: false, follow: false } };
  if (post.tenant?.isIndexAllowed === false) return { robots: { index: false, follow: false } };
  const tenantName = post.tenant?.name ?? post.tenant?.lineDisplayName ?? tenantCode;
  const description = post.excerpt ?? cleanDescription(post.body);
  const image =
    imgUrl(firstImageFromBody(post.body), IMAGE_BASE_URL) ??
    imgUrl(post.tenant?.iconUrl ?? post.tenant?.linePictureUrl, IMAGE_BASE_URL) ??
    `${SITE_URL}/opengraph-image`;
  const lang = detectContentLanguage(post.title, post.body);
  const canonical = `${SITE_URL}/clubs/${tenantCode}/blog/${slug}`;
  return {
    title: `${post.title} | ${tenantName}`,
    description,
    alternates: {
      canonical,
      ...(lang !== 'ja' ? { languages: { [lang]: canonical } } : {}),
    },
    openGraph: {
      title: `${post.title} | ${tenantName}`,
      description,
      type: 'article',
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt ?? undefined,
      url: canonical,
      locale: lang === 'ko' ? 'ko_KR' : lang === 'vi' ? 'vi_VN' : lang === 'th' ? 'th_TH' : 'ja_JP',
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${post.title} | ${tenantName}`,
      description,
      images: [image],
    },
    robots: { index: true, follow: true },
  };
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
}

const IMAGE_RE = /^!\[([^\]]*)\]\(([^)]+)\)$/;

// 「[表示文](URL)」というMarkdownリンク記法にも対応する（未対応だと、AIが
// このように書いた際に記号ごとそのまま文字として表示されてしまうため）
function linkifyText(text: string, keyPrefix: string) {
  const parts = text.split(/(\[[^\]]*\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s\])}"'」』]+)/g);
  return parts.flatMap((part, i) => {
    const mdLink = /^\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (mdLink) {
      const label = mdLink[1] || mdLink[2];
      return [<a key={`${keyPrefix}-${i}`} href={mdLink[2]} target="_blank" rel="noopener noreferrer" className="underline">{label}</a>];
    }
    if (!/^https?:\/\//.test(part)) return [part];
    const m = part.match(/^(.*?)([.,!?！?。、]*)$/);
    const url = m ? m[1] : part;
    const trailing = m ? m[2] : '';
    return [
      <a key={`${keyPrefix}-${i}`} href={url} target="_blank" rel="noopener noreferrer" className="underline">{url}</a>,
      trailing,
    ];
  });
}

// AIが生成した原稿にありがちな「**太字**」を見出し/強調として、「==マーカー==」を
// 蛍光ペン風のハイライトとして解釈できるようにする
function renderInline(text: string, keyPrefix: string) {
  const segments = text.split(/(\*\*[^*]+\*\*|==[^=]+==)/g);
  return segments.flatMap((seg, i) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(seg);
    if (bold) return <strong key={`${keyPrefix}-b-${i}`}>{linkifyText(bold[1], `${keyPrefix}-b-${i}`)}</strong>;
    const marker = /^==([^=]+)==$/.exec(seg);
    if (marker) return <mark key={`${keyPrefix}-m-${i}`} className="rounded bg-yellow-200 px-1">{linkifyText(marker[1], `${keyPrefix}-m-${i}`)}</mark>;
    return linkifyText(seg, `${keyPrefix}-${i}`);
  });
}

const HEADING_LINE_RE = /^(#{1,6})\s*(.+)$/;
const BOLD_ONLY_LINE_RE = /^\*\*([^*]+)\*\*$/;
const BULLET_LINE_RE = /^(?:[-*]\s+|・\s*)(.+)$/;
const ORDERED_LINE_RE = /^\d+(?:[.)]\s+|．\s*)(.+)$/;
const QUOTE_LINE_RE = /^>\s?(.+)$/;
const DIVIDER_LINE_RE = /^(-{3,}|\*{3,}|_{3,})$/;
const QUESTION_LINE_RE = /^Q[:.：。]\s*(.+)$/i;
const ANSWER_LINE_RE = /^A[:.：。]\s*(.+)$/i;
const CALLOUT_LINE_RE = /^!\s?(.+)$/;
const TABLE_ROW_RE = /^\|(.+)\|$/;
const TABLE_SEPARATOR_ROW_RE = /^\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?$/;

function parseTableRow(line: string): string[] {
  return line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

// マークダウン記号なしで「短い行＝見出し／箇条書き」として書かれた原稿
// （句読点で終わらない短い行が、それだけで見出しや項目を意味しているケース）も
// 装飾できるようにするための簡易判定。通常の文は句点などで終わることがほとんどなので、
// 「句読点で終わらない」「短い」の2条件で見出し・箇条書きらしさを推定する。
const TERMINAL_PUNCTUATION_RE = /[。！？!?…]$/;
const NAKED_HEADING_MAX_LENGTH = 30;
const NAKED_LIST_ITEM_MAX_LENGTH = 40;

function looksLikeNakedHeading(line: string): boolean {
  return line.length > 0 && line.length <= NAKED_HEADING_MAX_LENGTH && !TERMINAL_PUNCTUATION_RE.test(line);
}

function looksLikeNakedListItem(line: string): boolean {
  return line.length > 0 && line.length <= NAKED_LIST_ITEM_MAX_LENGTH && !TERMINAL_PUNCTUATION_RE.test(line);
}

type BodyGroup =
  | { type: 'image'; alt: string; url: string }
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'divider' }
  | { type: 'faq'; items: { q: string; a: string }[] }
  | { type: 'callout'; text: string }
  | { type: 'table'; rows: string[][] }
  | { type: 'lineCta'; url: string }
  | { type: 'timeline'; items: { time: string; text: string }[] }
  | { type: 'instagramEmbed'; url: string }
  | { type: 'threadsEmbed'; url: string };

// LINE公式アカウントの友だ追加URL（lin.ee / line.me）だけの行を検出し、
// 「[URL](URL)」のようなMarkdownリンク表記でもプレーンなURLでも拾えるようにする
const LINE_URL_HOST_RE = /^https?:\/\/(?:[^/]*\.)?(?:lin\.ee|line\.me)\//i;
function extractLineCtaUrl(trimmed: string): string | null {
  const mdLink = /^\[[^\]]*\]\((https?:\/\/\S+)\)$/.exec(trimmed);
  const candidate = mdLink ? mdLink[1] : trimmed;
  return LINE_URL_HOST_RE.test(candidate) ? candidate : null;
}

// 「説明文19:00」のように、末尾が時刻でそれ以外が内容という行を
// 当日のタイムスケジュールとして検出する
const TIME_ITEM_RE = /^(.+?)\s*(\d{1,2}:\d{2})$/;

// InstagramやThreadsの「埋め込みコードをコピー」で取得できる<blockquote>〜<script>一式が
// そのまま本文に貼り付けられていても、投稿URLだけを抜き出して単一行の目印に置き換え、
// 通常の行単位の解析（groupBody）に渡せるようにする。
const INSTAGRAM_EMBED_BLOCK_RE = /<blockquote[^>]*class="instagram-media"[^>]*data-instgrm-permalink="([^"]+)"[\s\S]*?<\/blockquote>\s*(?:<script[^>]*instagram[^>]*>\s*<\/script>)?/gi;
const THREADS_EMBED_BLOCK_RE = /<blockquote[^>]*class="text-post-media"[^>]*data-url="([^"]+)"[\s\S]*?<\/blockquote>\s*(?:<script[^>]*threads[^>]*>\s*<\/script>)?/gi;
function extractSocialEmbeds(body: string): string {
  return body
    .replace(INSTAGRAM_EMBED_BLOCK_RE, (_match, url) => `\n[[INSTAGRAM_EMBED:${url}]]\n`)
    .replace(THREADS_EMBED_BLOCK_RE, (_match, url) => `\n[[THREADS_EMBED:${url}]]\n`);
}
const INSTAGRAM_EMBED_LINE_RE = /^\[\[INSTAGRAM_EMBED:(.+)\]\]$/;
const THREADS_EMBED_LINE_RE = /^\[\[THREADS_EMBED:(.+)\]\]$/;

// 見出し・画像・リスト・引用・区切り線だけを区切りとして扱い、それ以外の
// 連続する行は（空行を挟むまで）ひとつの段落としてまとめる。1文ごとに
// 改行された原稿でも、見た目上バラバラの段落に分かれてしまわないようにするため。
function groupBody(body: string): BodyGroup[] {
  const groups: BodyGroup[] = [];
  let paragraphLines: string[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let quoteLines: string[] = [];
  let faqItems: { q: string; a: string }[] = [];
  let pendingQuestion: string | null = null;
  let calloutLines: string[] = [];
  let tableRows: string[][] = [];
  let timelineItems: { time: string; text: string }[] = [];
  // SEO/アクセシビリティ的にH2を飛ばしてH3から始まるのは階層として不自然なため、
  // 最初のH2が出てくるまではH3判定をH2に格上げする
  let sawH2 = false;
  function pushHeading(level: 2 | 3, text: string) {
    const effectiveLevel = level === 3 && !sawH2 ? 2 : level;
    if (effectiveLevel === 2) sawH2 = true;
    groups.push({ type: 'heading', level: effectiveLevel, text });
  }

  function flushParagraph() {
    if (paragraphLines.length === 0) return;
    if (paragraphLines.length === 1 && looksLikeNakedHeading(paragraphLines[0])) {
      pushHeading(2, paragraphLines[0]);
    } else if (paragraphLines.length >= 2 && paragraphLines.every(looksLikeNakedListItem)) {
      groups.push({ type: 'list', ordered: false, items: [...paragraphLines] });
    } else {
      groups.push({ type: 'paragraph', text: paragraphLines.join(' ') });
    }
    paragraphLines = [];
  }
  function flushList() {
    if (listItems.length === 0) return;
    groups.push({ type: 'list', ordered: listOrdered, items: listItems });
    listItems = [];
  }
  function flushQuote() {
    if (quoteLines.length === 0) return;
    groups.push({ type: 'quote', text: quoteLines.join(' ') });
    quoteLines = [];
  }
  // 回答が来ないまま次の質問や別の内容に切り替わった場合、質問を消さず段落として残す
  function flushPendingQuestion() {
    if (pendingQuestion === null) return;
    groups.push({ type: 'paragraph', text: `Q. ${pendingQuestion}` });
    pendingQuestion = null;
  }
  function flushFaqItems() {
    if (faqItems.length === 0) return;
    groups.push({ type: 'faq', items: faqItems });
    faqItems = [];
  }
  function flushFaq() {
    flushPendingQuestion();
    flushFaqItems();
  }
  function flushCallout() {
    if (calloutLines.length === 0) return;
    groups.push({ type: 'callout', text: calloutLines.join(' ') });
    calloutLines = [];
  }
  function flushTable() {
    if (tableRows.length === 0) return;
    groups.push({ type: 'table', rows: tableRows });
    tableRows = [];
  }
  // 空行はQ&A・タイムスケジュールの項目同士の区切りとしてもよく使われるため、
  // 空行だけではFAQ/タイムラインをまとめ終わらせない
  function flushTimeline() {
    if (timelineItems.length === 0) return;
    groups.push({ type: 'timeline', items: timelineItems });
    timelineItems = [];
  }
  function flushSoft() {
    flushParagraph();
    flushList();
    flushQuote();
    flushCallout();
    flushTable();
  }
  function flushAll() {
    flushSoft();
    flushFaq();
    flushTimeline();
  }

  for (const rawLine of extractSocialEmbeds(body).split('\n')) {
    const trimmed = rawLine.trim();
    if (trimmed === '') {
      flushSoft();
      continue;
    }

    const instagramEmbed = INSTAGRAM_EMBED_LINE_RE.exec(trimmed);
    if (instagramEmbed) {
      flushAll();
      groups.push({ type: 'instagramEmbed', url: instagramEmbed[1] });
      continue;
    }

    const threadsEmbed = THREADS_EMBED_LINE_RE.exec(trimmed);
    if (threadsEmbed) {
      flushAll();
      groups.push({ type: 'threadsEmbed', url: threadsEmbed[1] });
      continue;
    }

    const img = IMAGE_RE.exec(trimmed);
    if (img) {
      flushAll();
      groups.push({ type: 'image', alt: img[1], url: img[2] });
      continue;
    }

    const lineCtaUrl = extractLineCtaUrl(trimmed);
    if (lineCtaUrl) {
      flushAll();
      groups.push({ type: 'lineCta', url: lineCtaUrl });
      continue;
    }

    if (DIVIDER_LINE_RE.test(trimmed)) {
      flushAll();
      groups.push({ type: 'divider' });
      continue;
    }

    const heading = HEADING_LINE_RE.exec(trimmed);
    if (heading) {
      flushAll();
      pushHeading(heading[1].length <= 2 ? 2 : 3, heading[2]);
      continue;
    }

    const boldOnly = BOLD_ONLY_LINE_RE.exec(trimmed);
    if (boldOnly) {
      flushAll();
      pushHeading(2, boldOnly[1]);
      continue;
    }

    const timeItem = TIME_ITEM_RE.exec(trimmed);
    if (timeItem) {
      flushParagraph();
      flushList();
      flushQuote();
      flushCallout();
      flushTable();
      flushFaq();
      timelineItems.push({ text: timeItem[1].trim(), time: timeItem[2] });
      continue;
    }

    const tableRow = TABLE_ROW_RE.exec(trimmed);
    if (tableRow) {
      flushParagraph();
      flushList();
      flushQuote();
      flushFaq();
      flushCallout();
      flushTimeline();
      if (!TABLE_SEPARATOR_ROW_RE.test(trimmed)) tableRows.push(parseTableRow(tableRow[1]));
      continue;
    }

    const callout = CALLOUT_LINE_RE.exec(trimmed);
    if (callout) {
      flushParagraph();
      flushList();
      flushQuote();
      flushFaq();
      flushTable();
      flushTimeline();
      calloutLines.push(callout[1]);
      continue;
    }

    const question = QUESTION_LINE_RE.exec(trimmed);
    if (question) {
      flushParagraph();
      flushList();
      flushQuote();
      flushCallout();
      flushTable();
      flushTimeline();
      flushPendingQuestion();
      pendingQuestion = question[1];
      continue;
    }

    const answer = ANSWER_LINE_RE.exec(trimmed);
    if (answer && pendingQuestion !== null) {
      flushParagraph();
      flushList();
      flushQuote();
      flushCallout();
      flushTable();
      flushTimeline();
      faqItems.push({ q: pendingQuestion, a: answer[1] });
      pendingQuestion = null;
      continue;
    }

    const bullet = BULLET_LINE_RE.exec(trimmed);
    if (bullet) {
      flushParagraph();
      flushQuote();
      flushFaq();
      flushCallout();
      flushTable();
      flushTimeline();
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(bullet[1]);
      continue;
    }

    const ordered = ORDERED_LINE_RE.exec(trimmed);
    if (ordered) {
      flushParagraph();
      flushQuote();
      flushFaq();
      flushCallout();
      flushTable();
      flushTimeline();
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(ordered[1]);
      continue;
    }

    const quote = QUOTE_LINE_RE.exec(trimmed);
    if (quote) {
      flushParagraph();
      flushList();
      flushFaq();
      flushCallout();
      flushTable();
      flushTimeline();
      quoteLines.push(quote[1]);
      continue;
    }

    flushList();
    flushQuote();
    flushFaq();
    flushCallout();
    flushTable();
    flushTimeline();
    paragraphLines.push(trimmed);
  }
  flushAll();
  return groups;
}

// H2セクションごとに色を変えて視覚的なメリハリを出す（Tailwindのビルド時パージを
// 避けるため、動的な色はクラス名ではなくインラインstyleで指定する）
const SECTION_COLORS = ['#06C755', '#3B82F6', '#F59E0B', '#EC4899', '#8B5CF6'];
function sectionColor(sectionNumber: number): string {
  return SECTION_COLORS[(sectionNumber - 1) % SECTION_COLORS.length];
}

function BodyRenderer({ groups }: { groups: BodyGroup[] }) {
  let h2Count = 0;
  const h2Numbers = groups.map((g) => (g.type === 'heading' && g.level === 2 ? ++h2Count : null));
  // 直近のH2の色をH3にも引き継ぎ、同じセクション内で色が揃うようにする
  let currentSectionColor: string | null = null;
  const sectionColors = groups.map((g, idx) => {
    if (g.type === 'heading' && g.level === 2 && h2Numbers[idx] != null) {
      currentSectionColor = sectionColor(h2Numbers[idx]!);
    }
    return currentSectionColor;
  });
  const leadParagraphIndex = groups.findIndex((g) => g.type === 'paragraph');

  // 文章だけが延々と続くと単調に見えるため、H2ごとにその区間をうっすら色付きの
  // ゾーンで囲み、セクションの切れ目を視覚的にも分かりやすくする
  type Section = { color: string | null; indices: number[] };
  const sections: Section[] = [];
  let current: Section = { color: null, indices: [] };
  groups.forEach((g, idx) => {
    if (g.type === 'heading' && g.level === 2) {
      if (current.indices.length > 0) sections.push(current);
      current = { color: sectionColors[idx], indices: [idx] };
    } else {
      current.indices.push(idx);
    }
  });
  if (current.indices.length > 0) sections.push(current);

  function renderItem(i: number) {
        const group = groups[i];
        if (group.type === 'image') {
          return (
            <div key={i} className="my-2">
              <div className="relative w-full overflow-hidden rounded-lg shadow-sm" style={{ minHeight: 200 }}>
                <Image
                  src={group.url}
                  alt={group.alt}
                  fill
                  className="object-contain"
                  sizes="(max-width: 640px) 100vw, 640px"
                />
              </div>
              {group.alt && <p className="mt-1.5 text-center text-xs italic text-gray-400">{group.alt}</p>}
            </div>
          );
        }

        if (group.type === 'heading') {
          const content = renderInline(group.text, `h-${i}`);
          if (group.level === 2) {
            const color = sectionColor(h2Numbers[i]!);
            return (
              <h2 key={i} id={`heading-${i}`} className="mt-8 flex scroll-mt-6 items-start gap-2 text-lg font-bold leading-snug text-gray-950">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: color }}>{h2Numbers[i]}</span>
                <span className="rounded px-1.5 py-0.5" style={{ backgroundColor: `${color}1a` }}>{content}</span>
              </h2>
            );
          }
          return (
            <h3 key={i} id={`heading-${i}`} className="mt-6 flex scroll-mt-6 items-center gap-2 text-base font-bold text-gray-950">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sectionColors[i] ?? SECTION_COLORS[0] }} />
              {content}
            </h3>
          );
        }

        if (group.type === 'divider') {
          return <hr key={i} className="my-6 border-gray-200" />;
        }

        if (group.type === 'lineCta') {
          return (
            <a
              key={i}
              href={group.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-full bg-[#06C755] px-6 py-3.5 text-center text-base font-bold text-white shadow-md hover:shadow-lg"
            >
              💬 公式LINEを追加する
            </a>
          );
        }

        if (group.type === 'instagramEmbed') {
          return (
            <div key={i} className="my-2 overflow-hidden rounded-xl">
              <blockquote
                className="instagram-media"
                data-instgrm-permalink={group.url}
                data-instgrm-version="14"
                style={{ background: '#FFF', border: 0, margin: 0, padding: 0, width: '100%' }}
              />
              <Script src="//www.instagram.com/embed.js" strategy="lazyOnload" />
            </div>
          );
        }

        if (group.type === 'threadsEmbed') {
          return (
            <div key={i} className="my-2 overflow-hidden rounded-xl">
              <blockquote
                className="text-post-media"
                data-url={group.url}
                style={{ background: '#FFF', border: 0, margin: 0, padding: 0, width: '100%' }}
              >
                <a href={group.url} target="_blank" rel="noopener noreferrer">Threads 投稿</a>
              </blockquote>
              <Script src="https://www.threads.net/embed/iframe.js" strategy="lazyOnload" />
            </div>
          );
        }

        if (group.type === 'timeline') {
          return (
            <div key={i} className="my-2 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <ol className="relative ml-1 border-l-2 border-[#06C755]/30">
                {group.items.map((item, j) => (
                  <li key={j} className="relative pb-5 pl-5 last:pb-0">
                    <span className="absolute -left-[7px] top-1 h-3 w-3 rounded-full border-2 border-white bg-[#06C755]" />
                    <span className="inline-block rounded-full bg-[#06C755] px-2.5 py-0.5 text-xs font-bold text-white">{item.time}</span>
                    <p className="mt-1 text-gray-800">{renderInline(item.text, `tl-${i}-${j}`)}</p>
                  </li>
                ))}
              </ol>
            </div>
          );
        }

        if (group.type === 'quote') {
          return (
            <blockquote key={i} className="rounded-lg border-l-4 border-[#06C755] bg-[#06C755]/5 py-3 pl-4 pr-3 text-gray-700">
              {renderInline(group.text, `q-${i}`)}
            </blockquote>
          );
        }

        if (group.type === 'list') {
          return group.ordered ? (
            <ol key={i} className="list-decimal space-y-1.5 pl-5 marker:font-bold marker:text-[#06C755]">
              {group.items.map((item, j) => <li key={j}>{renderInline(item, `li-${i}-${j}`)}</li>)}
            </ol>
          ) : (
            <ul key={i} className="space-y-1.5">
              {group.items.map((item, j) => (
                <li key={j} className="flex gap-2">
                  <span className="mt-[3px] shrink-0 text-[#06C755]">●</span>
                  <span>{renderInline(item, `li-${i}-${j}`)}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (group.type === 'faq') {
          return (
            <div key={i} className="my-2 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className="h-1 w-full bg-gradient-to-r from-[#06C755] to-emerald-300" />
              <div className="divide-y divide-gray-100">
              {group.items.map((item, j) => (
                <div key={j} className="p-4">
                  <div className="flex items-start gap-2 font-bold text-gray-900">
                    <span className="mt-0.5 shrink-0 rounded-full bg-[#06C755] px-2 text-xs font-bold leading-6 text-white">Q</span>
                    <span>{renderInline(item.q, `faq-q-${i}-${j}`)}</span>
                  </div>
                  <div className="mt-2 flex items-start gap-2 text-gray-600">
                    <span className="mt-0.5 shrink-0 rounded-full border border-[#06C755] px-2 text-xs font-bold leading-6 text-[#06C755]">A</span>
                    <span>{renderInline(item.a, `faq-a-${i}-${j}`)}</span>
                  </div>
                </div>
              ))}
              </div>
            </div>
          );
        }

        if (group.type === 'callout') {
          return (
            <div key={i} className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 py-3 pl-3 pr-3 text-amber-900">
              <span className="shrink-0">💡</span>
              <span>{renderInline(group.text, `callout-${i}`)}</span>
            </div>
          );
        }

        if (group.type === 'table') {
          const [header, ...rows] = group.rows;
          return (
            <div key={i} className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    {header.map((cell, ci) => (
                      <th key={ci} className="border-b border-gray-200 px-3 py-2 font-bold text-gray-900">{renderInline(cell, `th-${i}-${ci}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, ri) => (
                    <tr key={ri} className={ri % 2 === 1 ? 'bg-gray-50/50' : undefined}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="border-b border-gray-100 px-3 py-2 text-gray-700">{renderInline(cell, `td-${i}-${ri}-${ci}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <p key={i} className={i === leadParagraphIndex ? 'text-base font-medium text-gray-900' : undefined}>
            {renderInline(group.text, `line-${i}`)}
          </p>
        );
  }

  return (
    <div className="space-y-6 text-[15px] leading-9 text-gray-800">
      {sections.map((section, si) =>
        section.color ? (
          <div
            key={si}
            className="-mx-4 space-y-4 rounded-xl px-4 py-5 sm:mx-0 sm:px-5"
            style={{ backgroundColor: `${section.color}0d` }}
          >
            {section.indices.map((i) => (
              <div key={i}>{renderItem(i)}</div>
            ))}
          </div>
        ) : (
          <div key={si} className="space-y-4">
            {section.indices.map((i) => (
              <div key={i}>{renderItem(i)}</div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

function TableOfContents({ groups }: { groups: BodyGroup[] }) {
  const items = groups
    .map((g, i) => (g.type === 'heading' ? { id: `heading-${i}`, level: g.level, text: g.text } : null))
    .filter((item): item is { id: string; level: 2 | 3; text: string } => item !== null);
  if (items.length < 2) return null;
  return (
    <nav className="mb-6 overflow-hidden rounded-lg border border-[#06C755]/20 bg-gradient-to-br from-[#06C755]/5 to-emerald-50">
      <p className="border-b border-[#06C755]/10 px-4 py-2 text-xs font-bold text-[#06C755]">📖 目次</p>
      <ol className="space-y-1.5 px-4 py-3 text-sm">
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? 'ml-4' : undefined}>
            <a href={`#${item.id}`} className="text-[#06C755] hover:underline">{item.text}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function RelatedArticleSection({ heading, items }: { heading: string; items: RelatedArticle[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold text-gray-950">{heading}</h2>
      <div className="mt-4 flex gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => <RelatedArticleCard key={item.id} item={item} />)}
      </div>
    </section>
  );
}

function UpcomingEventsSection({ tenantCode, tenantName, events }: { tenantCode: string; tenantName: string; events: LiffEvent[] }) {
  if (events.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold text-gray-950">{`すぐ参加できる${tenantName}の活動`}</h2>
      <div className="mt-4 flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {events.map((event) => (
          <EventCardMini key={event.id} event={{ ...event, tenantCode }} />
        ))}
      </div>
    </section>
  );
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ tenantCode: string; slug: string }>;
}) {
  const { tenantCode, slug } = await params;
  let post: BlogPost | null;
  try {
    post = await fetchPost(tenantCode, slug);
  } catch {
    throw new Error('Backend temporarily unavailable');
  }
  if (!post) notFound();

  const tenantName = post.tenant?.name ?? post.tenant?.lineDisplayName ?? tenantCode;
  const tenantIconUrl = imgUrl(post.tenant?.iconUrl ?? post.tenant?.linePictureUrl, IMAGE_BASE_URL);
  const description = post.excerpt ?? cleanDescription(post.body);
  const eyecatchImage =
    imgUrl(firstImageFromBody(post.body), IMAGE_BASE_URL) ??
    tenantIconUrl ??
    DEFAULT_EVENT_IMAGE;
  const eyecatchCaption = firstImageAltFromBody(post.body);
  const bodyWithoutEyecatch = stripFirstImageLine(post.body);
  const bodyGroups = groupBody(bodyWithoutEyecatch);

  const [sameTenantPosts, officialArticles, tenantHomeHref, upcomingEvents] = await Promise.all([
    fetchSameTenantPosts(tenantCode, post.id),
    fetchOfficialArticles(),
    fetchTenantHome(tenantCode),
    fetchUpcomingEvents(tenantCode),
  ]);
  const sameTenantItems: RelatedArticle[] = sameTenantPosts.map((p) => ({
    id: p.id,
    title: p.title,
    excerpt: p.excerpt,
    imageUrl: imgUrl(p.coverImageUrl, IMAGE_BASE_URL),
    href: `/clubs/${tenantCode}/blog/${p.slug}`,
    matchesBoth: false,
    publishedAt: p.publishedAt ?? null,
  }));
  const comiuRelatedItems: RelatedArticle[] = buildOfficialRelated(officialArticles, '', '', RELATED_LIMIT);

  const canonicalUrl = `${SITE_URL}/clubs/${tenantCode}/blog/${slug}`;
  const blogListUrl = `${SITE_URL}/clubs/${tenantCode}/blog`;
  const tenantAbsoluteHref = tenantHomeHref.startsWith('http') ? tenantHomeHref : `${SITE_URL}${tenantHomeHref}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: { '@type': 'Organization', name: tenantName },
    publisher: { '@type': 'Organization', name: tenantName },
    url: canonicalUrl,
    image: { '@type': 'ImageObject', url: eyecatchImage },
    ...(post.tags && post.tags.length > 0 ? { keywords: post.tags.join(', ') } : {}),
    wordCount: post.body.length,
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: tenantName, item: tenantAbsoluteHref },
      { '@type': 'ListItem', position: 3, name: 'ブログ', item: blogListUrl },
      { '@type': 'ListItem', position: 4, name: post.title, item: canonicalUrl },
    ],
  };

  const faqItemsForSchema = bodyGroups
    .filter((g): g is Extract<BodyGroup, { type: 'faq' }> => g.type === 'faq')
    .flatMap((g) => g.items);
  const faqJsonLd = faqItemsForSchema.length > 0
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqItemsForSchema.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      }
    : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      {faqJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />
      )}
      <main
        className="min-h-screen pb-32"
        style={{
          backgroundColor: '#F7F8FA',
          backgroundImage: 'repeating-linear-gradient(135deg, rgba(6,199,85,0.05) 0px, rgba(6,199,85,0.05) 1px, transparent 1px, transparent 26px)',
        }}
      >
        <div className="mx-auto max-w-2xl px-4 py-10">
          <div className="mb-6 flex items-center gap-3">
            <Link href={`/clubs/${tenantCode}/blog`} className="text-sm text-[#06C755] hover:underline">
              ← ブログ一覧
            </Link>
          </div>

          <div className="mb-3 flex items-center gap-2">
            {tenantIconUrl && (
              <Link href={tenantHomeHref}>
                <Image src={tenantIconUrl} alt="" width={28} height={28} className="h-7 w-7 rounded-full object-cover" unoptimized />
              </Link>
            )}
            <Link href={tenantHomeHref} className="text-sm font-bold text-[#06C755] hover:underline">
              {tenantName}
            </Link>
            <span className="text-gray-300">・</span>
            <span className="text-xs text-gray-400">{formatDate(post.publishedAt)}</span>
          </div>
          <h1 className="mb-6 text-[24px] font-extrabold leading-[1.3] tracking-tight text-gray-900 sm:text-4xl">{post.title}</h1>

          <div className="-mx-4 mb-2 sm:mx-0">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-gray-100 shadow-md sm:aspect-[16/9] sm:rounded-2xl">
              <Image src={eyecatchImage} alt={eyecatchCaption || post.title} fill className="object-cover" sizes="(max-width: 640px) 100vw, 640px" />
            </div>
          </div>
          {eyecatchCaption && <p className="mb-8 text-center text-xs italic text-gray-400">{eyecatchCaption}</p>}
          {!eyecatchCaption && <div className="mb-8" />}

          <article className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#06C755] to-emerald-300" />
            <div className="px-6 py-8 sm:px-8 sm:py-10">
              <TableOfContents groups={bodyGroups} />
              <BodyRenderer groups={bodyGroups} />
            </div>
          </article>

          {upcomingEvents.length > 0 && <hr className="my-8 border-gray-200" />}
          <UpcomingEventsSection tenantCode={tenantCode} tenantName={tenantName} events={upcomingEvents} />

          {sameTenantItems.length > 0 && <hr className="my-8 border-gray-200" />}
          <RelatedArticleSection heading={`${tenantName}の関連記事`} items={sameTenantItems} />

          {comiuRelatedItems.length > 0 && <hr className="my-8 border-gray-200" />}
          <RelatedArticleSection heading="COMIUおすすめ記事" items={comiuRelatedItems} />

          <div className="mt-8 text-center">
            <Link
              href={`/clubs/${tenantCode}/blog`}
              className="inline-block rounded-full border border-gray-200 bg-white px-6 py-2.5 text-sm font-bold text-gray-600 hover:bg-gray-50"
            >
              ← 一覧に戻る
            </Link>
          </div>
        </div>
      </main>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-gray-200 bg-white/95 px-5 py-4 backdrop-blur">
        <div className="mx-auto max-w-2xl">
          <Link
            href={tenantHomeHref}
            className="block rounded-full bg-gradient-to-r from-[#06C755] to-emerald-400 px-8 py-4 text-center text-base font-bold text-white shadow-md hover:shadow-lg"
          >
            {tenantName}の団体ページを見る
          </Link>
        </div>
      </div>
    </>
  );
}

import type { MetadataRoute } from 'next';

import { SITE_URL, API_URL } from '@/lib/config';

type SitemapCompetitor = { slug: string; updatedAt: string };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type SitemapEvent = { id: string; tenantCode: string; updatedAt: string };
type SitemapPage = { tenantCode: string; slug: string; updatedAt: string };
type SitemapBlogPost = { tenantCode: string; slug: string; updatedAt: string };
type SitemapOfficialArticle = { slug: string; category?: string | null; areaTags?: string[]; updatedAt: string };
type SitemapTenant = { tenantCode: string; updatedAt: string };
type SitemapReview = { tenantCode: string; updatedAt: string };

let lastSuccessfulEvents: SitemapEvent[] = [];
let lastSuccessfulPages: SitemapPage[] = [];
let lastSuccessfulBlogPosts: SitemapBlogPost[] = [];
let lastSuccessfulOfficialArticles: SitemapOfficialArticle[] = [];
let lastSuccessfulTenants: SitemapTenant[] = [];
let lastSuccessfulCompetitors: SitemapCompetitor[] = [];
let lastSuccessfulReviews: SitemapReview[] = [];

function staticLastModified() {
  const value = process.env.NEXT_PUBLIC_SITE_LAST_MODIFIED;
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

const STATIC_LAST_MODIFIED = staticLastModified();

async function fetchSitemapEvents(): Promise<{ id: string; tenantCode: string; updatedAt: string }[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/sitemap-events`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`sitemap-events returned ${res.status}`);
    const events = (await res.json()) as SitemapEvent[];
    lastSuccessfulEvents = events;
    return events;
  } catch (error) {
    if (lastSuccessfulEvents.length > 0) {
      console.warn('[sitemap] using cached events after API failure', error);
    }
    return lastSuccessfulEvents;
  }
}

async function fetchSitemapPages(): Promise<SitemapPage[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/sitemap-pages`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`sitemap-pages returned ${res.status}`);
    const pages = (await res.json()) as SitemapPage[];
    lastSuccessfulPages = pages;
    return pages;
  } catch (error) {
    if (lastSuccessfulPages.length > 0) {
      console.warn('[sitemap] using cached pages after API failure', error);
    }
    return lastSuccessfulPages;
  }
}

async function fetchSitemapBlogPosts(): Promise<SitemapBlogPost[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/sitemap-blog-posts`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`sitemap-blog-posts returned ${res.status}`);
    const posts = (await res.json()) as SitemapBlogPost[];
    lastSuccessfulBlogPosts = posts;
    return posts;
  } catch (error) {
    if (lastSuccessfulBlogPosts.length > 0) {
      console.warn('[sitemap] using cached blog posts after API failure', error);
    }
    return lastSuccessfulBlogPosts;
  }
}

async function fetchSitemapOfficialArticles(): Promise<SitemapOfficialArticle[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/sitemap-official-articles`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`sitemap-official-articles returned ${res.status}`);
    const articles = (await res.json()) as SitemapOfficialArticle[];
    lastSuccessfulOfficialArticles = articles;
    return articles;
  } catch (error) {
    if (lastSuccessfulOfficialArticles.length > 0) {
      console.warn('[sitemap] using cached official articles after API failure', error);
    }
    return lastSuccessfulOfficialArticles;
  }
}

async function fetchSitemapTenants(): Promise<SitemapTenant[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/sitemap-tenants`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`sitemap-tenants returned ${res.status}`);
    const tenants = (await res.json()) as SitemapTenant[];
    lastSuccessfulTenants = tenants;
    return tenants;
  } catch (error) {
    if (lastSuccessfulTenants.length > 0) {
      console.warn('[sitemap] using cached tenants after API failure', error);
    }
    return lastSuccessfulTenants;
  }
}

async function fetchSitemapCompetitors(): Promise<SitemapCompetitor[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/competitors`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`competitors returned ${res.status}`);
    const competitors = (await res.json()) as SitemapCompetitor[];
    lastSuccessfulCompetitors = competitors;
    return competitors;
  } catch (error) {
    if (lastSuccessfulCompetitors.length > 0) {
      console.warn('[sitemap] using cached competitors after API failure', error);
    }
    return lastSuccessfulCompetitors;
  }
}

async function fetchSitemapReviews(): Promise<SitemapReview[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/sitemap-reviews`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`sitemap-reviews returned ${res.status}`);
    const reviews = (await res.json()) as SitemapReview[];
    lastSuccessfulReviews = reviews;
    return reviews;
  } catch (error) {
    if (lastSuccessfulReviews.length > 0) {
      console.warn('[sitemap] using cached reviews after API failure', error);
    }
    return lastSuccessfulReviews;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [events, pages, blogPosts, officialArticles, tenants, competitors, reviewTenants] = await Promise.all([
    fetchSitemapEvents(),
    fetchSitemapPages(),
    fetchSitemapBlogPosts(),
    fetchSitemapOfficialArticles(),
    fetchSitemapTenants(),
    fetchSitemapCompetitors(),
    fetchSitemapReviews(),
  ]);

  // Tenant codes that already have a publicPage (and thus appear in cmsPages, reviewsIndexPages, eventsIndexPages)
  const pagesTenantCodes = new Set(pages.map((p) => p.tenantCode));

  const discoveryLocked = process.env.NEXT_PUBLIC_DISCOVERY_LOCKED === 'true';
  const staticPages: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: 'daily', priority: 1, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/find`, changeFrequency: 'daily' as const, priority: 0.9, lastModified: STATIC_LAST_MODIFIED },
    // カテゴリー専用ページ（INDEX・canonical付き）
    { url: `${SITE_URL}/find/inkare`, changeFrequency: 'daily' as const, priority: 0.95, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/find/badminton`, changeFrequency: 'daily' as const, priority: 0.9, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/find/basket`, changeFrequency: 'daily' as const, priority: 0.9, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/find/shakaijin`, changeFrequency: 'daily' as const, priority: 0.9, lastModified: STATIC_LAST_MODIFIED },
    ...(!discoveryLocked
      ? [
        ]
      : []),
    { url: `${SITE_URL}/organizers`, changeFrequency: 'weekly', priority: 0.9, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/guide`, changeFrequency: 'weekly', priority: 0.8, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/pricing`, changeFrequency: 'monthly', priority: 0.8, lastModified: STATIC_LAST_MODIFIED },
    // /compare は公開済み競合が1件以上ある場合のみsitemapに含める（下記comparePages参照）
    { url: `${SITE_URL}/contact`, changeFrequency: 'yearly', priority: 0.5, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/terms`, changeFrequency: 'yearly', priority: 0.3, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3, lastModified: STATIC_LAST_MODIFIED },
  ];

  const eventPages: MetadataRoute.Sitemap = events.map((e) => ({
    url: `${SITE_URL}/e/${e.tenantCode}/${e.id}`,
    lastModified: e.updatedAt ? new Date(e.updatedAt) : STATIC_LAST_MODIFIED,
    changeFrequency: 'daily' as const,
    priority: 0.8,
  }));

  const cmsPages: MetadataRoute.Sitemap = pages.map((p) => ({
    url: `${SITE_URL}/clubs/${p.tenantCode}/${p.slug}`,
    lastModified: p.updatedAt ? new Date(p.updatedAt) : STATIC_LAST_MODIFIED,
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  // Tenants without a publicPage also need their events index and reviews in the sitemap.
  const tenantsWithoutPage = tenants.filter((t) => !pagesTenantCodes.has(t.tenantCode));

  // Only include review pages for tenants that actually have reviews (NOINDEX when empty)
  const reviewTenantCodes = new Set(reviewTenants.map((r) => r.tenantCode));
  const reviewsIndexPages: MetadataRoute.Sitemap = reviewTenants.map((r) => ({
    url: `${SITE_URL}/clubs/${r.tenantCode}/reviews`,
    lastModified: r.updatedAt ? new Date(r.updatedAt) : STATIC_LAST_MODIFIED,
    changeFrequency: 'weekly' as const,
    priority: 0.65,
  }));
  void reviewTenantCodes; // suppress unused warning

  const eventsIndexPages: MetadataRoute.Sitemap = [
    ...pages.map((p) => ({
      url: `${SITE_URL}/e/${p.tenantCode}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt) : STATIC_LAST_MODIFIED,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
    ...tenantsWithoutPage.map((t) => ({
      url: `${SITE_URL}/e/${t.tenantCode}`,
      lastModified: t.updatedAt ? new Date(t.updatedAt) : STATIC_LAST_MODIFIED,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
  ];

  const blogIndexByTenant = new Map<string, Date>();
  for (const post of blogPosts) {
    const updatedAt = post.updatedAt ? new Date(post.updatedAt) : STATIC_LAST_MODIFIED;
    const current = blogIndexByTenant.get(post.tenantCode);
    if (!current || updatedAt > current) {
      blogIndexByTenant.set(post.tenantCode, updatedAt);
    }
  }

  const blogIndexPages: MetadataRoute.Sitemap = Array.from(blogIndexByTenant.entries()).map(([tenantCode, lastModified]) => ({
    url: `${SITE_URL}/clubs/${tenantCode}/blog`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: 0.65,
  }));

  const blogPostPages: MetadataRoute.Sitemap = blogPosts.map((post) => ({
    url: `${SITE_URL}/clubs/${post.tenantCode}/blog/${post.slug}`,
    lastModified: post.updatedAt ? new Date(post.updatedAt) : STATIC_LAST_MODIFIED,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  const officialArticlePages: MetadataRoute.Sitemap = officialArticles.map((article) => ({
    url: `${SITE_URL}/guide/${article.slug}`,
    lastModified: article.updatedAt ? new Date(article.updatedAt) : STATIC_LAST_MODIFIED,
    changeFrequency: 'monthly' as const,
    priority: 0.75,
  }));

  // guide/tag/* と guide/area/* は NOINDEX のためsitemap除外
  // 活動カテゴリーハブページ（/guide/[categorySlug]）はINDEX対象なのでsitemapに含める
  // slugはlpTags.tsのACTIVITY_TAG_EVENT_CATEGORYに基づく（basket→basketball等）
  const guideHubPages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/guide/badminton`, changeFrequency: 'weekly' as const, priority: 0.8, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/guide/basketball`, changeFrequency: 'weekly' as const, priority: 0.8, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/guide/futsal`, changeFrequency: 'weekly' as const, priority: 0.7, lastModified: STATIC_LAST_MODIFIED },
    { url: `${SITE_URL}/guide/meetup`, changeFrequency: 'weekly' as const, priority: 0.7, lastModified: STATIC_LAST_MODIFIED },
  ];

  // 公開済み競合が1件以上の場合のみ /compare 系をsitemapに含める
  const comparePages: MetadataRoute.Sitemap = competitors.length > 0
    ? [
        { url: `${SITE_URL}/compare`, changeFrequency: 'monthly', priority: 0.8, lastModified: STATIC_LAST_MODIFIED },
        ...competitors.map((c) => ({
          url: `${SITE_URL}/compare/${c.slug}`,
          lastModified: c.updatedAt ? new Date(c.updatedAt) : STATIC_LAST_MODIFIED,
          changeFrequency: 'monthly' as const,
          priority: 0.75,
        })),
      ]
    : [];

  return [...staticPages, ...comparePages, ...officialArticlePages, ...guideHubPages, ...cmsPages, ...reviewsIndexPages, ...eventsIndexPages, ...blogIndexPages, ...blogPostPages, ...eventPages];
}

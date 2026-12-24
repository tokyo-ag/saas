import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { API_URL, IMAGE_BASE_URL, SITE_URL } from '@/lib/config';
import type { BlogPostSummary } from '@/lib/api';
import { imgUrl } from '@/lib/imgUrl';

export const revalidate = 60;

type BlogTenantInfo = {
  name?: string | null;
  lineDisplayName?: string | null;
  linePictureUrl?: string | null;
  iconUrl?: string | null;
  pages?: Array<{ slug: string }>;
  isIndexAllowed?: boolean | null;
  plan?: string | null;
};

async function fetchPosts(tenantCode: string): Promise<{ posts: BlogPostSummary[]; tenantName: string; homeHref: string; tenantIcon: string | null; isIndexAllowed: boolean } | null> {
  try {
    const [postsRes, tenantRes] = await Promise.all([
      fetch(`${API_URL}/api/public/tenants/${tenantCode}/blog`, { next: { revalidate } }),
      fetch(`${API_URL}/api/public/tenants/${tenantCode}`, { next: { revalidate } }),
    ]);
    if (!postsRes.ok) return null;
    const posts = await postsRes.json();
    const tenant = tenantRes.ok ? ((await tenantRes.json()) as BlogTenantInfo) : null;
    const tenantName = tenant?.name ?? tenant?.lineDisplayName ?? tenantCode;
    const primarySlug = tenant?.pages?.[0]?.slug;
    const homeHref = primarySlug ? `/clubs/${tenantCode}/${primarySlug}` : `/clubs/${tenantCode}`;
    const tenantIcon = imgUrl(tenant?.iconUrl ?? tenant?.linePictureUrl, IMAGE_BASE_URL);
    return { posts, tenantName, homeHref, tenantIcon, isIndexAllowed: tenant?.isIndexAllowed !== false };
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantCode: string }>;
}): Promise<Metadata> {
  const { tenantCode } = await params;
  const data = await fetchPosts(tenantCode);
  if (data && !data.isIndexAllowed) {
    return { robots: { index: false, follow: false } };
  }
  const tenantName = data?.tenantName ?? tenantCode;
  const title = `ブログ | ${tenantName}`;
  const postCount = data?.posts?.length ?? 0;
  if (postCount === 0) {
    return { robots: { index: false, follow: true } };
  }
  const description = postCount > 0
    ? `${tenantName}の活動ブログ・お知らせ一覧。最新${postCount}件の記事を掲載しています。`
    : `${tenantName}の活動ブログ・お知らせ一覧。`;
  const image = data?.tenantIcon ?? `${SITE_URL}/opengraph-image`;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/clubs/${tenantCode}/blog` },
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${SITE_URL}/clubs/${tenantCode}/blog`,
      locale: 'ja_JP',
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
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

export default async function BlogListPage({
  params,
}: {
  params: Promise<{ tenantCode: string }>;
}) {
  const { tenantCode } = await params;
  const data = await fetchPosts(tenantCode);
  if (!data) notFound();
  const { posts, tenantName, homeHref, tenantIcon } = data;

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'COMIU', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: tenantName, item: `${SITE_URL}${homeHref}` },
      { '@type': 'ListItem', position: 3, name: 'ブログ', item: `${SITE_URL}/clubs/${tenantCode}/blog` },
    ],
  };

  const isFone = tenantCode === '45801967';

  return (
    <main className={`min-h-screen ${isFone ? '' : 'bg-[#F7F8FA]'}`} style={isFone ? { background: '#080808' } : undefined}>
      {isFone && (
        <style dangerouslySetInnerHTML={{ __html: `
          .fone-blog .bg-white { background-color: #161616 !important; }
          .fone-blog .border-gray-200 { border-color: #2C2C2C !important; }
          .fone-blog .text-gray-900 { color: #ffffff !important; }
          .fone-blog .text-gray-500 { color: #aaaaaa !important; }
          .fone-blog .text-gray-400 { color: #666666 !important; }
          .fone-blog .bg-gray-100 { background-color: #252525 !important; }
          .fone-blog .hover\\:shadow-md:hover { box-shadow: 0 0 0 1px #C9A84C44 !important; }
        ` }} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
      />
      <div className={`mx-auto max-w-2xl px-4 py-10 ${isFone ? 'fone-blog' : ''}`}>
        <div className="mb-8 flex items-center gap-3">
          <Link href={homeHref} className="text-sm hover:underline" style={{ color: isFone ? '#C9A84C' : '#06C755' }}>
            ← {tenantName}
          </Link>
        </div>
        <h1 className="mb-6 text-2xl font-bold" style={{ color: isFone ? '#ffffff' : undefined }}>ブログ</h1>
        {posts.length === 0 ? (
          <p className="text-sm text-gray-400">まだ記事がありません。</p>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => {
              const cover = imgUrl(post.coverImageUrl, IMAGE_BASE_URL) ?? tenantIcon;
              return (
                <Link
                  key={post.id}
                  href={`/clubs/${tenantCode}/blog/${post.slug}`}
                  className="flex gap-4 rounded-xl border border-gray-200 bg-white px-5 py-4 transition hover:shadow-md"
                >
                  {cover && (
                    <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-lg">
                      <Image src={cover} alt="" fill className="object-cover" sizes="96px" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="mb-1 text-xs text-gray-400">{formatDate(post.publishedAt)}</p>
                    <p className="text-base font-bold text-gray-900">{post.title}</p>
                    {post.excerpt && <p className="mt-1 line-clamp-2 text-sm leading-6 text-gray-500">{post.excerpt}</p>}
                    {post.tags && post.tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {post.tags.map(tag => (
                          <span key={tag} className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}

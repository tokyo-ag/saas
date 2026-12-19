import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { Fragment } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { BlogPostSummary, LiffEvent, PublicCmsPage, TenantReview } from '@/lib/api';
import { imgUrl } from '@/lib/imgUrl';
import { SITE_URL, API_URL, IMAGE_BASE_URL } from '@/lib/config';
import dynamic from 'next/dynamic';
// COMIUページでは描画されないClient Componentをdynamic importにすることで
// COMIUページのクライアントJSバンドルから除外する（recharts等の重いライブラリを含む）
const ReservationViewShowcase = dynamic(() =>
  import('@/components/public/ReservationViewShowcase').then((m) => ({ default: m.ReservationViewShowcase }))
);
const ReservationButton = dynamic(() =>
  import('@/components/public/ReservationViewShowcase').then((m) => ({ default: m.ReservationButton }))
);
const SnsBlock = dynamic(() =>
  import('@/components/public/SnsBlock').then((m) => ({ default: m.SnsBlock }))
);

import { buildAutoSeoTitle, buildAutoSeoDescription, buildSeoProfileFromTenant, type TenantSeoProfile } from '@/lib/tenantSeo';
import { isLightHexColor } from '@/lib/color';
import { ComiuPublicPage } from '@/components/public/ComiuPublicPage';
import { FonePublicPage } from '@/components/public/FonePublicPage';

// フォールバック用: DBの footerText.customRenderer が未設定でも動作するようハードコードで保持
const COMIU_TENANT_CODES = new Set(['53978920']);

export const revalidate = 60;

// Pixel size for メディアテキスト blocks' thumbnail. Must stay in sync with the admin editor's
// preview at frontend/src/app/admin/public-page/page.tsx.
const MEDIA_TEXT_IMAGE_SIZE_PX: Record<'small' | 'medium' | 'large', number> = {
  small: 56,
  medium: 96,
  large: 140,
};

type TenantPageList = {
  pages?: Array<{ slug: string; updatedAt?: string | null }>;
};

async function fetchPage(tenantCode: string, slug: string): Promise<PublicCmsPage | null> {
  const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/pages/${slug}`, {
    next: { revalidate },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Backend error: ${res.status}`);
  return res.json();
}

async function fetchPrimaryPageSlug(tenantCode: string): Promise<string | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}`, {
      next: { revalidate },
    });
    if (!res.ok) return null;
    const tenant = (await res.json()) as TenantPageList;
    return tenant.pages?.[0]?.slug ?? null;
  } catch {
    return null;
  }
}

async function fetchReserveEvents(tenantCode: string): Promise<LiffEvent[]> {
  try {
    const res = await fetch(`${API_URL}/api/liff/${tenantCode}/events`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

async function fetchBlogPosts(tenantCode: string): Promise<BlogPostSummary[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/blog`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

async function fetchReviews(tenantCode: string): Promise<TenantReview[]> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}/reviews`, {
      next: { revalidate },
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

function descriptionFromPage(page: PublicCmsPage) {
  return (
    page.seoDescription ||
    page.body
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/#{1,6}\s*/g, '')
      .replace(/[*_~`>|\\]/g, '')
      .replace(/^[-*+]\s+/gm, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150)
  );
}

async function fetchTenantSeoProfile(tenantCode: string): Promise<TenantSeoProfile | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${tenantCode}`, { next: { revalidate } });
    if (!res.ok) return null;
    return buildSeoProfileFromTenant(await res.json());
  } catch {
    return null;
  }
}

const fontFamilyMap: Record<string, string> = {
  mincho: '"Yu Mincho", "Hiragino Mincho ProN", serif',
  handwriting: '"Hachi Maru Pop", "Comic Sans MS", "Yu Gothic", cursive',
  marker: '"Arial Rounded MT Bold", "Arial Black", "Yu Gothic", sans-serif',
  system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  rounded: '"Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif',
  serif: '"Yu Mincho", "Hiragino Mincho ProN", serif',
};

const TITLE_SIZE_LEGACY: Record<string, number> = { small: 22, base: 26, large: 30, xl: 36, xlarge: 36 };
const SUBTITLE_SIZE_LEGACY: Record<string, number> = { small: 12, base: 14, large: 16 };
const BODY_SIZE_LEGACY: Record<string, number> = { small: 14, base: 16, large: 18 };

function resolvePxSize(
  value: string | number | null | undefined,
  fallback: number,
  min: number,
  max: number,
  legacy: Record<string, number>,
) {
  const raw = typeof value === 'string' ? value.trim() : value;
  const mapped = typeof raw === 'string' ? legacy[raw] : undefined;
  const parsed = mapped ?? Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function bodyLeadingClass(size: number) {
  if (size <= 14) return 'leading-7';
  if (size >= 19) return 'leading-10';
  if (size >= 17) return 'leading-9';
  return 'leading-8';
}

function linkifyText(text: string, keyPrefix: string) {
  const parts = text.split(/(https?:\/\/[^\s\])}"'」』]+)/g);
  return parts.flatMap((part, i) => {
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

function renderLine(line: string, index: number, textColor: string, bodyClassName: string, textStyle: CSSProperties = {}) {
  const style: CSSProperties = { color: textColor, overflowWrap: 'anywhere', ...textStyle };
  const baseFontSize = typeof textStyle.fontSize === 'number' ? textStyle.fontSize : 16;
  const h3Match = line.match(/^###\s*(.*)$/);
  if (h3Match) return <h3 key={index} className={`font-bold ${index === 0 ? '' : 'mt-7'}`} style={{ color: textColor, fontSize: Math.round(baseFontSize * 1.25), letterSpacing: textStyle.letterSpacing }}>{h3Match[1]}</h3>;
  const h2Match = line.match(/^##\s*(.*)$/);
  if (h2Match) return <h2 key={index} className={`font-bold ${index === 0 ? '' : 'mt-9'}`} style={{ color: textColor, fontSize: Math.round(baseFontSize * 1.5), letterSpacing: textStyle.letterSpacing }}>{h2Match[1]}</h2>;
  const h1Match = line.match(/^#\s*(.*)$/);
  if (h1Match) return <h1 key={index} className={`font-bold ${index === 0 ? '' : 'mt-10'}`} style={{ color: textColor, fontSize: Math.round(baseFontSize * 1.75), letterSpacing: textStyle.letterSpacing }}>{h1Match[1]}</h1>;
  if (line.startsWith('- ')) return <li key={index} className="ml-5 list-disc break-words" style={style}>{linkifyText(line.slice(2), `line-${index}`)}</li>;
  if (!line.trim()) return <div key={index} className="h-3" />;
  return <p key={index} className={`${bodyClassName} break-words`} style={style}>{linkifyText(line, `line-${index}`)}</p>;
}

function getBtnClass(style: string | null | undefined) {
  switch (style) {
    case 'pill': return 'rounded-full border-2';
    case 'square': return 'rounded-none border-2';
    case 'double': return 'rounded-lg border-2';
    case 'stylish': return 'rounded-lg border border-dashed';
    case 'gorgeous': return 'rounded-xl border-4 border-double shadow-lg';
    default: return 'rounded-xl border-2';
  }
}

function clampPercent(value: number | string | null | undefined) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(100, Math.max(0, Math.round(parsed)));
}

function hexToRgba(hex: string, opacity: number) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${opacity / 100})`;
}

function HeroImageBlock({
  images,
  captions,
  mode,
  overlayColor,
  overlayOpacity,
  alt,
  className = 'mt-7 aspect-[16/9]',
}: {
  images: string[];
  captions: string[];
  mode: string;
  overlayColor: string;
  overlayOpacity: number;
  alt: string;
  className?: string;
}) {
  const list = (mode === 'fixed' || mode === 'auto' ? images.slice(0, 1) : images.slice(0, 3));
  if (!list.length) return null;

  const overlayStyle = { backgroundColor: overlayColor, opacity: clampPercent(overlayOpacity) / 100 };

  if (mode === 'background') {
    return (
      <div className={`relative overflow-hidden rounded-xl ${className}`}
        style={{ backgroundImage: `url(${list[0]})`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
        <div className="absolute inset-0" style={overlayStyle} />
      </div>
    );
  }

  const useGrid = mode === 'grid' && list.length > 1;

  if (useGrid) {
    return (
      <div className={`grid grid-cols-3 gap-2 ${className}`}>
        {list.map((url, index) => (
          <div key={`${url}-${index}`} className="relative h-full overflow-hidden rounded-xl bg-gray-100">
            <Image src={url} alt={alt} fill className="object-cover" sizes="33vw" priority={index === 0} />
            <div className="absolute inset-0" style={overlayStyle} />
            {captions[index]?.trim() && (
              <p className="absolute bottom-2 left-2 right-2 rounded bg-white/85 px-2 py-1 text-[11px] font-bold text-gray-900 md:text-xs">
                {captions[index]}
              </p>
            )}
          </div>
        ))}
      </div>
    );
  }

  const animation = list.length >= 3
    ? 'public-site-slide-3 12s infinite'
    : list.length === 2
      ? 'public-site-slide-2 9s infinite'
      : undefined;

  return (
    <div className={`relative overflow-hidden rounded-xl bg-gray-100 ${className}`}>
      <div className="flex h-full" style={{ width: `${list.length * 100}%`, animation }}>
        {list.map((url, index) => (
          <div key={`${url}-${index}`} className="relative h-full shrink-0" style={{ width: `${100 / list.length}%` }}>
            <Image src={url} alt={alt} fill className="object-cover" sizes="(max-width: 640px) 100vw, 640px" priority={index === 0} />
            <div className="absolute inset-0" style={overlayStyle} />
            {captions[index]?.trim() && (
              <p className="absolute bottom-4 left-4 right-4 rounded bg-white/85 px-3 py-2 text-sm font-bold text-gray-900">
                {captions[index]}
              </p>
            )}
          </div>
        ))}
      </div>
      {list.length > 1 && (
        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
          {list.map((_, index) => <span key={index} className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-sm" />)}
        </div>
      )}
    </div>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantCode: string; slug: string }>;
}): Promise<Metadata> {
  const { tenantCode, slug } = await params;
  let page: PublicCmsPage | null;
  try {
    page = await fetchPage(tenantCode, slug);
  } catch {
    // 一時的なバックエンド障害（502/タイムアウト等）→ robots 指定なし（noindex させない）
    return {};
  }
  if (!page) {
    const primarySlug = await fetchPrimaryPageSlug(tenantCode);
    return primarySlug ? { robots: { index: false, follow: true } } : { robots: { index: false, follow: false } };
  }

  const tenantName = page.tenant.name || page.tenant.lineDisplayName || '';
  const canonicalCode = page.tenant.code ?? tenantCode;
  const metaConfig = (() => { try { return JSON.parse(page.footerText ?? '{}') as Record<string, unknown>; } catch { return {}; } })();
  const resolvedRenderer = (page as { rendererType?: string | null }).rendererType?.trim() ||
    (typeof metaConfig.customRenderer === 'string' ? metaConfig.customRenderer : null);
  const isComiu = resolvedRenderer === 'comiu' || COMIU_TENANT_CODES.has(canonicalCode);
  const needsAutoSeo = !page.seoTitle || !page.seoDescription;
  const seoProfile = needsAutoSeo && !isComiu ? await fetchTenantSeoProfile(canonicalCode) : null;
  const title = page.seoTitle?.trim() || buildAutoSeoTitle(tenantName, seoProfile);
  const description = page.seoDescription?.trim() || buildAutoSeoDescription(tenantName, seoProfile);
  const image = isComiu
    ? `${SITE_URL}/comiu-ogp.png`
    : imgUrl(page.imageUrls?.[0] ?? page.coverImageUrl ?? page.tenant.iconUrl ?? page.tenant.linePictureUrl, IMAGE_BASE_URL) ??
      `${SITE_URL}/opengraph-image`;
  const url = `${SITE_URL}/clubs/${page.tenant.code ?? tenantCode}/${page.slug}`;
  const favicon = imgUrl(page.tenant.iconUrl ?? page.tenant.linePictureUrl, IMAGE_BASE_URL);

  return {
    title: isComiu ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    ...(favicon ? { icons: { icon: favicon, apple: favicon } } : {}),
    openGraph: {
      title,
      description,
      locale: 'ja_JP',
      type: 'website',
      url,
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

export default async function ClubCmsPage({
  params,
}: {
  params: Promise<{ tenantCode: string; slug: string }>;
}) {
  const { tenantCode, slug } = await params;
  const [page, reserveEvents, blogPosts, reviews] = await Promise.all([
    fetchPage(tenantCode, slug),
    fetchReserveEvents(tenantCode),
    fetchBlogPosts(tenantCode),
    fetchReviews(tenantCode),
  ]);
  if (!page) {
    const primarySlug = await fetchPrimaryPageSlug(tenantCode);
    if (primarySlug && primarySlug !== slug) permanentRedirect(`/clubs/${tenantCode}/${primarySlug}`);
    notFound();
  }

  const canonicalTenantCode = page.tenant.code ?? tenantCode;
  if (canonicalTenantCode !== tenantCode) permanentRedirect(`/clubs/${canonicalTenantCode}/${slug}`);

  // カスタムレンダラー判定:
  // 優先順位1: PublicPage.rendererType (専用カラム)
  // 優先順位2: footerText.customRenderer (旧形式、後方互換)
  // 優先順位3: ハードコードフォールバック (COMIU_TENANT_CODES / F-ONE tenantCode)
  const footerConfig = (() => { try { return JSON.parse(page.footerText ?? '{}') as Record<string, unknown>; } catch { return {}; } })();
  const rendererType = (page as { rendererType?: string | null }).rendererType?.trim() ||
    (typeof footerConfig.customRenderer === 'string' ? footerConfig.customRenderer : null);
  if (rendererType === 'comiu' || COMIU_TENANT_CODES.has(canonicalTenantCode)) {
    return <ComiuPublicPage page={page} reserveEvents={reserveEvents} blogPosts={blogPosts} reviews={reviews} tenantCode={canonicalTenantCode} />;
  }
  if (rendererType === 'fone' || canonicalTenantCode === '45801967') {
    return <FonePublicPage page={page} reserveEvents={reserveEvents} blogPosts={blogPosts} reviews={reviews} tenantCode={canonicalTenantCode} />;
  }

  const tenantName = page.title?.trim() || page.tenant.lineDisplayName || page.tenant.name;
  const orgDisplayType = (page as any).orgNameDisplayType ?? 'text';
  const orgLogoUrl = (page as any).orgLogoWordmarkUrl as string | null;
  const orgLogoAlt = ((page as any).orgLogoWordmarkAlt as string | null) || tenantName;
  const orgLogoSize = ((page as any).orgLogoWordmarkSize as number | null) ?? 60;
  const parsedFt = (() => { try { return JSON.parse(page.footerText ?? '{}'); } catch { return {}; } })();
  const subtitleHeroX: number = parsedFt.subtitleHeroX ?? 5;
  const subtitleHeroY: number | null = parsedFt.subtitleHeroY ?? null;
  const titleLogoLayout = parsedFt.titleLogoLayout === 'inline' ? 'inline' : 'stacked';
  const rawSectionOrder: string[] = Array.isArray(parsedFt.sectionOrder) ? parsedFt.sectionOrder : ['name', 'logo', 'subtitle', 'nav', 'image'];
  const sectionOrder: string[] = rawSectionOrder.flatMap((key) => (key === 'title' ? ['name', 'logo'] : [key]));
  const HERO_KEYS = ['name', 'logo', 'nav', 'image', 'subtitle'] as const;
  const heroOutsideKeys: string[] = Array.isArray(parsedFt.heroOutsideKeys)
    ? parsedFt.heroOutsideKeys
    : (page.heroNavPosition === 'inside' ? [] : ['nav']);
  const heroOutsideSet = new Set(heroOutsideKeys);
  const heroFullOrder = [
    ...sectionOrder.filter((key) => (HERO_KEYS as readonly string[]).includes(key)),
    ...HERO_KEYS.filter((key) => !sectionOrder.includes(key)),
  ];
  const heroInsideKeys = heroFullOrder.filter((key) => key !== 'image' && key !== 'subtitle' && !heroOutsideSet.has(key));
  function renderHeroOverlayItem(key: string, dropShadow: boolean) {
    if (shouldRenderInlineTitleLogo && key === 'name') return <div key="name">{renderInlineTitleLogo(dropShadow)}</div>;
    if (shouldRenderInlineTitleLogo && key === 'logo') return null;
    if (key === 'name') return (
      <h1 key="name" className={`font-bold ${dropShadow ? 'drop-shadow' : ''} ${orgDisplayType === 'image' ? 'sr-only' : ''}`} style={orgDisplayType === 'image' ? undefined : { ...titleTextStyle, margin: 0 }}>
        {tenantName}
      </h1>
    );
    if (key === 'logo') return orgLogoUrl && orgDisplayType !== 'text' ? (
      <img key="logo" src={orgLogoUrl} alt={orgLogoAlt}
        className={`max-w-full object-contain ${dropShadow ? 'drop-shadow' : ''}`}
        style={{ height: orgLogoSize, maxWidth: '100%' }} />
    ) : null;
    if (key === 'nav') return (
      <nav key="nav" className={buttonLayoutClass} style={buttonGridStyle}>
        {visibleNavItems.map((item) => (
          <Link key={item.key} href={item.href} className={`flex items-center justify-center px-2 text-center text-sm font-bold transition hover:opacity-80 ${btnClass}`} style={{ ...btnSizeStyle, borderColor: btnBorderColor, color: btnTextColor, ...btnBgStyle, ...btnRadiusStyle, ...btnBoxShadow, ...row3ItemStyle }}>{item.label}</Link>
        ))}
      </nav>
    );
    if (key === 'subtitle') return page?.subtitle ? (
      <p key="subtitle" className={dropShadow ? 'drop-shadow' : ''} style={subtitleTextStyle}>{page?.subtitle}</p>
    ) : null;
    return null;
  }
  const images = (page.imageUrls?.length ? page.imageUrls : page.coverImageUrl ? [page.coverImageUrl] : [])
    .map((url) => imgUrl(url, IMAGE_BASE_URL))
    .filter(Boolean) as string[];
  const imageCaptions = images.map((_, index) => (page.imageCaptions?.[index] ?? '').slice(0, 80));
  const image = images[0];
  const clubHref = `/clubs/${page.tenant.code ?? tenantCode}`;
  const reserveHref = `/e/${page.tenant.code ?? tenantCode}`;
  const textColor = page.textColor || '#111827';
  const bodyTextColor = typeof parsedFt.bodyTextColor === 'string' && parsedFt.bodyTextColor.trim()
    ? parsedFt.bodyTextColor.trim()
    : textColor;
  const navButtonTextColor = typeof parsedFt.navButtonTextColor === 'string' && parsedFt.navButtonTextColor.trim()
    ? parsedFt.navButtonTextColor.trim()
    : textColor;
  const accentColor = page.accentColor || '#06C755';
  const accentTextColor = isLightHexColor(accentColor) ? textColor : accentColor;
  const backgroundColor = page.backgroundColor || '#F7F8FA';
  const backgroundOpacity = clampPercent(page.backgroundOpacity ?? 100);
  const bgColor = hexToRgba(backgroundColor, backgroundOpacity);
  const navColor = page.navColor || page.buttonBgColor?.trim() || accentColor;
  const navOpacity = clampPercent(page.navOpacity ?? 100);
  const navBg = hexToRgba(navColor, navOpacity);
  const fontFamily = fontFamilyMap[page.fontFamily || 'mincho'] ?? fontFamilyMap.mincho;
  const titleFontFamily = page.titleFont ? (fontFamilyMap[page.titleFont] ?? fontFamily) : fontFamily;
  const titleTextColor = page.titleColor || textColor;
  const titleFontSize = resolvePxSize(page.titleSize, 30, 18, 48, TITLE_SIZE_LEGACY);
  const titleTextStyle = { color: titleTextColor, fontFamily: titleFontFamily, fontSize: titleFontSize, lineHeight: 1.25 };
  const canRenderTitle = orgDisplayType !== 'image';
  const canRenderLogo = Boolean(orgLogoUrl && orgDisplayType !== 'text');
  const shouldRenderInlineTitleLogo = titleLogoLayout === 'inline' && canRenderTitle && canRenderLogo;
  const subtitleFontFamily = page.subtitleFont ? (fontFamilyMap[page.subtitleFont] ?? fontFamily) : fontFamily;
  const subtitleTextColor = page.subtitleColor || textColor;
  const subtitleFontSize = resolvePxSize(page.subtitleSize, 14, 11, 28, SUBTITLE_SIZE_LEGACY);
  const subtitleTextStyle = { color: subtitleTextColor, fontFamily: subtitleFontFamily, fontSize: subtitleFontSize, lineHeight: 1.6 };
  const bodyFontSize = resolvePxSize(page.bodySize, 16, 12, 24, BODY_SIZE_LEGACY);
  const bodySizeClass = bodyLeadingClass(bodyFontSize);
  const bodyTextStyle = { fontSize: bodyFontSize };
  const sectionCopy = (() => {
    try {
      return JSON.parse(page.footerText ?? '{}') as {
        contact?: string;
        footerTextColor?: string;
        contactColor?: string;
        contactTextColor?: string;
        contactTitle?: string;
        contactLead?: string;
        contactMessage?: string;
        contactTitleColor?: string;
        contactLeadColor?: string;
        contactMessageColor?: string;
        reserveTitle?: string;
        reserveLead?: string;
        reserveTitleColor?: string;
        reserveLeadColor?: string;
        reserveEventTitleColor?: string;
        reserveEventDateColor?: string;
        reserveEventMetaColor?: string;
        reserveEventCardBg?: string;
        reserveButtonBgColor?: string;
        reserveButtonTextColor?: string;
        reserveButtonBorderColor?: string;
        globalBorderColor?: string;
        globalRadius?: number;
        globalBorderWidth?: number;
        reserveActionStyle?: string;
        displayFields?: { location?: boolean; price?: boolean; capacity?: boolean; description?: boolean };
        blogPostCardBg?: string;
        blogPostTitleColor?: string;
        blogTitle?: string;
        blogLead?: string;
        blogTitleColor?: string;
        blogLeadColor?: string;
        reviewsEnabled?: boolean;
        reviewsLabel?: string;
        reviewsTitle?: string;
        reviewsLead?: string;
        reviewsTitleColor?: string;
        reviewsLeadColor?: string;
        reserveLineUrl?: string;
        line?: string;
        footerLine?: string;
        instagram?: string;
        x?: string;
        aboutUrl?: string;
        reserveUrl?: string;
        blogUrl?: string;
        contactUrl?: string;
        navOrder?: string[];
        navHiddenKeys?: string[];
        customNavButtons?: Array<{ id: string; label: string; url: string }>;
        contentOrder?: string[];
        blockOrder?: string[];
        customCss?: string;
      };
    } catch {
      return {};
    }
  })();
  // Phase 2-D: merge dedicated setting columns (each takes priority over footerText values)
  Object.assign(sectionCopy, page.navigationSettings ?? {}, page.designSettings ?? {}, page.sectionSettings ?? {}, page.socialSettings ?? {});
  const navLabels = {
    about: page.aboutLabel || '団体詳細',
    reserve: page.reserveLabel || '予約する',
    blog: page.blogLabel || '活動ブログ',
    reviews: sectionCopy.reviewsLabel?.trim() || '口コミ',
    contact: page.contactLabel || 'お問い合わせ',
  };
  const buttonStyle = page.buttonStyle ?? 'rounded';
  const rawButtonLayout = page.buttonLayout ?? 'grid2x2';
  const buttonLayout = rawButtonLayout === 'row1x4' ? 'row1x4' : rawButtonLayout === 'row3' ? 'row3' : 'grid2x2';
  const buttonLayoutClass = buttonLayout === 'row1x4' ? 'grid gap-2' : buttonLayout === 'row3' ? 'flex flex-wrap justify-center gap-3' : 'grid gap-3';
  const buttonOpacity = clampPercent(page.buttonOpacity ?? 100);
  const buttonOpacityStyle = { opacity: buttonOpacity / 100 };
  const rawHeroImageMode = page.heroImageMode || 'fixed';
  const heroImageMode = rawHeroImageMode === 'auto'
    ? 'fixed'
    : ['fixed', 'slider', 'background'].includes(rawHeroImageMode)
      ? rawHeroImageMode
      : 'fixed';
  const heroOverlayOpacity = clampPercent(page.heroOverlayOpacity);
  const heroOverlayColor = page.heroOverlayColor || '#000000';
  const btnBorderHex = accentColor;
  const btnClass = getBtnClass(buttonStyle);
  const btnBgOpacity = clampPercent(page.buttonBgOpacity ?? 100);
  const btnTextOpacity = clampPercent(page.buttonTextOpacity ?? 100);
  const btnBorderColor = hexToRgba(btnBorderHex, buttonOpacity);
  const btnTextColor = hexToRgba(navButtonTextColor, btnTextOpacity);
  const btnBgStyle = { backgroundColor: hexToRgba(page.buttonBgColor?.trim() || accentColor, btnBgOpacity) };
  const btnRadiusStyle = Number.isInteger(page.buttonRadius) ? { borderRadius: `${page.buttonRadius}px` } : {};
  const btnSize = Number.isInteger(page.buttonSize) ? page.buttonSize! : 40;
  const btnSizeStyle = { minHeight: btnSize, ...(buttonStyle === 'pill' ? { height: btnSize } : {}) };
  const btnBoxShadow = buttonStyle === 'double' ? { boxShadow: `inset 0 0 0 3px ${btnBorderColor}` } : {};
  const subtitleGap = Number.isInteger(page.subtitleMarginTop) ? page.subtitleMarginTop! : 8;
  const renderInlineTitleLogo = (dropShadow = false) => (
    <Link href={clubHref} className={`flex min-w-0 items-center gap-3 ${dropShadow ? 'drop-shadow' : ''}`}>
      <img src={orgLogoUrl || ''} alt={orgLogoAlt}
        className="shrink-0 object-contain"
        style={{ height: orgLogoSize, maxWidth: '38%' }} />
      <span className="min-w-0 flex-1 break-words font-bold" style={titleTextStyle}>{tenantName}</span>
    </Link>
  );

  const instagramUrl = sectionCopy.instagram?.trim() || '';
  const isBellJsonLd = canonicalTenantCode === '11221185';
  const orgId = isBellJsonLd
    ? `${SITE_URL}/clubs/11221185/bell#organization`
    : `${SITE_URL}/clubs/${canonicalTenantCode}/${page.slug}#organization`;
  const jsonLd = isBellJsonLd ? {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${SITE_URL}/clubs/11221185/bell`,
    url: `${SITE_URL}/clubs/11221185/bell`,
    name: 'インカレサークルBELL公式サイト｜東京の学生交流・スポーツサークル',
    description: '東京を中心に活動するインカレサークルBELLの公式サイト。大学生・短大生・専門学生を対象に、学生交流会やバスケ、バドミントンなどを開催。活動内容、参加方法、口コミ、開催情報をご紹介します。',
    mainEntity: { '@id': orgId },
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'インカレサークルBELL', item: `${SITE_URL}/clubs/11221185/bell` },
    ]},
  } : {
    '@context': 'https://schema.org',
    '@type': 'SportsOrganization',
    name: tenantName,
    description: descriptionFromPage(page),
    url: `${SITE_URL}/clubs/${canonicalTenantCode}/${page.slug}`,
    ...(image ? { image, logo: image } : {}),
    ...(instagramUrl ? { sameAs: [instagramUrl] } : {}),
  };

  const bellOrgJsonLd = isBellJsonLd ? {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': orgId,
    name: 'インカレサークルBELL',
    alternateName: 'BELL',
    url: `${SITE_URL}/clubs/11221185/bell`,
    description: '東京を中心に活動するインカレサークルBELLの公式サイト。大学生・短大生・専門学生を対象に、学生交流会やバスケ、バドミントンなどを開催。',
    areaServed: { '@type': 'Place', name: '東京都' },
    ...(image ? { logo: image } : {}),
    ...(instagramUrl ? { sameAs: [instagramUrl] } : {}),
  } : null;

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: tenantName, item: `${SITE_URL}/clubs/${canonicalTenantCode}/${page.slug}` },
    ],
  };

  const faqItems = ((page.blocks as any[]) ?? [])
    .filter((block: any) => block.type === 'faq')
    .flatMap((block: any) => (block.faqItems ?? []) as { q: string; a: string }[])
    .filter((item) => item.q?.trim() && item.a?.trim());
  const faqJsonLd = faqItems.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q.trim(),
      acceptedAnswer: { '@type': 'Answer', text: item.a.trim() },
    })),
  } : null;

  const reserveSectionTitle = sectionCopy.reserveTitle?.trim() || '';
  const reserveSectionLead = sectionCopy.reserveLead?.trim() || '';
  const reserveTitleColor = sectionCopy.reserveTitleColor?.trim() || textColor;
  const reserveLeadColor = sectionCopy.reserveLeadColor?.trim() || bodyTextColor;
  const reserveEventTitleColor = sectionCopy.reserveEventTitleColor?.trim() || '#111827';
  const reserveEventDateColor = sectionCopy.reserveEventDateColor?.trim() || '#4B5563';
  const reserveEventMetaColor = sectionCopy.reserveEventMetaColor?.trim() || '#6B7280';
  const reserveEventCardBg = sectionCopy.reserveEventCardBg?.trim() || navBg;
  const reserveButtonBgColor = sectionCopy.reserveButtonBgColor?.trim() || '#06C755';
  const reserveButtonTextColor = sectionCopy.reserveButtonTextColor?.trim() || '#111827';
  const globalBorderColor = sectionCopy.globalBorderColor?.trim() || '#E5E7EB';
  const reserveButtonBorderColor = globalBorderColor;
  const globalRadius = Number.isFinite(sectionCopy.globalRadius) ? Number(sectionCopy.globalRadius) : 12;
  const globalBorderWidth = Number.isFinite(sectionCopy.globalBorderWidth) ? Number(sectionCopy.globalBorderWidth) : 1;
  const cardBorderStyle: CSSProperties = { borderRadius: globalRadius, borderWidth: globalBorderWidth, borderColor: globalBorderColor, borderStyle: 'solid' };
  const blogPostCardBg = sectionCopy.blogPostCardBg?.trim() || navBg;
  const blogPostTitleColor = sectionCopy.blogPostTitleColor?.trim() || textColor;
  // Phase 2-B: 専用カラム reserveSettings を優先し、footerText をフォールバックとする
  const reserveActionStyle = (() => {
    const rs = (page as any).reserveSettings;
    if (rs && typeof rs.reserveActionStyle === 'string') return rs.reserveActionStyle === 'line' ? 'line' : 'comiu';
    return sectionCopy.reserveActionStyle === 'line' ? 'line' : 'comiu';
  })();
  const resolvedReserveLineUrl = (() => {
    const rs = (page as any).reserveSettings;
    if (rs && typeof rs.reserveLineUrl === 'string' && rs.reserveLineUrl.trim()) return rs.reserveLineUrl.trim();
    return sectionCopy.reserveLineUrl?.trim() || sectionCopy.line?.trim() || null;
  })();
  const df = sectionCopy.displayFields ?? {};
  const showLocation = df.location !== false;
  const showPrice = df.price !== false;
  const showCapacity = df.capacity === true;
  const showDescription = df.description !== false;
  const navAboutUrl = sectionCopy.aboutUrl?.trim() || '#about';
  const configuredReserveUrl = sectionCopy.reserveUrl?.trim();
  const configuredLineUrl = resolvedReserveLineUrl || sectionCopy.reserveLineUrl?.trim() || sectionCopy.line?.trim();
  const lineReserveUrl = configuredLineUrl || configuredReserveUrl || '#contact';
  const navReserveUrl = reserveActionStyle === 'line' ? lineReserveUrl : (configuredReserveUrl || reserveHref);
  const navBlogUrl = sectionCopy.blogUrl?.trim() || '#blog';
  const navReviewsUrl = `/clubs/${page.tenant.code ?? tenantCode}/reviews`;
  const navContactUrl = (() => {
    const cs = (page as any).contactSettings;
    if (cs && typeof cs.contactUrl === 'string' && cs.contactUrl.trim()) return cs.contactUrl.trim();
    return sectionCopy.contactUrl?.trim() || '#contact';
  })();
  // 予約・ブログ・口コミは、コンテンツが0件でも「準備中」の案内を出して必ず表示する
  // （新規団体が初めて公開した直後に、機能自体が無いように見えてしまうのを防ぐため）。
  const hasReserveSection = true;
  const hasBlogSection = true;
  const reviewsEnabled = sectionCopy.reviewsEnabled !== false;
  const hasReviewsSection = reviewsEnabled;
  // ナビボタンの並び順は団体側で自由に入れ替えられる。未設定（既存の団体）の場合は
  // これまでと全く同じ「団体詳細→活動ブログ→予約する→お問い合わせ」の順になる。
  // 「口コミ」は後から追加した項目なので、既存の並び順設定を壊さないようお問い合わせの
  // 直前に追加する。
  const customNavButtons = (Array.isArray(sectionCopy.customNavButtons) ? sectionCopy.customNavButtons : [])
    .filter((b) => b?.id && b.label?.trim() && b.url?.trim());
  const hiddenNavKeys = new Set(
    Array.isArray(sectionCopy.navHiddenKeys)
      ? sectionCopy.navHiddenKeys.filter((key): key is string => typeof key === 'string')
      : [],
  );
  const customNavKeys = customNavButtons.map((b) => `custom:${b.id}`);
  const DEFAULT_NAV_ORDER = ['about', 'blog', 'reserve', 'reviews', 'contact'];
  const allNavKeys = [...DEFAULT_NAV_ORDER, ...customNavKeys];
  const configuredNavOrder = Array.isArray(sectionCopy.navOrder) ? sectionCopy.navOrder : [];
  const navOrder = [
    ...configuredNavOrder.filter((key) => allNavKeys.includes(key)),
    ...allNavKeys.filter((key) => !configuredNavOrder.includes(key)),
  ];
  const navItemsByKey: Record<string, { key: string; label: string; href: string } | undefined> = {
    about: { key: 'about', label: navLabels.about, href: navAboutUrl },
    blog: hasBlogSection ? { key: 'blog', label: navLabels.blog, href: navBlogUrl } : undefined,
    reserve: hasReserveSection ? { key: 'reserve', label: navLabels.reserve, href: navReserveUrl } : undefined,
    reviews: reviewsEnabled ? { key: 'reviews', label: navLabels.reviews, href: navReviewsUrl } : undefined,
    contact: { key: 'contact', label: navLabels.contact, href: navContactUrl },
  };
  customNavButtons.forEach((b) => {
    navItemsByKey[`custom:${b.id}`] = { key: `custom:${b.id}`, label: b.label.trim(), href: b.url.trim() };
  });
  const visibleNavItems = navOrder
    .map((key) => navItemsByKey[key])
    .filter((item): item is { key: string; label: string; href: string } => item !== undefined && !hiddenNavKeys.has(item.key));
  const row3Columns = Math.min(3, Math.max(1, visibleNavItems.length));
  const row3Gap = (row3Columns - 1) * 12;
  const row3ItemWidth = `calc((100% - ${row3Gap}px) / ${row3Columns})`;
  const row3ItemStyle: CSSProperties | undefined = buttonLayout === 'row3'
    ? { flex: `0 0 ${row3ItemWidth}`, maxWidth: row3ItemWidth }
    : undefined;
  // 構成（団体詳細）/予約ページ/活動ブログ/口コミの表示順も団体側で自由に入れ替えられる。
  // 未設定（既存の団体）の場合はこれまでと全く同じ「構成→予約ページ→活動ブログ」の順のまま、
  // 口コミは末尾に追加される。
  const DEFAULT_CONTENT_ORDER = ['about', 'reserve', 'blog', 'reviews'];
  const configuredContentOrder = Array.isArray(sectionCopy.contentOrder) ? sectionCopy.contentOrder : [];
  const contentOrder = [
    ...configuredContentOrder.filter((key) => DEFAULT_CONTENT_ORDER.includes(key)),
    ...DEFAULT_CONTENT_ORDER.filter((key) => !configuredContentOrder.includes(key)),
  ];
  const buttonGridStyle: CSSProperties = buttonLayout === 'row3' ? {} : {
    gridTemplateColumns: `repeat(${buttonLayout === 'row1x4' ? visibleNavItems.length : Math.min(2, visibleNavItems.length)}, minmax(0, 1fr))`,
  };
  const blogSectionTitle = sectionCopy.blogTitle?.trim() || '';
  const blogSectionLead = sectionCopy.blogLead?.trim() || '';
  const blogTitleColor = sectionCopy.blogTitleColor?.trim() || textColor;
  const blogLeadColor = sectionCopy.blogLeadColor?.trim() || bodyTextColor;
  const reviewsSectionTitle = sectionCopy.reviewsTitle?.trim() || '';
  const reviewsSectionLead = sectionCopy.reviewsLead?.trim() || '';
  const reviewsTitleColor = sectionCopy.reviewsTitleColor?.trim() || textColor;
  const reviewsLeadColor = sectionCopy.reviewsLeadColor?.trim() || bodyTextColor;
  const contactMessageColorRaw = sectionCopy.contactMessageColor?.trim();
  const contactMessageColor =
    !contactMessageColorRaw || ['#6B7280', '#9CA3AF'].includes(contactMessageColorRaw.toUpperCase())
      ? '#111827'
      : contactMessageColorRaw;
  const contactTextColorRaw = sectionCopy.contactTextColor?.trim();
  const contactTextColor =
    !contactTextColorRaw || ['#6B7280', '#9CA3AF'].includes(contactTextColorRaw.toUpperCase())
      ? '#111827'
      : contactTextColorRaw;
  const footerTextColorRaw = sectionCopy.footerTextColor?.trim();
  const footerTextColor =
    !footerTextColorRaw || ['#6B7280', '#9CA3AF'].includes(footerTextColorRaw.toUpperCase())
      ? '#111827'
      : footerTextColorRaw;

  // 構成内の各ブロックを予約ページ・活動ブログと自由に入れ替えられるようにする設定。
  // 未設定（既存の団体）の場合はこれまでと全く同じ「構成（ブロックまとめて）→予約ページ→活動ブログ」
  // の順のまま、見た目も一切変わらない。設定されている場合のみ、ブロック単位で並び替えた
  // レイアウトに切り替わる。
  const pageBlocks = (page.blocks as any[]) ?? [];
  const DEFAULT_BLOCK_ORDER = [...pageBlocks.map((_, i) => `block-${i}`), 'reserve', 'blog', 'reviews'];
  const configuredBlockOrder = Array.isArray(sectionCopy.blockOrder) ? sectionCopy.blockOrder : [];
  const hasCustomBlockOrder = configuredBlockOrder.length > 0 &&
    JSON.stringify(configuredBlockOrder) !== JSON.stringify(DEFAULT_BLOCK_ORDER);
  const blockOrder = [
    ...configuredBlockOrder.filter((key) => DEFAULT_BLOCK_ORDER.includes(key)),
    ...DEFAULT_BLOCK_ORDER.filter((key) => !configuredBlockOrder.includes(key)),
  ];

  function renderBlockInner(block: any, i: number) {
    const blockFontSize = resolvePxSize(block.fontSize, bodyFontSize, 10, 28, BODY_SIZE_LEGACY);
    const blockLineHeight = typeof block.lineHeight === 'number' ? block.lineHeight : undefined;
    const blockBodyClass = blockLineHeight == null ? bodyLeadingClass(blockFontSize) : '';
    const blockLetterSpacing = typeof block.letterSpacing === 'number' ? `${block.letterSpacing}em` : undefined;
    const blockTextStyle = { fontSize: blockFontSize, lineHeight: blockLineHeight, letterSpacing: blockLetterSpacing };
    if (block.type === 'media-text') {
      const isLeft = block.imagePosition !== 'right';
      const mediaTextPx = MEDIA_TEXT_IMAGE_SIZE_PX[(block.imageSize as 'small' | 'medium' | 'large') ?? 'medium'];
      return (
        <div className={`flex items-start gap-3 ${!isLeft ? 'flex-row-reverse' : ''}`}>
          {block.imageUrl && imgUrl(block.imageUrl, IMAGE_BASE_URL) && (
            <div className="relative shrink-0 overflow-hidden rounded-xl" style={{ height: mediaTextPx, width: mediaTextPx }}>
              <Image src={imgUrl(block.imageUrl, IMAGE_BASE_URL)!} alt={block.content?.split('\n')[0]?.trim().replace(/^#+\s*/, '') || ''} fill className="object-cover" sizes={`${mediaTextPx}px`} style={{ objectPosition: block.imageFocal ?? 'center center' }} />
            </div>
          )}
          <div className={`min-w-0 flex-1 space-y-1 ${blockBodyClass}`} style={{ color: bodyTextColor, ...blockTextStyle }}>
            {block.content.split('\n').map((line: string, j: number) => renderLine(line, j, bodyTextColor, blockBodyClass, blockTextStyle))}
          </div>
        </div>
      );
    }
    if (block.type === 'profile') {
      return (
        <div className="flex gap-4">
          {block.imageUrl && imgUrl(block.imageUrl, IMAGE_BASE_URL) && (
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full">
              <Image src={imgUrl(block.imageUrl, IMAGE_BASE_URL)!} alt={block.content?.split('\n')[0]?.trim().replace(/^#+\s*/, '') || ''} fill className="object-cover" sizes="80px" style={{ objectPosition: block.imageFocal ?? 'center center' }} />
            </div>
          )}
          <div className={`min-w-0 space-y-1 ${blockBodyClass}`} style={{ color: bodyTextColor, ...blockTextStyle }}>
            {block.content.split('\n').map((line: string, j: number) => renderLine(line, j, bodyTextColor, blockBodyClass, blockTextStyle))}
          </div>
        </div>
      );
    }
    if (block.type === 'feature') {
      return (
        <div className="space-y-3">
          {block.imageUrl && imgUrl(block.imageUrl, IMAGE_BASE_URL) && (
            <div className="relative h-56 w-full overflow-hidden rounded-xl">
              <Image src={imgUrl(block.imageUrl, IMAGE_BASE_URL)!} alt={block.content?.split('\n')[0]?.trim() || ''} fill className="object-cover" sizes="(max-width: 640px) 100vw, 640px" style={{ objectPosition: block.imageFocal ?? 'center center' }} />
            </div>
          )}
          <div className={`space-y-1 ${blockBodyClass}`} style={{ color: bodyTextColor, ...blockTextStyle }}>
            {block.content.split('\n').map((line: string, j: number) => renderLine(line, j, bodyTextColor, blockBodyClass, blockTextStyle))}
          </div>
        </div>
      );
    }
    if (block.type === 'faq') {
      const items = (block.faqItems ?? []).filter((item: {q:string;a:string}) => item.q);
      const faqTitle = typeof block.content === 'string' && block.content.trim() ? block.content.trim() : 'Q&A';
      return (
        <div>
          <p className="mb-3 text-lg font-bold" style={{ color: bodyTextColor }}>{faqTitle}</p>
          <div className="space-y-1.5">
            {items.map((item: {q:string;a:string}, j: number) => (
              <details key={j} className="group overflow-hidden" style={{ backgroundColor: block.faqCardBg?.trim() || navBg, ...cardBorderStyle }}>
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 select-none" style={{ color: bodyTextColor }}>
                  <span className="flex-1 font-bold" style={blockTextStyle}>{item.q}</span>
                  <span className="ml-2 shrink-0 text-xs text-gray-400 transition-transform duration-200 group-open:rotate-180">▼</span>
                </summary>
                <div className={`border-t border-gray-100 px-4 py-3 leading-relaxed whitespace-pre-wrap ${blockBodyClass}`} style={{ color: bodyTextColor, opacity: 0.8, ...blockTextStyle }}>
                  {linkifyText(item.a, `faq-${i}-${j}`)}
                </div>
              </details>
            ))}
          </div>
        </div>
      );
    }
    if (block.type === 'sns') {
      return (
        <SnsBlock
          instagramUrl={block.instagramUrl}
          xUrl={block.xUrl}
          threadsUrl={block.threadsUrl}
          instagramLabel={block.instagramLabel}
          xLabel={block.xLabel}
          threadsLabel={block.threadsLabel}
          xUsername={block.xUsername}
          instagramEmbedUrl={block.instagramEmbedUrl}
          threadsEmbedUrl={block.threadsEmbedUrl}
          accentColor={accentColor}
        />
      );
    }
    // text
    return (
      <div className={`space-y-1 ${blockBodyClass}`} style={{ color: bodyTextColor, ...blockTextStyle }}>
        {block.content.split('\n').map((line: string, j: number) => renderLine(line, j, bodyTextColor, blockBodyClass, blockTextStyle))}
      </div>
    );
  }

  const hasCustomCss = typeof sectionCopy.customCss === 'string' && sectionCopy.customCss.length > 0;

  return (
    <main className="min-h-screen sm:bg-gray-200" style={{ fontFamily, backgroundColor: bgColor }} {...(hasCustomCss ? { 'data-comiu': '1' } : {})}>
      <div className="mx-auto w-full max-w-[480px] sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:shadow-2xl" style={{ backgroundColor: bgColor, minHeight: '100dvh' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      {bellOrgJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(bellOrgJsonLd).replace(/</g, '\\u003c') }} />
      )}
      {!isBellJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }} />
      )}
      {faqJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />
      )}
      {hasCustomCss && (
        // eslint-disable-next-line react/no-danger
        <style dangerouslySetInnerHTML={{ __html: sectionCopy.customCss! }} />
      )}
      <style>{`
        @keyframes public-site-slide-2 {
          0%, 42% { transform: translateX(0); }
          50%, 92% { transform: translateX(-50%); }
          100% { transform: translateX(0); }
        }
        @keyframes public-site-slide-3 {
          0%, 30% { transform: translateX(0); }
          36%, 64% { transform: translateX(-33.333%); }
          70%, 98% { transform: translateX(-66.666%); }
          100% { transform: translateX(0); }
        }
      `}</style>

      {heroImageMode === 'background' && images[0] ? (
        /* 背景モード: 大きいヒーローエリア */
        <>
          {heroFullOrder.map((key) => {
            if (key === 'image') return (
              <div key="image" className="relative overflow-hidden" style={{ minHeight: 220 }}>
                <div className="absolute inset-0" style={{ backgroundImage: `url(${images[0]})`, backgroundSize: 'cover', backgroundPosition: page.heroImagePosition ?? 'center center' }} />
                <div className="absolute inset-0" style={{ backgroundColor: hexToRgba(heroOverlayColor, heroOverlayOpacity) }} />
                <div className="relative z-10" style={{ minHeight: 220 }}>
                  {/* テキストブロック - X/Y/Width で自由配置 */}
                  <div
                    className="absolute flex flex-col gap-2"
                    style={{
                      left: `${page.heroTextX ?? 5}%`,
                      top: `${page.heroTextY ?? 65}%`,
                      width: `${page.heroTextWidth ?? 85}%`,
                    }}
                  >
                    {heroInsideKeys.map((insideKey) => renderHeroOverlayItem(insideKey, true))}
                  </div>
                  {/* サブタイトル - 独立配置 */}
                  {page.subtitle && !heroOutsideSet.has('subtitle') && (
                    <p
                      className="absolute drop-shadow"
                      style={{
                        left: `${subtitleHeroX}%`,
                        top: subtitleHeroY !== null
                          ? `${subtitleHeroY}%`
                          : `calc(${page.heroTextY ?? 65}% + ${subtitleGap + 32}px)`,
                        width: `${page.heroTextWidth ?? 85}%`,
                        ...subtitleTextStyle,
                      }}
                    >
                      {page.subtitle}
                    </p>
                  )}
                </div>
              </div>
            );
            if (heroOutsideSet.has(key)) return (
              <div key={key} className={`px-3 py-3 ${key === heroFullOrder[heroFullOrder.length - 1] ? 'border-b border-black/5' : ''}`}>
                {renderHeroOverlayItem(key, false)}
              </div>
            );
            return null;
          })}
        </>
      ) : (
        /* 通常モード: セクション順序で描画 */
        <div className="border-b border-gray-100">
          {sectionOrder.map((key) => {
            if (shouldRenderInlineTitleLogo && key === 'name') return (
              <div key="name" className="px-5 pt-3 pb-0">
                {renderInlineTitleLogo(false)}
              </div>
            );
            if (shouldRenderInlineTitleLogo && key === 'logo') return null;
            if (key === 'name') return orgDisplayType !== 'image' ? (
              <div key="name" className="px-5 pt-3 pb-0">
                <h1 className="font-bold" style={{ ...titleTextStyle, lineHeight: 1.1, margin: 0 }}>
                  <Link href={clubHref} className="block" style={{ color: 'inherit' }}>
                    {tenantName}
                  </Link>
                </h1>
              </div>
            ) : null;
            if (key === 'logo') return orgLogoUrl && orgDisplayType !== 'text' ? (
              <div key="logo" className="px-5 pt-3 pb-1">
                <Link href={clubHref} className="block">
                  <img src={orgLogoUrl} alt={orgLogoAlt} className="max-w-full object-contain" style={{ height: orgLogoSize }} />
                </Link>
              </div>
            ) : null;
            if (key === 'subtitle') return page.subtitle ? (
              <div key="subtitle" className="px-5 py-1">
                <p className="whitespace-pre-wrap" style={subtitleTextStyle}>{page.subtitle}</p>
              </div>
            ) : null;
            if (key === 'nav') return (
              <div key="nav" className="px-5 pt-2 pb-4">
                <nav className={`${buttonLayoutClass}`} style={buttonGridStyle}>
                  {visibleNavItems.map((item) => (
                    <Link key={item.key} href={item.href} className={`flex items-center justify-center px-2 text-center text-sm font-bold transition hover:opacity-80 ${btnClass}`} style={{ ...btnSizeStyle, borderColor: btnBorderColor, color: btnTextColor, ...btnBgStyle, ...btnRadiusStyle, ...btnBoxShadow, ...row3ItemStyle }}>{item.label}</Link>
                  ))}
                </nav>
              </div>
            );
            if (key === 'image') return images.length ? (
              <div key="image" className="px-5 pb-5">
                <HeroImageBlock
                  images={images}
                  captions={imageCaptions}
                  mode={heroImageMode}
                  overlayColor={heroOverlayColor}
                  overlayOpacity={heroOverlayOpacity}
                  alt={page.title}
                />
              </div>
            ) : null;
            return null;
          })}
        </div>
      )}

      <article className={`px-4 ${heroImageMode === 'background' ? 'pt-4 pb-8' : 'pt-4 pb-8'}`}>

      {(() => {
        const renderedContentKeys = contentOrder.filter((key) => key === 'about' || (key === 'reserve' && hasReserveSection) || (key === 'blog' && hasBlogSection) || (key === 'reviews' && hasReviewsSection));
        const isFirstContentSection = (key: string) => renderedContentKeys[0] === key;
        const flatRenderedKeys = hasCustomBlockOrder
          ? blockOrder.filter((key) => key.startsWith('block-') || (key === 'reserve' && hasReserveSection) || (key === 'blog' && hasBlogSection) || (key === 'reviews' && hasReviewsSection))
          : [];
        const isFirstItem = (key: string) => hasCustomBlockOrder ? flatRenderedKeys[0] === key : isFirstContentSection(key);

        const aboutSection = (
        <div key="about" id="about" className={`px-5 py-6 shadow-sm md:px-8 md:py-8 ${isFirstContentSection('about') ? (heroImageMode === 'background' ? '' : 'mt-0') : 'mt-8 scroll-mt-6'}`} style={{ backgroundColor: navBg, ...cardBorderStyle }}>
          {pageBlocks.length ? (
            <div className="space-y-5">
              {(() => {
                const hasMultipleBlocks = pageBlocks.length > 1;
                return pageBlocks.map((block: any, i: number) => {
                  const inner = renderBlockInner(block, i);
                  if (block.type === 'faq' || block.type === 'sns') return <Fragment key={i}>{inner}</Fragment>;
                  return hasMultipleBlocks ? (
                    <div key={i} className="p-4" style={{ backgroundColor: reserveEventCardBg, ...cardBorderStyle }}>{inner}</div>
                  ) : (
                    <Fragment key={i}>{inner}</Fragment>
                  );
                });
              })()}
            </div>
          ) : (
            <div className={`space-y-2 ${bodySizeClass}`} style={bodyTextStyle}>
              {page.body.split('\n').map((line, index) => renderLine(line, index, bodyTextColor, bodySizeClass, bodyTextStyle))}
            </div>
          )}
        </div>
        );

        const reserveSection = hasReserveSection ? (
        <Fragment key="reserve">
        <div id="reserve" className={`relative ${isFirstItem('reserve') ? '' : 'mt-8'} scroll-mt-6 px-5 py-6 shadow-sm`} style={{ backgroundColor: navBg, ...cardBorderStyle }}>
          <div className="relative">
            {reserveSectionTitle && (
              <h2 className="text-lg font-bold" style={{ color: reserveTitleColor }}>{reserveSectionTitle}</h2>
            )}
            {reserveSectionLead && (
              <p className="mt-2 text-sm leading-7" style={{ color: reserveLeadColor }}>{reserveSectionLead}</p>
            )}
            {reserveEvents.length > 0 && (
              <ul className="sr-only">
                {reserveEvents.map((event) => (
                  <li key={event.id}>
                    <a href={`/e/${page.tenant.code ?? tenantCode}/${event.id}`}>{event.title}</a>
                  </li>
                ))}
              </ul>
            )}
            {reserveActionStyle !== 'line' || reserveEvents.length > 0 ? (
              <ReservationViewShowcase
                accentColor={accentColor}
                buttonLabel={reserveActionStyle === 'line' ? 'LINEで友達追加して予約する' : navLabels.reserve}
                href={reserveActionStyle === 'line' ? lineReserveUrl : navReserveUrl}
                tenantCode={page.tenant.code ?? tenantCode}
                viewStyle={page.reserveViewStyle === 'card' ? 'slider' : page.reserveViewStyle}
                events={reserveEvents}
                lineMode={reserveActionStyle === 'line'}
                showLocation={showLocation}
                showPrice={showPrice}
                showCapacity={showCapacity}
                showDescription={showDescription}
                eventTitleColor={reserveEventTitleColor}
                eventDateColor={reserveEventDateColor}
                eventMetaColor={reserveEventMetaColor}
                eventCardBg={reserveEventCardBg}
                className="mt-4"
                showButton={false}
                linkToEventList
              />
            ) : null}
            <Link
              href={`/e/${page.tenant.code ?? tenantCode}`}
              className="mt-4 inline-flex items-center gap-1 text-xs font-bold hover:underline"
              style={{ color: accentColor }}
            >
              {canonicalTenantCode === '11221185' ? 'イベント予約・開催スケジュール →' : '予約スケジュール一覧を見る →'}
            </Link>
          </div>
        </div>
        {(reserveActionStyle === 'line' && reserveEvents.length === 0) ? (
          <ReservationButton
            buttonLabel="LINEで予約する"
            href={lineReserveUrl}
            buttonBgColor={reserveButtonBgColor}
            buttonTextColor={reserveButtonTextColor}
            buttonBorderColor={reserveButtonBorderColor}
            className="mt-4"
          />
        ) : null}
        </Fragment>
        ) : null;

        const blogSection = hasBlogSection ? (
        <section key="blog" id="blog" className={`relative ${isFirstItem('blog') ? '' : 'mt-8'} scroll-mt-6 px-5 py-6 shadow-sm`} style={{ backgroundColor: navBg, ...cardBorderStyle }}>
          <Link href={navBlogUrl} className="absolute inset-0 rounded-xl" aria-label={navLabels.blog} />
          <div className="relative">
            {blogSectionTitle && (
              <h2 className="text-lg font-bold" style={{ color: blogTitleColor }}>{blogSectionTitle}</h2>
            )}
            {blogSectionLead && (
              <p className="mt-2 text-sm leading-7" style={{ color: blogLeadColor }}>{blogSectionLead}</p>
            )}
            {blogPosts.length > 0 ? (
              <div className="mt-4 space-y-3">
                <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                {blogPosts.map((post) => {
                  const postImage = imgUrl(post.coverImageUrl, IMAGE_BASE_URL);
                  return (
                    <Link key={post.id} href={`/clubs/${page.tenant.code ?? tenantCode}/blog/${post.slug}`}
                      className="flex gap-3 p-3 transition hover:opacity-90"
                      style={{ backgroundColor: blogPostCardBg, ...cardBorderStyle }}>
                      {postImage && <Image src={postImage} alt="" width={80} height={64} className="h-16 w-20 shrink-0 rounded-lg object-cover" />}
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-bold leading-5" style={{ color: blogPostTitleColor }}>{post.title}</p>
                        {post.excerpt && <p className="mt-1 line-clamp-2 text-xs leading-5" style={{ color: blogLeadColor }}>{post.excerpt}</p>}
                      </div>
                    </Link>
                  );
                })}
                </div>
                <Link href={`/clubs/${page.tenant.code ?? tenantCode}/blog`}
                  className="inline-flex text-xs font-bold transition hover:underline"
                  style={{ color: accentTextColor }}>
                  ブログ一覧を見る
                </Link>
              </div>
            ) : (
              <p className="mt-4 text-sm leading-6" style={{ color: bodyTextColor }}>
                まだブログ記事はありません。公開されるとここに表示されます。
              </p>
            )}
          </div>
        </section>
        ) : null;

        const reviewsSection = hasReviewsSection ? (
        <section key="reviews" id="reviews" className={`relative ${isFirstItem('reviews') ? '' : 'mt-8'} scroll-mt-6 px-5 py-6 shadow-sm`} style={{ backgroundColor: navBg, ...cardBorderStyle }}>
          <Link href={`/clubs/${page.tenant.code ?? tenantCode}/reviews`} className="absolute inset-0 rounded-xl" aria-label="口コミ・評判を見る" />
          <div className="relative">
            {reviewsSectionTitle && (
              <h2 className="text-lg font-bold" style={{ color: reviewsTitleColor }}>{reviewsSectionTitle}</h2>
            )}
            {reviewsSectionLead && (
              <p className="mt-2 text-sm leading-7" style={{ color: reviewsLeadColor }}>{reviewsSectionLead}</p>
            )}
            {reviews.length === 0 ? (
              <p className="mt-4 text-sm leading-6" style={{ color: bodyTextColor }}>
                まだ口コミはありません。
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
                  {reviews.map((review) => (
                    <div key={review.id} className="flex gap-3 p-3" style={{ backgroundColor: blogPostCardBg, ...cardBorderStyle }}>
                      {review.authorIconUrl ? (
                        <Image src={review.authorIconUrl} alt="" width={32} height={32} className="mt-0.5 h-8 w-8 shrink-0 rounded-full object-cover" />
                      ) : (
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs text-gray-400">
                          {review.authorName.slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="mb-0.5 text-xs font-medium text-gray-700">{review.authorName}</p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-600">{review.content}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <Link href={`/clubs/${page.tenant.code ?? tenantCode}/reviews`}
                  className="relative z-[1] inline-flex text-xs font-bold transition hover:underline"
                  style={{ color: accentTextColor }}>
                  口コミ一覧を見る
                </Link>
              </div>
            )}
          </div>
        </section>
        ) : null;

        if (hasCustomBlockOrder) {
          return blockOrder.map((key) => {
            if (key === 'reserve') return reserveSection;
            if (key === 'blog') return blogSection;
            if (key === 'reviews') return reviewsSection;
            const idx = Number(key.replace('block-', ''));
            const block = pageBlocks[idx];
            if (!block) return null;
            return (
              <div key={key} className={`px-5 py-6 shadow-sm ${isFirstItem(key) ? '' : 'mt-8 scroll-mt-6'}`} style={{ backgroundColor: reserveEventCardBg, ...cardBorderStyle }}>
                {renderBlockInner(block, idx)}
              </div>
            );
          });
        }
        const contentSectionsByKey: Record<string, ReactNode> = { about: aboutSection, reserve: reserveSection, blog: blogSection, reviews: reviewsSection };
        return contentOrder.map((key) => contentSectionsByKey[key] ?? null);
      })()}

        {!hiddenNavKeys.has('contact') && <div id="contact" className="mt-6 scroll-mt-6">
          {(() => {
            const contactLink = sectionCopy.contact
              ? sectionCopy.contact.includes('@')
                ? `mailto:${sectionCopy.contact}`
                : /^https?:\/\//.test(sectionCopy.contact)
                  ? sectionCopy.contact
                  : /^\d/.test(sectionCopy.contact)
                    ? `tel:${sectionCopy.contact.replace(/[^\d+]/g, '')}`
                    : '#contact'
              : (configuredLineUrl || '#contact');
            const btnColor = sectionCopy.contactColor?.trim() || page.buttonBgColor?.trim() || accentColor;
            const subtitle = sectionCopy.contactMessage?.trim();
            return (
              <>
                <Link href={contactLink}
                  className="flex w-full items-center justify-center rounded-xl border py-4 text-base font-bold shadow-sm transition hover:opacity-90"
                  style={{ backgroundColor: btnColor, color: contactTextColor, borderColor: globalBorderColor }}>
                  {navLabels.contact}
                </Link>
                {subtitle && (
                  <p className="mt-2 text-center text-xs leading-5" style={{ color: contactMessageColor }}>
                    {subtitle}
                  </p>
                )}
              </>
            );
          })()}
        </div>}
      </article>

      {/* Footer */}
      {(() => {
        const hasSocial = sectionCopy.instagram || sectionCopy.x;
        return (
          <footer className="mt-4 border-t border-gray-100 pb-6 pt-4 text-center">
            {hasSocial && (
              <div className="flex justify-center gap-5">
                {sectionCopy.instagram && <a href={sectionCopy.instagram} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-[#E1306C] hover:underline">Instagram</a>}
                {sectionCopy.x && <a href={sectionCopy.x} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-gray-800 hover:underline">X</a>}
              </div>
            )}
            <p className="mt-4 text-[11px]" style={{ color: footerTextColor }}>
              Powered by <a href="https://comiu.link" target="_blank" rel="noopener noreferrer" className="font-bold hover:underline">COMIU</a>
              {' '}·{' '}
              <a href={`/clubs/${tenantCode}/tokushouhou`} className="hover:underline">特定商取引法に基づく表記</a>
            </p>
          </footer>
        );
      })()}

      </div>
    </main>
  );
}

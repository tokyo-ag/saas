import type { Metadata } from 'next';
import Script from 'next/script';
import { API_URL } from '@/lib/config';
import { LiffThemeProvider, DEFAULT_LIFF_THEME, type LiffTheme } from '@/components/liff/LiffThemeProvider';
import { FONE_TENANT_CODE, foneLiffTheme, FONE_CSS } from '@/lib/foneTheme';

// LIFFはLINEアプリ内ブラウザで開かれることが多く、古いキャッシュ済みページが
// 一瞬表示される事例があったため、この配下は一切キャッシュしない。
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_INDEX = { robots: { index: false, follow: false } } satisfies Partial<Metadata>;

function hexToRgba(hex: string, opacity: number): string {
  const h = hex.replace('#', '');
  if (h.length < 6) return `rgba(255,255,255,${opacity / 100})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${opacity / 100})`;
}

async function fetchTheme(tenantId: string): Promise<{ theme: LiffTheme; isFone: boolean }> {
  try {
    const [tenantData, data] = await Promise.all([
      fetch(`${API_URL}/api/liff/${tenantId}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
      fetch(`${API_URL}/api/public/tenant-theme/${tenantId}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
    ]);

    if (tenantData?.code === FONE_TENANT_CODE) {
      return { theme: foneLiffTheme(), isFone: true };
    }

    if (!data) return { theme: DEFAULT_LIFF_THEME, isFone: false };

    // WEBサイト側と同じテナント背景色を使う。カード等の中身は各ページ側で白固定にする。
    const bgBase = data.backgroundColor?.trim() || DEFAULT_LIFF_THEME.backgroundColor;
    const bgOpacity = typeof data.backgroundOpacity === 'number' ? data.backgroundOpacity : 100;
    const backgroundColor = hexToRgba(bgBase, bgOpacity);
    const navColor = data.navColor?.trim() || '#ffffff';
    const navOpacity = typeof data.navOpacity === 'number' ? data.navOpacity : 100;
    const navBg = hexToRgba(navColor, navOpacity);

    // 公開ページの「予約する」ボタン色（実際にWEBサイトで表示されている色）を最優先で使う
    let eventCardBg = DEFAULT_LIFF_THEME.eventCardBg;
    let reserveButtonColor: string | null = null;
    let borderColor = DEFAULT_LIFF_THEME.borderColor;
    try {
      const fd = JSON.parse(data.footerText ?? '{}');
      eventCardBg = fd.reserveEventCardBg?.trim() || DEFAULT_LIFF_THEME.eventCardBg || '#ffffff';
      reserveButtonColor = fd.reserveButtonBgColor?.trim() || null;
      borderColor = fd.globalBorderColor?.trim() || DEFAULT_LIFF_THEME.borderColor || '#E5E7EB';
    } catch { /* ignore */ }

    const accentColor = reserveButtonColor || data.accentColor?.trim() || DEFAULT_LIFF_THEME.accentColor;

    return { theme: { accentColor, backgroundColor, navBg, eventCardBg, borderColor }, isFone: false };
  } catch {
    return { theme: DEFAULT_LIFF_THEME, isFone: false };
  }
}

export async function generateMetadata({ params }: { params: Promise<{ tenantId: string }> }): Promise<Metadata> {
  try {
    const { tenantId } = await params;
    const tenant = await fetch(`${API_URL}/api/liff/${tenantId}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null);
    if (!tenant) return NO_INDEX;

    const name = tenant.name ?? tenant.lineDisplayName;
    const description = tenant.description ?? `${name}のイベント・交流会情報`;

    return {
      ...NO_INDEX,
      title: name,
      description,
      openGraph: {
        title: name,
        description,
        images: (tenant.linePictureUrl ?? tenant.iconUrl) ? [{ url: tenant.linePictureUrl ?? tenant.iconUrl, width: 400, height: 400 }] : [],
        type: 'website',
      },
      twitter: {
        card: 'summary',
        title: name,
        description,
        images: (tenant.linePictureUrl ?? tenant.iconUrl) ? [tenant.linePictureUrl ?? tenant.iconUrl] : [],
      },
    };
  } catch {
    return NO_INDEX;
  }
}

// LINE IAB (WKWebView) はキャッシュ制御ヘッダーを無視して古いHTMLを返すことがある。
// ビルドIDをページに埋め込み、sessionStorageの値と照合して不一致なら強制リロードする。
// これにより古い LIFF SDK バンドルが読み込まれる問題を回避する。
const LIFF_BUILD_ID = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 8) ??
  process.env.NEXT_BUILD_ID ?? Date.now().toString();

const cacheCheckScript = `
(function() {
  try {
    var k = '__liff_build';
    var v = ${JSON.stringify(LIFF_BUILD_ID)};
    var stored = sessionStorage.getItem(k);
    if (stored && stored !== v) {
      sessionStorage.setItem(k, v);
      window.location.reload();
    } else {
      sessionStorage.setItem(k, v);
    }
  } catch(e) {}
})();
`;

export default async function LiffLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  const { theme, isFone } = await fetchTheme(tenantId);
  return (
    <LiffThemeProvider theme={theme}>
      {/* eslint-disable-next-line @next/next/no-before-interactive-script-outside-document */}
      <Script id="liff-cache-check" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: cacheCheckScript }} />
      {isFone ? (
        <>
          <style dangerouslySetInnerHTML={{ __html: FONE_CSS }} />
          <div className="fone-liff">{children}</div>
        </>
      ) : children}
    </LiffThemeProvider>
  );
}

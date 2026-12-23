import type { NextConfig } from "next";

function getCanonicalUrl() {
  const value = process.env.NEXT_PUBLIC_SITE_URL ?? "https://comiu.link";

  try {
    return new URL(value);
  } catch {
    return new URL("https://comiu.link");
  }
}

function getApiUrl() {
  const value =
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "https://comiu.up.railway.app";

  return value.replace(/\/+$/, "");
}

const nextConfig: NextConfig = {
  images: {
    // dev環境でWindowsのNAT64 DNS解決をNext.jsがプライベートIPと誤判定するため、
    // devのみ最適化をスキップして直接URLを使用する（本番に影響しない）
    unoptimized: process.env.NODE_ENV === 'development',
    remotePatterns: [
      { protocol: 'https', hostname: 'comiu.up.railway.app' },
      { protocol: 'https', hostname: '*.line-scdn.net' },
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com' },
      { protocol: 'https', hostname: 'images.comiu.link' },
      { protocol: 'https', hostname: '*.r2.cloudflarestorage.com' },
      { protocol: 'http', hostname: 'localhost', port: '3001' },
      { protocol: 'http', hostname: '127.0.0.1', port: '3001' },
    ],
    minimumCacheTTL: 3600,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        source: "/liff/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        // 管理画面のプレビューiframeから埋め込むため、同一originでのフレーム表示を許可する。
        source: "/e/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        source: "/clubs/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
  async redirects() {
    const redirects = [
      {
        // 旧スラッグ生成ロジックがタイトル全文をそのままURL化してしまい、
        // 既にGoogleにインデックスされてしまったため、短縮後のスラッグへ301する。
        source: "/clubs/36842231/blog/raketto-o-nigitta-koto-ga-naku-te-mo-dai-kangei-toshima-ku-no-shoshinsha-muke-badominton-sakuru-yuru-ba-do",
        destination: "/clubs/36842231/blog/raketto-o-nigitta-koto-ga-naku-te-mo-dai-kangei-toshima-ku",
        permanent: true,
      },
      // /find?cat=X → /find/[slug] の恒久リダイレクト
      { source: "/find", has: [{ type: "query" as const, key: "cat", value: "インカレサークル" }], destination: "/find/inkare", permanent: true },
      { source: "/find", has: [{ type: "query" as const, key: "cat", value: "バドミントン" }], destination: "/find/badminton", permanent: true },
      { source: "/find", has: [{ type: "query" as const, key: "cat", value: "バスケ" }], destination: "/find/basket", permanent: true },
      { source: "/find", has: [{ type: "query" as const, key: "cat", value: "社会人サークル" }], destination: "/find/shakaijin", permanent: true },
      // Railway旧フロントエンドURLからcomiu.linkへリダイレクト（PKCE domain mismatch防止）
      {
        source: "/:path*",
        has: [{ type: "host" as const, value: "frontend-production-5b197303.up.railway.app" }],
        destination: "https://comiu.link/:path*",
        permanent: true,
      },
    ];

    if (process.env.CANONICAL_REDIRECT_ENABLED !== "true") return redirects;

    const canonical = getCanonicalUrl();
    if (!canonical || canonical.hostname === "comiu.vercel.app") return redirects;

    return [
      ...redirects,
      {
        source: "/:path*",
        has: [{ type: "host", value: "comiu.vercel.app" }],
        destination: `${canonical.origin}/:path*`,
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/api/backend/:path*",
          destination: `${getApiUrl()}/api/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;

import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const CATEGORY_OG: Record<string, { h1: string; sub: string; color1: string; color2: string; tags: string[] }> = {
  badminton: {
    h1: 'バドミントンサークル',
    sub: '初心者歓迎・ラケット貸出あり・一人参加OK',
    color1: '#14532d',
    color2: '#052e16',
    tags: ['初心者歓迎', '手ぶら参加OK', '一人参加OK', '東京'],
  },
  basket: {
    h1: 'バスケサークル',
    sub: '初心者・社会人歓迎・個人参加OK',
    color1: '#7c2d12',
    color2: '#431407',
    tags: ['初心者歓迎', 'シューズのみ', '一人参加OK', '東京'],
  },
  inkare: {
    h1: 'インカレサークル',
    sub: '大学を問わず参加できる・初心者歓迎',
    color1: '#1e3a8a',
    color2: '#172554',
    tags: ['他大学歓迎', '1年生OK', '見学のみOK', '東京'],
  },
  shakaijin: {
    h1: '社会人サークル',
    sub: '上京・転職後でも友達が作れる',
    color1: '#5b21b6',
    color2: '#2e1065',
    tags: ['初心者歓迎', '一人参加OK', '仕事後OK', '東京'],
  },
};

export default async function Image({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const cat = CATEGORY_OG[category] ?? {
    h1: 'サークルを探す',
    sub: '初心者歓迎・個人参加OKの団体を比較',
    color1: '#06C755',
    color2: '#047a35',
    tags: ['初心者歓迎', '一人参加OK', '東京'],
  };

  return new ImageResponse(
    (
      <div
        style={{
          background: `linear-gradient(135deg, ${cat.color1} 0%, ${cat.color2} 100%)`,
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'sans-serif',
          padding: '60px 80px',
        }}
      >
        <div style={{ fontSize: 20, color: 'rgba(255,255,255,0.65)', marginBottom: 24, letterSpacing: 3, fontWeight: 600 }}>
          COMIU
        </div>
        <div
          style={{
            fontSize: 76,
            fontWeight: 900,
            color: 'white',
            marginBottom: 20,
            textAlign: 'center',
            lineHeight: 1.1,
          }}
        >
          東京の{cat.h1}
        </div>
        <div
          style={{
            fontSize: 28,
            color: 'rgba(255,255,255,0.8)',
            textAlign: 'center',
            marginBottom: 40,
            fontWeight: 500,
          }}
        >
          {cat.sub}
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          {cat.tags.map((tag) => (
            <div
              key={tag}
              style={{
                background: 'rgba(255,255,255,0.18)',
                color: 'white',
                fontSize: 20,
                fontWeight: 600,
                padding: '8px 20px',
                borderRadius: 100,
                border: '1px solid rgba(255,255,255,0.3)',
              }}
            >
              {tag}
            </div>
          ))}
        </div>
        <div
          style={{
            marginTop: 48,
            background: '#06C755',
            color: 'white',
            fontSize: 22,
            fontWeight: 700,
            padding: '14px 40px',
            borderRadius: 100,
          }}
        >
          comiu.link で無料で探す
        </div>
      </div>
    ),
    { ...size },
  );
}

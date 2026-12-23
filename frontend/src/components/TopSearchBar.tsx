'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const CATEGORIES = [
  { label: 'バドミントン', value: 'バドミントン' },
  { label: 'バスケ', value: 'バスケ' },
  { label: 'インカレ', value: 'インカレサークル' },
  { label: '社会人', value: '社会人サークル' },
] as const;

export function TopSearchBar() {
  const [cat, setCat] = useState('');
  const router = useRouter();

  const go = (c: string) => {
    const params = new URLSearchParams();
    if (c) params.set('cat', c);
    router.push(`/find${params.toString() ? '?' + params.toString() : ''}`);
  };

  const toggle = (v: string) => setCat((prev) => (prev === v ? '' : v));

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/6 backdrop-blur-md">
      <div className="px-5 py-5">
        <p className="mb-3 text-[11px] font-bold tracking-[0.15em] text-white/35 uppercase">
          どんなサークルを探す？
        </p>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => toggle(c.value)}
              className={`rounded-full px-4 py-2 text-sm font-bold transition-all ${
                cat === c.value
                  ? 'bg-[#06C755] text-white shadow-sm shadow-[#06C755]/30'
                  : 'border border-white/15 text-white/70 hover:border-white/30 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => go(cat)}
        className="flex w-full items-center justify-between bg-[#06C755] px-5 py-4 text-sm font-bold text-white transition hover:bg-[#05b34a]"
      >
        <span>{cat ? `${cat}のサークルを探す` : 'すべてのサークルを見る'}</span>
        <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5" aria-hidden="true">
          <path d="M4 10h12M11 5l5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
    </div>
  );
}

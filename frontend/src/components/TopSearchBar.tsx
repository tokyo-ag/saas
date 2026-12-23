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
    <div className="rounded-2xl bg-white px-4 py-4 shadow-xl sm:px-6 sm:py-5">
      <p className="mb-3 text-xs font-bold tracking-widest text-gray-400">カテゴリーで絞り込む</p>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => toggle(c.value)}
            className={`rounded-full px-4 py-2 text-sm font-bold transition-all ${
              cat === c.value
                ? 'bg-[#06C755] text-white shadow-sm'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => go(cat)}
        className="mt-4 w-full rounded-xl bg-gray-900 py-3.5 text-sm font-bold text-white transition hover:bg-gray-800"
      >
        {cat ? `${cat}のサークルを探す →` : 'すべてのサークルを見る →'}
      </button>
    </div>
  );
}

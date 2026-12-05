'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, CompetitorSummary, CompetitorStatus } from '@/lib/api';

const STATUS_LABELS: Record<CompetitorStatus, string> = {
  draft: '下書き',
  published: '公開',
  archived: 'アーカイブ',
};

const STATUS_COLORS: Record<CompetitorStatus, string> = {
  draft: 'bg-yellow-100 text-yellow-800',
  published: 'bg-green-100 text-green-800',
  archived: 'bg-gray-100 text-gray-600',
};

export default function CompetitorsPage() {
  const [competitors, setCompetitors] = useState<CompetitorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('');

  function load() {
    setLoading(true);
    api.superadmin.listCompetitors(filterStatus || undefined)
      .then(setCompetitors)
      .catch(() => {})
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, [filterStatus]);

  return (
    <div className="max-w-5xl mx-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">競合サービス管理</h1>
        <Link
          href="/superadmin/competitors/new"
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700"
        >
          + 新規追加
        </Link>
      </div>

      <div className="mb-4 flex gap-2">
        {(['', 'draft', 'published', 'archived'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`px-3 py-1 rounded-full text-sm font-medium border ${
              filterStatus === s ? 'bg-indigo-600 text-white border-indigo-600' : 'border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {s === '' ? 'すべて' : STATUS_LABELS[s as CompetitorStatus]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">読み込み中...</div>
      ) : competitors.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          競合サービスがありません。「新規追加」から登録してください。
        </div>
      ) : (
        <div className="bg-white rounded-xl border divide-y">
          {competitors.map((c) => (
            <Link
              key={c.id}
              href={`/superadmin/competitors/${c.id}`}
              className="flex items-center justify-between px-6 py-4 hover:bg-gray-50"
            >
              <div className="flex items-center gap-4">
                <div>
                  <div className="font-medium">{c.name}</div>
                  <div className="text-sm text-gray-500">/{c.slug}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[c.status]}`}>
                  {STATUS_LABELS[c.status]}
                </span>
              </div>
              <div className="flex items-center gap-6 text-sm text-gray-500">
                <span>{c.plans.length}プラン</span>
                <span>{c.surveyedAt ? new Date(c.surveyedAt).toLocaleDateString('ja-JP') : '未調査'}</span>
                <span className="text-gray-400">→</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

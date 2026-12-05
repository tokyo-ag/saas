'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, CompetitorStatus } from '@/lib/api';

export default function NewCompetitorPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    slug: '',
    name: '',
    officialUrl: '',
    tagline: '',
    summary: '',
    targetAudience: '',
    status: 'draft' as CompetitorStatus,
    surveyedAt: '',
    sortOrder: 0,
  });

  function set(field: string, value: string | number) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const competitor = await api.superadmin.createCompetitor({
        slug: form.slug,
        name: form.name,
        officialUrl: form.officialUrl || undefined,
        tagline: form.tagline || undefined,
        summary: form.summary || undefined,
        targetAudience: form.targetAudience || undefined,
        status: form.status,
        surveyedAt: form.surveyedAt || undefined,
        sortOrder: form.sortOrder,
      });
      router.push(`/superadmin/competitors/${competitor.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-6">
      <h1 className="text-2xl font-bold mb-6">競合サービス 新規追加</h1>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5 bg-white rounded-xl border p-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">スラッグ <span className="text-red-500">*</span></label>
          <input
            required
            pattern="[a-z0-9-]+"
            value={form.slug}
            onChange={(e) => set('slug', e.target.value)}
            placeholder="lstep"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
          <p className="text-xs text-gray-500 mt-1">英小文字・数字・ハイフンのみ。URLに使用されます。</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">サービス名 <span className="text-red-500">*</span></label>
          <input
            required
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Lステップ"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">公式URL</label>
          <input
            type="url"
            value={form.officialUrl}
            onChange={(e) => set('officialUrl', e.target.value)}
            placeholder="https://linestep.jp/"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">キャッチコピー</label>
          <input
            value={form.tagline}
            onChange={(e) => set('tagline', e.target.value)}
            placeholder="LINEマーケティングツール"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">概要</label>
          <textarea
            rows={4}
            value={form.summary}
            onChange={(e) => set('summary', e.target.value)}
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">対象ユーザー</label>
          <input
            value={form.targetAudience}
            onChange={(e) => set('targetAudience', e.target.value)}
            placeholder="店舗・サロン・コミュニティ運営者"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">ステータス</label>
            <select
              value={form.status}
              onChange={(e) => set('status', e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm"
            >
              <option value="draft">下書き</option>
              <option value="published">公開</option>
              <option value="archived">アーカイブ</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">調査日</label>
            <input
              type="date"
              value={form.surveyedAt}
              onChange={(e) => set('surveyedAt', e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">並び順</label>
          <input
            type="number"
            min={0}
            value={form.sortOrder}
            onChange={(e) => set('sortOrder', parseInt(e.target.value) || 0)}
            className="w-32 border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="bg-indigo-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? '保存中...' : '作成する'}
          </button>
          <button
            type="button"
            onClick={() => router.back()}
            className="border px-4 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
          >
            キャンセル
          </button>
        </div>
      </form>
    </div>
  );
}

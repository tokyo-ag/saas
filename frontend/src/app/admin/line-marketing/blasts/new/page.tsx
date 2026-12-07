'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { BlastFilter, CreateLineBlastInput } from '@/lib/api';

type CustomQ = { id: string; label: string; type: string; options?: string[] };

export default function NewBlastPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [messageText, setMessageText] = useState('');
  const [filter, setFilter] = useState<BlastFilter>({ consentOnly: true });
  const [profileQuestions, setProfileQuestions] = useState<CustomQ[]>([]);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.tenant.get().then((t) => {
      const qs = (t as unknown as { customProfileQuestions?: CustomQ[] }).customProfileQuestions;
      if (Array.isArray(qs)) setProfileQuestions(qs);
    }).catch(() => {});
  }, []);

  async function handlePreview() {
    setPreviewing(true);
    setError('');
    try {
      const result = await api.lineBlast.preview(filter);
      setPreviewCount(result.count);
    } catch (e: unknown) {
      setError((e as Error)?.message ?? 'プレビュー失敗');
    } finally {
      setPreviewing(false);
    }
  }

  async function handleSave() {
    if (!name.trim()) { setError('名前を入力してください'); return; }
    if (!messageText.trim()) { setError('メッセージを入力してください'); return; }
    setSaving(true);
    setError('');
    try {
      const payload: CreateLineBlastInput = {
        name: name.trim(),
        message: { type: 'text', text: messageText.trim() },
        filter,
      };
      await api.lineBlast.create(payload);
      router.push('/admin/line-marketing');
    } catch (e: unknown) {
      setError((e as Error)?.message ?? '保存失敗');
    } finally {
      setSaving(false);
    }
  }

  function setCustomAnswer(questionId: string, value: string) {
    setFilter((prev) => {
      const existing = prev.customAnswers ?? {};
      const next: Record<string, string | string[]> = { ...existing };
      if (value) {
        next[questionId] = value;
      } else {
        delete next[questionId];
      }
      return { ...prev, customAnswers: next };
    });
    setPreviewCount(null);
  }

  const GRADE_OPTIONS = ['中1', '中2', '中3', '高1', '高2', '高3', '浪人', '大学生', '社会人', 'その他'];
  const GENDER_OPTIONS = ['男性', '女性', 'その他'];

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-4 md:px-6 md:py-6">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-700">← 戻る</button>
        <h1 className="text-xl font-bold text-gray-900">一斉配信作成</h1>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">基本情報</h2>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">配信名</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]/30"
            placeholder="例: 12月イベント告知"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">メッセージ</label>
          <textarea
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            rows={5}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#06C755]/30"
            placeholder="送信するメッセージ本文"
          />
          <p className="mt-1 text-[10px] text-gray-400">{messageText.length} 文字</p>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">配信対象フィルター</h2>

        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="consentOnly"
            checked={filter.consentOnly !== false}
            onChange={(e) => { setFilter((p) => ({ ...p, consentOnly: e.target.checked })); setPreviewCount(null); }}
          />
          <label htmlFor="consentOnly" className="text-sm text-gray-700">配信同意者のみ（推奨）</label>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">学年（空=全て）</label>
            <select
              value={filter.grade ?? ''}
              onChange={(e) => { setFilter((p) => ({ ...p, grade: e.target.value || undefined })); setPreviewCount(null); }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">全て</option>
              {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">性別（空=全て）</label>
            <select
              value={filter.gender ?? ''}
              onChange={(e) => { setFilter((p) => ({ ...p, gender: e.target.value || undefined })); setPreviewCount(null); }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">全て</option>
              {GENDER_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="hasReservation"
            checked={filter.hasReservation === true}
            onChange={(e) => { setFilter((p) => ({ ...p, hasReservation: e.target.checked ? true : undefined })); setPreviewCount(null); }}
          />
          <label htmlFor="hasReservation" className="text-sm text-gray-700">予約経験あり</label>
        </div>

        {profileQuestions.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs font-medium text-gray-600">カスタム質問フィルター（空=条件なし）</p>
            {profileQuestions.filter((q) => q.options?.length).map((q) => (
              <div key={q.id}>
                <label className="block text-xs text-gray-500 mb-1">{q.label}</label>
                <select
                  value={(filter.customAnswers?.[q.id] as string) ?? ''}
                  onChange={(e) => setCustomAnswer(q.id, e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="">全て</option>
                  {q.options!.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          onClick={handlePreview}
          disabled={previewing}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          {previewing ? '確認中...' : '対象人数を確認'}
        </button>

        {previewCount !== null && (
          <span className="text-sm text-gray-700 font-medium">
            対象: <span className="text-[#06C755] font-bold">{previewCount}人</span>
          </span>
        )}

        <button
          onClick={handleSave}
          disabled={saving}
          className="ml-auto rounded-lg bg-[#06C755] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#05a847] disabled:opacity-60"
        >
          {saving ? '保存中...' : '下書きとして保存'}
        </button>
      </div>
    </div>
  );
}

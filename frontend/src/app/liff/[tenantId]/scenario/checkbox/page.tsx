'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { api, setLiffToken } from '@/lib/api';
import { initLiff, getLiffUserId, loginIfNeeded, syncLiffApiToken, isLiffLoggedIn } from '@/lib/liff';
import { useLiffTheme, isLightHexColor } from '@/components/liff/LiffThemeProvider';
import liff from '@line/liff';

const NONE_OPTION = '今は特に興味なし';

type CheckboxInfo = {
  sessionId: string;
  label: string;
  options: string[];
  optional: boolean;
  currentSelected: string[];
};

function CheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M4 9l4 4 6-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ScenarioCheckboxPage() {
  const { tenantId } = useParams<{ tenantId: string }>();
  const searchParams = useSearchParams();
  const nodeId = searchParams.get('nodeId') ?? '';
  const theme = useLiffTheme();
  const accentColor = isLightHexColor(theme.accentColor) ? '#06C755' : theme.accentColor;

  const [phase, setPhase] = useState<'init' | 'ready' | 'submitting' | 'done' | 'error'>('init');
  const [info, setInfo] = useState<CheckboxInfo | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      // LIFF初期化
      const tenant = await api.liff.tenant(tenantId).catch(() => null);
      const ok = await initLiff(tenant?.liffId ?? undefined);
      if (cancelled) return;
      if (!ok) {
        setErrorMsg('LINE認証に失敗しました。LINEアプリからもう一度開いてください。');
        setPhase('error');
        return;
      }
      if (!isLiffLoggedIn()) {
        await loginIfNeeded();
        return;
      }
      syncLiffApiToken();
      if (cancelled) return;

      if (!nodeId) {
        setErrorMsg('質問情報が不正です。LINEアプリから再度お試しください。');
        setPhase('error');
        return;
      }

      try {
        const data = await api.liff.scenarioCheckboxInfo(tenantId, nodeId);
        if (cancelled) return;
        setInfo(data);
        setSelected(data.currentSelected ?? []);
        setPhase('ready');
      } catch (e: unknown) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : '質問の取得に失敗しました';
        setErrorMsg(msg);
        setPhase('error');
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [tenantId, nodeId]);

  const toggle = useCallback((opt: string) => {
    setSelected((prev) => {
      if (opt === NONE_OPTION) {
        return prev.includes(NONE_OPTION) ? [] : [NONE_OPTION];
      }
      const withoutNone = prev.filter((s) => s !== NONE_OPTION);
      if (withoutNone.includes(opt)) {
        return withoutNone.filter((s) => s !== opt);
      }
      return [...withoutNone, opt];
    });
  }, []);

  const submit = useCallback(async (skipAll: boolean) => {
    if (!info || phase === 'submitting') return;
    setPhase('submitting');
    try {
      await api.liff.scenarioCheckboxSubmit(tenantId, nodeId, skipAll ? [] : selected);
      setPhase('done');
      // LINEトークに戻る
      setTimeout(() => {
        try { liff.closeWindow(); } catch { /* ignore if not in LIFF */ }
      }, 800);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '送信に失敗しました';
      setErrorMsg(msg);
      setPhase('error');
    }
  }, [info, phase, tenantId, nodeId, selected]);

  if (phase === 'init') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-gray-200 border-t-[#06C755]" />
        <p className="text-sm text-gray-500">読み込み中...</p>
      </main>
    );
  }

  if (phase === 'error') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-red-600">{errorMsg}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl bg-[#06C755] px-5 py-2.5 text-sm font-bold text-white"
        >
          もう一度試す
        </button>
      </main>
    );
  }

  if (phase === 'done') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="text-4xl">✅</div>
        <p className="text-base font-bold text-gray-800">回答を送信しました！</p>
        <p className="text-sm text-gray-500">LINEトークに戻ります...</p>
      </main>
    );
  }

  const allOptions = info ? [...info.options, NONE_OPTION] : [];

  return (
    <main className="min-h-screen px-4 py-6" style={{ backgroundColor: theme.backgroundColor }}>
      <div className="mx-auto max-w-md">
        {/* ヘッダー */}
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
            アンケート
          </p>
          <h1 className="mt-1 text-lg font-bold text-gray-900 leading-snug">
            {info?.label}
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            複数選択できます
            {info?.optional && <span className="ml-2 text-xs text-gray-400">（任意）</span>}
          </p>
        </div>

        {/* 選択肢 */}
        <div className="flex flex-col gap-2 mb-8">
          {allOptions.map((opt) => {
            const isSelected = selected.includes(opt);
            const isNone = opt === NONE_OPTION;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => toggle(opt)}
                className="flex items-center gap-3 w-full rounded-xl border-2 px-4 py-3 text-left transition-all"
                style={{
                  borderColor: isSelected ? (isNone ? '#9CA3AF' : accentColor) : '#E5E7EB',
                  backgroundColor: isSelected ? (isNone ? '#F3F4F6' : `${accentColor}18`) : '#ffffff',
                }}
              >
                <span
                  className="flex-shrink-0 flex items-center justify-center rounded-md w-6 h-6 border-2 transition-all"
                  style={{
                    borderColor: isSelected ? (isNone ? '#9CA3AF' : accentColor) : '#D1D5DB',
                    backgroundColor: isSelected ? (isNone ? '#9CA3AF' : accentColor) : 'transparent',
                    color: '#ffffff',
                  }}
                >
                  {isSelected && <CheckIcon />}
                </span>
                <span
                  className="text-sm font-medium leading-snug"
                  style={{ color: isNone ? '#6B7280' : '#1F2937' }}
                >
                  {opt}
                </span>
              </button>
            );
          })}
        </div>

        {/* アクションボタン */}
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => submit(false)}
            disabled={phase === 'submitting'}
            className="w-full rounded-xl py-3.5 text-sm font-bold text-white transition-opacity disabled:opacity-60"
            style={{ backgroundColor: selected.length > 0 ? accentColor : '#9CA3AF' }}
          >
            {phase === 'submitting'
              ? '送信中...'
              : selected.length > 0
              ? `決定（${selected.length}件選択）`
              : '選択せずに進む'}
          </button>

          {info?.optional && selected.length === 0 && (
            <button
              type="button"
              onClick={() => submit(true)}
              disabled={phase === 'submitting'}
              className="w-full rounded-xl border border-gray-300 py-3 text-sm text-gray-500 transition-opacity disabled:opacity-60"
            >
              スキップ
            </button>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-gray-400">
          回答後は自動的にLINEトークに戻ります
        </p>
      </div>
    </main>
  );
}

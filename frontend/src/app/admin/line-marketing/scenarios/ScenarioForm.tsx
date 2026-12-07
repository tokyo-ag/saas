'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { LineScenario, ScenarioNode, CreateLineScenarioInput } from '@/lib/api';

type CustomQ = { id: string; label: string; type: string; options?: string[] };

interface Props {
  initial?: LineScenario;
  profileQuestions: CustomQ[];
}

const NODE_TYPE_LABELS: Record<string, string> = {
  profile_question: 'プロフィール質問',
  question: 'カスタム質問',
  message: 'メッセージ',
  redirect: 'URL誘導',
  consent: '配信同意',
  end: '終了',
};

function newNode(type: ScenarioNode['type']): ScenarioNode {
  return {
    id: `node_${Date.now()}`,
    type,
    text: '',
    ...(type === 'consent' ? { consentType: 'lineMarketing' } : {}),
    ...(type === 'profile_question' ? { skipIfAnswered: true } : {}),
  };
}

export default function ScenarioForm({ initial, profileQuestions }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? '');
  const [triggerType, setTriggerType] = useState(initial?.triggerType ?? 'follow');
  const [triggerValue, setTriggerValue] = useState(initial?.triggerValue ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [nodes, setNodes] = useState<ScenarioNode[]>(initial?.nodes ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [addingType, setAddingType] = useState<ScenarioNode['type'] | null>(null);
  const [editingNode, setEditingNode] = useState<ScenarioNode | null>(null);

  function openAdd(type: ScenarioNode['type']) {
    setEditingNode(newNode(type));
    setAddingType(type);
  }

  function saveNode(node: ScenarioNode) {
    if (nodes.find((n) => n.id === node.id)) {
      setNodes((prev) => prev.map((n) => (n.id === node.id ? node : n)));
    } else {
      setNodes((prev) => [...prev, node]);
    }
    setEditingNode(null);
    setAddingType(null);
  }

  function removeNode(id: string) {
    setNodes((prev) => prev.filter((n) => n.id !== id));
  }

  function moveNode(idx: number, dir: -1 | 1) {
    const next = [...nodes];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setNodes(next);
  }

  async function handleSave() {
    if (!name.trim()) { setError('名前を入力してください'); return; }
    setSaving(true);
    setError('');
    try {
      const payload: CreateLineScenarioInput = {
        name: name.trim(),
        enabled,
        triggerType,
        triggerValue: triggerValue.trim() || undefined,
        nodes,
      };
      if (initial) {
        await api.lineMarketing.updateScenario(initial.id, payload);
      } else {
        await api.lineMarketing.createScenario(payload);
      }
      router.push('/admin/line-marketing');
    } catch (e: unknown) {
      setError((e as Error)?.message ?? '保存失敗');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-4 md:px-6 md:py-6">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-700">← 戻る</button>
        <h1 className="text-xl font-bold text-gray-900">{initial ? 'シナリオ編集' : 'シナリオ作成'}</h1>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">名前</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]/30"
            placeholder="例: 友だち追加時の質問シナリオ"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">トリガー種別</label>
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]/30"
            >
              <option value="follow">友だち追加</option>
              <option value="keyword">キーワード</option>
              <option value="postback">ポストバック</option>
            </select>
          </div>
          {triggerType !== 'follow' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">トリガー値</label>
              <input
                value={triggerValue}
                onChange={(e) => setTriggerValue(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#06C755]/30"
                placeholder="例: 登録"
              />
            </div>
          )}
        </div>

        {initial && (
          <div className="flex items-center gap-3">
            <label className="text-sm text-gray-700">有効</label>
            <button
              onClick={() => setEnabled((v) => !v)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${enabled ? 'bg-[#06C755]' : 'bg-gray-200'}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
            </button>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900">ノード ({nodes.length})</h2>
          <div className="flex flex-wrap gap-1">
            {(['profile_question', 'question', 'message', 'redirect', 'consent', 'end'] as const).map((t) => (
              <button
                key={t}
                onClick={() => openAdd(t)}
                className="rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-200"
              >
                + {NODE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        {nodes.length === 0 ? (
          <p className="text-sm text-gray-400 py-4 text-center">ノードを追加してください</p>
        ) : (
          <div className="space-y-2">
            {nodes.map((node, idx) => (
              <div key={node.id} className="flex items-start gap-2 rounded-lg border border-gray-200 p-3">
                <div className="flex flex-col gap-1 mt-0.5">
                  <button onClick={() => moveNode(idx, -1)} disabled={idx === 0} className="text-gray-400 hover:text-gray-600 disabled:opacity-30 text-xs leading-none">▲</button>
                  <button onClick={() => moveNode(idx, 1)} disabled={idx === nodes.length - 1} className="text-gray-400 hover:text-gray-600 disabled:opacity-30 text-xs leading-none">▼</button>
                </div>
                <div className="flex-1 min-w-0">
                  <span className="inline-block rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500 mr-2">
                    {NODE_TYPE_LABELS[node.type] ?? node.type}
                  </span>
                  <span className="text-sm text-gray-800 break-all">
                    {node.type === 'profile_question' && node.questionId
                      ? profileQuestions.find((q) => q.id === node.questionId)?.label ?? node.questionId
                      : node.text || '（テキストなし）'}
                  </span>
                  {node.quickReplies?.length ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {node.quickReplies.map((qr, qi) => (
                        <span key={qi} className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] text-blue-700">{qr.label}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => { setEditingNode(node); setAddingType(node.type); }} className="text-xs text-blue-600 hover:underline">編集</button>
                  <button onClick={() => removeNode(node.id)} className="text-xs text-red-500 hover:underline">削除</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-[#06C755] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#05a847] disabled:opacity-60"
        >
          {saving ? '保存中...' : '保存'}
        </button>
      </div>

      {addingType && editingNode && (
        <NodeModal
          node={editingNode}
          profileQuestions={profileQuestions}
          allNodes={nodes}
          onSave={saveNode}
          onClose={() => { setEditingNode(null); setAddingType(null); }}
        />
      )}
    </div>
  );
}

function NodeModal({
  node,
  profileQuestions,
  allNodes,
  onSave,
  onClose,
}: {
  node: ScenarioNode;
  profileQuestions: CustomQ[];
  allNodes: ScenarioNode[];
  onSave: (n: ScenarioNode) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<ScenarioNode>({ ...node });
  const [qrList, setQrList] = useState(node.quickReplies ?? []);

  function update<K extends keyof ScenarioNode>(key: K, value: ScenarioNode[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function addQr() {
    setQrList((prev) => [...prev, { label: '', value: '' }]);
  }

  function updateQr(idx: number, field: 'label' | 'value' | 'nextNodeId' | 'redirectUrl', val: string) {
    setQrList((prev) => prev.map((q, i) => i === idx ? { ...q, [field]: val } : q));
  }

  function removeQr(idx: number) {
    setQrList((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleSave() {
    const finalNode: ScenarioNode = {
      ...form,
      quickReplies: qrList.length > 0 ? qrList : undefined,
    };
    onSave(finalNode);
  }

  const otherNodes = allNodes.filter((n) => n.id !== node.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-gray-900">
            ノード編集: {NODE_TYPE_LABELS[form.type] ?? form.type}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>

        {form.type === 'profile_question' && (
          <>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">質問（参加者フォームの質問を選択）</label>
              <select
                value={form.questionId ?? ''}
                onChange={(e) => update('questionId', e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              >
                <option value="">選択してください</option>
                {profileQuestions.map((q) => (
                  <option key={q.id} value={q.id}>{q.label}（{q.type}）</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="skipIfAnswered"
                checked={form.skipIfAnswered !== false}
                onChange={(e) => update('skipIfAnswered', e.target.checked)}
              />
              <label htmlFor="skipIfAnswered" className="text-sm text-gray-700">回答済みの場合はスキップ</label>
            </div>
          </>
        )}

        {form.type !== 'profile_question' && (
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {form.type === 'consent' ? '同意確認メッセージ' : 'テキスト'}
            </label>
            <textarea
              value={form.text}
              onChange={(e) => update('text', e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#06C755]/30"
              placeholder={form.type === 'end' ? '例: ありがとうございました！' : ''}
            />
          </div>
        )}

        {form.type === 'redirect' && (
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">誘導URL</label>
            <input
              value={form.redirectUrl ?? ''}
              onChange={(e) => update('redirectUrl', e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="https://..."
            />
          </div>
        )}

        {form.type === 'question' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-gray-600">Quick Reply選択肢</label>
              <button onClick={addQr} className="text-xs text-[#06C755] hover:underline">+ 追加</button>
            </div>
            {qrList.map((qr, idx) => (
              <div key={idx} className="rounded-lg bg-gray-50 p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-gray-500">ラベル（20文字以内）</label>
                    <input
                      value={qr.label}
                      onChange={(e) => updateQr(idx, 'label', e.target.value.slice(0, 20))}
                      className="w-full rounded border border-gray-300 px-2 py-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-500">保存値</label>
                    <input
                      value={qr.value}
                      onChange={(e) => updateQr(idx, 'value', e.target.value)}
                      className="w-full rounded border border-gray-300 px-2 py-1 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-gray-500">次のノード（空=終了）</label>
                  <select
                    value={qr.nextNodeId ?? ''}
                    onChange={(e) => updateQr(idx, 'nextNodeId', e.target.value)}
                    className="w-full rounded border border-gray-300 px-2 py-1 text-xs"
                  >
                    <option value="">（終了）</option>
                    {otherNodes.map((n) => (
                      <option key={n.id} value={n.id}>{n.id.slice(-6)} - {NODE_TYPE_LABELS[n.type]}</option>
                    ))}
                  </select>
                </div>
                <button onClick={() => removeQr(idx)} className="text-[10px] text-red-500 hover:underline">削除</button>
              </div>
            ))}
          </div>
        )}

        {!['redirect', 'end', 'consent', 'profile_question'].includes(form.type) && form.type !== 'question' && (
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">次のノード（空=終了）</label>
            <select
              value={form.nextNodeId ?? ''}
              onChange={(e) => update('nextNodeId', e.target.value || null)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">（終了）</option>
              {otherNodes.map((n) => (
                <option key={n.id} value={n.id}>{n.id.slice(-6)} - {NODE_TYPE_LABELS[n.type]}</option>
              ))}
            </select>
          </div>
        )}

        {(form.type === 'profile_question' || form.type === 'message' || form.type === 'consent') && (
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">次のノード（空=終了）</label>
            <select
              value={form.nextNodeId ?? ''}
              onChange={(e) => update('nextNodeId', e.target.value || null)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">（終了）</option>
              {otherNodes.map((n) => (
                <option key={n.id} value={n.id}>{n.id.slice(-6)} - {NODE_TYPE_LABELS[n.type]}</option>
              ))}
            </select>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">キャンセル</button>
          <button onClick={handleSave} className="rounded-lg bg-[#06C755] px-4 py-2 text-sm font-medium text-white hover:bg-[#05a847]">OK</button>
        </div>
      </div>
    </div>
  );
}

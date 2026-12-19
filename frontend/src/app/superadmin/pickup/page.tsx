'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, PickupItem } from '@/lib/api';

export default function PickupPage() {
  const [items, setItems] = useState<PickupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newType, setNewType] = useState<'tenant' | 'article' | 'tag'>('tenant');
  const [newItemId, setNewItemId] = useState('');

  const load = () => {
    setLoading(true);
    api.superadmin.listPickupItems()
      .then(setItems)
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  async function handleAdd() {
    if (!newItemId.trim()) { alert('IDまたはタグ名を入力してください'); return; }
    try {
      await api.superadmin.createPickupItem({ itemType: newType, itemId: newItemId.trim(), sortOrder: items.length });
      setNewItemId('');
      setAdding(false);
      load();
    } catch (e: any) { alert(e.message); }
  }

  async function handleToggle(item: PickupItem) {
    try {
      await api.superadmin.updatePickupItem(item.id, { active: !item.active });
      setItems(prev => prev.map(x => x.id === item.id ? { ...x, active: !x.active } : x));
    } catch (e: any) { alert(e.message); }
  }

  async function handleDelete(id: string) {
    if (!confirm('このピックアップを削除しますか？')) return;
    try {
      await api.superadmin.deletePickupItem(id);
      setItems(prev => prev.filter(x => x.id !== id));
    } catch (e: any) { alert(e.message); }
  }

  async function handleMoveUp(idx: number) {
    if (idx === 0) return;
    const a = items[idx - 1], b = items[idx];
    try {
      await Promise.all([
        api.superadmin.updatePickupItem(a.id, { sortOrder: b.sortOrder }),
        api.superadmin.updatePickupItem(b.id, { sortOrder: a.sortOrder }),
      ]);
      load();
    } catch (e: any) { alert(e.message); }
  }

  const typeLabel = (t: string) => t === 'tenant' ? '団体' : t === 'article' ? '記事' : 'タグ';
  const typeBadge = (t: string) => t === 'tenant' ? 'bg-green-100 text-green-700' : t === 'article' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700';

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <div className="bg-white border-b border-gray-200 px-4 sm:px-8 py-4 sm:py-5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-gray-900">COMIUピックアップ管理</h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">ポータルに掲載する団体・記事・タグのピックアップ</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/superadmin" className="text-sm text-gray-500 hover:text-gray-700">← 管理トップ</Link>
            <button
              onClick={() => setAdding(true)}
              className="bg-[#06C755] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#05a847] transition-colors"
            >
              ＋ 追加
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 space-y-4">
        {adding && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h2 className="font-semibold text-gray-900 mb-4">ピックアップを追加</h2>
            <div className="space-y-3">
              <div>
                <label className="text-sm text-gray-600 block mb-1">種別</label>
                <select
                  value={newType}
                  onChange={e => setNewType(e.target.value as 'tenant' | 'article' | 'tag')}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-full"
                >
                  <option value="tenant">団体（tenantId）</option>
                  <option value="article">記事（articleId）</option>
                  <option value="tag">タグ名</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-600 block mb-1">
                  {newType === 'tenant' ? '団体ID（UUID）' : newType === 'article' ? '記事ID（UUID）' : 'タグ名'}
                </label>
                <input
                  type="text"
                  value={newItemId}
                  onChange={e => setNewItemId(e.target.value)}
                  placeholder={newType === 'tag' ? 'e.g. バドミントン' : 'xxxxxxxx-xxxx-...'}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-full"
                />
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button onClick={() => setAdding(false)} className="px-4 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-100">キャンセル</button>
                <button onClick={handleAdd} className="px-4 py-2 rounded-lg text-sm font-medium bg-[#06C755] text-white hover:bg-[#05a847]">追加</button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <p className="text-gray-400 text-sm">読み込み中...</p>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400 text-sm">
            ピックアップ項目がありません
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item, idx) => (
              <div key={item.id} className={`bg-white rounded-xl border shadow-sm p-4 flex items-center gap-3 ${!item.active ? 'opacity-50' : 'border-gray-200'}`}>
                <div className="flex flex-col gap-1">
                  <button onClick={() => handleMoveUp(idx)} disabled={idx === 0} className="text-gray-300 hover:text-gray-600 disabled:opacity-20 text-xs">▲</button>
                </div>
                <span className="text-xs text-gray-400 w-6 text-right">{item.sortOrder}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${typeBadge(item.itemType)}`}>{typeLabel(item.itemType)}</span>
                <span className="font-mono text-sm text-gray-700 flex-1 truncate">{item.itemId ?? '-'}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${item.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                  {item.active ? '表示中' : '非表示'}
                </span>
                <button onClick={() => handleToggle(item)} className="text-xs text-gray-500 hover:underline">
                  {item.active ? '非表示' : '表示'}
                </button>
                <button onClick={() => handleDelete(item.id)} className="text-xs text-red-400 hover:underline">削除</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { api, CompetitorFeatureCategory, CompetitorFeatureDefinition } from '@/lib/api';

export default function FeatureDefinitionsPage() {
  const [categories, setCategories] = useState<CompetitorFeatureCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    api.superadmin.listFeatureCategories()
      .then(setCategories)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  if (loading) return <div className="p-6 text-gray-500">読み込み中...</div>;
  if (error) return <div className="p-6 text-red-600">{error}</div>;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">機能比較項目管理</h1>
      </div>

      <div className="space-y-6">
        {categories.map((cat, catIdx) => (
          <CategoryBlock key={cat.id} category={cat} catIdx={catIdx} total={categories.length} onSaved={load} />
        ))}
      </div>

      <div className="mt-6">
        <AddCategoryForm onSaved={load} />
      </div>
    </div>
  );
}

function CategoryBlock({
  category,
  catIdx,
  total,
  onSaved,
}: {
  category: CompetitorFeatureCategory;
  catIdx: number;
  total: number;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ slug: category.slug, label: category.label, sortOrder: category.sortOrder });
  const [addingDef, setAddingDef] = useState(false);

  async function handleUpdateCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.superadmin.updateFeatureCategory(category.id, editForm);
      setEditing(false);
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '更新に失敗しました');
    }
  }

  async function handleDeleteCategory() {
    if (!confirm(`カテゴリ「${category.label}」を削除しますか？配下の機能定義も削除されます。`)) return;
    try {
      await api.superadmin.deleteFeatureCategory(category.id);
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '削除に失敗しました');
    }
  }

  async function moveCategory(direction: 'up' | 'down') {
    const newOrder = direction === 'up' ? category.sortOrder - 1 : category.sortOrder + 1;
    try {
      await api.superadmin.updateFeatureCategory(category.id, { sortOrder: newOrder });
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '更新に失敗しました');
    }
  }

  return (
    <div className="bg-white rounded-xl border">
      <div className="flex items-center justify-between px-6 py-4 border-b bg-gray-50 rounded-t-xl">
        {editing ? (
          <form onSubmit={handleUpdateCategory} className="flex items-center gap-3 flex-1">
            <input value={editForm.slug} onChange={(e) => setEditForm((f) => ({ ...f, slug: e.target.value }))} placeholder="slug" className="border rounded px-2 py-1 text-sm w-32" />
            <input value={editForm.label} onChange={(e) => setEditForm((f) => ({ ...f, label: e.target.value }))} placeholder="ラベル" className="border rounded px-2 py-1 text-sm w-40" />
            <input type="number" value={editForm.sortOrder} onChange={(e) => setEditForm((f) => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))} className="border rounded px-2 py-1 text-sm w-20" />
            <button type="submit" className="bg-indigo-600 text-white px-3 py-1 rounded text-sm">保存</button>
            <button type="button" onClick={() => setEditing(false)} className="border px-3 py-1 rounded text-sm text-gray-600">キャンセル</button>
          </form>
        ) : (
          <div className="flex items-center gap-3">
            <span className="font-medium">{category.label}</span>
            <span className="text-xs text-gray-400">{category.slug}</span>
            <span className="text-xs text-gray-400">順:{category.sortOrder}</span>
          </div>
        )}
        <div className="flex gap-1 ml-4">
          <button disabled={catIdx === 0} onClick={() => moveCategory('up')} className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30">↑</button>
          <button disabled={catIdx === total - 1} onClick={() => moveCategory('down')} className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30">↓</button>
          <button onClick={() => setEditing(!editing)} className="text-sm text-indigo-600 hover:underline px-2">編集</button>
          <button onClick={handleDeleteCategory} className="text-sm text-red-500 hover:underline px-2">削除</button>
        </div>
      </div>

      <div className="divide-y">
        {category.definitions.map((def, defIdx) => (
          <DefinitionRow
            key={def.id}
            definition={def}
            category={category}
            defIdx={defIdx}
            total={category.definitions.length}
            onSaved={onSaved}
          />
        ))}
        {category.definitions.length === 0 && (
          <div className="px-6 py-4 text-sm text-gray-400">機能定義がありません</div>
        )}
      </div>

      <div className="px-6 py-3 border-t bg-gray-50 rounded-b-xl">
        {!addingDef ? (
          <button onClick={() => setAddingDef(true)} className="text-sm text-indigo-600 hover:underline">+ 機能定義を追加</button>
        ) : (
          <AddDefinitionForm categoryId={category.id} onSaved={() => { setAddingDef(false); onSaved(); }} onCancel={() => setAddingDef(false)} />
        )}
      </div>
    </div>
  );
}

function DefinitionRow({
  definition,
  category,
  defIdx,
  total,
  onSaved,
}: {
  definition: CompetitorFeatureDefinition;
  category: CompetitorFeatureCategory;
  defIdx: number;
  total: number;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    key: definition.key,
    label: definition.label,
    description: definition.description ?? '',
    sortOrder: definition.sortOrder,
  });

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.superadmin.updateFeatureDefinition(definition.id, {
        key: editForm.key,
        label: editForm.label,
        description: editForm.description,
        sortOrder: editForm.sortOrder,
      });
      setEditing(false);
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '更新に失敗しました');
    }
  }

  async function handleDelete() {
    if (!confirm(`「${definition.label}」を削除しますか？`)) return;
    try {
      await api.superadmin.deleteFeatureDefinition(definition.id);
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '削除に失敗しました');
    }
  }

  async function move(direction: 'up' | 'down') {
    const newOrder = direction === 'up' ? definition.sortOrder - 1 : definition.sortOrder + 1;
    try {
      await api.superadmin.updateFeatureDefinition(definition.id, { sortOrder: newOrder });
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '更新に失敗しました');
    }
  }

  if (editing) {
    return (
      <form onSubmit={handleUpdate} className="flex items-center gap-3 px-6 py-3 bg-blue-50">
        <input value={editForm.key} onChange={(e) => setEditForm((f) => ({ ...f, key: e.target.value }))} placeholder="key" className="border rounded px-2 py-1 text-sm w-32" />
        <input value={editForm.label} onChange={(e) => setEditForm((f) => ({ ...f, label: e.target.value }))} placeholder="ラベル" className="border rounded px-2 py-1 text-sm w-32" />
        <input value={editForm.description} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} placeholder="説明" className="border rounded px-2 py-1 text-sm flex-1" />
        <input type="number" value={editForm.sortOrder} onChange={(e) => setEditForm((f) => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))} className="border rounded px-2 py-1 text-sm w-16" />
        <button type="submit" className="bg-indigo-600 text-white px-3 py-1 rounded text-sm">保存</button>
        <button type="button" onClick={() => setEditing(false)} className="border px-3 py-1 rounded text-sm text-gray-600">キャンセル</button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-4 px-6 py-3 hover:bg-gray-50">
      <div className="flex gap-0.5">
        <button disabled={defIdx === 0} onClick={() => move('up')} className="p-0.5 text-gray-300 hover:text-gray-600 disabled:opacity-20 text-xs">↑</button>
        <button disabled={defIdx === total - 1} onClick={() => move('down')} className="p-0.5 text-gray-300 hover:text-gray-600 disabled:opacity-20 text-xs">↓</button>
      </div>
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium">{definition.label}</span>
        <span className="text-xs text-gray-400 ml-2">{definition.key}</span>
        {definition.description && <span className="text-xs text-gray-500 ml-2">— {definition.description}</span>}
      </div>
      <span className="text-xs text-gray-400">{category.label}</span>
      <div className="flex gap-2">
        <button onClick={() => setEditing(true)} className="text-xs text-indigo-600 hover:underline">編集</button>
        <button onClick={handleDelete} className="text-xs text-red-500 hover:underline">削除</button>
      </div>
    </div>
  );
}

function AddDefinitionForm({
  categoryId,
  onSaved,
  onCancel,
}: {
  categoryId: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({ key: '', label: '', description: '', sortOrder: 0 });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.superadmin.createFeatureDefinition(categoryId, {
        key: form.key,
        label: form.label,
        description: form.description || undefined,
        sortOrder: form.sortOrder,
      });
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-3">
      <input required value={form.key} onChange={(e) => setForm((f) => ({ ...f, key: e.target.value }))} placeholder="key (例: homepage)" className="border rounded px-2 py-1 text-sm w-36" />
      <input required value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="ラベル (例: ホームページ)" className="border rounded px-2 py-1 text-sm w-36" />
      <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="説明（任意）" className="border rounded px-2 py-1 text-sm flex-1" />
      <input type="number" value={form.sortOrder} onChange={(e) => setForm((f) => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))} className="border rounded px-2 py-1 text-sm w-16" />
      <button type="submit" disabled={saving} className="bg-indigo-600 text-white px-3 py-1 rounded text-sm hover:bg-indigo-700 disabled:opacity-50">{saving ? '...' : '追加'}</button>
      <button type="button" onClick={onCancel} className="border px-3 py-1 rounded text-sm text-gray-600">キャンセル</button>
    </form>
  );
}

function AddCategoryForm({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ slug: '', label: '', sortOrder: 0 });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.superadmin.createFeatureCategory({ slug: form.slug, label: form.label, sortOrder: form.sortOrder });
      setForm({ slug: '', label: '', sortOrder: 0 });
      setOpen(false);
      onSaved();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full border-2 border-dashed border-gray-300 rounded-xl py-3 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-600">
        + カテゴリを追加
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl border p-6 space-y-4">
      <h3 className="font-medium">新規カテゴリ追加</h3>
      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">スラッグ *</label>
          <input required pattern="[a-z0-9-]+" value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))} placeholder="payment" className="w-full border rounded px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">ラベル *</label>
          <input required value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="決済" className="w-full border rounded px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">並び順</label>
          <input type="number" value={form.sortOrder} onChange={(e) => setForm((f) => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))} className="w-full border rounded px-2 py-1.5 text-sm" />
        </div>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="bg-indigo-600 text-white px-4 py-2 rounded text-sm hover:bg-indigo-700 disabled:opacity-50">{saving ? '保存中...' : 'カテゴリを作成'}</button>
        <button type="button" onClick={() => setOpen(false)} className="border px-4 py-2 rounded text-sm text-gray-600">キャンセル</button>
      </div>
    </form>
  );
}

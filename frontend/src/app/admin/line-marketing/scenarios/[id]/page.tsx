'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { LineScenario } from '@/lib/api';
import ScenarioForm from '../ScenarioForm';

type CustomQ = { id: string; label: string; type: string; options?: string[] };

export default function EditScenarioPage() {
  const params = useParams();
  const id = params?.id as string;
  const [scenario, setScenario] = useState<LineScenario | null>(null);
  const [profileQuestions, setProfileQuestions] = useState<CustomQ[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    Promise.all([
      api.lineMarketing.getScenario(id),
      api.tenant.get(),
    ]).then(([s, t]) => {
      setScenario(s);
      const qs = (t as unknown as { customProfileQuestions?: CustomQ[] }).customProfileQuestions;
      if (Array.isArray(qs)) setProfileQuestions(qs);
    }).catch((e) => {
      setError((e as Error)?.message ?? '読み込み失敗');
    }).finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-3">
        {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-gray-100" />)}
      </div>
    );
  }

  if (error || !scenario) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || 'シナリオが見つかりません'}
        </div>
      </div>
    );
  }

  return <ScenarioForm initial={scenario} profileQuestions={profileQuestions} />;
}

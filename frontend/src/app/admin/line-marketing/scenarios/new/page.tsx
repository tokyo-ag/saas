'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import ScenarioForm from '../ScenarioForm';

type CustomQ = { id: string; label: string; type: string; options?: string[] };

export default function NewScenarioPage() {
  const [profileQuestions, setProfileQuestions] = useState<CustomQ[]>([]);

  useEffect(() => {
    api.tenant.get().then((t) => {
      const qs = (t as unknown as { customProfileQuestions?: CustomQ[] }).customProfileQuestions;
      if (Array.isArray(qs)) setProfileQuestions(qs);
    }).catch(() => {});
  }, []);

  return <ScenarioForm profileQuestions={profileQuestions} />;
}

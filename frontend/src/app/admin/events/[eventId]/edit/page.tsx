'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, Event } from '@/lib/api';
import EventForm from '@/components/admin/EventForm';

export default function EditEventPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const router = useRouter();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.events.get(eventId)
      .then(setEvent)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [eventId]);

  if (loading) return <div className="text-gray-400 py-12 text-center">読み込み中...</div>;
  if (!event) return <div className="text-red-500 py-12 text-center">イベントが見つかりません</div>;
  if (event.collabReadOnly) {
    return (
      <div>
        <h2 className="text-2xl font-bold text-gray-900 mb-6">参加費・決済設定</h2>
        <EventForm initial={event} collabPaymentOnly onSaved={() => router.push(`/admin/events/${eventId}`)} onCancel={() => router.push(`/admin/events/${eventId}`)} />
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">イベントを編集</h2>
      <EventForm initial={event} onSaved={() => router.push(`/admin/events/${eventId}`)} />
    </div>
  );
}

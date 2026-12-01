'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, PayInfo } from '@/lib/api';

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  });
}

export default function PayCompletePage() {
  const { reservationId } = useParams<{ reservationId: string }>();
  const [info, setInfo] = useState<PayInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!reservationId) return;
    api.public.payInfo(reservationId)
      .then(setInfo)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [reservationId]);

  if (loading) {
    return (
      <div style={styles.container}>
        <p style={styles.muted}>読み込み中...</p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.checkmark}>✓</div>
        <h1 style={styles.heading}>事前決済が完了しました</h1>
        {info && (
          <>
            <p style={styles.eventTitle}>{info.eventTitle}</p>
            <p style={styles.meta}>{formatDate(info.heldAt)}</p>
            <div style={styles.amountBox}>
              <span style={styles.amountLabel}>お支払い金額</span>
              <span style={styles.amount}>¥{info.amount.toLocaleString()}</span>
            </div>
          </>
        )}
        <p style={styles.note}>
          当日受付でお名前をお伝えください。
          <br />
          ご参加をお待ちしています！
        </p>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#f5f5f5',
    padding: '24px 16px',
  },
  card: {
    background: '#fff',
    borderRadius: 16,
    padding: '32px 24px',
    maxWidth: 420,
    width: '100%',
    boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
    textAlign: 'center',
  },
  checkmark: {
    width: 64,
    height: 64,
    borderRadius: '50%',
    background: '#d1fae5',
    color: '#065f46',
    fontSize: 32,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto 20px',
  },
  heading: {
    fontSize: 20,
    fontWeight: 700,
    color: '#111',
    marginBottom: 16,
  },
  eventTitle: {
    fontSize: 16,
    fontWeight: 600,
    color: '#333',
    marginBottom: 4,
  },
  meta: {
    fontSize: 13,
    color: '#777',
    marginBottom: 20,
  },
  amountBox: {
    background: '#f9fafb',
    borderRadius: 10,
    padding: '14px 20px',
    marginBottom: 24,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountLabel: {
    fontSize: 13,
    color: '#555',
  },
  amount: {
    fontSize: 20,
    fontWeight: 700,
    color: '#111',
  },
  note: {
    fontSize: 13,
    color: '#777',
    lineHeight: 1.8,
  },
  muted: {
    color: '#888',
    fontSize: 15,
  },
};

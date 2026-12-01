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

export default function PayPage() {
  const { reservationId } = useParams<{ reservationId: string }>();
  const [info, setInfo] = useState<PayInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!reservationId) return;
    api.public.payInfo(reservationId)
      .then(setInfo)
      .catch(() => setError('予約情報の取得に失敗しました'))
      .finally(() => setLoading(false));
  }, [reservationId]);

  async function handlePay() {
    if (!reservationId) return;
    setPaying(true);
    try {
      const { url } = await api.public.payCheckout(reservationId);
      window.location.href = url;
    } catch {
      setError('決済の準備に失敗しました。しばらくしてもう一度お試しください。');
      setPaying(false);
    }
  }

  if (loading) {
    return (
      <div style={styles.container}>
        <p style={styles.muted}>読み込み中...</p>
      </div>
    );
  }

  if (error || !info) {
    return (
      <div style={styles.container}>
        <p style={styles.errorText}>{error ?? '予約が見つかりません'}</p>
      </div>
    );
  }

  if (info.paidAt) {
    return (
      <div style={styles.container}>
        <div style={styles.card}>
          <div style={styles.badge}>支払済み</div>
          <h1 style={styles.title}>{info.eventTitle}</h1>
          <p style={styles.meta}>{formatDate(info.heldAt)}</p>
          <p style={styles.muted}>事前決済は完了しています。当日お会いしましょう！</p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <p style={styles.tenantName}>{info.tenantName}</p>
        <h1 style={styles.title}>{info.eventTitle}</h1>
        <p style={styles.meta}>{formatDate(info.heldAt)}</p>

        <div style={styles.amountBox}>
          <span style={styles.amountLabel}>事前決済額</span>
          <span style={styles.amount}>¥{info.amount.toLocaleString()}</span>
        </div>

        {error && <p style={styles.errorText}>{error}</p>}

        <button
          style={{ ...styles.payBtn, ...(paying ? styles.payBtnDisabled : {}) }}
          onClick={handlePay}
          disabled={paying}
        >
          {paying ? '処理中...' : 'Stripeで支払う'}
        </button>

        <p style={styles.note}>
          当日払いを希望する場合はそのままイベントにご参加ください。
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
  badge: {
    display: 'inline-block',
    background: '#d1fae5',
    color: '#065f46',
    borderRadius: 99,
    padding: '4px 14px',
    fontSize: 13,
    fontWeight: 600,
    marginBottom: 16,
  },
  tenantName: {
    fontSize: 13,
    color: '#888',
    marginBottom: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: 700,
    marginBottom: 8,
    color: '#111',
  },
  meta: {
    fontSize: 14,
    color: '#555',
    marginBottom: 24,
  },
  amountBox: {
    background: '#f9fafb',
    borderRadius: 10,
    padding: '16px 20px',
    marginBottom: 24,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountLabel: {
    fontSize: 14,
    color: '#555',
  },
  amount: {
    fontSize: 24,
    fontWeight: 700,
    color: '#111',
  },
  payBtn: {
    display: 'block',
    width: '100%',
    padding: '14px',
    background: '#6366f1',
    color: '#fff',
    border: 'none',
    borderRadius: 10,
    fontSize: 16,
    fontWeight: 600,
    cursor: 'pointer',
    marginBottom: 16,
  },
  payBtnDisabled: {
    background: '#a5b4fc',
    cursor: 'not-allowed',
  },
  note: {
    fontSize: 12,
    color: '#999',
    lineHeight: 1.6,
  },
  muted: {
    color: '#888',
    fontSize: 15,
  },
  errorText: {
    color: '#dc2626',
    fontSize: 14,
    marginBottom: 16,
  },
};

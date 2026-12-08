'use client';
import { useState, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';

const BG = '#0D0B17';
const GOLD = '#C9A84C';
const GOLD_LIGHT = '#E8C97A';
const TEXT = '#F0EEF8';
const TEXT_MUTED = '#5E5A72';
const BORDER = '#28243A';

const NAV_ITEMS = [
  { en: 'Events', ja: 'イベント・予約', href: '#reserve' },
  { en: 'Journal', ja: '活動実績・ブログ', href: '#activity' },
  { en: 'About us', ja: 'F-ONEについて', href: '#about' },
  { en: 'FAQ', ja: 'よくある質問', href: '#faq' },
  { en: 'Reviews', ja: '参加者の声', href: '#reviews' },
];

type Props = {
  logoUrl: string | null;
  tenantName: string;
  canonicalCode: string;
  lineHref: string | null;
};

export function FoneNavMenu({ logoUrl, tenantName, canonicalCode, lineHref }: Props) {
  const [open, setOpen] = useState(false);

  const close = useCallback(() => setOpen(false), []);

  const handleNavClick = useCallback(
    (href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      close();
      // small delay so the overlay animates away before scroll
      setTimeout(() => {
        const id = href.replace('#', '');
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    },
    [close],
  );

  return (
    <>
      {/* Top bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 20px',
          height: 52,
        }}
      >
        <Link
          href={`/clubs/${canonicalCode}/ibento-komyuniti-f-one`}
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center' }}
        >
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt={tenantName}
              width={96}
              height={32}
              priority
              style={{ objectFit: 'contain', height: 32, width: 'auto', maxWidth: 120 }}
            />
          ) : (
            <span style={{ fontSize: 18, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT }}>
              F→ONE
            </span>
          )}
        </Link>
        <button
          onClick={() => setOpen(true)}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          aria-label="メニューを開く"
        >
          <svg width="22" height="18" viewBox="0 0 22 18" fill="none" aria-hidden="true">
            <line y1="1" x2="22" y2="1" stroke="white" strokeWidth="2" strokeLinecap="round" />
            <line y1="9" x2="22" y2="9" stroke="white" strokeWidth="2" strokeLinecap="round" />
            <line y1="17" x2="22" y2="17" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Overlay */}
      {open && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            background: BG,
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
          }}
        >
          {/* Overlay header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 20px',
              height: 52,
              borderBottom: `1px solid ${BORDER}`,
              flexShrink: 0,
            }}
          >
            <Link
              href={`/clubs/${canonicalCode}/ibento-komyuniti-f-one`}
              onClick={close}
              style={{ textDecoration: 'none', display: 'flex', alignItems: 'center' }}
            >
              {logoUrl ? (
                <Image
                  src={logoUrl}
                  alt={tenantName}
                  width={96}
                  height={32}
                  style={{ objectFit: 'contain', height: 32, width: 'auto', maxWidth: 120 }}
                />
              ) : (
                <span style={{ fontSize: 18, fontWeight: 900, letterSpacing: '0.08em', color: GOLD_LIGHT }}>
                  F→ONE
                </span>
              )}
            </Link>
            <button
              onClick={close}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label="メニューを閉じる"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <line x1="2" y1="2" x2="18" y2="18" stroke="white" strokeWidth="2" strokeLinecap="round" />
                <line x1="18" y1="2" x2="2" y2="18" stroke="white" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          {/* Nav links */}
          <div style={{ padding: '8px 24px 48px', flex: 1 }}>
            {NAV_ITEMS.map(({ en, ja, href }) => (
              <a
                key={en}
                href={href}
                onClick={handleNavClick(href)}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  padding: '22px 0',
                  borderBottom: `1px solid ${BORDER}`,
                  textDecoration: 'none',
                }}
              >
                <span>
                  <span
                    style={{
                      fontSize: 26,
                      fontWeight: 900,
                      letterSpacing: '0.03em',
                      color: TEXT,
                      lineHeight: 1,
                      display: 'block',
                      marginBottom: 4,
                    }}
                  >
                    {en}
                  </span>
                  <span style={{ fontSize: 11, color: TEXT_MUTED, display: 'block' }}>{ja}</span>
                </span>
              </a>
            ))}

            {lineHref && (
              <div style={{ marginTop: 32, paddingTop: 32, borderTop: `1px solid ${BORDER}` }}>
                <a
                  href={lineHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={close}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: GOLD,
                    color: '#000',
                    fontWeight: 700,
                    fontSize: 14,
                    letterSpacing: '0.05em',
                    padding: '16px 32px',
                    borderRadius: 2,
                    textDecoration: 'none',
                  }}
                >
                  参加方法はこちら
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

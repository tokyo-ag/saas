'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api, API_URL, LiffEvent, LiffProfile, LiffReservation, LiffTenant, setLiffToken, formatEventSchedule, genderCapacityStatus } from '@/lib/api';
import { SITE_URL, isInLineInAppBrowser } from '@/lib/config';
import { imgUrl } from '@/lib/imgUrl';
import { getDefaultEventImage } from '@/lib/defaultImages';
import {
  initLiff,
  getLiffProfile,
  checkFriendship,
  liff,
  getInitError,
  loginIfNeeded,
  loginWithRedirect,
  currentRedirectUri,
  redirectToLiffApp,
  hasRecentLoginAttempt,
  isLiffLoggedIn,
  syncLiffApiToken,
  clearLiffSdkState,
} from '@/lib/liff';
import { useLiffTheme, hexToRgba, readableTextColor, isLightHexColor } from '@/components/liff/LiffThemeProvider';
import { LiffToast } from '@/components/liff/LiffToast';

const STATUS_LABEL: Record<string, string> = {
  pending_approval: '承認待ち',
  reserved: '予約済み',
  attended: '参加済み',
  waitlisted: '満席（未確定）',
  waiting_payment: '支払待ち',
};

// auth状態を3値で管理
type AuthStatus = 'loading' | 'error' | 'ok';

function isLineAuthErrorMessage(message: string): boolean {
  return (
    message.includes('LINEトークン') ||
    message.includes('LIFF認証') ||
    message.includes('Unauthorized')
  );
}

// リマインド文中のURLをタップできるリンクに変換する
const URL_RE = /(https?:\/\/[^\s]+)/g;
function linkifyText(text: string) {
  return text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline break-all text-blue-600">
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function ReservePageInner() {
  const { tenantId, eventId } = useParams<{ tenantId: string; eventId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const theme = useLiffTheme();
  const accentColor = theme.accentColor;
  // カード背景が白いため、テナントのアクセントカラーが白系だと塗りつぶしボタンが
  // 背景に同化して見えなくなる。その場合は濃色にフォールバックする。
  const solidAccentColor = isLightHexColor(accentColor) ? '#111827' : accentColor;
  const isAutoReserve = searchParams.get('auto') === '1';
  const autoSubmitTriggeredRef = useRef(false);
  const submitInFlightRef = useRef(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState('');
  const [loadingTooLong, setLoadingTooLong] = useState(false);
  const [event, setEvent] = useState<LiffEvent | null>(null);
  const [tenant, setTenant] = useState<LiffTenant | null>(null);
  const [lineUserId, setLineUserId] = useState('');
  const [liffProfile, setLiffProfile] = useState<{ displayName: string; pictureUrl?: string } | null>(null);
  const [profile, setProfile] = useState<LiffProfile | null>(null);
  const [isFriend, setIsFriend] = useState<boolean | null>(null);
  const [loginRequired, setLoginRequired] = useState(false);
  const [showLoginToast, setShowLoginToast] = useState(false);
  const isPastEvent = event ? new Date(event.endAt ?? event.heldAt).getTime() < Date.now() : false;
  const isClosed = event ? event.status === 'closed' || isPastEvent : false;

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [myReservation, setMyReservation] = useState<LiffReservation | null>(null);
  // 'both' paymentTiming 時の支払い方法選択
  const [paymentChoice, setPaymentChoice] = useState<'advance' | 'door' | null>(null);
  const [reservationMessageText, setReservationMessageText] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);

  const requiresLevel = event?.levelEnabled;
  const requireName = tenant?.requireName !== false;
  const requireGrade = tenant?.requireGrade !== false;
  const requireGender = tenant?.requireGender !== false;
  const hasProfile = !!(
    (!requireName || profile?.name) &&
    (!requireGrade || profile?.grade) &&
    (!requireGender || profile?.gender) &&
    (!requiresLevel || profile?.level)
  );
  const effectiveActionStyle = event?.reserveActionStyle || tenant?.reserveActionStyle;
  const isLineMode = effectiveActionStyle === 'line' && !!tenant?.reserveLineUrl;

  function restartLineAuth() {
    setError('LINE認証を更新しています。画面が切り替わらない場合は、LINEからもう一度開き直してください。');
    setAuthError('');
    localStorage.removeItem('liff-login-tried');
    localStorage.setItem(
      'liff-pending-redirect',
      JSON.stringify({ url: currentRedirectUri(), expires: Date.now() + 10 * 60 * 1000 }),
    );
    setLiffToken(null);
    // 古いLIFFセッション状態が残っていると、同じ初期化失敗を繰り返すため
    // 再試行のたびに必ずクリアする。
    clearLiffSdkState();

    if (liff.isInClient()) {
      window.location.reload();
      return;
    }

    try {
      if (isLiffLoggedIn()) liff.logout();
    } catch {
      // ignore
    }
    // liff.line.me経由だとLINEアプリを強制的に開こうとするため、
    // ブラウザ内で完結するliff.login()を優先する。
    try {
      loginWithRedirect();
    } catch {
      if (!redirectToLiffApp()) window.location.reload();
    }
  }

  useEffect(() => {
    // Next.jsのApp Routerは同じルート内でパラメータ（eventId）だけが変わる遷移では
    // コンポーネントを再マウントしない。そのため、この効果を「前のイベント用に開始した
    // 非同期処理の続き」が新しいイベントの画面に対して誤発火しないよう、cancelledで
    // 確実にガードする。また、前のイベントの表示が一瞬残って見える（文字化けのように
    // 見える）のを防ぐため、開始時点で表示系のstateを即座にリセットする。
    let cancelled = false;
    setAuthStatus('loading');
    setAuthError('');
    setLoadingTooLong(false);
    setEvent(null);
    setMyReservation(null);
    setReservationMessageText('');
    setError('');
    setIsFriend(null);

    // 8秒後にロード長引きメッセージを表示
    const slowTimer = window.setTimeout(() => {
      if (!cancelled) setLoadingTooLong(true);
    }, 8000);

    // 30秒後にタイムアウトエラー
    const hardTimer = window.setTimeout(() => {
      if (!cancelled) {
        setAuthError('読み込みがタイムアウトしました。通信環境を確認してもう一度お試しください。');
        setAuthStatus('error');
      }
    }, 30000);

    async function init() {
      // このページは/e/{tenantCode}のSEO一覧からLINE認証込みで直接開かれる入口にもなるため、
      // LIFFホーム経由と同様にここでも外部アクセスを記録する。
      api.liff.recordAccess(tenantId).catch(() => {});
      const tenantInfo = await api.liff.tenant(tenantId).catch(() => null);
      if (cancelled) return;
      if (tenantInfo) setTenant(tenantInfo);
      const preloadedEvent = await api.liff.event(tenantId, eventId).catch(() => null);
      if (cancelled) return;
      const effectiveActionStyle = preloadedEvent?.reserveActionStyle || tenantInfo?.reserveActionStyle;

      // LINE直通イベント/テナントはLIFFログイン自体が不要。認証なしで詳細だけ見せて、
      // 最後のボタンでLINEに送る。
      if (effectiveActionStyle === 'line' && tenantInfo?.reserveLineUrl) {
        if (preloadedEvent) setEvent(preloadedEvent);
        setIsFriend(true);
        setAuthStatus('ok');
        return;
      }

      // ── Step 1: LIFF初期化 ──
      // tenantInfoのliffIdを渡すことでgetLiffId()の二重fetchを避ける
      const initOk = await initLiff(tenantInfo?.liffId ?? undefined);
      if (cancelled) return;

      if (!initOk) {
        // LINEアプリ外（Android Chrome Custom Tabs等）でのliff.init()失敗は
        // liff.line.meで開き直すと解決することが多い。1回だけ自動でリダイレクトを試みる。
        // Android CCTはバックグラウンドで殺されるとsessionStorageが消えるため、
        // 2分TTL付きlocalStorageで制御する（sessionStorageだと無限ループになる）。
        if (!isInLineInAppBrowser()) {
          const STEP1_REDIRECT_KEY = 'liff-step1-redirected';
          const STEP1_TTL_MS = 2 * 60 * 1000;
          const existing = (() => {
            try {
              const raw = localStorage.getItem(STEP1_REDIRECT_KEY);
              if (!raw) return null;
              const { ts } = JSON.parse(raw) as { ts: number };
              return Date.now() - ts < STEP1_TTL_MS ? ts : null;
            } catch { return null; }
          })();
          if (existing === null) {
            try { localStorage.setItem(STEP1_REDIRECT_KEY, JSON.stringify({ ts: Date.now() })); } catch { /* ignore */ }
            if (redirectToLiffApp()) return;
          }
          try { localStorage.removeItem(STEP1_REDIRECT_KEY); } catch { /* ignore */ }
        }
        setAuthError(`Step1: ${getInitError() ?? '不明'}`);
        setAuthStatus('error');
        return;
      }

      // ── Step 2: ログイン確認 ──
      try {
        if (!isLiffLoggedIn()) {
          if (liff.isInClient()) {
            // LINEアプリ内で未認証 = LIFF設定エラー。
            // liff.login()を呼ぶとDISCOVERタブ→ループになるので呼ばない。
            setAuthError('Step2: LINEアプリ内で未認証（LIFF設定確認要）');
            setAuthStatus('error');
            return;
          }

          const alreadyTried = hasRecentLoginAttempt();
          const loggedIn = await loginIfNeeded();
          if (cancelled) return;
          if (!loggedIn) {
            if (!alreadyTried) {
              // loginWithRedirect()を呼んでリダイレクト中 → ページ遷移まで
              // authStatus='loading'を維持し、一瞬エラー画面が見えるのを防ぐ
              return;
            }
            setLoginRequired(true);
            setAuthError(
              'LINEログインが完了できませんでした。Safariなどのブラウザで直接開いている場合、LINEアプリ内でこのリンクを開き直してください。'
            );
            setAuthStatus('error');
            return;
          }
        }
      } catch (e) {
        if (cancelled) return;
        setAuthError(`Step2-catch: ${e instanceof Error ? e.message : String(e)}`);
        setAuthStatus('error');
        return;
      }

      // 認証成功 → ループ防止フラグをクリア（直前にログインを試みていた＝今回新規にログインできた合図）
      if (localStorage.getItem('liff-login-tried')) {
        setShowLoginToast(true);
        setTimeout(() => setShowLoginToast(false), 2000);
      }
      localStorage.removeItem('liff-login-tried');
      localStorage.removeItem('liff-pending-redirect');

      // ── Step 3: userId + LINEプロフィール取得 ──
      let uid = '';
      try {
        const lp = await getLiffProfile();
        if (cancelled) return;
        uid = lp?.userId ?? '';
        if (lp) setLiffProfile({ displayName: lp.displayName, pictureUrl: lp.pictureUrl });
      } catch (e) {
        if (cancelled) return;
        setAuthError(`Step3: ${e instanceof Error ? e.message : String(e)}`);
        setAuthStatus('error');
        return;
      }
      if (!uid) {
        setAuthError('Step3: userIdが空');
        setAuthStatus('error');
        return;
      }
      setLineUserId(uid);

      // ── Step 4: データ取得 ──
      const [ev, prof, myRes] = await Promise.allSettled([
        preloadedEvent ? Promise.resolve(preloadedEvent) : api.liff.event(tenantId, eventId),
        api.liff.profile(tenantId),
        api.liff.myReservation(tenantId, eventId).catch(() => null),
      ]);
      if (cancelled) return;
      if (ev.status === 'fulfilled') setEvent(ev.value);
      if (prof.status === 'fulfilled') {
        setProfile(prof.value);
      } else {
        const msg = prof.reason instanceof Error ? prof.reason.message : String(prof.reason);
        if (isLineAuthErrorMessage(msg)) {
          // トークンが一時的に古い可能性があるので、取り直して一度だけ再試行する。
          // それでも失敗する場合のみ再認証（ログイン画面）に進む＝二重ログイン要求を避ける。
          syncLiffApiToken();
          const retryProf = await api.liff.profile(tenantId).catch(() => null);
          if (cancelled) return;
          if (retryProf) {
            setProfile(retryProf);
          } else {
            restartLineAuth();
            return;
          }
        } else {
          const isNotFound = (prof.reason as Error & { status?: number })?.status === 404;
          if (isNotFound) {
            // 本当に初回でプロフィールが無い場合（404）はnullのまま進める。
            setProfile(null);
          } else {
            // 500等のサーバーエラーをプロフィール未入力と誤判定してプロフィールページへ
            // 誘導しないよう、認証エラーに準じてエラー画面に切り替える。
            setAuthError('プロフィールの取得に失敗しました。もう一度お試しください。');
            setAuthStatus('error');
            return;
          }
        }
      }
      if (myRes.status === 'fulfilled') setMyReservation(myRes.value);

      // イベント予約は必ず公式LINEの友だちであることを要求する。過去にプロフィールを
      // 入力済みでも、その後に友だちを解除していれば予約させない（毎回チェックする）。
      const tenantLineId = tenantInfo?.lineChannelId ?? null;
      if (tenantLineId) {
        const friend = await checkFriendship();
        if (cancelled) return;
        setIsFriend(friend);
      } else {
        setIsFriend(true);
      }

      setAuthStatus('ok');
    }
    init().finally(() => {
      window.clearTimeout(slowTimer);
      window.clearTimeout(hardTimer);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
      window.clearTimeout(hardTimer);
    };
  }, [tenantId, eventId]);

  // 予約確定後（または既に予約済みで再訪した場合）、予約完了時と同じ案内をその場で見せる。
  useEffect(() => {
    const status = myReservation?.status;
    if (!lineUserId || (status !== 'reserved' && status !== 'attended')) {
      setReservationMessageText('');
      return;
    }
    api.liff.reservationPreview(tenantId, eventId)
      .then((r) => setReservationMessageText(r.text))
      .catch(() => setReservationMessageText(''));
  }, [myReservation?.status, tenantId, eventId, lineUserId]);

  // プロフィール未入力ならマイページへ誘導し、入力後にこのページへ戻ってきてもらう
  useEffect(() => {
    if (authStatus !== 'ok' || isFriend !== true || !lineUserId) return;
    if (!hasProfile) {
      const returnTo = `/liff/${tenantId}/events/${eventId}/reserve${isAutoReserve ? '?auto=1' : ''}`;
      router.replace(`/liff/${tenantId}/profile?returnTo=${encodeURIComponent(returnTo)}`);
    }
  }, [authStatus, isFriend, lineUserId, hasProfile, isAutoReserve, tenantId, eventId, router]);

  // SEOページの「予約する」を経由した場合（auto=1）は、確認画面を挟まず自動で予約を確定する
  useEffect(() => {
    if (!isAutoReserve || autoSubmitTriggeredRef.current) return;
    if (authStatus !== 'ok' || isFriend !== true || !hasProfile || isLineMode || isClosed) return;
    if (myReservation || submitting) return;
    autoSubmitTriggeredRef.current = true;
    submit();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAutoReserve, authStatus, isFriend, hasProfile, isLineMode, isClosed, myReservation, submitting, submit]);

  function copyInviteLink() {
    if (!event) return;
    const schedule = formatEventSchedule(event.heldAt, event.endAt);
    const url = `${SITE_URL}/e/${tenantId}/${eventId}`;
    navigator.clipboard.writeText(`${schedule}、簡単予約 ${url}`).then(() => {
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2000);
    });
  }

  async function submit() {
    if (!lineUserId || !hasProfile || submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setError('');
    setSubmitting(true);
    try {
      syncLiffApiToken();
      // 'both' の場合、選択が必要
      if (event?.paymentTiming === 'both' && !paymentChoice) {
        setError('支払い方法を選択してください');
        setSubmitting(false);
        return;
      }
      const body = {
        eventId,
        ...(profile?.name && { name: profile.name }),
        ...(profile?.grade && { grade: profile.grade }),
        ...(profile?.gender && { gender: profile.gender }),
        ...(profile?.level && { level: profile.level }),
        ...(profile?.comment && { comment: profile.comment }),
        ...(liffProfile?.displayName && { lineDisplayName: liffProfile.displayName }),
        ...(liffProfile?.pictureUrl && { linePictureUrl: liffProfile.pictureUrl }),
        ...(event?.paymentTiming === 'both' && paymentChoice ? { paymentChoice } : {}),
      };
      const result = await api.liff.reserve(tenantId, body);
      // 予約成功時はリダイレクトループ防止のためlocalStorageを必ずクリア
      localStorage.removeItem('liff-pending-redirect');
      localStorage.removeItem('liff-login-tried');
      if (result.stripeCheckoutUrl) {
        window.location.href = result.stripeCheckoutUrl;
        return;
      }
      if (result.status === 'waiting_payment') {
        setError('Payment checkout is unavailable.');
        return;
      }
      setMyReservation({
        id: result.id,
        status: result.status,
        waitlistOrder: result.waitlistOrder,
        reservedAt: new Date().toISOString(),
        alreadyReserved: result.alreadyReserved,
      });
      return;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '予約に失敗しました';
      if (isLineAuthErrorMessage(msg)) {
        restartLineAuth();
        return;
      }
      const isDuplicate = msg.includes('予約済み');
      if (isDuplicate) {
        syncLiffApiToken();
        const existing = await api.liff.myReservation(tenantId, eventId).catch(() => null);
        if (existing) {
          setMyReservation({ ...existing, alreadyReserved: true });
          setError('');
          return;
        }
        setError('このイベントはすでに予約済みです');
        return;
      }
      setError(msg);
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  if (event && isClosed) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center gap-4" style={{ backgroundColor: theme.backgroundColor }}>
        <div className="w-16 h-16 rounded-full flex items-center justify-center text-3xl" style={{ backgroundColor: hexToRgba(accentColor, 10) }}>⚠️</div>
        <div>
          <p className="text-lg font-bold text-gray-900">このイベントは予約できません</p>
          <p className="text-sm text-gray-500 mt-2">
            {isPastEvent
              ? '開催日時を過ぎたため、受付は終了しました。'
              : 'このイベントは現在受付を終了しています。'}
          </p>
        </div>
        <button
          onClick={() => router.push(`/e/${tenantId}`)}
          className="font-bold px-8 py-3.5 rounded-2xl text-sm active:opacity-90"
          style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
        >
          イベントページへ戻る
        </button>
      </div>
    );
  }

  // ── ローディング / プロフィール未入力でのマイページ誘導中 ──
  if (authStatus === 'loading' || (authStatus === 'ok' && isFriend === true && !hasProfile && !isLineMode)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-gray-200 border-t-[#06C755]" />
        <div className="text-sm text-gray-500">読み込み中...</div>
        {loadingTooLong && (
          <div className="mt-2 space-y-3">
            <p className="text-xs text-gray-400">時間がかかっています。通信環境を確認してください。</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl px-5 py-2.5 text-sm font-bold text-white"
              style={{ backgroundColor: accentColor }}
            >
              再読み込み
            </button>
          </div>
        )}
      </div>
    );
  }

  // ── 認証エラー（リダイレクトは一切しない・ループ防止） ──
  async function handleLoginRetry() {
    if (liff.isInClient()) {
      window.location.reload();
      return;
    }
    // 再試行前に前回ログイン試行のブロックフラグをクリアする。
    // 残ったまま戻ってくるとhasRecentLoginAttempt()が即エラーにするため。
    localStorage.removeItem('liff-login-tried');
    // liff.line.me経由だとLINEアプリを強制的に開こうとするため、
    // ブラウザ内で完結するliff.login()を優先する。
    try {
      loginWithRedirect();
    } catch {
      if (!redirectToLiffApp()) window.location.reload();
    }
  }

  // Step1（liff.init失敗）かつエラー文字列に400が含まれる場合はLINEキャッシュ問題の可能性が高い
  const isLiffInitError = authError.startsWith('Step1:');

  if (authStatus === 'error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center gap-5" style={{ backgroundColor: theme.backgroundColor }}>
        <p className="text-sm text-gray-500">認証に失敗しました。もう一度お試しください。</p>
        {authError && (
          <p className="text-xs text-red-400 bg-red-50 px-3 py-2 rounded-lg font-mono break-all">{authError}</p>
        )}
        {isLiffInitError && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-left max-w-xs">
            <p className="text-xs font-bold text-amber-800 mb-1">LINEキャッシュが原因の場合</p>
            <p className="text-xs text-amber-700 leading-relaxed">
              LINE アプリ → 設定 → 通話/その他 → データの管理 → キャッシュデータを削除
              してから、もう一度お試しください。
            </p>
          </div>
        )}
        {loginRequired ? (
          <button
            onClick={handleLoginRetry}
            className="font-bold px-8 py-3.5 rounded-2xl text-sm active:opacity-90"
            style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
          >
            LINEログインをやり直す
          </button>
        ) : (
          <button
            onClick={restartLineAuth}
            className="font-bold px-8 py-3.5 rounded-2xl text-sm active:opacity-90"
            style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
          >
            再試行する
          </button>
        )}
      </div>
    );
  }

  // ── 友だち追加が必要 ──
  if (!isFriend) {
    const addFriendUrl = tenant?.contactUrl?.trim() || null;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center gap-6" style={{ backgroundColor: theme.backgroundColor }}>
        <div className="w-20 h-20 rounded-full flex items-center justify-center" style={{ backgroundColor: hexToRgba(accentColor, 10), color: accentColor }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
            <path d="M12 2C6.48 2 2 6.03 2 11c0 3.13 1.68 5.9 4.28 7.54L5.5 22l3.78-1.97C10.16 20.65 11.07 21 12 21c5.52 0 10-4.03 10-9S17.52 2 12 2z" fill="currentColor"/>
          </svg>
        </div>
        <div>
          <p className="text-lg font-bold text-gray-900">公式LINEの友だち追加が必要です</p>
          <p className="text-sm text-gray-500 mt-2 leading-relaxed">
            予約にはLINE公式アカウントの友だち追加が必要です。追加後にもう一度お試しください。
          </p>
        </div>
        {addFriendUrl && (
          <a
            href={addFriendUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold px-8 py-3.5 rounded-2xl text-sm active:opacity-90"
            style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
          >
            友だち追加する
          </a>
        )}
        <button onClick={() => router.back()} className="text-sm text-gray-400">
          戻る
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen sm:bg-gray-200 animate-page-in" style={{ backgroundColor: theme.backgroundColor }}>
      <LiffToast show={showLoginToast} message="ログインしました" />
      <div className="mx-auto w-full max-w-[480px] sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:shadow-2xl" style={{ backgroundColor: theme.backgroundColor, minHeight: '100dvh' }}>
      <div className="sticky top-0 z-10 border-b border-gray-100" style={{ backgroundColor: theme.navBg }}>
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <Link
            href={`/e/${tenantId}`}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold shadow-sm active:opacity-90"
            style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
          >
            <span>📅</span>
            <span>日程表一覧</span>
          </Link>
          <Link
            href={`/liff/${tenantId}/profile`}
            className="flex shrink-0 items-center gap-1.5 -m-2 p-2 rounded-xl active:bg-black/5"
            aria-label="マイページ"
          >
            {liffProfile?.pictureUrl ? (
              <Image src={liffProfile.pictureUrl} width={36} height={36} className="w-9 h-9 rounded-full object-cover shrink-0" alt="" unoptimized />
            ) : (
              <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 shrink-0">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              </div>
            )}
            <div className="text-right">
              <p className="text-[13px] font-bold text-gray-900 leading-tight">マイページ</p>
            </div>
          </Link>
        </div>
      </div>

      <div className="px-4 py-5 space-y-4">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm">{error}</div>
        )}

        {event && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {event.imageUrl && (
              <div className="relative aspect-[4/5] w-full bg-gray-100">
                <Image src={imgUrl(event.imageUrl, API_URL) ?? getDefaultEventImage(event.category)} alt={event.title} fill className="object-cover" unoptimized />
              </div>
            )}
            <div className="p-4 space-y-3">
              <p className="font-bold text-gray-900 text-base leading-snug">{event.title}</p>
              {!myReservation && !isClosed && (event.capacityMale != null || event.capacityFemale != null) && (
                <div className="space-y-0.5">
                  {([
                    ['男性', event.capacityMale, event.reservedCountMale],
                    ['女性', event.capacityFemale, event.reservedCountFemale],
                  ] as const).map(([label, capacity, reservedCountForGender]) => {
                    const status = genderCapacityStatus(label, capacity, reservedCountForGender, event.genderCapacityRevealThreshold);
                    if (!status) return null;
                    return (
                      <p
                        key={label}
                        className={`text-sm font-medium ${
                          status.state === 'full'
                            ? 'text-red-500'
                            : status.state === 'low'
                              ? 'text-amber-500'
                              : 'text-gray-500'
                        }`}
                      >
                        {status.label}
                      </p>
                    );
                  })}
                </div>
              )}
              {!myReservation &&
                !isClosed &&
                event.capacity == null &&
                event.capacityMale == null &&
                event.capacityFemale == null &&
                event.socialProof?.text && (
                  <div className="space-y-0.5">
                    {event.socialProof.text.split('\n').map((line) => (
                      <p key={line} className="text-sm font-medium text-amber-500">
                        {line}
                      </p>
                    ))}
                  </div>
                )}
            </div>
          </div>
        )}

        {myReservation ? (
          myReservation.status === 'pending_approval' ? (
            <>
              <div className="w-full rounded-2xl border border-purple-200 bg-purple-50 px-4 py-4 text-center">
                <p className="font-bold text-purple-700">承認待ちです</p>
                <p className="mt-1 text-sm leading-relaxed text-purple-700">
                  主催者が確認後、予約完了またはキャンセルの通知をLINEでお送りします。
                </p>
              </div>
            </>
          ) : myReservation.status === 'waitlisted' ? (
            <>
              <div className="w-full rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-center">
                <p className="font-bold text-amber-700">現在は満席です</p>
                <p className="mt-1 text-sm leading-relaxed text-amber-700">
                  空きが出た後、先に予約を完了した方が確定になります。
                </p>
              </div>
              <button
                type="button"
                onClick={() => submit()}
                disabled={submitting}
                className="w-full rounded-2xl py-4 text-base font-bold shadow-sm transition-colors active:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
              >
                {submitting ? '確認中...' : '空きを確認して予約する'}
              </button>
            </>
          ) : (
            <>
              {reservationMessageText && (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                  <p className="mb-2 text-xs font-bold text-gray-400">予約完了時のご案内</p>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">{linkifyText(reservationMessageText)}</p>
                </div>
              )}
              <button
                type="button"
                onClick={copyInviteLink}
                className="w-full rounded-2xl border py-3.5 text-sm font-bold transition-colors active:opacity-80"
                style={{ borderColor: solidAccentColor, color: solidAccentColor }}
              >
                {inviteCopied ? 'コピーしました' : '友達に紹介する（リンクをコピー）'}
              </button>
              <div className="w-full rounded-2xl py-4 text-center shadow-sm" style={{ backgroundColor: '#10b981' }}>
                <p className="font-bold text-base text-white">
                  {myReservation.alreadyReserved
                    ? 'すでに申し込まれています'
                    : myReservation.status === 'reserved'
                      ? '予約しました！'
                      : STATUS_LABEL[myReservation.status] ?? myReservation.status}
                </p>
                <p className="mt-1 text-xs text-white/80">キャンセルはマイページから</p>
              </div>
            </>
          )
        ) : isLineMode ? (
          <a
            href={tenant?.reserveLineUrl ?? ''}
            className="block w-full py-4 rounded-2xl font-bold text-base text-center active:opacity-90 transition-colors shadow-sm"
            style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
          >
            LINEで友達追加して予約する
          </a>
        ) : (
          <>
            {event?.paymentTiming === 'both' && (
              <div className="w-full rounded-2xl border border-gray-200 bg-white p-4">
                <p className="text-sm font-bold text-gray-700 mb-3">支払い方法を選択</p>
                <div className="flex flex-col gap-2">
                  {(() => {
                    // 事前決済料金：性別別 → 一律の順で優先
                    const gender = profile?.gender;
                    let advPrice: number | undefined;
                    if (event.advancePriceMale != null && event.advancePriceFemale != null) {
                      advPrice = gender === '男性' ? event.advancePriceMale
                        : gender === '女性' ? event.advancePriceFemale
                        : Math.max(event.advancePriceMale, event.advancePriceFemale);
                    } else if (event.advancePrice != null) {
                      advPrice = event.advancePrice;
                    }
                    // 当日払い料金：性別別 → 一律の順で優先
                    let doorPrice: number;
                    if (event.priceMale != null && event.priceFemale != null) {
                      doorPrice = gender === '男性' ? event.priceMale
                        : gender === '女性' ? event.priceFemale
                        : Math.max(event.priceMale, event.priceFemale);
                    } else {
                      doorPrice = event.price;
                    }
                    return [
                      { value: 'advance' as const, label: '事前決済（オンライン支払い）', sub: advPrice != null ? `¥${advPrice.toLocaleString('ja-JP')}` : undefined },
                      { value: 'door' as const, label: '当日払い', sub: `¥${doorPrice.toLocaleString('ja-JP')}` },
                    ].map(({ value, label, sub }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setPaymentChoice(value)}
                        className={`flex items-center justify-between w-full rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                          paymentChoice === value
                            ? 'border-transparent text-white'
                            : 'border-gray-200 text-gray-700 bg-white'
                        }`}
                        style={paymentChoice === value ? { backgroundColor: solidAccentColor } : {}}
                      >
                        <span>{label}</span>
                        {sub && <span className="text-xs opacity-80">{sub}</span>}
                      </button>
                    ));
                  })()}
                </div>
              </div>
            )}
            <button
              onClick={() => submit()}
              disabled={submitting || (event?.paymentTiming === 'both' && !paymentChoice)}
              className="w-full py-4 rounded-2xl font-bold text-base disabled:opacity-50 active:opacity-90 transition-colors shadow-sm"
              style={{ backgroundColor: solidAccentColor, color: readableTextColor(solidAccentColor) }}
            >
              {submitting ? '送信中...' : event?.paymentTiming === 'both' && paymentChoice === 'advance' ? '事前決済で予約する' : '予約する'}
            </button>
          </>
        )}
      </div>
      </div>
    </div>
  );
}

export default function ReservePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-[#06C755] text-sm">読み込み中...</div>
      </div>
    }>
      <ReservePageInner />
    </Suspense>
  );
}

import { getToken, clearToken } from './auth';
import { CLIENT_API_BASE, DIRECT_API_URL } from './client-api-base';

export const API_URL = DIRECT_API_URL;
const BASE = CLIENT_API_BASE;

let _liffToken: string | null = null;
export function setLiffToken(token: string | null) {
  _liffToken = token;
}

// 超簡単モバイル管理（マジックリンク経由の制限付きセッション）専用トークン。
// セットされている間は /admin/* へのリクエストが通常のadmin_tokenの代わりに
// これを使う - 制限付きページはフル管理者ログインを一切経由しないため。
let _mobileManageToken: string | null = null;
export function setMobileManageToken(token: string | null) {
  _mobileManageToken = token;
}

// /admin/* 向けの直接fetch（画像アップロードAPIなど、request()を介さない
// 呼び出し）で、現在有効な認証トークン（超簡単モバイル管理 or 通常ログイン）
// を明示的にヘッダへ積みたい場合に使う。
export function getActiveAdminToken(): string | null {
  return _mobileManageToken ?? getToken();
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const isSuperadmin = path.startsWith('/superadmin');
  const isAdmin = path.startsWith('/admin');
  const isMobileManageSession = path.startsWith('/mobile-manage/') && path !== '/mobile-manage/verify';
  const isLiff = path.startsWith('/liff/');
  const method = (options?.method ?? 'GET').toString().toUpperCase();
  const isLiffPublicEndpoint = isLiff && ((method === 'GET' && /^\/liff\/[^/]+(\/(events(|\/[^/]+(|\/reviews))|members\/[^/]+|activity)?)?$/.test(path)) || (method === 'POST' && /^\/liff\/[^/]+\/access$/.test(path)));
  const needsAuth = isSuperadmin || isAdmin || path.startsWith('/stripe-connect/') || isMobileManageSession || path === '/auth/reconfirm' || path === '/auth/me' || path === '/auth/set-email-password' || path === '/auth/resend-verification';
  const token = (isAdmin || isMobileManageSession) && _mobileManageToken ? _mobileManageToken : needsAuth ? getToken() : null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (isLiff) {
    if (_liffToken) {
      headers['Authorization'] = `Bearer ${_liffToken}`;
    } else if (!isLiffPublicEndpoint) {
      // LIFF保護付きエンドポイントに対して、LIFF ID token が未設定のまま呼ばれた。
      if (typeof window !== 'undefined') {
        console.warn('[LIFF] LIFF protected endpoint called without LIFF ID token; responses may be limited.');
        try {
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          window.__LIFF_MISSING_TOKEN = (window.__LIFF_MISSING_TOKEN || 0) + 1;
        } catch {
          // ignore
        }
      }
    }
  }

  const { headers: optionHeaders, signal: callerSignal, ...restOptions } = options ?? {};
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 15000);
  // callerSignalとタイムアウト両方が有効になるよう合成する
  const signal = callerSignal
    ? (typeof AbortSignal.any === 'function'
        ? AbortSignal.any([timeoutController.signal, callerSignal])
        : timeoutController.signal)
    : timeoutController.signal;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...restOptions,
      headers: {
        ...headers,
        ...(optionHeaders as Record<string, string> | undefined),
      },
      signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    // 超簡単モバイル管理セッション中は、通常ログインへの強制遷移を行わない
    // - このセッションはそもそもパスワードログインを経由していないため。
    if (res.status === 401 && needsAuth && !_mobileManageToken && path !== '/auth/reconfirm' && typeof window !== 'undefined') {
      clearToken();
      window.location.href = isSuperadmin ? '/superadmin/login' : '/login';
      return Promise.reject(new Error('Unauthorized'));
    }
    const err = await res.json().catch(() => ({ message: res.statusText }));
    const rawMsg = err.message;
    const msgStr = Array.isArray(rawMsg) ? rawMsg.join('; ') : (rawMsg ?? 'Request failed');
    const error = new Error(msgStr) as Error & {
      status?: number;
    };
    error.status = res.status;
    throw error;
  }
  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return undefined as T;
  }
  return res.json();
}

export async function downloadWithAuth(url: string, filename: string): Promise<void> {
  const token = _mobileManageToken ?? getToken();
  const requestUrl = typeof window === 'undefined' ? url : url.replace(`${API_URL}/api`, CLIENT_API_BASE);
  const res = await fetch(requestUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('ダウンロードに失敗しました');
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objUrl);
}

// ---- イベント ----
export const api = {
  events: {
    list: () => request<Event[]>('/admin/events'),
    get: (id: string) => request<Event>(`/admin/events/${id}`),
    create: (data: EventInput) =>
      request<Event>('/admin/events', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: EventInput | Partial<EventInput>) =>
      request<Event>(`/admin/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/admin/events/${id}`, { method: 'DELETE' }),
    reservations: (id: string) => request<Reservation[]>(`/admin/events/${id}/reservations`),
    remind: (id: string) =>
      request<{ sentCount: number }>(`/admin/events/${id}/remind`, {
        method: 'POST',
      }),
    checkin: (id: string, memberId: string) => request<{ memberName: string; alreadyCheckedIn: boolean }>(`/admin/events/${id}/checkin`, { method: 'POST', body: JSON.stringify({ memberId }) }),
    sendMessage: (id: string, data: { content: string; sendLine: boolean }) => request<{ lineSentCount: number; total: number }>(`/admin/events/${id}/message`, { method: 'POST', body: JSON.stringify(data) }),
    exportUrl: (id: string) => `${BASE}/admin/events/${id}/export`,
    toggleRosterShare: (id: string, enabled: boolean) =>
      request<Event>(`/admin/events/${id}/roster-share`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    requestCollab: (id: string, targetTenantIds: string[]) =>
      request<{ id: string }>(`/admin/events/${id}/collab-request`, {
        method: 'POST',
        body: JSON.stringify({ targetTenantIds }),
      }),
    changeNotificationPreview: (id: string) =>
      request<{ eventTitle: string; totalReservations: number; uniqueLineRecipients: number }>(
        `/admin/events/${id}/change-notification/preview`,
      ),
    changeNotificationHistory: (id: string) =>
      request<{ id: string; notification_title: string; reason: string | null; new_location: string | null; new_time: string | null; sent_count: number; failed_count: number; is_test: boolean; sent_at: string }[]>(
        `/admin/events/${id}/change-notification/history`,
      ),
    sendChangeNotification: (
      id: string,
      data: {
        notificationTitle: string;
        reason?: string;
        newLocation?: string;
        newTime?: string;
        newContent?: string;
        freeMessage?: string;
        isTest?: boolean;
        testLineUserId?: string;
      },
    ) =>
      request<{ sentCount: number; failedCount: number; total: number; isTest: boolean }>(
        `/admin/events/${id}/change-notification`,
        { method: 'POST', body: JSON.stringify(data) },
      ),
  },
  members: {
    list: (params?: { name?: string; grade?: string; gender?: string; level?: string }) => {
      const filtered = Object.fromEntries(Object.entries(params ?? {}).filter(([, v]) => v !== undefined && v !== ''));
      const q = new URLSearchParams(filtered).toString();
      return request<Member[]>(`/admin/members${q ? `?${q}` : ''}`);
    },
    get: (id: string) => request<MemberDetail>(`/admin/members/${id}`),
    syncLineProfiles: () =>
      request<{ updated: number }>('/admin/members/sync-line-profiles', {
        method: 'POST',
      }),
    block: (id: string) => request<Member>(`/admin/members/${id}/block`, { method: 'PATCH' }),
    unblock: (id: string) => request<Member>(`/admin/members/${id}/unblock`, { method: 'PATCH' }),
    remove: (id: string) =>
      request<{ success: boolean }>(`/admin/members/${id}`, {
        method: 'DELETE',
      }),
  },
  reservations: {
    updateStatus: (id: string, status: string) =>
      request(`/admin/reservations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
  },
  liff: {
    recordAccess: (tenantId: string) => request<{ ok: boolean }>(`/liff/${tenantId}/access`, { method: 'POST' }),
    tenant: (tenantId: string) => request<LiffTenant>(`/liff/${tenantId}`),
    events: (tenantId: string) => request<LiffEvent[]>(`/liff/${tenantId}/events`),
    event: (tenantId: string, eventId: string) => request<LiffEvent>(`/liff/${tenantId}/events/${eventId}`),
    activity: (tenantId: string) =>
      request<
        {
          id: string;
          type: 'login' | 'reservation';
          at: string;
          name: string;
          pictureUrl: string | null;
        }[]
      >(`/liff/${tenantId}/activity`),
    myReservation: (tenantId: string, eventId: string) => request<LiffReservation | null>(`/liff/${tenantId}/events/${eventId}/my-reservation`),
    reservationPreview: (tenantId: string, eventId: string) => request<{ text: string }>(`/liff/${tenantId}/events/${eventId}/reservation-preview`),
    myTenantReview: (tenantId: string) => request<LiffTenantReview | null>(`/liff/${tenantId}/review`),
    submitTenantReview: (tenantId: string, content: string, opts?: { soloParticipation?: 'solo' | 'with_friends'; skillLevel?: number }) =>
      request<LiffTenantReview>(`/liff/${tenantId}/review`, {
        method: 'POST',
        body: JSON.stringify({ content, ...opts }),
      }),
    tenantReviews: (tenantId: string) => request<TenantReview[]>(`/liff/${tenantId}/reviews`),
    reserve: (tenantId: string, data: ReserveInput) =>
      request<ReserveResult>(`/liff/${tenantId}/reservations`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    cancel: (tenantId: string, reservationId: string) =>
      request<void>(`/liff/${tenantId}/reservations/${reservationId}`, {
        method: 'DELETE',
      }),
    join: (tenantId: string, data: { lineDisplayName?: string; linePictureUrl?: string }) =>
      request<LiffProfile>(`/liff/${tenantId}/join`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    profile: (tenantId: string) => request<LiffProfile>(`/liff/${tenantId}/profile`),
    updateProfile: (
      tenantId: string,
      data: {
        name?: string;
        grade?: string;
        gender?: string;
        level?: string;
        comment?: string;
        customAnswers?: Record<string, CustomAnswerValue>;
      },
    ) =>
      request<LiffProfile>(`/liff/${tenantId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    myReservations: (tenantId: string) => request<LiffMyReservation[]>(`/liff/${tenantId}/my-reservations`),
    syncLineProfile: (tenantId: string, data: { lineDisplayName?: string; linePictureUrl?: string }) =>
      request<void>(`/liff/${tenantId}/profile/line`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    supportMessages: (tenantId: string) => request<SupportMessage[]>(`/liff/${tenantId}/support`),
    sendSupport: (tenantId: string, content: string) =>
      request<SupportMessage>(`/liff/${tenantId}/support`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      }),
    scenarioCheckboxInfo: (tenantId: string, nodeId: string) =>
      request<{
        sessionId: string;
        label: string;
        options: string[];
        optional: boolean;
        currentSelected: string[];
      }>(`/liff/${tenantId}/scenario/checkbox?nodeId=${encodeURIComponent(nodeId)}`),
    scenarioCheckboxSubmit: (tenantId: string, nodeId: string, selected: string[]) =>
      request<{ ok: boolean }>(`/liff/${tenantId}/scenario/checkbox`, {
        method: 'POST',
        body: JSON.stringify({ nodeId, selected }),
      }),
  },
  public: {
    events: (category?: string, tag?: string, typeTags?: string[]) => {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (tag) params.set('tag', tag);
      if (typeTags && typeTags.length > 0) params.set('typeTags', typeTags.join(','));
      const qs = params.toString();
      return request<PublicEvent[]>(`/public/events${qs ? `?${qs}` : ''}`);
    },
    tenants: (activityTag?: string, typeTags?: string[]) => {
      const params = new URLSearchParams();
      if (activityTag) params.set('activityTag', activityTag);
      if (typeTags && typeTags.length > 0) params.set('typeTags', typeTags.join(','));
      const qs = params.toString();
      return request<PublicTenant[]>(`/public/tenants${qs ? `?${qs}` : ''}`);
    },
    tenant: (tenantCode: string) => request<PublicTenant>(`/public/tenants/${tenantCode}`),
    portalTenants: () => request<Array<{ id: string; code: string | null; name: string; lineDisplayName: string | null; linePictureUrl: string | null; iconUrl: string | null; description: string | null; tags: string[]; typeTags: string[]; activityTags: string[]; tenantAttributes: string[]; portalCategory: string | null; tenantAreaTags: string[]; plan: string }>>('/public/portal-tenants'),
    portalStats: (tenantCode: string) => request<{ soloParticipationRate: number | null; soloCount: number; skillLevel: number | null; skillLevelCount: number }>(`/public/tenants/${tenantCode}/portal-stats`),
    sitemapPages: () =>
      request<PublicSitemapPage[]>(`/public/sitemap-pages?t=${Date.now()}`, {
        cache: 'no-store',
      }),
    tenantPage: (tenantCode: string, slug: string) => request<PublicCmsPage>(`/public/tenants/${tenantCode}/pages/${slug}`),
    recordView: (eventId: string) =>
      request<{ ok: boolean }>(`/public/events/${eventId}/view`, {
        method: 'POST',
      }),
    blogPosts: (tenantCode: string) => request<BlogPostSummary[]>(`/public/tenants/${tenantCode}/blog`),
    blogPost: (tenantCode: string, slug: string) => request<BlogPost>(`/public/tenants/${tenantCode}/blog/${slug}`),
    blogByTags: (tags: string[], limit = 10) => request<PortalBlogPost[]>(`/public/blog?tags=${encodeURIComponent(tags.join(','))}&limit=${limit}`),
    reviews: (tenantCode: string) => request<TenantReview[]>(`/public/tenants/${tenantCode}/reviews`),
    roster: (token: string) => request<PublicRoster>(`/public/roster/${token}`),
    updateRosterReservation: (token: string, reservationId: string, data: { referrer?: string; staffNote?: string }, options?: { keepalive?: boolean }) =>
      request<{
        id: string;
        referrer: string | null;
        staffNote: string | null;
      }>(`/public/roster/${token}/reservations/${reservationId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        keepalive: options?.keepalive,
      }),
    updateRosterApproval: (
      token: string,
      reservationId: string,
      status: 'reserved' | 'cancelled',
    ) =>
      request<Reservation>(
        `/public/roster/${token}/reservations/${reservationId}/approval`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
      ),
    staffViewEvents: (token: string) => request<StaffViewEventList>(`/public/staff-view/${token}/events`),
    staffViewEvent: (token: string, eventId: string) => request<StaffViewEventDetail>(`/public/staff-view/${token}/events/${eventId}`),
    updateStaffViewReservationStatus: (token: string, eventId: string, reservationId: string, status: 'reserved' | 'cancelled') =>
      request<Reservation>(`/public/staff-view/${token}/events/${eventId}/reservations/${reservationId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    cancelAllStaffViewReservations: (token: string, eventId: string) =>
      request<{ cancelled: number; notificationErrors: number }>(`/public/staff-view/${token}/events/${eventId}/reservations/cancel-all`, {
        method: 'PATCH',
      }),
    assignStaffViewReservationTenant: (token: string, eventId: string, reservationId: string, tenantId: string) =>
      request<{ reservationId: string; tenantId: string }>(`/public/staff-view/${token}/events/${eventId}/reservations/${reservationId}/assign-tenant`, {
        method: 'PATCH',
        body: JSON.stringify({ tenantId }),
      }),
    collabRoster: (token: string) => request<CollabRoster>(`/public/collab-roster/${token}`),
    updateCollabRosterReservation: (token: string, reservationId: string, data: { referrer?: string; staffNote?: string }, options?: { keepalive?: boolean }) =>
      request<{
        id: string;
        referrer: string | null;
        staffNote: string | null;
      }>(`/public/collab-roster/${token}/reservations/${reservationId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        keepalive: options?.keepalive,
      }),
    assignCollabRosterTenant: (token: string, reservationId: string, tenantId: string) =>
      request<{
        reservationId: string;
        tenantId: string;
      }>(`/public/collab-roster/${token}/reservations/${reservationId}/tenant`, { method: 'PATCH', body: JSON.stringify({ tenantId }) }),
    payInfo: (reservationId: string) => request<PayInfo>(`/public/pay/${reservationId}`),
    payCheckout: (reservationId: string) =>
      request<{ url: string }>(`/public/pay/checkout/${reservationId}`, { method: 'POST' }),
  },
  blog: {
    list: () => request<BlogPost[]>('/admin/blog'),
    get: (id: string) => request<BlogPost>(`/admin/blog/${id}`),
    create: (data: BlogPostInput) =>
      request<BlogPost>('/admin/blog', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: BlogPostInput) =>
      request<BlogPost>(`/admin/blog/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/admin/blog/${id}`, { method: 'DELETE' }),
    regenerateSlug: (id: string) => request<BlogPost>(`/admin/blog/${id}/regenerate-slug`, { method: 'PUT' }),
    regenerateLongSlugs: () => request<{ updated: { id: string; slug: string }[] }>('/admin/blog/regenerate-long-slugs', { method: 'PUT' }),
    regenerateKeywordExcerpts: () => request<{ updated: { id: string; excerpt: string }[] }>('/admin/blog/regenerate-keyword-excerpts', { method: 'PUT' }),
  },
  publicPages: {
    list: () => request<PublicPage[]>('/admin/public-pages'),
    get: (id: string) => request<PublicPage>(`/admin/public-pages/${id}`),
    create: (data: PublicPageInput) =>
      request<PublicPage>('/admin/public-pages', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: PublicPageInput) =>
      request<PublicPage>(`/admin/public-pages/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/admin/public-pages/${id}`, {
        method: 'DELETE',
      }),
  },
  mobileManage: {
    getSettings: () => request<MobileManageSettings>('/admin/mobile-manage/settings'),
    issueLink: () =>
      request<{ linkUrl: string }>('/admin/mobile-manage/link', {
        method: 'POST',
      }),
    revokeLink: () =>
      request<{ linkUrl: null }>('/admin/mobile-manage/link', {
        method: 'DELETE',
      }),
    updateSettings: (data: Partial<Omit<MobileManageSettings, 'linkUrl'>>) =>
      request<MobileManageSettings>('/admin/mobile-manage/settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    verify: (token: string) =>
      request<{
        accessToken: string;
        tenantCode: string;
        tenantName: string;
        tenantIcon: string | null;
        liffEventView: string;
        liffId: string | null;
        hideLevel: boolean;
        hideLineNotify: boolean;
        tenantTags: string[];
      }>('/mobile-manage/verify', {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    reviews: () => request<AdminTenantReview[]>('/mobile-manage/reviews'),
    deleteReview: (reviewId: string) =>
      request<{ success: boolean }>(`/mobile-manage/reviews/${reviewId}`, {
        method: 'DELETE',
      }),
  },
  tenant: {
    get: () => request<Tenant>('/admin/tenant'),
    update: (data: Partial<TenantInput>, reauthToken?: string) =>
      request<Tenant>('/admin/tenant', {
        method: 'PUT',
        headers: reauthToken ? { 'X-Reauth-Token': reauthToken } : undefined,
        body: JSON.stringify(data),
      }),
    connectOnboard: () => request<{ url: string }>('/stripe-connect/onboard', { method: 'POST' }),
    connectStatus: () => request<{
      connected: boolean;
      chargesEnabled: boolean;
      payoutsEnabled: boolean;
      detailsSubmitted: boolean;
      requirementsDue: string[];
      displayName?: string | null;
      connectType?: 'express' | 'standard' | 'custom' | null;
      paymentMode: string;
      accountId?: string;
    }>('/stripe-connect/status'),
    connectOAuthUrl: () => request<{ url: string; redirectUri: string }>('/stripe-connect/oauth-url'),
    connectActivate: () => request<{ success?: boolean; alreadyActive?: boolean; paymentMode: string }>('/stripe-connect/activate', { method: 'POST' }),
    connectRefresh: () => request<{ url: string }>('/stripe-connect/refresh', { method: 'POST' }),
    stats: () =>
      request<{
        memberCount: number;
        thisMonthEventCount: number;
        totalReservationCount: number;
        thisMonthReservationCount: number;
        totalRevenue: number;
        todayAccessCount: number;
        todayReservationCount: number;
      }>('/admin/tenant/stats'),
    syncLineProfile: () => request<Tenant>('/admin/tenant/sync-line-profile', { method: 'POST' }),
    billingCheckout: (plan: 'standard' | 'pro') =>
      request<{ url: string }>('/admin/tenant/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      }),
    billingPortal: () =>
      request<{ url: string }>('/admin/tenant/billing/portal', {
        method: 'POST',
      }),
    growth: () => request<{ label: string; members: number; reservations: number }[]>('/admin/tenant/growth'),
    activity: () => request<{ type: string; text: string; at: string }[]>('/admin/tenant/activity'),
    supportMessages: () => request<SupportMessage[]>('/admin/tenant/support'),
    sendSupport: (content: string) =>
      request<SupportMessage>('/admin/tenant/support', {
        method: 'POST',
        body: JSON.stringify({ content }),
      }),
    listForCollab: () => request<{ id: string; name: string }[]>('/admin/tenant/collab-tenants'),
    respondToCollabRequest: (messageId: string, status: 'approved' | 'rejected') =>
      request<SupportMessage>(`/admin/tenant/collab-requests/${messageId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    syncApprovedCollabRequests: () =>
      request<{
        checked: number;
        linked: number;
        created: number;
        errors: string[];
      }>('/admin/tenant/collab-requests/sync', { method: 'POST' }),
    reviews: () => request<AdminTenantReview[]>('/admin/tenant/reviews'),
    updateReview: (reviewId: string, data: { isPublished?: boolean; content?: string }) =>
      request<AdminTenantReview>(`/admin/tenant/reviews/${reviewId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    deleteReview: (reviewId: string) =>
      request<{ success: boolean }>(`/admin/tenant/reviews/${reviewId}`, {
        method: 'DELETE',
      }),
    toggleStaffView: (enabled: boolean) =>
      request<Tenant>('/admin/tenant/staff-view', {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    regenerateStaffView: () =>
      request<Tenant>('/admin/tenant/staff-view/regenerate', {
        method: 'POST',
      }),
    feeConfigs: () => request<TenantFeeDisplayInfo>('/admin/tenant/fee-configs'),
    updatePaypay: (wanted: boolean) =>
      request<{ id: string; paypayWanted: boolean }>('/admin/tenant/paypay', {
        method: 'PATCH',
        body: JSON.stringify({ wanted }),
      }),
    reviewCollectStats: () =>
      request<{ sent: number; failed: number; reviewCount: number }>('/admin/tenant/review-collect-stats'),
  },
  auth: {
    reconfirm: (email: string, password: string) =>
      request<{ reauthToken: string }>('/auth/reconfirm', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    getMe: () =>
      request<{
        tenantId: string;
        accountId: string;
        email: string | null;
        emailVerified: boolean;
        hasPassword: boolean;
        lineUserId: string | null;
      }>('/auth/me'),
    setEmailPassword: (email: string, password: string) =>
      request<{ message: string }>('/auth/set-email-password', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
  },
  superadmin: {
    list: () => request<TenantWithStats[]>('/superadmin/tenants'),
    create: (data: { name: string; description?: string; plan?: 'free' | 'standard' | 'pro'; email?: string; password?: string }) =>
      request<Tenant>('/superadmin/tenants', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (
      id: string,
      data: {
        name?: string;
        description?: string;
        plan?: 'free' | 'standard' | 'pro';
        code?: string;
        email?: string;
        password?: string;
        isIndexAllowed?: boolean;
        portalListed?: boolean;
        tenantAttributes?: string[];
      },
    ) =>
      request<Tenant>(`/superadmin/tenants/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    deactivate: (id: string) =>
      request<Tenant>(`/superadmin/tenants/${id}/deactivate`, {
        method: 'PATCH',
      }),
    restore: (id: string) => request<Tenant>(`/superadmin/tenants/${id}/restore`, { method: 'PATCH' }),
    ban: (id: string) => request<Tenant>(`/superadmin/tenants/${id}/ban`, { method: 'PATCH' }),
    purge: (id: string) => request<void>(`/superadmin/tenants/${id}`, { method: 'DELETE' }),
    impersonate: (id: string) => request<{ token: string }>(`/superadmin/tenants/${id}/impersonate`),
    listBannedUsers: () => request<BannedUser[]>('/superadmin/banned-users'),
    banUser: (lineUserId: string, reason?: string) =>
      request<BannedUser>('/superadmin/banned-users', {
        method: 'POST',
        body: JSON.stringify({ lineUserId, reason }),
      }),
    unbanUser: (lineUserId: string) => request<void>(`/superadmin/banned-users/${encodeURIComponent(lineUserId)}`, { method: 'DELETE' }),
    supportThreads: () => request<SupportThread[]>('/superadmin/support'),
    supportMessages: (lineUserId: string) => request<SupportMessage[]>(`/superadmin/support/${encodeURIComponent(lineUserId)}`),
    replySupport: (lineUserId: string, content: string) =>
      request<SupportMessage>(`/superadmin/support/${encodeURIComponent(lineUserId)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      }),
    listTenantEventsForCollab: (tenantId: string) => request<{ id: string; title: string; heldAt: string; status: EventStatus }[]>(`/superadmin/tenants/${tenantId}/events`),
    collabGroups: () => request<CollabGroupAdmin[]>('/superadmin/collab-groups'),
    createCollabGroup: (data: { eventIds: string[]; label?: string }) =>
      request<CollabGroupAdmin>('/superadmin/collab-groups', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateCollabGroup: (id: string, data: { label?: string; active?: boolean }) =>
      request<CollabGroupAdmin>(`/superadmin/collab-groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    addCollabGroupEvent: (id: string, eventId: string) =>
      request<CollabGroupAdmin>(`/superadmin/collab-groups/${id}/events`, {
        method: 'POST',
        body: JSON.stringify({ eventId }),
      }),
    removeCollabGroupEvent: (id: string, eventId: string) =>
      request<void>(`/superadmin/collab-groups/${id}/events/${eventId}`, {
        method: 'DELETE',
      }),
    deleteCollabGroup: (id: string) => request<void>(`/superadmin/collab-groups/${id}`, { method: 'DELETE' }),
    errorLogs: () => request<ErrorLog[]>('/superadmin/errors'),
    clearErrorLogs: () => request<void>('/superadmin/errors', { method: 'DELETE' }),
    backfillPublicPageCardColors: () => request<{ total: number; updated: number }>('/superadmin/public-pages/backfill-card-colors', { method: 'PUT' }),
    billingCheckout: (id: string, plan: 'standard' | 'pro') =>
      request<{ url: string | null }>(`/superadmin/tenants/${id}/billing-checkout`, {
        method: 'POST',
        body: JSON.stringify({ plan }),
      }),
    officialSite: () => request<OfficialSiteSettings>('/superadmin/official-site'),
    updateOfficialSite: (data: OfficialSiteInput) =>
      request<OfficialSiteSettings>('/superadmin/official-site', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    officialArticles: () => request<OfficialArticle[]>('/superadmin/official-articles'),
    createOfficialArticle: (data: OfficialArticleInput) =>
      request<OfficialArticle>('/superadmin/official-articles', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateOfficialArticle: (id: string, data: OfficialArticleInput) =>
      request<OfficialArticle>(`/superadmin/official-articles/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    deleteOfficialArticle: (id: string) =>
      request<{ ok: boolean }>(`/superadmin/official-articles/${id}`, {
        method: 'DELETE',
      }),
    areaHubSummary: () => request<AreaHubSummaryRow[]>('/superadmin/area-hub-summary'),
    getAreaHubSetting: (category: string, area: string) => request<AreaHubSetting | null>(`/superadmin/area-hub-settings?category=${encodeURIComponent(category)}&area=${encodeURIComponent(area)}`),
    updateAreaHubSetting: (category: string, area: string, data: AreaHubSettingInput) =>
      request<AreaHubSetting>(`/superadmin/area-hub-settings?category=${encodeURIComponent(category)}&area=${encodeURIComponent(area)}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    listFeeConfigs: () => request<AppFeeConfig[]>('/superadmin/fee-configs'),
    listTenantFeeConfigs: (tenantId: string) => request<AppFeeConfig[]>(`/superadmin/fee-configs/${tenantId}`),
    upsertFeeConfig: (data: { tenantId: string; paymentType: string; feeRate: number; enabled: boolean }) =>
      request<AppFeeConfig>('/superadmin/fee-configs', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    feeHistory: (tenantId?: string) =>
      request<AppFeeConfigHistory[]>(`/superadmin/fee-history${tenantId ? `?tenantId=${tenantId}` : ''}`),
    revenueReport: (from: string, to: string) =>
      request<RevenueReport>(`/superadmin/revenue-report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    togglePaypay: (id: string, enabled: boolean) =>
      request<{ id: string; name: string; paypayEnabled: boolean }>(`/superadmin/tenants/${id}/paypay`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    // --- 競合比較CMS ---
    listCompetitors: (status?: string) =>
      request<CompetitorSummary[]>(`/superadmin/competitors${status ? `?status=${status}` : ''}`),
    getCompetitor: (id: string) =>
      request<Competitor>(`/superadmin/competitors/${id}`),
    createCompetitor: (data: CreateCompetitorInput) =>
      request<Competitor>('/superadmin/competitors', { method: 'POST', body: JSON.stringify(data) }),
    updateCompetitor: (id: string, data: Partial<CreateCompetitorInput>) =>
      request<Competitor>(`/superadmin/competitors/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteCompetitor: (id: string) =>
      request<{ ok: boolean }>(`/superadmin/competitors/${id}`, { method: 'DELETE' }),
    createPlan: (competitorId: string, data: CreatePlanInput) =>
      request<CompetitorPlan>(`/superadmin/competitors/${competitorId}/plans`, { method: 'POST', body: JSON.stringify(data) }),
    updatePlan: (competitorId: string, planId: string, data: Partial<CreatePlanInput>) =>
      request<CompetitorPlan>(`/superadmin/competitors/${competitorId}/plans/${planId}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deletePlan: (competitorId: string, planId: string) =>
      request<{ ok: boolean }>(`/superadmin/competitors/${competitorId}/plans/${planId}`, { method: 'DELETE' }),
    createPaymentFee: (competitorId: string, planId: string, data: CreatePaymentFeeInput) =>
      request<CompetitorPaymentFee>(`/superadmin/competitors/${competitorId}/plans/${planId}/payment-fees`, { method: 'POST', body: JSON.stringify(data) }),
    updatePaymentFee: (competitorId: string, planId: string, feeId: string, data: Partial<CreatePaymentFeeInput>) =>
      request<CompetitorPaymentFee>(`/superadmin/competitors/${competitorId}/plans/${planId}/payment-fees/${feeId}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deletePaymentFee: (competitorId: string, planId: string, feeId: string) =>
      request<{ ok: boolean }>(`/superadmin/competitors/${competitorId}/plans/${planId}/payment-fees/${feeId}`, { method: 'DELETE' }),
    upsertFeatures: (competitorId: string, features: UpsertFeatureInput[]) =>
      request<CompetitorFeature[]>(`/superadmin/competitors/${competitorId}/features`, { method: 'PUT', body: JSON.stringify(features) }),
    listFeatureCategories: () =>
      request<CompetitorFeatureCategory[]>('/superadmin/feature-categories'),
    createFeatureCategory: (data: { slug: string; label: string; sortOrder?: number }) =>
      request<CompetitorFeatureCategory>('/superadmin/feature-categories', { method: 'POST', body: JSON.stringify(data) }),
    updateFeatureCategory: (id: string, data: Partial<{ slug: string; label: string; sortOrder: number }>) =>
      request<CompetitorFeatureCategory>(`/superadmin/feature-categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteFeatureCategory: (id: string) =>
      request<{ ok: boolean }>(`/superadmin/feature-categories/${id}`, { method: 'DELETE' }),
    createFeatureDefinition: (categoryId: string, data: { key: string; label: string; description?: string; sortOrder?: number }) =>
      request<CompetitorFeatureDefinition>(`/superadmin/feature-categories/${categoryId}/definitions`, { method: 'POST', body: JSON.stringify(data) }),
    updateFeatureDefinition: (id: string, data: Partial<{ key: string; label: string; description: string; sortOrder: number }>) =>
      request<CompetitorFeatureDefinition>(`/superadmin/feature-definitions/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteFeatureDefinition: (id: string) =>
      request<{ ok: boolean }>(`/superadmin/feature-definitions/${id}`, { method: 'DELETE' }),
    getOperatorInfo: () => request<OperatorInfo>('/superadmin/operator-info'),
    updateOperatorInfo: (data: OperatorInfoInput) =>
      request<OperatorInfo>('/superadmin/operator-info', { method: 'PUT', body: JSON.stringify(data) }),
    listPickupItems: () => request<PickupItem[]>('/superadmin/pickup-items'),
    createPickupItem: (data: { itemType: string; itemId?: string; sortOrder?: number }) =>
      request<PickupItem>('/superadmin/pickup-items', { method: 'POST', body: JSON.stringify(data) }),
    updatePickupItem: (id: string, data: { active?: boolean; sortOrder?: number; itemId?: string }) =>
      request<PickupItem>(`/superadmin/pickup-items/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deletePickupItem: (id: string) => request<void>(`/superadmin/pickup-items/${id}`, { method: 'DELETE' }),
  },
  comiuPay: {
    listLinks: () => request<PaymentLink[]>('/admin/comiu-pay/links'),
    createLink: (data: { label: string; amount: number }) =>
      request<PaymentLink>('/admin/comiu-pay/links', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    deactivateLink: (linkId: string) =>
      request<PaymentLink>(`/admin/comiu-pay/links/${linkId}/deactivate`, {
        method: 'PATCH',
      }),
    listPayments: () =>
      request<{ payments: ComiuPayment[]; total: number }>('/admin/comiu-pay/payments'),
    feeSummary: () =>
      request<{
        totalGross: number;
        totalStripeFee: number;
        totalApplicationFee: number;
        totalRefund: number;
        totalFeeRefund: number;
        netReceived: number;
      }>('/admin/comiu-pay/fee-summary'),
  },
  payTos: {
    consentStatus: () =>
      request<{ hasConsented: boolean; version: string | null; agreedAt: string | null }>('/stripe-connect/consent/status'),
    recordConsent: (data: {
      tosVersionId: string;
      consentTerms: boolean;
      consentExternal: boolean;
      consentRisk: boolean;
      consentFee: boolean;
    }) =>
      request<{ consentId: string; alreadyConsented: boolean }>('/stripe-connect/consent', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    currentVersion: () =>
      request<{ id: string; version: string; title: string; content: string; contentHash: string; effectiveAt: string | null } | null>('/public/tos/current'),
  },
  superadminTos: {
    listVersions: () => request<TosVersion[]>('/superadmin/tos-versions'),
    createVersion: (data: { version: string; title: string; content: string; changeNote?: string; effectiveAt?: string }) =>
      request<TosVersion>('/superadmin/tos-versions', { method: 'POST', body: JSON.stringify(data) }),
    updateVersion: (id: string, data: Partial<{ title: string; content: string; changeNote: string; effectiveAt: string; requiresRe: boolean }>) =>
      request<TosVersion>(`/superadmin/tos-versions/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    publishVersion: (id: string) =>
      request<TosVersion>(`/superadmin/tos-versions/${id}/publish`, { method: 'POST' }),
    setCurrentVersion: (id: string) =>
      request<TosVersion>(`/superadmin/tos-versions/${id}/set-current`, { method: 'POST' }),
    consentOverview: () =>
      request<{
        currentVersion: (Pick<TosVersion, 'id' | 'version' | 'title' | 'requiresRe' | 'effectiveAt' | 'contentHash'>) | null;
        consentedCount: number;
        requireReconsentNeeded: boolean;
        recentConsents: Array<{ tenantId: string; adminEmail: string; agreedAt: string; tosVersion: { version: string; title: string } }>;
      }>('/superadmin/tos-consent-overview'),
    listConsents: (tenantId?: string) =>
      request<TosConsentRecord[]>(tenantId ? `/superadmin/tenants/${tenantId}/tos-consents` : '/superadmin/tos-consents'),
    setRequiresRe: (id: string, requiresRe: boolean) =>
      request<TosVersion>(`/superadmin/tos-versions/${id}/requires-re`, {
        method: 'PATCH',
        body: JSON.stringify({ requiresRe }),
      }),
  },
  subscriptions: {
    listPlans: () =>
      request<SubscriptionPlan[]>('/admin/subscriptions/plans'),
    createPlan: (data: SubscriptionPlanInput) =>
      request<SubscriptionPlan>('/admin/subscriptions/plans', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updatePlan: (id: string, data: Partial<SubscriptionPlanInput>) =>
      request<SubscriptionPlan>(`/admin/subscriptions/plans/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    deletePlan: (id: string) =>
      request<{ success: boolean }>(`/admin/subscriptions/plans/${id}`, { method: 'DELETE' }),
    listMembers: () =>
      request<MemberSubscriptionRecord[]>('/admin/subscriptions/members'),
    listInvoices: () =>
      request<InvoiceRecord[]>('/admin/subscriptions/invoices'),
  },
  refunds: {
    list: () => request<RefundRecord[]>('/admin/refunds'),
    create: (data: { reservationId: string; amount: number; reason?: string }) =>
      request<RefundRecord>('/admin/refunds', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },
  liffSubscriptions: {
    get: (tenantId: string) =>
      request<LiffSubscriptionData>(`/liff/${tenantId}/subscriptions`),
    checkout: (tenantId: string, planId: string) =>
      request<{ url: string }>(`/liff/${tenantId}/subscriptions/${planId}/checkout`, { method: 'POST' }),
    cancel: (tenantId: string, planId: string) =>
      request<{ success: boolean }>(`/liff/${tenantId}/subscriptions/${planId}/cancel`, { method: 'POST' }),
  },
  publicCompetitors: {
    list: () => request<Competitor[]>('/public/competitors'),
    get: (slug: string) => request<Competitor>(`/public/competitors/${slug}`),
    featureDefinitions: () => request<CompetitorFeatureCategory[]>('/public/feature-definitions'),
  },
  lineMarketing: {
    scenarios: () => request<LineScenario[]>('/admin/line-marketing/scenarios'),
    getScenario: (id: string) => request<LineScenario>(`/admin/line-marketing/scenarios/${id}`),
    createScenario: (data: CreateLineScenarioInput) => request<LineScenario>('/admin/line-marketing/scenarios', { method: 'POST', body: JSON.stringify(data) }),
    updateScenario: (id: string, data: Partial<CreateLineScenarioInput>) => request<LineScenario>(`/admin/line-marketing/scenarios/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteScenario: (id: string) => request<void>(`/admin/line-marketing/scenarios/${id}`, { method: 'DELETE' }),
    stats: (questionId: string) => request<LineMarketingStats>(`/admin/line-marketing/stats/${questionId}`),
    sessions: (limit?: number) => request<LineChatSession[]>(`/admin/line-marketing/sessions${limit ? `?limit=${limit}` : ''}`),
    members: (params?: { consentOnly?: boolean; limit?: number }) => {
      const q = new URLSearchParams(Object.entries(params ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();
      return request<LineMarketingMember[]>(`/admin/line-marketing/members${q ? `?${q}` : ''}`);
    },
    updateConsent: (lineUserId: string, consent: boolean) => request<void>(`/admin/line-marketing/members/${encodeURIComponent(lineUserId)}/consent`, { method: 'PATCH', body: JSON.stringify({ consent }) }),
  },
  lineBlast: {
    list: () => request<LineBlast[]>('/admin/line-blast'),
    get: (id: string) => request<LineBlast>(`/admin/line-blast/${id}`),
    create: (data: CreateLineBlastInput) => request<LineBlast>('/admin/line-blast', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: Partial<CreateLineBlastInput>) => request<LineBlast>(`/admin/line-blast/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    remove: (id: string) => request<void>(`/admin/line-blast/${id}`, { method: 'DELETE' }),
    preview: (filter: BlastFilter) => request<{ count: number; sample: string[] }>('/admin/line-blast/preview', { method: 'POST', body: JSON.stringify({ filter }) }),
    execute: (id: string) => request<{ sent: number; failed: number }>(`/admin/line-blast/${id}/execute`, { method: 'POST' }),
  },
  businessInfo: {
    get: () => request<BusinessInfo | null>('/admin/business-info'),
    upsert: (data: UpsertBusinessInfoInput) => request<BusinessInfo>('/admin/business-info', { method: 'PUT', body: JSON.stringify(data) }),
    getVisibility: () => request<VisibilityStatus>('/admin/business-info/visibility'),
    updateVisibility: (data: { representativeNamePublic: boolean; addressPublic: boolean; phonePublic: boolean }) =>
      request<VisibilityStatus>('/admin/business-info/visibility', { method: 'PATCH', body: JSON.stringify(data) }),
    getPublic: (tenantCode: string) => request<PublicBusinessInfo>(`/public/business-info/${tenantCode}`),
    getPublicOperatorInfo: () => request<PublicOperatorInfo | null>('/public/operator-info'),
  },
};

// ---- 型定義 ----
export type EventStatus = 'draft' | 'open' | 'closed';
export type ReservationStatus = 'pending_approval' | 'waiting_payment' | 'reserved' | 'waitlisted' | 'attended' | 'cancelled';

export interface Event {
  id: string;
  title: string;
  description?: string;
  descriptionMale?: string | null;
  descriptionFemale?: string | null;
  heldAt: string;
  maleDelayMinutes?: number | null;
  endAt?: string | null;
  location: string;
  locationUrl?: string;
  locationHint?: string | null;
  capacity?: number;
  capacityMale?: number;
  capacityFemale?: number;
  bellGenderRatioAuto?: boolean;
  bellApprovalRequired?: boolean;
  status: EventStatus;
  price: number;
  priceMale?: number;
  priceFemale?: number;
  advancePrice?: number | null;
  paymentRequired: boolean;
  paymentTiming?: string;
  notifyOnReserve: boolean;
  flexMessageEnabled: boolean;
  followFlexEnabled: boolean;
  reservationMessageTemplate?: string | null;
  remindEnabled: boolean;
  remindAt?: string;
  remindedAt?: string;
  reminderMessageTemplate?: string | null;
  createdAt: string;
  updatedAt: string;
  reservedCount?: number;
  waitlistedCount?: number;
  imageUrl?: string | null;
  iconUrl?: string | null;
  collabReadOnly?: boolean;
  category?: string | null;
  categories?: string[];
  tags?: string[];
  levelEnabled?: boolean;
  rosterShareEnabled?: boolean;
  rosterGenderSort?: boolean;
  rosterShareToken?: string | null;
  reserveActionStyle?: string | null;
  reviewCollectEnabled?: boolean | null;
  reviewCollectTiming?: string | null;
  reviewCollectDelayMin?: number | null;
  collab?: {
    groupId: string;
    viewToken: string;
    label: string | null;
    active: boolean;
  } | null;
}

export interface EventInput {
  title: string;
  description?: string;
  descriptionMale?: string | null;
  descriptionFemale?: string | null;
  heldAt: string;
  maleDelayMinutes?: number | null;
  endAt?: string | null;
  location: string;
  locationUrl?: string;
  locationHint?: string | null;
  capacity?: number | null;
  capacityMale?: number | null;
  capacityFemale?: number | null;
  bellGenderRatioAuto?: boolean;
  bellApprovalRequired?: boolean;
  status: EventStatus;
  price: number;
  priceMale?: number | null;
  priceFemale?: number | null;
  advancePrice?: number | null;
  paymentRequired?: boolean;
  paymentTiming?: string;
  notifyOnReserve?: boolean;
  flexMessageEnabled?: boolean;
  followFlexEnabled?: boolean;
  reservationMessageTemplate?: string | null;
  remindEnabled?: boolean;
  remindAt?: string | null;
  reminderMessageTemplate?: string | null;
  imageUrl?: string | null;
  iconUrl?: string | null;
  category?: string | null;
  categories?: string[];
  tags?: string[];
  levelEnabled?: boolean;
  rosterShareEnabled?: boolean;
  rosterGenderSort?: boolean;
  reserveActionStyle?: string | null;
  reviewCollectEnabled?: boolean | null;
  reviewCollectTiming?: string | null;
  reviewCollectDelayMin?: number | null;
}

export interface Member {
  id: string;
  name?: string;
  grade?: string;
  gender?: string;
  level?: string;
  lineUserId: string;
  lineDisplayName?: string | null;
  linePictureUrl?: string | null;
  blockedAt?: string | null;
  createdAt: string;
  eventCount: number;
}

export interface BannedUser {
  id: string;
  lineUserId: string;
  reason?: string;
  bannedAt: string;
}

export interface SupportMessage {
  id: string;
  lineUserId: string;
  tenantId?: string | null;
  content: string;
  fromUser: boolean;
  read: boolean;
  createdAt: string;
}

export interface ErrorLog {
  id: string;
  method: string;
  url: string;
  status: number;
  message: string;
  stack?: string | null;
  createdAt: string;
}

export interface VisibilityStatus {
  representativeNamePublic: boolean;
  addressPublic: boolean;
  phonePublic: boolean;
  hasBusinessInfo: boolean;
}

export interface OperatorInfo {
  operatorName: string | null;
  operatorPhone: string | null;
  inquiryEmail: string | null;
  operatorNamePublic: boolean;
  operatorAddressPublic: boolean;
  operatorPhonePublic: boolean;
}

export interface OperatorInfoInput {
  operatorName?: string | null;
  operatorPhone?: string | null;
  inquiryEmail?: string | null;
  operatorNamePublic?: boolean;
  operatorAddressPublic?: boolean;
  operatorPhonePublic?: boolean;
}

export interface PublicOperatorInfo {
  operatorName: string | null;
  operatorPhone: string | null;
  inquiryEmail: string | null;
  operatorNamePublic: boolean;
  addressPublic: boolean;
  phonePublic: boolean;
  hasUndisclosedItems: boolean;
}

export interface OfficialSiteSettings {
  id?: string;
  status: 'draft' | 'published';
  heroTitle: string;
  heroLead: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  updatedAt: string;
}

export interface OfficialSiteInput {
  status?: 'draft' | 'published';
  heroTitle?: string;
  heroLead?: string;
  primaryCtaLabel?: string;
  primaryCtaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  seoTitle?: string;
  seoDescription?: string;
}

export interface OfficialArticle {
  id: string;
  title: string;
  slug: string;
  excerpt?: string | null;
  body: string;
  category?: string | null;
  areaTags?: string[];
  isPillar?: boolean;
  pillarSlug?: string | null;
  targetKeyword?: string | null;
  ctaTitle?: string | null;
  ctaDescription?: string | null;
  ctaLabel?: string | null;
  ctaHref?: string | null;
  ogImageUrl?: string | null;
  status: 'draft' | 'published';
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfficialArticleInput {
  title: string;
  slug?: string;
  excerpt?: string;
  body: string;
  category?: string;
  areaTags?: string[];
  isPillar?: boolean;
  pillarSlug?: string;
  targetKeyword?: string;
  ctaTitle?: string;
  ctaDescription?: string;
  ctaLabel?: string;
  ctaHref?: string;
  ogImageUrl?: string;
  status?: 'draft' | 'published';
}

export interface AreaHubSummaryRow {
  category: string;
  area: string;
  articleCount: number;
  circleCount: number;
  eventCount: number;
  total: number;
  indexable: boolean;
}

export interface AreaHubSetting {
  id: string;
  category: string;
  area: string;
  description?: string | null;
  faqEnabled?: boolean | null;
  relatedArticleLimit?: number | null;
  nearbyAreas: string[];
  indexable?: boolean | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  updatedAt: string;
}

export interface AreaHubSettingInput {
  description?: string;
  faqEnabled?: boolean;
  relatedArticleLimit?: number;
  nearbyAreas?: string[];
  indexable?: boolean;
  seoTitle?: string;
  seoDescription?: string;
}

export interface SupportThread {
  lineUserId: string;
  tenantId: string | null;
  lastMessage: string;
  lastAt: string;
  unread: number;
}

export interface MemberDetail extends Member {
  comment?: string | null;
  customAnswers?: Record<string, CustomAnswerValue> | null;
  reservations: Array<{
    id: string;
    status: ReservationStatus;
    reservedAt: string;
    paidAt?: string;
    event: Event;
  }>;
}

export interface Reservation {
  id: string;
  status: ReservationStatus;
  waitlistOrder?: number;
  reservedAt: string;
  paidAt?: string;
  member: {
    id: string;
    name?: string;
    grade?: string;
    gender?: string;
    lineDisplayName?: string | null;
    linePictureUrl?: string | null;
  };
}

export interface LiffEvent {
  id: string;
  title: string;
  description?: string;
  descriptionMale?: string | null;
  descriptionFemale?: string | null;
  heldAt: string;
  endAt?: string | null;
  location: string;
  locationUrl?: string | null;
  locationHint?: string | null;
  capacity?: number;
  capacityMale?: number | null;
  capacityFemale?: number | null;
  status: EventStatus;
  price: number;
  priceMale?: number | null;
  priceFemale?: number | null;
  paymentRequired: boolean;
  paymentTiming?: string | null;
  advancePrice?: number | null;
  advancePriceMale?: number | null;
  advancePriceFemale?: number | null;
  reservedCount: number;
  reservedCountMale?: number;
  reservedCountFemale?: number;
  imageUrl?: string;
  iconUrl?: string;
  levelEnabled?: boolean;
  rosterShareEnabled?: boolean;
  rosterGenderSort?: boolean;
  rosterShareToken?: string | null;
  reserveActionStyle?: string | null;
  category?: string | null;
  categories?: string[];
  socialProof?: EventSocialProof | null;
  genderCapacityRevealThreshold?: number;
}

export interface TosVersion {
  id: string;
  version: string;
  title: string;
  content: string;
  contentHash: string;
  status: 'DRAFT' | 'PUBLISHED';
  isCurrent: boolean;
  requiresRe: boolean;
  effectiveAt: string | null;
  changeNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TosConsentRecord {
  id: string;
  tenantId: string;
  adminAccountId: string;
  adminEmail: string;
  tosVersionId: string;
  agreedAt: string;
  consentTerms: boolean;
  consentExternal: boolean;
  consentRisk: boolean;
  consentFee: boolean;
}

export interface PaymentLink {
  id: string;
  tenantId: string;
  label: string;
  amount: number;
  stripePaymentLinkId: string;
  url: string;
  active: boolean;
  createdAt: string;
}

export interface ComiuPayment {
  id: string;
  amount: number;
  description: string;
  createdAt: string;
  status: string;
  receiptUrl: string | null;
}

export type EventSocialProofKind = 'balanced' | 'ratio_3_2' | 'size' | 'combined' | 'bell_gender_ratio_auto';

export interface EventSocialProof {
  kind: EventSocialProofKind;
  text: string;
}

export interface EventSocialProofRule {
  enabled: boolean;
  label: string;
}

export interface EventSocialProofSettings {
  enabled: boolean;
  minGenderSample: number;
  balanced: EventSocialProofRule;
  ratio32: EventSocialProofRule;
  balanceDifference4To9: number;
  balanceDifference10To39: number;
  balanceDifference40To69: number;
  balanceDifference70To99: number;
  balanceDifference100PlusPercent: number;
  ratio32MinMalePercent: number;
  ratio32MaxMalePercent: number;
  minParticipantsForVolume: number;
  genderCapacityRevealThreshold: number;
}

export interface LiffTenantReview {
  id: string;
  content: string;
  isPublished: boolean;
  createdAt: string;
}

export interface AdminTenantReview {
  id: string;
  content: string;
  createdAt: string;
  isPublished: boolean;
  member: {
    id: string;
    name?: string | null;
    grade?: string | null;
  };
}

export interface ReserveInput {
  eventId: string;
  name?: string;
  grade?: string;
  gender?: string;
  level?: string;
  comment?: string;
  customAnswers?: Record<string, CustomAnswerValue>;
}

export interface MobileManageSettings {
  linkUrl: string | null;
  hideLevel: boolean;
  hideLineNotify: boolean;
  reserveActionStyle: 'comiu' | 'line';
}

export type CustomProfileQuestionType = 'text' | 'radio' | 'checkbox' | 'select';

export interface CustomProfileQuestion {
  id: string;
  label: string;
  type?: CustomProfileQuestionType;
  placeholder?: string;
  options?: string[];
  required?: boolean;
}

export type CustomAnswerValue = string | string[];

export interface Tenant {
  id: string;
  code?: string;
  name: string;
  description?: string;
  reviewsSeoDescription?: string | null;
  eventsSeoTitle?: string | null;
  eventsSeoDescription?: string | null;
  publicBlogUrl?: string;
  tags?: string[];
  typeTags?: string[];
  activityTags?: string[];
  tenantAttributes?: string[];
  portalCategory?: string | null;
  tenantAreaTags?: string[];
  lineChannelId?: string;
  lineChannelSecret?: string;
  lineChannelAccessToken?: string;
  liffId?: string;
  lineBasicConfigured?: boolean;
  lineChannelSecretConfigured?: boolean;
  lineChannelAccessTokenConfigured?: boolean;
  lineConfigured?: boolean;
  organizerLineUserId?: string;
  lineDisplayName?: string;
  linePictureUrl?: string;
  stripePublishableKey?: string | null;
  stripeSecretKey?: string | null;
  stripeWebhookSecret?: string | null;
  plan: 'free' | 'standard' | 'pro';
  planStartedAt?: string | null;
  liffEventView?: string;
  reservationMessageTemplate?: string | null;
  reminderMessageTemplate?: string | null;
  activityTickerEnabled?: boolean;
  showEventsIntroText?: boolean;
  eventSocialProofSettings?: EventSocialProofSettings | null;
  requireName?: boolean;
  requireGrade?: boolean;
  requireGender?: boolean;
  showLevel?: boolean;
  showComment?: boolean;
  customProfileQuestions?: CustomProfileQuestion[] | null;
  referrerOptions?: string[];
  themeColor?: string;
  iconUrl?: string | null;
  staffViewEnabled?: boolean;
  staffViewToken?: string | null;
  subscriptionNotifyEnabled?: boolean;
  subscriptionNotifyTemplate?: string | null;
  subscriptionNotifyFlexContents?: unknown | null;
  subscriptionNotifyButtonText?: string | null;
  subscriptionNotifyButtonUrl?: string | null;
  reviewCollectEnabled?: boolean;
  reviewCollectTiming?: string;
  reviewCollectTemplate?: string | null;
  reviewCollectButtonText?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  bannedAt?: string | null;
}

export interface TenantWithStats extends Tenant {
  memberCount: number;
  organizerEmail?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  paypayEnabled?: boolean;
  lineConfigured?: boolean;
  isIndexAllowed?: boolean;
  portalListed?: boolean;
  tenantAttributes?: string[];
}

export interface PickupItem {
  id: string;
  itemType: 'tenant' | 'article' | 'tag';
  itemId?: string | null;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantInput {
  name: string;
  description?: string;
  reviewsSeoDescription?: string;
  eventsSeoTitle?: string;
  eventsSeoDescription?: string;
  publicBlogUrl?: string;
  tags?: string[];
  typeTags?: string[];
  activityTags?: string[];
  tenantAttributes?: string[];
  portalCategory?: string | null;
  tenantAreaTags?: string[];
  lineChannelId?: string;
  lineChannelSecret?: string;
  lineChannelAccessToken?: string;
  liffId?: string;
  organizerLineUserId?: string;
  stripePublishableKey?: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  liffEventView?: string;
  reservationMessageTemplate?: string;
  reminderMessageTemplate?: string;
  activityTickerEnabled?: boolean;
  showEventsIntroText?: boolean;
  eventSocialProofSettings?: EventSocialProofSettings;
  requireName?: boolean;
  requireGrade?: boolean;
  requireGender?: boolean;
  showLevel?: boolean;
  showComment?: boolean;
  customProfileQuestions?: CustomProfileQuestion[];
  referrerOptions?: string[];
  themeColor?: string;
  iconUrl?: string;
  code?: string;
  subscriptionNotifyEnabled?: boolean;
  subscriptionNotifyTemplate?: string;
  subscriptionNotifyFlexContents?: unknown;
  subscriptionNotifyButtonText?: string;
  subscriptionNotifyButtonUrl?: string;
  reviewCollectEnabled?: boolean;
  reviewCollectTiming?: string;
  reviewCollectTemplate?: string;
  reviewCollectButtonText?: string;
}

export interface LiffTenant {
  id: string;
  code?: string;
  name: string;
  description?: string;
  tags?: string[];
  typeTags?: string[];
  activityTags?: string[];
  lineDisplayName?: string;
  linePictureUrl?: string;
  iconUrl?: string;
  lineChannelId?: string;
  liffId?: string;
  liffEventView?: string;
  activityTickerEnabled?: boolean;
  requireName?: boolean;
  requireGrade?: boolean;
  requireGender?: boolean;
  showLevel?: boolean;
  showComment?: boolean;
  customProfileQuestions?: CustomProfileQuestion[] | null;
  themeColor?: string;
  reserveActionStyle?: string | null;
  reserveLineUrl?: string | null;
  contactUrl?: string | null;
}

export interface LiffReservation {
  id: string;
  status: ReservationStatus;
  waitlistOrder?: number;
  reservedAt: string;
  alreadyReserved?: boolean;
}

export interface LiffProfile {
  id: string;
  name?: string;
  grade?: string;
  gender?: string;
  level?: string;
  comment?: string;
  customAnswers?: Record<string, CustomAnswerValue> | null;
}

export interface LiffMyReservation {
  id: string;
  status: ReservationStatus;
  waitlistOrder?: number | null;
  event: {
    id: string;
    title: string;
    heldAt: string;
    endAt?: string | null;
    location: string;
    locationHint?: string | null;
    price: number;
    priceMale?: number | null;
    priceFemale?: number | null;
    description?: string | null;
    descriptionMale?: string | null;
    descriptionFemale?: string | null;
    category?: string | null;
    categories?: string[];
  };
}

export interface ReserveResult {
  id: string;
  status: 'pending_approval' | 'reserved' | 'waitlisted' | 'waiting_payment';
  waitlistOrder?: number;
  stripeCheckoutUrl?: string;
  alreadyReserved?: boolean;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description?: string | null;
  monthlyPrice: number;
  monthlyPriceMale?: number | null;
  monthlyPriceFemale?: number | null;
  features: string[];
  stripeProductId?: string | null;
  stripePriceId?: string | null;
  stripePriceIdMale?: string | null;
  stripePriceIdFemale?: string | null;
  active: boolean;
  activeSubscriberCount?: number;
  createdAt: string;
}

export interface SubscriptionPlanInput {
  name: string;
  description?: string;
  monthlyPrice?: number;
  monthlyPriceMale?: number;
  monthlyPriceFemale?: number;
  features?: string[];
}

export interface MemberSubscriptionRecord {
  id: string;
  memberId: string;
  memberName: string;
  memberGender?: string | null;
  planId: string;
  planName: string;
  monthlyPrice: number;
  status: string;
  currentPeriodEnd?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
}

export interface LiffSubscriptionData {
  plans: {
    id: string;
    name: string;
    description?: string | null;
    monthlyPrice: number;
    monthlyPriceMale?: number | null;
    monthlyPriceFemale?: number | null;
    features: string[];
    memberEventPriceMale?: number | null;
    memberEventPriceFemale?: number | null;
  }[];
  mySubscriptions: {
    id: string;
    planId: string;
    planName: string;
    status: string;
    currentPeriodEnd?: string | null;
    cancelledAt?: string | null;
  }[];
  activeSubscribedPlanIds: string[];
  memberPricing: { priceMale?: number; priceFemale?: number };
  memberGender?: string | null;
}

export interface RefundRecord {
  id: string;
  reservationId: string;
  tenantId: string;
  stripeRefundId?: string | null;
  amount: number;
  reason?: string | null;
  status: string;
  refundedAt?: string | null;
  adminAccountId: string;
  createdAt: string;
  reservation?: {
    id: string;
    stripePaymentIntentId?: string | null;
    finalPrice?: number | null;
    event?: { title: string; heldAt: string } | null;
    member?: { name: string } | null;
  };
}

export interface AppFeeConfig {
  id: string;
  tenantId: string | null;
  paymentType: string;
  feeRate: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantFeeDisplayInfo {
  paypayStatus: 'disabled' | 'capability_pending' | 'unavailable' | 'available';
  paypayWanted: boolean;
  configs: Array<{
    paymentType: 'event_advance' | 'payment_link' | 'subscription';
    feeRate: number;
    standardFeeRate: number;
    enabled: boolean;
    isCustom: boolean;
  }>;
}

export interface AppFeeConfigHistory {
  id: string;
  appFeeConfigId: string;
  changedBy: string;
  oldFeeRate: number | null;
  newFeeRate: number | null;
  oldEnabled: boolean | null;
  newEnabled: boolean | null;
  reason: string | null;
  createdAt: string;
}

export interface RevenueReport {
  totalApplicationFee: number;
  totalStripeFee: number;
  totalFeeRefund: number;
  netRevenue: number;
  byPaymentType: {
    paymentType: string;
    applicationFee: number;
    feeRefund: number;
  }[];
}

export interface InvoiceRecord {
  id: string;
  status: string | null;
  amount_paid: number;
  amount_due: number;
  currency: string;
  created: number;
  period_end: number;
  customer_email?: string | null;
  hosted_invoice_url?: string | null;
  subscription?: string | null;
}

// ---- ヘルパー関数 ----
export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
}

export function formatDateOnly(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
}

// イベントの日程表示を「10/30(金)18:00～21:00」で統一するための共通フォーマッタ。
// 終了時刻が無い/開始時刻以前の不正な値の場合は開始時刻のみ返す。
export function formatEventSchedule(heldAt: string, endAt?: string | null): string {
  const start = new Date(heldAt);
  const datePart = start.toLocaleDateString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'Asia/Tokyo',
  });
  const startTime = start.toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
  const end = endAt ? new Date(endAt) : null;
  if (!end || end.getTime() <= start.getTime()) {
    return `${datePart}${startTime}`;
  }
  const endTime = end.toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
  return `${datePart}${startTime}～${endTime}`;
}

// 男女別定員の残り枠表示。しきい値（revealThreshold、既定20）を切るまでは
// 「募集中」とだけ伝え、具体的な残数は出さない。0以下になったら満員メッセージに切り替える。
// しきい値は社会的証明CMS設定（genderCapacityRevealThreshold）で管理者が調整できる。
export type GenderCapacityState = 'full' | 'low' | 'available';

export function genderCapacityStatus(genderLabel: '男性' | '女性', capacity: number | null | undefined, reservedCount: number | null | undefined, revealThreshold = 20): { label: string; state: GenderCapacityState } | null {
  if (capacity == null || reservedCount == null) return null;
  const remaining = capacity - reservedCount;
  if (remaining <= 0) {
    return { label: `${genderLabel}枠満員になりました！`, state: 'full' };
  }
  if (remaining <= revealThreshold) {
    return { label: `${genderLabel}残り枠${remaining}名`, state: 'low' };
  }
  return { label: `${genderLabel}募集中`, state: 'available' };
}

export interface PublicTenant {
  id: string;
  code?: string | null;
  name: string;
  description?: string;
  tags?: string[];
  typeTags?: string[];
  activityTags?: string[];
  lineDisplayName?: string;
  linePictureUrl?: string;
  liffId?: string | null;
  publicBlogUrl?: string;
  memberCount: number;
  eventCount: number;
  accessCount: number;
  pages?: PublicPageSummary[];
  events?: { tags?: string[] }[];
}

export interface PublicPageSummary {
  id: string;
  title: string;
  slug: string;
  seoDescription?: string | null;
  updatedAt: string;
}

export interface PublicSitemapPage {
  tenantCode: string;
  slug: string;
  updatedAt: string;
}

export interface PublicPage {
  id: string;
  tenantId: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  body: string;
  coverImageUrl?: string | null;
  imageUrls?: string[];
  imageCaptions?: string[];
  dividerText?: string | null;
  textColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  backgroundOpacity?: number | null;
  navColor?: string | null;
  navOpacity?: number | null;
  imageLayout?: string | null;
  heroImageMode?: string | null;
  heroNavPosition?: string | null;
  heroImagePosition?: string | null;
  heroTextPosition?: string | null;
  heroTextX?: number | null;
  heroTextY?: number | null;
  heroTextWidth?: number | null;
  buttonBgColor?: string | null;
  buttonBgOpacity?: number | null;
  buttonTextOpacity?: number | null;
  blocks?: any[] | null;
  heroOverlayOpacity?: number | null;
  heroOverlayColor?: string | null;
  reserveViewStyle?: string | null;
  reserveEventCardBg?: string | null;
  reserveEventTitleColor?: string | null;
  reserveEventDateColor?: string | null;
  reserveEventMetaColor?: string | null;
  reserveButtonBgColor?: string | null;
  reserveButtonTextColor?: string | null;
  reserveButtonBorderColor?: string | null;
  globalBorderColor?: string | null;
  globalRadius?: number | null;
  globalBorderWidth?: number | null;
  fontFamily?: string | null;
  titleFont?: string | null;
  titleColor?: string | null;
  titleSize?: string | null;
  titleAlign?: string | null;
  subtitleFont?: string | null;
  subtitleSize?: string | null;
  subtitleColor?: string | null;
  subtitleMarginTop?: number | null;
  bodySize?: string | null;
  layoutVariant?: string | null;
  aboutLabel?: string | null;
  reserveLabel?: string | null;
  blogLabel?: string | null;
  contactLabel?: string | null;
  navAboutUrl?: string;
  navReserveUrl?: string;
  navBlogUrl?: string;
  navContactUrl?: string;
  buttonStyle?: string | null;
  buttonLayout?: string | null;
  buttonOpacity?: number | null;
  buttonRadius?: number | null;
  buttonSize?: number | null;
  headerText?: string | null;
  reserveSettings?: { reserveActionStyle?: 'comiu' | 'line'; reserveLineUrl?: string | null } | null;
  contactSettings?: { contactUrl?: string | null; contactTitle?: string | null; contactLead?: string | null; contactMessage?: string | null } | null;
  navigationSettings?: Record<string, unknown> | null;
  designSettings?: Record<string, unknown> | null;
  sectionSettings?: Record<string, unknown> | null;
  socialSettings?: Record<string, unknown> | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  orgNameDisplayType?: string | null;
  orgLogoWordmarkUrl?: string | null;
  orgLogoWordmarkSize?: number | null;
  titleLogoLayout?: 'stacked' | 'inline';
  status: 'draft' | 'published';
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPageInput {
  title: string;
  slug?: string;
  subtitle?: string;
  body: string;
  coverImageUrl?: string;
  imageUrls?: string[];
  imageCaptions?: string[];
  dividerText?: string;
  textColor?: string;
  bodyTextColor?: string;
  navButtonTextColor?: string;
  accentColor?: string;
  backgroundColor?: string;
  backgroundOpacity?: number;
  navColor?: string;
  navOpacity?: number;
  imageLayout?: string;
  heroImageMode?: string;
  heroNavPosition?: string;
  heroOutsideKeys?: string[];
  heroImagePosition?: string;
  heroTextPosition?: string;
  heroTextX?: number;
  heroTextY?: number;
  heroTextWidth?: number;
  buttonBgColor?: string;
  buttonBgOpacity?: number;
  buttonTextOpacity?: number;
  blocks?: any[];
  heroOverlayOpacity?: number;
  heroOverlayColor?: string;
  reserveViewStyle?: string;
  fontFamily?: string;
  titleFont?: string;
  titleColor?: string;
  titleSize?: string;
  titleAlign?: string;
  subtitleFont?: string;
  subtitleSize?: string;
  subtitleColor?: string;
  subtitleMarginTop?: number;
  bodySize?: string;
  layoutVariant?: string;
  buttonStyle?: string;
  buttonLayout?: string;
  buttonOpacity?: number;
  buttonRadius?: number;
  buttonSize?: number;
  headerText?: string;
  reserveSettings?: { reserveActionStyle?: 'comiu' | 'line'; reserveLineUrl?: string | null } | null;
  contactSettings?: { contactUrl?: string | null; contactTitle?: string | null; contactLead?: string | null; contactMessage?: string | null } | null;
  navigationSettings?: Record<string, unknown> | null;
  designSettings?: Record<string, unknown> | null;
  sectionSettings?: Record<string, unknown> | null;
  socialSettings?: Record<string, unknown> | null;
  footerTextColor?: string;
  footerContact?: string;
  footerContactColor?: string;
  footerContactTextColor?: string;
  contactTitle?: string;
  contactLead?: string;
  contactMessage?: string;
  contactTitleColor?: string;
  contactLeadColor?: string;
  contactMessageColor?: string;
  reserveTitle?: string;
  reserveLead?: string;
  reserveTitleColor?: string;
  reserveLeadColor?: string;
  reserveEventTitleColor?: string;
  reserveEventDateColor?: string;
  reserveEventMetaColor?: string;
  reserveEventCardBg?: string;
  reserveButtonBgColor?: string;
  reserveButtonTextColor?: string;
  reserveButtonBorderColor?: string;
  globalBorderColor?: string;
  globalRadius?: number;
  globalBorderWidth?: number;
  reserveActionStyle?: 'comiu' | 'line';
  reserveLineUrl?: string;
  blogPostCardBg?: string;
  blogPostTitleColor?: string;
  blogTitle?: string;
  blogLead?: string;
  blogTitleColor?: string;
  blogLeadColor?: string;
  reviewsEnabled?: boolean;
  reviewsLabel?: string;
  reviewsTitle?: string;
  reviewsLead?: string;
  reviewsTitleColor?: string;
  reviewsLeadColor?: string;
  footerLine?: string;
  footerInstagram?: string;
  footerX?: string;
  aboutLabel?: string;
  reserveLabel?: string;
  blogLabel?: string;
  contactLabel?: string;
  navAboutUrl?: string;
  navReserveUrl?: string;
  navBlogUrl?: string;
  navContactUrl?: string;
  seoTitle?: string;
  seoDescription?: string;
  orgNameDisplayType?: string;
  orgLogoWordmarkUrl?: string;
  orgLogoWordmarkAlt?: string;
  orgLogoWordmarkSize?: number;
  titleLogoLayout?: 'stacked' | 'inline';
  subtitleHeroX?: number;
  subtitleHeroY?: number | null;
  sectionOrder?: string[];
  navOrder?: string[];
  customNavButtons?: Array<{ id: string; label: string; url: string }>;
  contentOrder?: string[];
  blockOrder?: string[];
  displayFields?: {
    location?: boolean;
    price?: boolean;
    capacity?: boolean;
    description?: boolean;
  };
  slugLocked?: boolean;
  status?: 'draft' | 'published';
}

export interface TenantReview {
  id: string;
  content: string;
  createdAt: string;
  authorName: string;
  authorIconUrl?: string | null;
}

export interface BlogPostSummary {
  id: string;
  title: string;
  slug: string;
  excerpt?: string | null;
  tags?: string[];
  coverImageUrl?: string | null;
  publishedAt?: string | null;
  createdAt: string;
}

export interface BlogPost extends BlogPostSummary {
  body: string;
  status: 'draft' | 'published';
  updatedAt: string;
  tenant?: {
    id: string;
    code?: string | null;
    name: string;
    lineDisplayName?: string | null;
    linePictureUrl?: string | null;
    iconUrl?: string | null;
    isIndexAllowed?: boolean | null;
    plan?: string | null;
  };
}

export interface PortalBlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt?: string | null;
  tags: string[];
  coverImageUrl?: string | null;
  publishedAt?: string | null;
  tenant: {
    code?: string | null;
    name: string;
    lineDisplayName?: string | null;
    linePictureUrl?: string | null;
    iconUrl?: string | null;
  };
}

export interface BlogPostInput {
  title: string;
  body: string;
  excerpt?: string;
  tags?: string[];
  status?: 'draft' | 'published';
  publishedAt?: string;
}

export interface PublicCmsPage {
  id: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  body: string;
  coverImageUrl?: string | null;
  imageUrls?: string[];
  imageCaptions?: string[];
  dividerText?: string | null;
  textColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  heroImageMode?: string | null;
  heroNavPosition?: string | null;
  heroImagePosition?: string | null;
  heroTextPosition?: string | null;
  heroTextX?: number | null;
  heroTextY?: number | null;
  heroTextWidth?: number | null;
  buttonBgColor?: string | null;
  buttonBgOpacity?: number | null;
  buttonTextOpacity?: number | null;
  blocks?: any[] | null;
  heroOverlayOpacity?: number | null;
  heroOverlayColor?: string | null;
  fontFamily?: string | null;
  titleFont?: string | null;
  titleColor?: string | null;
  titleSize?: string | null;
  titleAlign?: string | null;
  subtitleFont?: string | null;
  subtitleSize?: string | null;
  subtitleColor?: string | null;
  subtitleMarginTop?: number | null;
  bodySize?: string | null;
  layoutVariant?: string | null;
  aboutLabel?: string | null;
  reserveLabel?: string | null;
  blogLabel?: string | null;
  contactLabel?: string | null;
  navColor?: string | null;
  navOpacity?: number | null;
  backgroundOpacity?: number | null;
  reserveViewStyle?: string | null;
  buttonStyle?: string | null;
  buttonLayout?: string | null;
  buttonOpacity?: number | null;
  buttonRadius?: number | null;
  buttonSize?: number | null;
  headerText?: string | null;
  reserveSettings?: { reserveActionStyle?: 'comiu' | 'line'; reserveLineUrl?: string | null } | null;
  contactSettings?: { contactUrl?: string | null; contactTitle?: string | null; contactLead?: string | null; contactMessage?: string | null } | null;
  navigationSettings?: Record<string, unknown> | null;
  designSettings?: Record<string, unknown> | null;
  sectionSettings?: Record<string, unknown> | null;
  socialSettings?: Record<string, unknown> | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  orgNameDisplayType?: string | null;
  orgLogoWordmarkUrl?: string | null;
  orgLogoWordmarkAlt?: string | null;
  orgLogoWordmarkSize?: number | null;
  publishedAt?: string | null;
  updatedAt: string;
  tenant: {
    id: string;
    code?: string | null;
    name: string;
    description?: string | null;
    lineDisplayName?: string | null;
    linePictureUrl?: string | null;
    iconUrl?: string | null;
    liffId?: string | null;
    isIndexAllowed?: boolean | null;
    plan?: string | null;
  };
}

export interface PublicRoster {
  event: {
    title: string;
    heldAt: string;
    location: string;
    locationHint?: string | null;
    levelEnabled: boolean;
    referrerOptions: string[];
    bellApprovalRequired?: boolean;
  };
  reservations: {
    id: string;
    name: string | null;
    grade: string | null;
    gender: string | null;
    level: string | null;
    comment: string | null;
    linePictureUrl: string | null;
    status: ReservationStatus;
    waitlistOrder: number | null;
    referrer: string | null;
    staffNote: string | null;
  }[];
}

// 合同開催（コラボイベント）の統合名簿。複数テナントの予約をまたいで表示するが、
// 参加者側には一切見せない運営専用ページでのみ使う。
export interface CollabRosterParticipant {
  id: string;
  tenantId: string;
  // tenantId は assignedTenantId 優先で上書き済みの値
  tenantName: string;
  eventId: string;
  name: string | null;
  grade: string | null;
  gender: string | null;
  level: string | null;
  comment: string | null;
  linePictureUrl: string | null;
  status: ReservationStatus;
  waitlistOrder: number | null;
  referrer: string | null;
  staffNote: string | null;
  isDuplicate: boolean;
}

export interface CollabRoster {
  group: { label: string | null };
  tenants: {
    tenantId: string;
    tenantName: string;
    eventId: string;
    eventTitle: string;
    heldAt: string;
    referrerOptions: string[];
  }[];
  participants: CollabRosterParticipant[];
}

export interface PayInfo {
  reservationId: string;
  status: ReservationStatus;
  paidAt: string | null;
  eventTitle: string;
  heldAt: string;
  amount: number;
  tenantName: string;
  tenantIconUrl: string | null;
}

export interface CollabGroupAdmin {
  id: string;
  label: string | null;
  viewToken: string;
  active: boolean;
  createdAt: string;
  eventLinks: {
    eventId: string;
    event: {
      id: string;
      title: string;
      heldAt: string;
      tenantId: string;
      tenant: { id: string; name: string; lineDisplayName: string | null };
    };
  }[];
}

// 運営専用リンク（ログイン不要だが参加者へは共有しないURL）でのみ、学校名などの
// カスタム質問回答や予約日時まで見せる。参加者向けのPublicRosterには含めない。
export interface StaffViewReservation {
  id: string;
  name: string | null;
  grade: string | null;
  gender: string | null;
  level: string | null;
  comment: string | null;
  customAnswers: { label: string; value: string | string[] }[];
  linePictureUrl: string | null;
  status: ReservationStatus;
  waitlistOrder: number | null;
  reservedAt: string;
  tenantId?: string | null;
  isDuplicate?: boolean;
  paymentMethod?: string | null;
  finalPrice?: number | null;
  doorCollectionAmount?: number | null;
}

export interface StaffViewGenderSummary {
  total: number;
  male: number;
  female: number;
  waitlisted: number;
  duplicateCount?: number;
}

export interface StaffViewEventList {
  tenantName: string;
  events: ({
    id: string;
    title: string;
    status: EventStatus;
    heldAt: string;
    location: string;
    locationHint?: string | null;
    capacity: number | null;
  } & StaffViewGenderSummary)[];
}

export interface StaffViewEventDetail {
  event: {
    title: string;
    heldAt: string;
    endAt: string | null;
    location: string;
    locationHint?: string | null;
    capacity: number | null;
    capacityMale: number | null;
    capacityFemale: number | null;
    levelEnabled: boolean;
    status: EventStatus;
    isCollab?: boolean;
    collabTenants?: { tenantId: string; tenantName: string }[];
    collabGroupId?: string | null;
  };
  summary: StaffViewGenderSummary;
  reservations: StaffViewReservation[];
}

export interface PublicEvent {
  id: string;
  tenantId: string;
  tenantCode?: string | null;
  liffId?: string | null;
  title: string;
  heldAt: string;
  location: string;
  locationHint?: string | null;
  price: number;
  priceMale?: number | null;
  priceFemale?: number | null;
  capacity?: number;
  reservedCount: number;
  socialProof?: EventSocialProof | null;
  iconUrl?: string;
  imageUrl?: string;
  viewCount: number;
  tenantAccessCount: number;
  category?: string | null;
  categories?: string[];
  tags: string[];
  tenant: {
    id: string;
    code?: string | null;
    name: string;
    lineDisplayName?: string;
    linePictureUrl?: string;
    iconUrl?: string;
  };
}

// ─── 競合比較CMS ────────────────────────────────────────────────────────────

export type FeatureStatus = 'support' | 'unsupported' | 'conditional' | 'unconfirmed';
export type CompetitorStatus = 'draft' | 'published' | 'archived';
export type PlanType = 'free' | 'paid' | 'enterprise';
export type PaymentTypeKey = 'event_advance' | 'payment_link' | 'subscription' | 'card' | 'paypay' | 'other';

export interface CompetitorPaymentFee {
  id: string;
  planId: string;
  paymentType: PaymentTypeKey;
  paymentMethod: string | null;
  feeRate: string | null;
  fixedFeeJpy: number | null;
  withdrawalFeeJpy: number | null;
  minFeeJpy: number | null;
  feePaidBy: string | null;
  applicableCondition: string | null;
  taxIncluded: boolean;
  sourceUrl: string | null;
  confirmedAt: string | null;
  notes: string | null;
  sortOrder: number;
}

export interface CompetitorPlan {
  id: string;
  competitorId: string;
  planName: string;
  planType: PlanType;
  initialFeeJpy: number | null;
  monthlyFeeJpy: number | null;
  contractPeriod: string | null;
  taxIncluded: boolean;
  notes: string | null;
  sourceUrl: string | null;
  confirmedAt: string | null;
  sortOrder: number;
  paymentFees: CompetitorPaymentFee[];
  features?: CompetitorFeature[];
}

export interface CompetitorFeature {
  id: string;
  competitorId: string;
  planId: string | null;
  featureKey: string;
  status: FeatureStatus;
  note: string | null;
  sourceUrl: string | null;
  confirmedAt: string | null;
}

export interface Competitor {
  id: string;
  slug: string;
  name: string;
  officialUrl: string | null;
  logoUrl: string | null;
  tagline: string | null;
  summary: string | null;
  targetAudience: string | null;
  sortOrder: number;
  status: CompetitorStatus;
  surveyedAt: string | null;
  createdAt: string;
  updatedAt: string;
  plans: CompetitorPlan[];
  features: CompetitorFeature[];
}

export interface CompetitorSummary {
  id: string;
  slug: string;
  name: string;
  status: CompetitorStatus;
  surveyedAt: string | null;
  sortOrder: number;
  plans: { id: string; planName: string; planType: PlanType }[];
  _count?: { features: number };
}

export interface CompetitorFeatureDefinition {
  id: string;
  categoryId: string;
  key: string;
  label: string;
  description: string | null;
  sortOrder: number;
}

export interface CompetitorFeatureCategory {
  id: string;
  slug: string;
  label: string;
  sortOrder: number;
  definitions: CompetitorFeatureDefinition[];
}

export interface CreateCompetitorInput {
  slug: string;
  name: string;
  officialUrl?: string;
  logoUrl?: string;
  tagline?: string;
  summary?: string;
  targetAudience?: string;
  sortOrder?: number;
  status?: CompetitorStatus;
  surveyedAt?: string;
}

export interface CreatePlanInput {
  planName: string;
  planType: PlanType;
  initialFeeJpy?: number | null;
  monthlyFeeJpy?: number | null;
  contractPeriod?: string;
  taxIncluded?: boolean;
  notes?: string;
  sourceUrl?: string;
  confirmedAt?: string;
  sortOrder?: number;
}

export interface CreatePaymentFeeInput {
  paymentType: PaymentTypeKey;
  paymentMethod?: string;
  feeRate?: number | null;
  fixedFeeJpy?: number | null;
  withdrawalFeeJpy?: number | null;
  minFeeJpy?: number | null;
  feePaidBy?: string;
  applicableCondition?: string;
  taxIncluded?: boolean;
  sourceUrl?: string;
  confirmedAt?: string;
  notes?: string;
  sortOrder?: number;
}

export interface UpsertFeatureInput {
  featureKey: string;
  planId?: string | null;
  status: FeatureStatus;
  note?: string;
  sourceUrl?: string;
  confirmedAt?: string;
}

export function formatDateShort(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo',
  });
}

export interface ScenarioNode {
  id: string;
  type: 'question' | 'message' | 'redirect' | 'end' | 'profile_question' | 'consent';
  text: string;
  quickReplies?: { label: string; value: string; nextNodeId?: string; redirectUrl?: string }[];
  questionId?: string;
  skipIfAnswered?: boolean;
  redirectUrl?: string;
  consentType?: string;
  profileField?: string;
  nextNodeId?: string | null;
}

export interface LineScenario {
  id: string;
  name: string;
  enabled: boolean;
  triggerType: string;
  triggerValue: string | null;
  nodes: ScenarioNode[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateLineScenarioInput {
  name: string;
  enabled?: boolean;
  triggerType: string;
  triggerValue?: string;
  nodes: ScenarioNode[];
}

export interface LineChatSession {
  id: string;
  lineUserId: string;
  scenarioId: string;
  currentNodeId: string;
  answers: Record<string, string>;
  completedAt: string | null;
  createdAt: string;
  scenario: { name: string };
}

export interface LineMarketingStats {
  question: { id: string; label: string; type: string; options?: string[] };
  counts: Record<string, number>;
  totalResponded: number;
}

export interface LineMarketingMember {
  id: string;
  lineDisplayName: string | null;
  linePictureUrl: string | null;
  name: string | null;
  grade: string | null;
  gender: string | null;
  customAnswers: Record<string, string | string[]> | null;
  lineMarketingConsent: boolean;
  lineMarketingOptOutAt: string | null;
  createdAt: string;
  _count: { reservations: number };
}

export interface LineBlast {
  id: string;
  name: string;
  filter: BlastFilter;
  message: { type: string; text?: string; altText?: string; contents?: unknown };
  status: string;
  targetCount: number | null;
  sentCount: number | null;
  failedCount: number | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BlastFilter {
  gender?: string;
  grade?: string;
  consentOnly?: boolean;
  customAnswers?: Record<string, string | string[]>;
  hasReservation?: boolean;
  eventId?: string;
}

export interface CreateLineBlastInput {
  name: string;
  filter?: BlastFilter;
  message: { type: 'text'; text: string } | { type: 'flex'; altText: string; contents: unknown };
}

export interface BusinessInfo {
  id: string;
  tenantId: string;
  legalType: string;
  companyName: string | null;
  representativeName: string;
  postalCode: string;
  prefecture: string;
  address1: string;
  address2: string | null;
  phone: string;
  email: string;
  representativeNamePublic?: boolean;
  addressPublic?: boolean;
  phonePublic?: boolean;
  businessCategory: string;
  serviceDescription: string;
  deliveryInfo: string | null;
  returnPolicy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type UpsertBusinessInfoInput = Omit<BusinessInfo, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>;

export interface PublicBusinessInfo {
  companyName: string | null;
  representativeName: string;
  legalType: string;
  postalCode: string;
  prefecture: string;
  address1: string;
  address2: string | null;
  phone: string;
  email: string;
  businessCategory: string;
  serviceDescription: string;
  websiteUrl: string;        // COMIUが自動生成
  tokushouhouUrl: string;    // 特商法ページURL（自動生成）
  deliveryInfo: string | null;
  returnPolicy: string | null;
  representativeNamePublic: boolean;
  addressPublic: boolean;
  phonePublic: boolean;
  hasUndisclosedItems: boolean;
  inquiryEmail: string;
}


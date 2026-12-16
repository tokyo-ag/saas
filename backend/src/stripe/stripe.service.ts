import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';

@Injectable()
export class StripeService {
  getClient(secretKey: string) {
    return new Stripe(secretKey, { apiVersion: '2026-04-22.dahlia' });
  }

  async createCheckoutSession(
    secretKey: string,
    opts: {
      eventTitle: string;
      price: number;
      reservationId: string;
      tenantId: string;
      successUrl: string;
      cancelUrl: string;
    },
  ) {
    const stripe = this.getClient(secretKey);
    return stripe.checkout.sessions.create({
      line_items: [
        {
          price_data: {
            currency: 'jpy',
            product_data: { name: opts.eventTitle },
            unit_amount: opts.price,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: opts.successUrl,
      cancel_url: opts.cancelUrl,
      metadata: { reservationId: opts.reservationId, tenantId: opts.tenantId },
    });
  }

  getPlatformClient() {
    const key = process.env.STRIPE_BILLING_SECRET_KEY;
    if (!key) throw new Error('STRIPE_BILLING_SECRET_KEY が未設定です');
    return new Stripe(key, { apiVersion: '2026-04-22.dahlia' });
  }

  // Connect プラットフォーム専用クライアント（Billing とは別アカウント）
  getConnectPlatformClient() {
    const key = process.env.STRIPE_CONNECT_SECRET_KEY;
    if (!key) throw new Error('STRIPE_CONNECT_SECRET_KEY が未設定です');
    return new Stripe(key, { apiVersion: '2026-04-22.dahlia' });
  }

  async createConnectAccount(email: string, tenantId: string) {
    const stripe = this.getConnectPlatformClient();
    return stripe.accounts.create({
      type: 'express',
      country: 'JP',
      email,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      capabilities: { card_payments: { requested: true }, transfers: { requested: true }, paypay_payments: { requested: true } } as any,
      metadata: { tenantId },
    });
  }

  async createOnboardingLink(accountId: string, returnUrl: string, refreshUrl: string) {
    const stripe = this.getConnectPlatformClient();
    return stripe.accountLinks.create({
      account: accountId,
      return_url: returnUrl,
      refresh_url: refreshUrl,
      type: 'account_onboarding',
    });
  }

  async getConnectAccount(accountId: string) {
    const stripe = this.getConnectPlatformClient();
    return stripe.accounts.retrieve(accountId);
  }

  async createConnectPaymentLink(
    accountId: string,
    opts: { label: string; amount: number; tenantId: string; applicationFeeAmount?: number; paymentMethodTypes?: string[] },
  ) {
    const stripe = this.getConnectPlatformClient();
    const product = await stripe.products.create(
      { name: opts.label },
      { stripeAccount: accountId },
    );
    const price = await stripe.prices.create(
      { currency: 'jpy', unit_amount: opts.amount, product: product.id },
      { stripeAccount: accountId },
    );
    return stripe.paymentLinks.create(
      {
        line_items: [{ price: price.id, quantity: 1 }],
        metadata: { tenantId: opts.tenantId },
        ...(opts.applicationFeeAmount != null && opts.applicationFeeAmount > 0
          ? { application_fee_amount: opts.applicationFeeAmount }
          : {}),
        ...(opts.paymentMethodTypes && opts.paymentMethodTypes.length > 0
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? { payment_method_types: opts.paymentMethodTypes as any[] }
          : {}),
      },
      { stripeAccount: accountId },
    );
  }

  async createConnectCheckoutSession(
    accountId: string,
    opts: {
      eventTitle: string;
      price: number;
      reservationId: string;
      tenantId: string;
      successUrl: string;
      cancelUrl: string;
      applicationFeeAmount?: number;
      paymentMethodTypes?: string[];
    },
  ) {
    const stripe = this.getConnectPlatformClient();
    return stripe.checkout.sessions.create(
      {
        line_items: [
          {
            price_data: {
              currency: 'jpy',
              product_data: { name: opts.eventTitle },
              unit_amount: opts.price,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: opts.successUrl,
        cancel_url: opts.cancelUrl,
        metadata: { reservationId: opts.reservationId, tenantId: opts.tenantId },
        ...(opts.applicationFeeAmount != null && opts.applicationFeeAmount > 0
          ? { payment_intent_data: { application_fee_amount: opts.applicationFeeAmount } }
          : {}),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(opts.paymentMethodTypes && opts.paymentMethodTypes.length > 0
          ? { payment_method_types: opts.paymentMethodTypes as any }
          : {}),
      },
      { stripeAccount: accountId },
    );
  }

  async deactivateConnectPaymentLink(accountId: string, paymentLinkId: string) {
    const stripe = this.getConnectPlatformClient();
    return stripe.paymentLinks.update(
      paymentLinkId,
      { active: false },
      { stripeAccount: accountId },
    );
  }

  async listConnectCharges(accountId: string, startingAfter?: string) {
    const stripe = this.getConnectPlatformClient();
    const page = await stripe.charges.list(
      { limit: 100, ...(startingAfter ? { starting_after: startingAfter } : {}) },
      { stripeAccount: accountId },
    );
    return {
      data: page.data,
      has_more: page.has_more,
      next_cursor: page.has_more && page.data.length > 0 ? page.data[page.data.length - 1].id : null,
    };
  }

  async listAllConnectCharges(accountId: string) {
    const all: Awaited<ReturnType<typeof this.listConnectCharges>>[`data`] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await this.listConnectCharges(accountId, cursor);
      all.push(...page.data);
      if (!page.has_more || !page.next_cursor) break;
      cursor = page.next_cursor;
    }
    return all;
  }

  async retrieveCheckoutSessionDirect(secretKey: string, sessionId: string) {
    const stripe = this.getClient(secretKey);
    return stripe.checkout.sessions.retrieve(sessionId);
  }

  async retrieveCheckoutSessionConnect(accountId: string, sessionId: string) {
    const stripe = this.getConnectPlatformClient();
    return stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount: accountId });
  }

  constructEvent(webhookSecret: string, payload: Buffer, signature: string) {
    const stripe = new Stripe('dummy', { apiVersion: '2026-04-22.dahlia' });
    return stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  }

  buildOAuthAuthorizeUrl(state: string, redirectUri: string): string {
    const clientId = process.env.STRIPE_CONNECT_CLIENT_ID;
    if (!clientId) throw new Error('STRIPE_CONNECT_CLIENT_ID が未設定です');
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      scope: 'read_write',
      state,
      redirect_uri: redirectUri,
      'stripe_user[country]': 'JP',
    });
    return `https://connect.stripe.com/oauth/authorize?${params.toString()}`;
  }

  async exchangeOAuthCode(code: string): Promise<string> {
    const stripe = this.getConnectPlatformClient();
    const response = await stripe.oauth.token({
      grant_type: 'authorization_code',
      code,
    });
    if (!response.stripe_user_id) throw new Error('stripe_user_id が取得できませんでした');
    return response.stripe_user_id;
  }

  // ─── サブスク会員（Connected Account 上で作成） ────────────────────────────

  async createSubscriptionProduct(
    accountId: string,
    opts: { name: string; description?: string },
  ) {
    const stripe = this.getConnectPlatformClient();
    return stripe.products.create(
      { name: opts.name, description: opts.description },
      { stripeAccount: accountId },
    );
  }

  async createSubscriptionPrice(
    accountId: string,
    opts: { productId: string; monthlyPrice: number },
  ) {
    const stripe = this.getConnectPlatformClient();
    return stripe.prices.create(
      {
        currency: 'jpy',
        unit_amount: opts.monthlyPrice,
        recurring: { interval: 'month' },
        product: opts.productId,
      },
      { stripeAccount: accountId },
    );
  }

  async createSubscriptionCheckoutSession(
    accountId: string,
    opts: {
      priceId: string;
      memberId: string;
      planId: string;
      tenantId: string;
      successUrl: string;
      cancelUrl: string;
      customerEmail?: string;
      applicationFeePercent?: number;
      paymentMethodTypes?: string[];
    },
  ) {
    const stripe = this.getConnectPlatformClient();
    return stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        line_items: [{ price: opts.priceId, quantity: 1 }],
        success_url: opts.successUrl,
        cancel_url: opts.cancelUrl,
        customer_email: opts.customerEmail,
        ...(opts.paymentMethodTypes && opts.paymentMethodTypes.length > 0
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? { payment_method_types: opts.paymentMethodTypes as any[] }
          : {}),
        metadata: {
          memberId: opts.memberId,
          planId: opts.planId,
          tenantId: opts.tenantId,
          type: 'member_subscription',
        },
        subscription_data: {
          metadata: {
            memberId: opts.memberId,
            planId: opts.planId,
            tenantId: opts.tenantId,
          },
          ...(opts.applicationFeePercent != null && opts.applicationFeePercent > 0
            ? { application_fee_percent: opts.applicationFeePercent * 100 }
            : {}),
        },
      },
      { stripeAccount: accountId },
    );
  }

  async cancelSubscription(accountId: string, subscriptionId: string, opts?: { idempotencyKey?: string }) {
    const stripe = this.getConnectPlatformClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (stripe.subscriptions as any).cancel(
      subscriptionId,
      { stripeAccount: accountId },
      opts?.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
    );
  }

  async retrieveSubscription(accountId: string, subscriptionId: string) {
    const stripe = this.getConnectPlatformClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (stripe.subscriptions as any).retrieve(subscriptionId, { stripeAccount: accountId });
  }

  async createRefund(
    paymentIntentId: string,
    amount: number,
    opts: { stripeAccount?: string; secretKey?: string; idempotencyKey?: string },
  ): Promise<{ id: string; status: string }> {
    const idempotencyKey = opts.idempotencyKey;
    if (opts.stripeAccount) {
      const stripe = this.getConnectPlatformClient();
      const refund = await stripe.refunds.create(
        { payment_intent: paymentIntentId, amount },
        { stripeAccount: opts.stripeAccount, idempotencyKey },
      );
      return { id: refund.id, status: refund.status ?? 'pending' };
    } else if (opts.secretKey) {
      const stripe = this.getClient(opts.secretKey);
      const refund = await stripe.refunds.create(
        { payment_intent: paymentIntentId, amount },
        { idempotencyKey },
      );
      return { id: refund.id, status: refund.status ?? 'pending' };
    }
    throw new Error('Stripe設定が不足しています');
  }

  async listConnectInvoices(accountId: string, limit = 50) {
    const stripe = this.getConnectPlatformClient();
    return stripe.invoices.list({ limit }, { stripeAccount: accountId });
  }

  async getPaymentIntentWithFees(
    paymentIntentId: string,
    accountId: string,
  ): Promise<{ stripeFeeAmount: number | null; balanceTxnId: string | null; applicationFeeId: string | null }> {
    const stripe = this.getConnectPlatformClient();
    try {
      const pi = await stripe.paymentIntents.retrieve(
        paymentIntentId,
        { expand: ['latest_charge.balance_transaction'] },
        { stripeAccount: accountId },
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const piAny = pi as any;
      const charge = piAny.latest_charge ?? null;
      const bt = charge?.balance_transaction ?? null;
      const appFee = piAny.application_fee ?? null;
      const applicationFeeId =
        typeof appFee === 'string' ? appFee : (appFee?.id ?? null);
      return {
        stripeFeeAmount: typeof bt?.fee === 'number' ? bt.fee : null,
        balanceTxnId: bt?.id ?? null,
        applicationFeeId,
      };
    } catch {
      return { stripeFeeAmount: null, balanceTxnId: null, applicationFeeId: null };
    }
  }

  async createApplicationFeeRefund(
    applicationFeeId: string,
    amount: number,
    opts: { idempotencyKey?: string } = {},
  ): Promise<{ id: string; status: string }> {
    const stripe = this.getConnectPlatformClient();
    const refund = await stripe.applicationFees.createRefund(
      applicationFeeId,
      { amount },
      { idempotencyKey: opts.idempotencyKey },
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { id: refund.id, status: (refund as any).status ?? 'pending' };
  }

  async getConnectAccountCapabilities(accountId: string) {
    const stripe = this.getConnectPlatformClient();
    const account = await stripe.accounts.retrieve(accountId, { expand: ['capabilities'] });
    return account.capabilities ?? {};
  }

  async requestPaypayCapability(accountId: string) {
    const stripe = this.getConnectPlatformClient();
    return stripe.accounts.update(accountId, {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      capabilities: { paypay_payments: { requested: true } } as any,
    });
  }

  // REFUND-03/04: Retrieve a refund by ID from Stripe to sync status
  async retrieveRefund(
    secretKey: string | null,
    accountId: string | null,
    stripeRefundId: string,
  ) {
    if (accountId) {
      const platform = this.getConnectPlatformClient();
      return platform.refunds.retrieve(stripeRefundId, undefined, { stripeAccount: accountId });
    }
    if (secretKey) {
      const client = new Stripe(secretKey, { apiVersion: '2026-04-22.dahlia' });
      return client.refunds.retrieve(stripeRefundId);
    }
    return null;
  }
}

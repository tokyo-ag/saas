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

  async createConnectAccount(email: string, tenantId: string) {
    const stripe = this.getPlatformClient();
    return stripe.accounts.create({
      type: 'express',
      country: 'JP',
      email,
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      metadata: { tenantId },
    });
  }

  async createOnboardingLink(accountId: string, returnUrl: string, refreshUrl: string) {
    const stripe = this.getPlatformClient();
    return stripe.accountLinks.create({
      account: accountId,
      return_url: returnUrl,
      refresh_url: refreshUrl,
      type: 'account_onboarding',
    });
  }

  constructEvent(webhookSecret: string, payload: Buffer, signature: string) {
    const stripe = new Stripe('dummy', { apiVersion: '2026-04-22.dahlia' });
    return stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  }
}

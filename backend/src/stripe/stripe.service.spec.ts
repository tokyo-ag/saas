import Stripe from 'stripe';
import { StripeService } from './stripe.service';

const mockCheckoutSessionsCreate = jest.fn();
const mockConstructEvent = jest.fn();
const mockProductsCreate = jest.fn();
const mockPricesCreate = jest.fn();
const mockPaymentLinksCreate = jest.fn();

jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    checkout: { sessions: { create: mockCheckoutSessionsCreate } },
    webhooks: { constructEvent: mockConstructEvent },
    products: { create: mockProductsCreate },
    prices: { create: mockPricesCreate },
    paymentLinks: { create: mockPaymentLinksCreate },
  })),
}));

describe('StripeService', () => {
  let service: StripeService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new StripeService();
  });

  it('creates Checkout Sessions without hardcoding payment method types', async () => {
    mockCheckoutSessionsCreate.mockResolvedValue({
      id: 'cs_test_123',
      url: 'https://checkout.stripe.test/session',
    });

    await service.createCheckoutSession('sk_test_123', {
      eventTitle: 'Future Event',
      price: 3000,
      reservationId: 'reservation-1',
      tenantId: 'tenant-1',
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });

    expect(Stripe).toHaveBeenCalledWith('sk_test_123', {
      apiVersion: '2026-04-22.dahlia',
    });
    const sessionPayload = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(sessionPayload).not.toHaveProperty('payment_method_types');
    expect(sessionPayload).toMatchObject({
      mode: 'payment',
      success_url: 'https://example.com/success',
      cancel_url: 'https://example.com/cancel',
      metadata: { reservationId: 'reservation-1', tenantId: 'tenant-1' },
    });
  });

  it('constructs webhook events through Stripe signature verification', () => {
    const payload = Buffer.from('{"type":"checkout.session.completed"}');
    const event = { id: 'evt_123', type: 'checkout.session.completed' };
    mockConstructEvent.mockReturnValue(event);

    const result = service.constructEvent('whsec_test', payload, 'sig_test');

    expect(result).toBe(event);
    expect(mockConstructEvent).toHaveBeenCalledWith(
      payload,
      'sig_test',
      'whsec_test',
    );
  });
});

describe('StripeService.createConnectPaymentLink', () => {
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, STRIPE_BILLING_SECRET_KEY: 'sk_test_billing', STRIPE_CONNECT_SECRET_KEY: 'sk_test_connect' };
    mockProductsCreate.mockResolvedValue({ id: 'prod_test_123' });
    mockPricesCreate.mockResolvedValue({ id: 'price_test_123' });
    mockPaymentLinksCreate.mockResolvedValue({
      id: 'plink_test_123',
      url: 'https://buy.stripe.com/test',
    });
  });

  afterEach(() => {
    process.env = env;
  });

  it('creates product, price, and paymentLink all scoped to the connected account', async () => {
    const service = new StripeService();
    await service.createConnectPaymentLink('acct_connect_123', {
      label: '参加費',
      amount: 1500,
      tenantId: 'tenant-1',
    });

    expect(mockProductsCreate).toHaveBeenCalledWith(
      { name: '参加費' },
      { stripeAccount: 'acct_connect_123' },
    );
    expect(mockPricesCreate).toHaveBeenCalledWith(
      { currency: 'jpy', unit_amount: 1500, product: 'prod_test_123' },
      { stripeAccount: 'acct_connect_123' },
    );
    expect(mockPaymentLinksCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: 'price_test_123', quantity: 1 }],
        metadata: { tenantId: 'tenant-1' },
      }),
      { stripeAccount: 'acct_connect_123' },
    );
  });

  it('creates paymentLink without application_fee_amount — platform fee is 0', async () => {
    const service = new StripeService();
    await service.createConnectPaymentLink('acct_connect_123', {
      label: '参加費',
      amount: 1500,
      tenantId: 'tenant-1',
    });

    // プラットフォーム手数料0円: application_fee_amount が設定されないことを確認
    const paymentLinkPayload = mockPaymentLinksCreate.mock.calls[0][0];
    expect(paymentLinkPayload).not.toHaveProperty('application_fee_amount');
  });
});

describe('StripeService.createConnectCheckoutSession', () => {
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, STRIPE_BILLING_SECRET_KEY: 'sk_test_billing', STRIPE_CONNECT_SECRET_KEY: 'sk_test_connect' };
    mockCheckoutSessionsCreate.mockResolvedValue({
      id: 'cs_connect_123',
      url: 'https://checkout.stripe.test/connect-session',
    });
  });

  afterEach(() => {
    process.env = env;
  });

  it('creates checkout session scoped to the connected account', async () => {
    const service = new StripeService();
    const result = await service.createConnectCheckoutSession('acct_connect_abc', {
      eventTitle: '交流会イベント',
      price: 2000,
      reservationId: 'res-uuid-1234',
      tenantId: 'tenant-connect-1',
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });

    expect(result.id).toBe('cs_connect_123');
    // Connect専用キーで初期化し、stripeAccount オプションで Connected Account に帰属させる
    expect(Stripe).toHaveBeenCalledWith('sk_test_connect', {
      apiVersion: '2026-04-22.dahlia',
    });
    const [sessionPayload, options] = mockCheckoutSessionsCreate.mock.calls[0];
    expect(options).toEqual({ stripeAccount: 'acct_connect_abc' });
    expect(sessionPayload).toMatchObject({
      mode: 'payment',
      success_url: 'https://example.com/success',
      cancel_url: 'https://example.com/cancel',
      metadata: { reservationId: 'res-uuid-1234', tenantId: 'tenant-connect-1' },
    });
  });

  it('creates session without application_fee_amount — platform fee is 0', async () => {
    const service = new StripeService();
    await service.createConnectCheckoutSession('acct_connect_abc', {
      eventTitle: '交流会',
      price: 3000,
      reservationId: 'res-uuid-5678',
      tenantId: 'tenant-2',
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });

    const [sessionPayload] = mockCheckoutSessionsCreate.mock.calls[0];
    expect(sessionPayload).not.toHaveProperty('application_fee_amount');
  });

  it('sets correct JPY unit_amount in line_items', async () => {
    const service = new StripeService();
    await service.createConnectCheckoutSession('acct_abc', {
      eventTitle: 'ハロウィンイベント',
      price: 1500,
      reservationId: 'res-id',
      tenantId: 'tid',
      successUrl: 'https://ok',
      cancelUrl: 'https://cancel',
    });

    const [sessionPayload] = mockCheckoutSessionsCreate.mock.calls[0];
    expect(sessionPayload.line_items[0]).toMatchObject({
      price_data: {
        currency: 'jpy',
        unit_amount: 1500,
        product_data: { name: 'ハロウィンイベント' },
      },
      quantity: 1,
    });
  });
});

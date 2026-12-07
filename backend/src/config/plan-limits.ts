export const PLAN_LIMITS = {
  free: {
    eventsPerMonth: 2,
    members: 50,
  },
} as const;

export const PRO_REQUIRED_FEATURES = [
  'comiu-pay',
  'subscription',
  'line-api',
  'line-marketing',
  'business-registration',
] as const;

export type ProFeature = (typeof PRO_REQUIRED_FEATURES)[number];

export function requirePro(plan: string | null | undefined, feature: ProFeature): void {
  if (plan === 'free' || !plan) {
    throw Object.assign(new Error(`この機能はPROプランが必要です: ${feature}`), { status: 403 });
  }
}

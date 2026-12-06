'use server';

import { revalidatePath } from 'next/cache';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://comiu.up.railway.app';

export async function revalidateComparePages(authToken: string, slug?: string): Promise<void> {
  // Verify the caller is a superadmin by probing the backend with their JWT
  const verifyRes = await fetch(`${API_URL}/superadmin/competitors?status=published`, {
    headers: { Authorization: `Bearer ${authToken}` },
    cache: 'no-store',
  });
  if (!verifyRes.ok) {
    throw new Error('Unauthorized: not a superadmin');
  }

  revalidatePath('/compare');
  if (slug) {
    revalidatePath(`/compare/${slug}`);
  }
}

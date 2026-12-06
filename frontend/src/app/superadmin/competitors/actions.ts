'use server';

import { revalidatePath } from 'next/cache';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://comiu.up.railway.app';

export interface RevalidateResult {
  ok: boolean;
  error?: string;
  revalidatedPaths: string[];
}

export async function revalidateComparePages(
  authToken: string,
  slug?: string,
): Promise<RevalidateResult> {
  try {
    const verifyRes = await fetch(`${API_URL}/superadmin/competitors?status=published`, {
      headers: { Authorization: `Bearer ${authToken}` },
      cache: 'no-store',
    });
    if (!verifyRes.ok) {
      return { ok: false, error: '権限確認失敗: スーパー管理者ではありません', revalidatedPaths: [] };
    }

    const paths: string[] = ['/compare', '/pricing'];
    revalidatePath('/compare');
    revalidatePath('/pricing');
    if (slug) {
      revalidatePath(`/compare/${slug}`);
      paths.push(`/compare/${slug}`);
    }

    return { ok: true, revalidatedPaths: paths };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'キャッシュ再検証中にエラーが発生しました';
    return { ok: false, error: message, revalidatedPaths: [] };
  }
}

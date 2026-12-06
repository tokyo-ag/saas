'use server';

import { revalidatePath } from 'next/cache';

export interface RevalidateTosResult {
  ok: boolean;
  error?: string;
}

export async function revalidateTosPage(): Promise<RevalidateTosResult> {
  try {
    revalidatePath('/terms/pay');
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'キャッシュ再検証中にエラーが発生しました';
    return { ok: false, error: message };
  }
}

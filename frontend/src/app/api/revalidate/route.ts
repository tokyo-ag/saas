import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';

const ALLOWED_PATH_RE = /^\/compare(\/[a-z0-9-]+)?$/;

export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'REVALIDATE_SECRET not configured' }, { status: 500 });
  }

  let body: { paths?: string[]; secret?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (body.secret !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const requested = Array.isArray(body.paths) ? body.paths : ['/compare'];
  const rejected: string[] = [];
  const revalidated: string[] = [];

  for (const p of requested) {
    if (!ALLOWED_PATH_RE.test(p)) {
      rejected.push(p);
      continue;
    }
    revalidatePath(p);
    revalidated.push(p);
  }

  if (rejected.length > 0) {
    return NextResponse.json(
      { error: 'Some paths are not allowed', rejected },
      { status: 400 }
    );
  }

  return NextResponse.json({ revalidated, ok: true });
}

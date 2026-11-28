import { NextResponse } from 'next/server';
import { requireOwnerSession } from '@/lib/supabase/server';

export function apiError(err: unknown) {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  if (message === 'UNAUTHORIZED') {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (message === 'FORBIDDEN_NOT_OWNER') {
    return NextResponse.json({ error: 'Access restricted to configured owner' }, { status: 403 });
  }
  console.error('[CashLoop API Error]', err);
  return NextResponse.json({ error: message }, { status: 400 });
}

export async function withOwnerAuth<T>(
  handler: (ctx: Awaited<ReturnType<typeof requireOwnerSession>>) => Promise<NextResponse<T>>
) {
  try {
    const ctx = await requireOwnerSession();
    return await handler(ctx);
  } catch (err) {
    return apiError(err);
  }
}

export function makeIdempotencyKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

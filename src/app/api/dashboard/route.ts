import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';

export async function GET(request: Request) {
  return withOwnerAuth(async () => {
    const { searchParams } = new URL(request.url);
    const asOfDate = searchParams.get('asOf') ?? undefined;
    const workspace = await loadOwnerWorkspace(asOfDate);
    return NextResponse.json(workspace);
  });
}

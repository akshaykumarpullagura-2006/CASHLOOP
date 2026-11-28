import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { settingsSchema } from '@/lib/validators/finance';

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({ settings: ws.settings });
  });
}

export async function PATCH(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = settingsSchema.partial().parse(body);

    const payload: Record<string, unknown> = { ...parsed };
    if (parsed.minimum_cash_reserve_rupees !== undefined) {
      payload.minimum_cash_reserve_paise = rupeesToPaise(parsed.minimum_cash_reserve_rupees);
      delete payload.minimum_cash_reserve_rupees;
    }

    const { data, error } = await supabase
      .from('application_settings')
      .update(payload)
      .eq('owner_id', user.id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ settings: data });
  });
}

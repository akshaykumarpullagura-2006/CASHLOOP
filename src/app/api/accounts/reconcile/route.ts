import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { cashReconciliationSchema } from '@/lib/validators/finance';

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = cashReconciliationSchema.parse(body);

    const ws = await loadOwnerWorkspace();
    const acc = ws.accounts.find((a) => a.id === parsed.account_id);
    if (!acc) throw new Error('Financial account not found');

    const expectedPaise = acc.current_balance_paise ?? 0;
    const actualPaise = rupeesToPaise(parsed.actual_balance_rupees);
    const differencePaise = actualPaise - expectedPaise;

    const { data, error } = await supabase
      .from('financial_adjustments')
      .insert({
        owner_id: user.id,
        account_id: parsed.account_id,
        adjustment_type: 'cash_reconciliation',
        expected_paise: expectedPaise,
        actual_paise: actualPaise,
        difference_paise: differencePaise,
        reason: parsed.reason,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'CASH_RECONCILIATION',
      entity_type: 'financial_adjustments',
      entity_id: data.id,
      new_values: data,
    });

    return NextResponse.json({ adjustment: data }, { status: 201 });
  });
}

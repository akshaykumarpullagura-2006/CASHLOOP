import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { financialAccountSchema } from '@/lib/validators/finance';

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({
      accounts: ws.accounts,
      totalAvailableCashPaise: ws.metrics.currentAvailableCashPaise,
    });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = financialAccountSchema.parse(body);

    const includeInTotal =
      parsed.linked_bank_account_id ? false : parsed.include_in_total_cash;

    const { data, error } = await supabase
      .from('financial_accounts')
      .insert({
        owner_id: user.id,
        name: parsed.name,
        account_type: parsed.account_type,
        linked_bank_account_id: parsed.linked_bank_account_id ?? null,
        include_in_total_cash: includeInTotal,
        opening_balance_paise: rupeesToPaise(parsed.opening_balance_rupees),
        opening_balance_date: parsed.opening_balance_date,
        institution_name: parsed.institution_name ?? null,
        account_number_last4: parsed.account_number_last4 ?? null,
        upi_id: parsed.upi_id ?? null,
        notes: parsed.notes ?? null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'CREATE_ACCOUNT',
      entity_type: 'financial_accounts',
      entity_id: data.id,
      new_values: data,
    });

    return NextResponse.json({ account: data }, { status: 201 });
  });
}

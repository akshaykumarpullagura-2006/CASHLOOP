import { NextResponse } from 'next/server';
import { makeIdempotencyKey, withOwnerAuth } from '@/lib/api/helpers';
import { buildDoubleEntryLines } from '@/lib/finance/ledger';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'Owner reversal';

    const { data: original, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', id)
      .eq('owner_id', user.id)
      .single();

    if (error || !original) throw new Error('Transaction not found');
    if (original.is_reversed) throw new Error('Transaction is already reversed');

    // Mark original as reversed (never delete)
    await supabase
      .from('transactions')
      .update({ is_reversed: true })
      .eq('id', id)
      .eq('owner_id', user.id);

    // Create compensating reversal entry
    const { data: reversalTx, error: revErr } = await supabase
      .from('transactions')
      .insert({
        owner_id: user.id,
        idempotency_key: makeIdempotencyKey('rev'),
        transaction_date: new Date().toISOString(),
        category: 'transaction_reversal',
        person_id: original.person_id,
        loan_agreement_id: original.loan_agreement_id,
        account_id: original.account_id,
        total_amount_paise: original.total_amount_paise,
        principal_component_paise: original.principal_component_paise,
        interest_component_paise: original.interest_component_paise,
        payment_method: 'internal',
        reversed_transaction_id: original.id,
        notes: `Reversal of ${original.id}: ${reason}`,
      })
      .select()
      .single();

    if (revErr) throw new Error(revErr.message);

    const { data: ledgerAccounts } = await supabase
      .from('ledger_accounts')
      .select('id, code')
      .eq('owner_id', user.id);

    const codeMap = new Map((ledgerAccounts ?? []).map((la) => [la.code, la.id]));
    const lines = buildDoubleEntryLines({
      category: 'transaction_reversal',
      totalAmountPaise: original.total_amount_paise,
      principalPaise: 0,
      interestPaise: 0,
      notes: reason,
    });

    await supabase.from('ledger_entries').insert(
      lines.map((l) => ({
        owner_id: user.id,
        transaction_id: reversalTx.id,
        ledger_account_id: codeMap.get(l.accountCode),
        debit_paise: l.debitPaise,
        credit_paise: l.creditPaise,
        entry_date: reversalTx.transaction_date,
        description: l.description,
      }))
    );

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'REVERSE_TRANSACTION',
      entity_type: 'transactions',
      entity_id: original.id,
      new_values: { reversal_id: reversalTx.id, reason },
    });

    return NextResponse.json({ reversal: reversalTx }, { status: 201 });
  });
}

import { NextResponse } from 'next/server';
import { makeIdempotencyKey, withOwnerAuth } from '@/lib/api/helpers';
import { buildDoubleEntryLines } from '@/lib/finance/ledger';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { accountTransferSchema } from '@/lib/validators/finance';

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = accountTransferSchema.parse(body);
    const amountPaise = rupeesToPaise(parsed.amount_rupees);

    const ws = await loadOwnerWorkspace();
    const fromAcc = ws.accounts.find((a) => a.id === parsed.from_account_id);
    if (!fromAcc) throw new Error('Source account not found');
    if ((fromAcc.current_balance_paise ?? 0) < amountPaise) {
      throw new Error('Insufficient balance in source account for transfer.');
    }

    const idempotencyKey = parsed.idempotency_key || makeIdempotencyKey('xfer');

    const { data: tx, error } = await supabase
      .from('transactions')
      .insert({
        owner_id: user.id,
        idempotency_key: idempotencyKey,
        transaction_date: `${parsed.transfer_date}T12:00:00+05:30`,
        category: 'account_transfer',
        account_id: parsed.from_account_id,
        to_account_id: parsed.to_account_id,
        total_amount_paise: amountPaise,
        principal_component_paise: 0,
        interest_component_paise: 0,
        payment_method: 'internal',
        notes: parsed.notes ?? 'Account transfer',
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    // Post balanced double-entry ledger lines
    const { data: ledgerAccounts } = await supabase
      .from('ledger_accounts')
      .select('id, code')
      .eq('owner_id', user.id);

    const codeMap = new Map((ledgerAccounts ?? []).map((la) => [la.code, la.id]));
    const lines = buildDoubleEntryLines({
      category: 'account_transfer',
      totalAmountPaise: amountPaise,
      principalPaise: 0,
      interestPaise: 0,
      notes: parsed.notes,
    });

    await supabase.from('ledger_entries').insert(
      lines.map((l) => ({
        owner_id: user.id,
        transaction_id: tx.id,
        ledger_account_id: codeMap.get(l.accountCode),
        debit_paise: l.debitPaise,
        credit_paise: l.creditPaise,
        entry_date: tx.transaction_date,
        description: l.description,
      }))
    );

    return NextResponse.json({ transaction: tx }, { status: 201 });
  });
}

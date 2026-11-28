import { NextResponse } from 'next/server';
import { z } from 'zod';
import { makeIdempotencyKey, withOwnerAuth } from '@/lib/api/helpers';
import { buildDoubleEntryLines } from '@/lib/finance/ledger';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import type { TransactionCategory } from '@/types/finance';

const generalTxSchema = z.object({
  category: z.enum([
    'personal_capital_contribution',
    'personal_withdrawal',
    'lending_expense',
    'principal_loss',
    'interest_waiver',
  ]),
  account_id: z.string().uuid().optional().nullable(),
  person_id: z.string().uuid().optional().nullable(),
  loan_agreement_id: z.string().uuid().optional().nullable(),
  amount_rupees: z.coerce.number().positive(),
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_method: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'wallet', 'internal', 'other']).default('bank_transfer'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({ transactions: ws.transactions });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = generalTxSchema.parse(body);
    const amountPaise = rupeesToPaise(parsed.amount_rupees);

    if (parsed.category === 'personal_withdrawal' || parsed.category === 'lending_expense') {
      if (!parsed.account_id) throw new Error('Account is required for cash outflow');
      const ws = await loadOwnerWorkspace();
      const acc = ws.accounts.find((a) => a.id === parsed.account_id);
      if (!acc || (acc.current_balance_paise ?? 0) < amountPaise) {
        throw new Error('Insufficient balance in selected account');
      }
    }

    const { data: tx, error } = await supabase
      .from('transactions')
      .insert({
        owner_id: user.id,
        idempotency_key: makeIdempotencyKey('tx'),
        transaction_date: `${parsed.transaction_date}T12:00:00+05:30`,
        category: parsed.category as TransactionCategory,
        account_id: parsed.account_id || null,
        person_id: parsed.person_id || null,
        loan_agreement_id: parsed.loan_agreement_id || null,
        total_amount_paise: amountPaise,
        principal_component_paise: parsed.category === 'principal_loss' ? amountPaise : 0,
        interest_component_paise: parsed.category === 'interest_waiver' ? amountPaise : 0,
        payment_method: parsed.payment_method,
        notes: parsed.notes || null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    if (parsed.category === 'interest_waiver' && parsed.loan_agreement_id) {
      await supabase.from('interest_accruals').insert({
        owner_id: user.id,
        loan_agreement_id: parsed.loan_agreement_id,
        period_start: parsed.transaction_date,
        period_end: parsed.transaction_date,
        principal_base_paise: 0,
        accrued_paise: -amountPaise,
        entry_type: 'waiver',
        notes: parsed.notes || 'Interest waiver',
      });
    }

    const { data: ledgerAccounts } = await supabase
      .from('ledger_accounts')
      .select('id, code')
      .eq('owner_id', user.id);

    const codeMap = new Map((ledgerAccounts ?? []).map((la) => [la.code, la.id]));
    const lines = buildDoubleEntryLines({
      category: parsed.category as TransactionCategory,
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

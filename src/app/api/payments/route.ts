import { NextResponse } from 'next/server';
import { makeIdempotencyKey, withOwnerAuth } from '@/lib/api/helpers';
import { allocatePayment } from '@/lib/finance/allocations';
import { buildDoubleEntryLines } from '@/lib/finance/ledger';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { loanPaymentSchema } from '@/lib/validators/finance';
import type { TransactionCategory } from '@/types/finance';

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = loanPaymentSchema.parse(body);

    const totalPaymentPaise = rupeesToPaise(parsed.total_amount_rupees);
    const idempotencyKey = parsed.idempotency_key || makeIdempotencyKey('pay');

    // Load workspace as of payment_date so interest & principal reflect accurate historical state
    const ws = await loadOwnerWorkspace(parsed.payment_date);
    const enrichedLoan = ws.loans.find((l) => l.loan.id === parsed.loan_agreement_id);
    if (!enrichedLoan) throw new Error('Loan agreement not found');

    const account = parsed.account_id
      ? ws.accounts.find((a) => a.id === parsed.account_id)
      : null;
    if (parsed.account_id && !account) {
      throw new Error('Financial account not found');
    }

    if (enrichedLoan.loan.direction === 'borrowing' && account) {
      if ((account.current_balance_paise ?? 0) < totalPaymentPaise) {
        throw new Error(`Insufficient balance in "${account.name}" for this repayment.`);
      }
    }

    const allocation = allocatePayment({
      totalPaymentPaise,
      remainingPrincipalPaise: enrichedLoan.remainingPrincipalPaise,
      unpaidInterestPaise: enrichedLoan.unpaidInterestPaise,
      mode: parsed.allocation_mode,
      manualPrincipalPaise:
        parsed.principal_component_rupees !== undefined
          ? rupeesToPaise(parsed.principal_component_rupees)
          : undefined,
      manualInterestPaise:
        parsed.interest_component_rupees !== undefined
          ? rupeesToPaise(parsed.interest_component_rupees)
          : undefined,
    });

    let category: TransactionCategory;
    if (enrichedLoan.loan.direction === 'borrowing') {
      if (allocation.principalPaise > 0 && allocation.interestPaise > 0) {
        category = 'combined_repayment';
      } else if (allocation.principalPaise > 0) {
        category = 'borrowed_principal_repaid';
      } else {
        category = 'interest_paid';
      }
    } else {
      if (allocation.principalPaise > 0 && allocation.interestPaise > 0) {
        category = 'combined_collection';
      } else if (allocation.principalPaise > 0) {
        category = 'lent_principal_collected';
      } else {
        category = 'interest_received';
      }
    }

    const { data: tx, error: txErr } = await supabase
      .from('transactions')
      .insert({
        owner_id: user.id,
        idempotency_key: idempotencyKey,
        transaction_date: `${parsed.payment_date}T12:00:00+05:30`,
        category,
        person_id: enrichedLoan.loan.person_id,
        loan_agreement_id: enrichedLoan.loan.id,
        account_id: parsed.account_id ?? null,
        total_amount_paise: totalPaymentPaise,
        principal_component_paise: allocation.principalPaise,
        interest_component_paise: allocation.interestPaise,
        payment_method: parsed.payment_method,
        reference_number: parsed.reference_number || null,
        notes: parsed.notes || `${enrichedLoan.loan.agreement_code} payment`,
      })
      .select()
      .single();

    if (txErr) throw new Error(txErr.message);

    await supabase.from('payment_allocations').insert({
      owner_id: user.id,
      transaction_id: tx.id,
      loan_agreement_id: enrichedLoan.loan.id,
      allocation_mode: parsed.allocation_mode,
      principal_paise: allocation.principalPaise,
      interest_paise: allocation.interestPaise,
      total_paise: totalPaymentPaise,
    });

    // Double-entry ledger
    const { data: ledgerAccounts } = await supabase
      .from('ledger_accounts')
      .select('id, code')
      .eq('owner_id', user.id);

    const codeMap = new Map((ledgerAccounts ?? []).map((la) => [la.code, la.id]));
    const lines = buildDoubleEntryLines({
      category,
      totalAmountPaise: totalPaymentPaise,
      principalPaise: allocation.principalPaise,
      interestPaise: allocation.interestPaise,
      notes: enrichedLoan.loan.agreement_code,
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

    // Update loan status automatically
    const newStatus = allocation.isFullySettled
      ? 'closed'
      : allocation.remainingPrincipalAfterPaise < enrichedLoan.loan.principal_paise
      ? 'partially_settled'
      : enrichedLoan.loan.status;

    await supabase
      .from('loan_agreements')
      .update({
        status: newStatus,
        closed_at: allocation.isFullySettled ? new Date().toISOString() : null,
      })
      .eq('id', enrichedLoan.loan.id)
      .eq('owner_id', user.id);

    return NextResponse.json({ transaction: tx, allocation, newStatus }, { status: 201 });
  });
}

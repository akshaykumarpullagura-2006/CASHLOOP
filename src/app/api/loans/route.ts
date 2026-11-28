import { NextResponse } from 'next/server';
import { makeIdempotencyKey, withOwnerAuth } from '@/lib/api/helpers';
import { buildDoubleEntryLines } from '@/lib/finance/ledger';
import { percentToBps, rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { loanAgreementSchema } from '@/lib/validators/finance';

export async function GET(request: Request) {
  return withOwnerAuth(async () => {
    const { searchParams } = new URL(request.url);
    const direction = searchParams.get('direction');
    const ws = await loadOwnerWorkspace();
    const loans = direction
      ? ws.loans.filter((l) => l.loan.direction === direction)
      : ws.loans;
    return NextResponse.json({ loans });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = loanAgreementSchema.parse(body);

    const principalPaise = rupeesToPaise(parsed.principal_rupees);
    const fixedInterestPaise = rupeesToPaise(parsed.fixed_interest_rupees);
    const rateBps = percentToBps(parsed.interest_rate_percent);
    const idempotencyKey = parsed.idempotency_key || makeIdempotencyKey('loan');

    const ws = await loadOwnerWorkspace();
    const account = parsed.account_id
      ? ws.accounts.find((a) => a.id === parsed.account_id)
      : null;
    if (parsed.account_id && !account) {
      throw new Error('Selected financial account not found');
    }

    // Prevent unrecorded negative cash balances when an account is selected
    let reserveWarning: string | null = null;
    if (parsed.direction === 'lending' && account) {
      const accBalance = account.current_balance_paise ?? 0;
      if (accBalance < principalPaise) {
        throw new Error(
          `Insufficient balance in "${account.name}". Available cash cannot go negative.`
        );
      }
      const remainingCashAfter = ws.metrics.currentAvailableCashPaise - principalPaise;
      const minReserve = ws.settings?.minimum_cash_reserve_paise ?? 0;
      if (remainingCashAfter < minReserve) {
        reserveWarning =
          'This lending transaction reduces your available cash below your configured minimum reserve.';
      }
    }

    const { count } = await supabase
      .from('loan_agreements')
      .select('*', { count: 'exact', head: true })
      .eq('owner_id', user.id)
      .eq('direction', parsed.direction);

    const prefix = parsed.direction === 'borrowing' ? 'BRW' : 'LND';
    const agreementCode = `${prefix}-${String((count ?? 0) + 1).padStart(4, '0')}`;

    const { data: loan, error: loanErr } = await supabase
      .from('loan_agreements')
      .insert({
        owner_id: user.id,
        agreement_code: agreementCode,
        direction: parsed.direction,
        person_id: parsed.person_id,
        principal_paise: principalPaise,
        agreement_date: parsed.agreement_date,
        repayment_type: parsed.repayment_type,
        due_date: parsed.due_date || null,
        interest_payment_schedule: parsed.interest_payment_schedule,
        preferred_account_id: parsed.account_id ?? null,
        payment_method: parsed.payment_method,
        reference_number: parsed.reference_number || null,
        notes: parsed.notes || null,
        status: 'active',
      })
      .select()
      .single();

    if (loanErr) throw new Error(loanErr.message);

    const { error: termsErr } = await supabase.from('interest_terms').insert({
      owner_id: user.id,
      loan_agreement_id: loan.id,
      frequency: parsed.interest_frequency,
      calculation_method: parsed.interest_calculation_method,
      rate_bps: rateBps,
      fixed_interest_paise: fixedInterestPaise,
      monthly_billing_rule: parsed.monthly_billing_rule,
      annual_day_count: parsed.annual_day_count,
      interest_start_date: parsed.agreement_date,
      stop_interest_on_zero_principal: true,
    });

    if (termsErr) throw new Error(termsErr.message);

    const category = parsed.direction === 'borrowing' ? 'money_borrowed' : 'money_lent';
    const { data: tx, error: txErr } = await supabase
      .from('transactions')
      .insert({
        owner_id: user.id,
        idempotency_key: idempotencyKey,
        transaction_date: `${parsed.agreement_date}T12:00:00+05:30`,
        category,
        person_id: parsed.person_id,
        loan_agreement_id: loan.id,
        account_id: parsed.account_id ?? null,
        total_amount_paise: principalPaise,
        principal_component_paise: principalPaise,
        interest_component_paise: 0,
        payment_method: parsed.payment_method,
        reference_number: parsed.reference_number || null,
        notes: parsed.notes || `${agreementCode} initial disbursement`,
      })
      .select()
      .single();

    if (txErr) throw new Error(txErr.message);

    // Double-entry ledger
    const { data: ledgerAccounts } = await supabase
      .from('ledger_accounts')
      .select('id, code')
      .eq('owner_id', user.id);

    const codeMap = new Map((ledgerAccounts ?? []).map((la) => [la.code, la.id]));
    const lines = buildDoubleEntryLines({
      category,
      totalAmountPaise: principalPaise,
      principalPaise,
      interestPaise: 0,
      notes: agreementCode,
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

    // Optional funding allocations (money rotation links)
    if (parsed.direction === 'lending' && parsed.funding_sources?.length) {
      await supabase.from('funding_allocations').insert(
        parsed.funding_sources.map((fs) => ({
          owner_id: user.id,
          lending_loan_id: loan.id,
          source_type: fs.source_type,
          source_loan_id: fs.source_loan_id || null,
          allocated_paise: rupeesToPaise(fs.allocated_rupees),
          notes: fs.notes || null,
        }))
      );
    }

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: `CREATE_${parsed.direction.toUpperCase()}`,
      entity_type: 'loan_agreements',
      entity_id: loan.id,
      new_values: { loan, transaction_id: tx.id },
    });

    return NextResponse.json({ loan, transaction: tx, reserveWarning }, { status: 201 });
  });
}

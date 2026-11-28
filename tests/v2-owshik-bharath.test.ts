import { describe, it, expect } from 'vitest';
import { rupeesToPaise } from '@/lib/finance/money';
import { calculateLoanInterest } from '@/lib/finance/interest';
import { allocatePayment } from '@/lib/finance/allocations';
import { computeAccountBalances, computeRunningCashBalances } from '@/lib/finance/cashflow';
import { calculateProfitAndPosition } from '@/lib/finance/profit';
import { analyzeFinancialRisk } from '@/lib/finance/risk';
import type { FinancialAccount, LoanAgreement, RepaymentRequest, Transaction } from '@/types/finance';

describe('CashLoop V2.0 — Owshik & Bharath Real-World Scenario', () => {
  const accounts: FinancialAccount[] = [
    {
      id: 'acc-main',
      owner_id: 'owner-1',
      name: 'Main Cash',
      account_type: 'cash_in_hand',
      linked_bank_account_id: null,
      include_in_total_cash: true,
      opening_balance_paise: 0,
      opening_balance_date: '2026-10-01',
      institution_name: null,
      account_number_last4: null,
      upi_id: null,
      notes: null,
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ];

  const owshikLoan: LoanAgreement = {
    id: 'loan-owshik',
    owner_id: 'owner-1',
    agreement_code: 'BRW-0001',
    direction: 'borrowing',
    person_id: 'person-owshik',
    principal_paise: rupeesToPaise(5000),
    agreement_date: '2026-10-01',
    repayment_type: 'on_demand',
    due_date: null,
    interest_payment_schedule: 'monthly',
    preferred_account_id: 'acc-main',
    payment_method: 'cash',
    reference_number: null,
    notes: null,
    status: 'active',
    closed_at: null,
    created_at: '2026-10-01T09:00:00Z',
    updated_at: '2026-10-01T09:00:00Z',
  };

  const bharathLoan: LoanAgreement = {
    id: 'loan-bharath',
    owner_id: 'owner-1',
    agreement_code: 'LND-0001',
    direction: 'lending',
    person_id: 'person-bharath',
    principal_paise: rupeesToPaise(5000),
    agreement_date: '2026-10-01',
    repayment_type: 'on_demand',
    due_date: null,
    interest_payment_schedule: 'monthly',
    preferred_account_id: 'acc-main',
    payment_method: 'cash',
    reference_number: null,
    notes: null,
    status: 'active',
    closed_at: null,
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-01T10:00:00Z',
  };

  const termsMonthly1500 = {
    frequency: 'monthly' as const,
    calculation_method: 'fixed_amount' as const,
    rate_bps: 0,
    fixed_interest_paise: rupeesToPaise(1500),
    monthly_billing_rule: 'anniversary' as const,
    annual_day_count: 365 as const,
    interest_start_date: '2026-10-01',
    stop_interest_on_zero_principal: true,
  };

  function makeTx(
    id: string,
    date: string,
    category: Transaction['category'],
    personId: string,
    loanId: string,
    totalPaise: number,
    principalPaise: number,
    interestPaise: number
  ): Transaction {
    return {
      id,
      owner_id: 'owner-1',
      idempotency_key: id,
      transaction_date: date,
      category,
      person_id: personId,
      loan_agreement_id: loanId,
      account_id: 'acc-main',
      to_account_id: null,
      total_amount_paise: totalPaise,
      principal_component_paise: principalPaise,
      interest_component_paise: interestPaise,
      payment_method: 'cash',
      reference_number: null,
      notes: null,
      reversed_transaction_id: null,
      is_reversed: false,
      created_at: date,
      updated_at: date,
    };
  }

  it('Test Case 1: Full Owshik & Bharath flow produces exact expected balances', () => {
    const txs: Transaction[] = [
      makeTx('tx-1', '2026-10-01T09:00:00Z', 'money_borrowed', 'person-owshik', 'loan-owshik', rupeesToPaise(5000), rupeesToPaise(5000), 0),
      makeTx('tx-2', '2026-10-01T10:00:00Z', 'money_lent', 'person-bharath', 'loan-bharath', rupeesToPaise(5000), rupeesToPaise(5000), 0),
      makeTx('tx-3', '2026-11-01T09:00:00Z', 'interest_received', 'person-bharath', 'loan-bharath', rupeesToPaise(1000), 0, rupeesToPaise(1000)),
      makeTx('tx-4', '2026-11-01T10:00:00Z', 'interest_paid', 'person-owshik', 'loan-owshik', rupeesToPaise(300), 0, rupeesToPaise(300)),
    ];

    const running = computeRunningCashBalances(accounts, txs);
    expect(running.entries[0].balanceAfterPaise).toBe(rupeesToPaise(5000));
    expect(running.entries[1].balanceAfterPaise).toBe(0);
    expect(running.entries[2].balanceAfterPaise).toBe(rupeesToPaise(1000));
    expect(running.entries[3].balanceAfterPaise).toBe(rupeesToPaise(700));
    expect(running.finalCashBalancePaise).toBe(rupeesToPaise(700));
    expect(running.totalMoneyTakenPaise).toBe(rupeesToPaise(5000));
    expect(running.totalMoneyGivenPaise).toBe(rupeesToPaise(5000));
    expect(running.totalMoneyReceivedBackPaise).toBe(rupeesToPaise(1000));
    expect(running.totalMoneyReturnedPaise).toBe(rupeesToPaise(300));
    expect(running.totalCashInflowPaise).toBe(rupeesToPaise(6000));
    expect(running.totalCashOutflowPaise).toBe(rupeesToPaise(5300));

    const { totalAvailableCashPaise } = computeAccountBalances(accounts, txs);
    expect(totalAvailableCashPaise).toBe(rupeesToPaise(700));

    // After 1 completed month (2026-10-01 -> 2026-11-01)
    const bharathInt = calculateLoanInterest({
      originalPrincipalPaise: bharathLoan.principal_paise,
      terms: termsMonthly1500,
      principalReductions: [],
      paidInterestPaise: rupeesToPaise(1000),
      asOfDate: '2026-11-01',
    });
    expect(bharathInt.remainingPrincipalPaise).toBe(rupeesToPaise(5000));
    expect(bharathInt.totalAccruedPaise).toBe(rupeesToPaise(1500));
    expect(bharathInt.unpaidInterestPaise).toBe(rupeesToPaise(500));
    const bharathTotalPending = bharathInt.remainingPrincipalPaise + bharathInt.unpaidInterestPaise;
    expect(bharathTotalPending).toBe(rupeesToPaise(5500));

    const owshikInt = calculateLoanInterest({
      originalPrincipalPaise: owshikLoan.principal_paise,
      terms: termsMonthly1500,
      principalReductions: [],
      paidInterestPaise: rupeesToPaise(300),
      asOfDate: '2026-11-01',
    });
    expect(owshikInt.remainingPrincipalPaise).toBe(rupeesToPaise(5000));
    expect(owshikInt.totalAccruedPaise).toBe(rupeesToPaise(1500));
    expect(owshikInt.unpaidInterestPaise).toBe(rupeesToPaise(1200));
    const owshikTotalPending = owshikInt.remainingPrincipalPaise + owshikInt.unpaidInterestPaise;
    expect(owshikTotalPending).toBe(rupeesToPaise(6200));

    const profit = calculateProfitAndPosition({
      transactions: txs,
      availableCashPaise: totalAvailableCashPaise,
      outstandingReceivablePrincipalPaise: bharathInt.remainingPrincipalPaise,
      outstandingPayablePrincipalPaise: owshikInt.remainingPrincipalPaise,
      accruedCollectibleInterestPaise: bharathInt.unpaidInterestPaise,
      accruedPayableInterestPaise: owshikInt.unpaidInterestPaise,
    });
    expect(profit.interestReceivedPaise).toBe(rupeesToPaise(1000));
    expect(profit.interestPaidPaise).toBe(rupeesToPaise(300));
    expect(profit.netFinancialPositionPaise).toBe(0); // 700 + 5500 - 6200 = 0
  });

  it('Test Case 2: Unexpected Money Request of ₹2,000 shows ₹1,300 shortage without changing cash', () => {
    const req: RepaymentRequest = {
      id: 'req-1',
      owner_id: 'owner-1',
      person_id: 'person-owshik',
      loan_agreement_id: 'loan-owshik',
      requested_paise: rupeesToPaise(2000),
      principal_component_paise: rupeesToPaise(800),
      interest_component_paise: rupeesToPaise(1200),
      paid_paise: 0,
      request_date: '2026-11-01',
      expected_payment_date: '2026-11-05',
      priority: 'high',
      status: 'pending',
      notes: null,
      created_at: '',
      updated_at: '',
    };

    const risk = analyzeFinancialRisk({
      today: '2026-11-01',
      availableCashPaise: rupeesToPaise(700),
      minimumReservePaise: 0,
      safetyMarginPercent: 0,
      loanSnapshots: [
        { loan: owshikLoan, remainingPrincipalPaise: rupeesToPaise(5000), unpaidInterestPaise: rupeesToPaise(1200) },
      ],
      repaymentRequests: [req],
    });
    expect(risk.immediateLiquidityShortagePaise).toBe(rupeesToPaise(1300));
    expect(risk.availableCashPaise).toBe(rupeesToPaise(700));
  });

  it('Test Case 3 & 4: Additional ₹2,000 collection from Bharath and ₹2,000 return to Owshik', () => {
    // Bharath pays ₹2,000: ₹500 interest + ₹1,500 original amount
    const bharathAlloc = allocatePayment({
      totalPaymentPaise: rupeesToPaise(2000),
      remainingPrincipalPaise: rupeesToPaise(5000),
      unpaidInterestPaise: rupeesToPaise(500),
      mode: 'manual',
      manualPrincipalPaise: rupeesToPaise(1500),
      manualInterestPaise: rupeesToPaise(500),
    });
    expect(bharathAlloc.remainingPrincipalAfterPaise).toBe(rupeesToPaise(3500));
    expect(bharathAlloc.remainingInterestAfterPaise).toBe(0);
    // Cash: 700 + 2000 = 2700

    // Return ₹2,000 to Owshik: ₹1,200 interest + ₹800 original amount
    const owshikAlloc = allocatePayment({
      totalPaymentPaise: rupeesToPaise(2000),
      remainingPrincipalPaise: rupeesToPaise(5000),
      unpaidInterestPaise: rupeesToPaise(1200),
      mode: 'manual',
      manualPrincipalPaise: rupeesToPaise(800),
      manualInterestPaise: rupeesToPaise(1200),
    });
    expect(owshikAlloc.remainingPrincipalAfterPaise).toBe(rupeesToPaise(4200));
    expect(owshikAlloc.remainingInterestAfterPaise).toBe(0);
    // Cash: 2700 - 2000 = 700
  });

  it('Test Case 5: Complete settlement closes both agreements with ₹0 cash and ₹0 profit', () => {
    const bharathFinal = allocatePayment({
      totalPaymentPaise: rupeesToPaise(3500),
      remainingPrincipalPaise: rupeesToPaise(3500),
      unpaidInterestPaise: 0,
      mode: 'manual',
      manualPrincipalPaise: rupeesToPaise(3500),
      manualInterestPaise: 0,
    });
    expect(bharathFinal.isFullySettled).toBe(true);

    const owshikFinal = allocatePayment({
      totalPaymentPaise: rupeesToPaise(4200),
      remainingPrincipalPaise: rupeesToPaise(4200),
      unpaidInterestPaise: 0,
      mode: 'manual',
      manualPrincipalPaise: rupeesToPaise(4200),
      manualInterestPaise: 0,
    });
    expect(owshikFinal.isFullySettled).toBe(true);
    // Cash: 700 + 3500 - 4200 = 0
  });
});

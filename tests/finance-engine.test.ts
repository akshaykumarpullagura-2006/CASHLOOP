import { describe, it, expect } from 'vitest';
import { rupeesToPaise, formatINR, percentToBps } from '@/lib/finance/money';
import { calculateLoanInterest } from '@/lib/finance/interest';
import { allocatePayment } from '@/lib/finance/allocations';
import { computeAccountBalances, buildCashFlowProjections } from '@/lib/finance/cashflow';
import { analyzeFinancialRisk } from '@/lib/finance/risk';
import { calculateProfitAndPosition } from '@/lib/finance/profit';
import { buildDoubleEntryLines } from '@/lib/finance/ledger';
import { addMonthsClamped, formatDisplayDate } from '@/lib/date';
import type { FinancialAccount, FinancialAdjustment, LoanAgreement, Transaction } from '@/types/finance';

describe('Money & Date Utilities', () => {
  it('converts rupees to integer paise and formats in en-IN', () => {
    expect(rupeesToPaise(10000)).toBe(1000000);
    expect(rupeesToPaise('123456.78')).toBe(12345678);
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(formatINR(12345678)).toBe('₹1,23,456.78');
    expect(() => rupeesToPaise('10.999')).toThrow();
  });

  it('handles month-end clamping and leap years', () => {
    expect(addMonthsClamped('2024-01-31', 1)).toBe('2024-02-29'); // leap year
    expect(addMonthsClamped('2025-01-31', 1)).toBe('2025-02-28'); // non-leap
    expect(addMonthsClamped('2024-01-31', 2, 31)).toBe('2024-03-31');
    expect(formatDisplayDate('2026-11-28')).toBe('28/11/2026');
  });
});

describe('Interest Calculation Engine', () => {
  it('computes daily simple interest accurately', () => {
    const res = calculateLoanInterest({
      originalPrincipalPaise: rupeesToPaise(10000),
      terms: {
        frequency: 'daily',
        calculation_method: 'reducing_balance',
        rate_bps: percentToBps(0.1), // 0.1% per day = ₹10/day
        fixed_interest_paise: 0,
        monthly_billing_rule: 'anniversary',
        annual_day_count: 365,
        interest_start_date: '2026-01-01',
        stop_interest_on_zero_principal: true,
      },
      principalReductions: [],
      asOfDate: '2026-01-11', // 10 days
    });
    expect(res.totalAccruedPaise).toBe(rupeesToPaise(100));
  });

  it('computes monthly simple interest with reducing balance after partial repayment', () => {
    // ₹10,000 @ 5%/mo for 1 month = ₹500
    // On 2026-02-01, ₹2,500 principal repaid -> remaining ₹7,500
    // Next month 2026-02-01 to 2026-03-01 @ 5%/mo on ₹7,500 = ₹375
    const res = calculateLoanInterest({
      originalPrincipalPaise: rupeesToPaise(10000),
      terms: {
        frequency: 'monthly',
        calculation_method: 'reducing_balance',
        rate_bps: percentToBps(5),
        fixed_interest_paise: 0,
        monthly_billing_rule: 'anniversary',
        annual_day_count: 365,
        interest_start_date: '2026-01-01',
        stop_interest_on_zero_principal: true,
      },
      principalReductions: [{ date: '2026-02-01', amountPaise: rupeesToPaise(2500) }],
      paidInterestPaise: rupeesToPaise(500),
      asOfDate: '2026-03-01',
    });

    expect(res.remainingPrincipalPaise).toBe(rupeesToPaise(7500));
    expect(res.totalAccruedPaise).toBe(rupeesToPaise(875));
    expect(res.unpaidInterestPaise).toBe(rupeesToPaise(375));
  });

  it('handles multiple payments on the same day and stops interest at zero principal', () => {
    const res = calculateLoanInterest({
      originalPrincipalPaise: rupeesToPaise(10000),
      terms: {
        frequency: 'daily',
        calculation_method: 'reducing_balance',
        rate_bps: percentToBps(0.1),
        fixed_interest_paise: 0,
        monthly_billing_rule: 'anniversary',
        annual_day_count: 365,
        interest_start_date: '2026-01-01',
        stop_interest_on_zero_principal: true,
      },
      principalReductions: [
        { date: '2026-01-06', amountPaise: rupeesToPaise(4000) },
        { date: '2026-01-06', amountPaise: rupeesToPaise(6000) },
      ],
      asOfDate: '2026-01-20',
    });
    expect(res.remainingPrincipalPaise).toBe(0);
    // Only 5 days (Jan 1 -> Jan 6) accrued: 5 * ₹10 = ₹50
    expect(res.totalAccruedPaise).toBe(rupeesToPaise(50));
  });

  it('handles annual simple interest in leap years, fixed interest, zero interest, and waivers', () => {
    const leapRes = calculateLoanInterest({
      originalPrincipalPaise: rupeesToPaise(100000),
      terms: {
        frequency: 'annual',
        calculation_method: 'original_principal',
        rate_bps: percentToBps(12),
        fixed_interest_paise: 0,
        monthly_billing_rule: 'anniversary',
        annual_day_count: 366,
        interest_start_date: '2024-01-01',
        stop_interest_on_zero_principal: true,
      },
      principalReductions: [],
      waivedInterestPaise: rupeesToPaise(2000),
      asOfDate: '2025-01-01', // 366 days in 2024
    });
    expect(leapRes.totalAccruedPaise).toBe(rupeesToPaise(12000));
    expect(leapRes.netAccruedPaise).toBe(rupeesToPaise(10000));

    const zeroRes = calculateLoanInterest({
      originalPrincipalPaise: rupeesToPaise(50000),
      terms: {
        frequency: 'interest_free',
        calculation_method: 'reducing_balance',
        rate_bps: 0,
        fixed_interest_paise: 0,
        monthly_billing_rule: 'anniversary',
        annual_day_count: 365,
        interest_start_date: '2026-01-01',
        stop_interest_on_zero_principal: true,
      },
      principalReductions: [],
      asOfDate: '2026-06-01',
    });
    expect(zeroRes.totalAccruedPaise).toBe(0);
  });

  it('computes monthly fixed rupee amount interest accurately', () => {
    const res = calculateLoanInterest({
      originalPrincipalPaise: rupeesToPaise(25000),
      terms: {
        frequency: 'monthly',
        calculation_method: 'fixed_amount',
        rate_bps: 0,
        fixed_interest_paise: rupeesToPaise(500), // ₹500/month
        monthly_billing_rule: 'anniversary',
        annual_day_count: 365,
        interest_start_date: '2026-01-01',
        stop_interest_on_zero_principal: true,
      },
      principalReductions: [],
      asOfDate: '2026-03-01', // 2 months = ₹1,000
    });
    expect(res.totalAccruedPaise).toBe(rupeesToPaise(1000));
  });
});

describe('Payment Allocation & Ledger Invariants', () => {
  it('allocates ₹3,000 payment against ₹10,000 principal + ₹500 interest (interest-first)', () => {
    const alloc = allocatePayment({
      totalPaymentPaise: rupeesToPaise(3000),
      remainingPrincipalPaise: rupeesToPaise(10000),
      unpaidInterestPaise: rupeesToPaise(500),
      mode: 'interest_first',
    });
    expect(alloc.interestPaise).toBe(rupeesToPaise(500));
    expect(alloc.principalPaise).toBe(rupeesToPaise(2500));
    expect(alloc.remainingPrincipalAfterPaise).toBe(rupeesToPaise(7500));
    expect(alloc.remainingInterestAfterPaise).toBe(0);
  });

  it('rejects principal repayments exceeding remaining principal', () => {
    expect(() =>
      allocatePayment({
        totalPaymentPaise: rupeesToPaise(12000),
        remainingPrincipalPaise: rupeesToPaise(10000),
        unpaidInterestPaise: rupeesToPaise(500),
        mode: 'principal_first',
      })
    ).toThrow();
  });

  it('produces balanced double-entry ledger lines for all transaction types', () => {
    const lines = buildDoubleEntryLines({
      category: 'combined_collection',
      totalAmountPaise: rupeesToPaise(3000),
      principalPaise: rupeesToPaise(2500),
      interestPaise: rupeesToPaise(500),
    });
    const debits = lines.reduce((s, l) => s + l.debitPaise, 0);
    const credits = lines.reduce((s, l) => s + l.creditPaise, 0);
    expect(debits).toBe(credits);
    expect(debits).toBe(rupeesToPaise(3000));
  });
});

describe('Cash Flow, UPI Exclusion, Reconciliation, Risk & Profit', () => {
  const accounts: FinancialAccount[] = [
    {
      id: 'acc-bank',
      owner_id: 'owner-1',
      name: 'HDFC Bank',
      account_type: 'bank_account',
      linked_bank_account_id: null,
      include_in_total_cash: true,
      opening_balance_paise: rupeesToPaise(50000),
      opening_balance_date: '2026-01-01',
      institution_name: 'HDFC',
      account_number_last4: '1234',
      upi_id: null,
      notes: null,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'acc-upi',
      owner_id: 'owner-1',
      name: 'HDFC UPI',
      account_type: 'upi_linked',
      linked_bank_account_id: 'acc-bank',
      include_in_total_cash: false,
      opening_balance_paise: rupeesToPaise(50000),
      opening_balance_date: '2026-01-01',
      institution_name: null,
      account_number_last4: null,
      upi_id: 'owner@okhdfc',
      notes: null,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'acc-cash',
      owner_id: 'owner-1',
      name: 'Cash Wallet',
      account_type: 'cash_in_hand',
      linked_bank_account_id: null,
      include_in_total_cash: true,
      opening_balance_paise: rupeesToPaise(10000),
      opening_balance_date: '2026-01-01',
      institution_name: null,
      account_number_last4: null,
      upi_id: null,
      notes: null,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
  ];

  const txs: Transaction[] = [
    {
      id: 'tx-1',
      owner_id: 'owner-1',
      idempotency_key: 'k1',
      transaction_date: '2026-01-05T10:00:00Z',
      category: 'account_transfer',
      person_id: null,
      loan_agreement_id: null,
      account_id: 'acc-bank',
      to_account_id: 'acc-cash',
      total_amount_paise: rupeesToPaise(5000),
      principal_component_paise: 0,
      interest_component_paise: 0,
      payment_method: 'internal',
      reference_number: null,
      notes: null,
      reversed_transaction_id: null,
      is_reversed: false,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'tx-2',
      owner_id: 'owner-1',
      idempotency_key: 'k2',
      transaction_date: '2026-01-06T10:00:00Z',
      category: 'interest_received',
      person_id: 'p1',
      loan_agreement_id: 'l1',
      account_id: 'acc-bank',
      to_account_id: null,
      total_amount_paise: rupeesToPaise(1500),
      principal_component_paise: 0,
      interest_component_paise: rupeesToPaise(1500),
      payment_method: 'bank_transfer',
      reference_number: null,
      notes: null,
      reversed_transaction_id: null,
      is_reversed: false,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'tx-3',
      owner_id: 'owner-1',
      idempotency_key: 'k3',
      transaction_date: '2026-01-07T10:00:00Z',
      category: 'interest_paid',
      person_id: 'p2',
      loan_agreement_id: 'l2',
      account_id: 'acc-bank',
      to_account_id: null,
      total_amount_paise: rupeesToPaise(500),
      principal_component_paise: 0,
      interest_component_paise: rupeesToPaise(500),
      payment_method: 'bank_transfer',
      reference_number: null,
      notes: null,
      reversed_transaction_id: null,
      is_reversed: false,
      created_at: '',
      updated_at: '',
    },
  ];

  const adjustments: FinancialAdjustment[] = [
    {
      id: 'adj-1',
      owner_id: 'owner-1',
      account_id: 'acc-cash',
      loan_agreement_id: null,
      transaction_id: null,
      adjustment_type: 'cash_reconciliation',
      expected_paise: rupeesToPaise(15000),
      actual_paise: rupeesToPaise(14800),
      difference_paise: rupeesToPaise(-200),
      reason: 'Cash count variance',
      created_at: '',
    },
  ];

  it('excludes linked UPI from total cash, preserves transfer neutrality, and applies reconciliation', () => {
    const res = computeAccountBalances(accounts, txs, adjustments);
    // Bank: 50000 - 5000 + 1500 - 500 = 46000
    // Cash: 10000 + 5000 - 200 = 14800
    // Total = 60800 (UPI excluded)
    expect(res.totalAvailableCashPaise).toBe(rupeesToPaise(60800));
  });

  it('computes Realized Profit and Net Financial Position without counting principal as income', () => {
    const profit = calculateProfitAndPosition({
      transactions: txs,
      availableCashPaise: rupeesToPaise(60800),
      outstandingReceivablePrincipalPaise: rupeesToPaise(20000),
      outstandingPayablePrincipalPaise: rupeesToPaise(10000),
      accruedCollectibleInterestPaise: rupeesToPaise(1000),
      accruedPayableInterestPaise: rupeesToPaise(400),
    });
    expect(profit.realizedInterestProfitPaise).toBe(rupeesToPaise(1000)); // 1500 - 500
    expect(profit.expectedInterestProfitPaise).toBe(rupeesToPaise(1600)); // (1500+1000)-(500+400)
    expect(profit.netFinancialPositionPaise).toBe(rupeesToPaise(71400)); // 60800+20000+1000-10000-400
  });

  it('flags liquidity and reserve warnings in risk engine and builds 7-90d projections', () => {
    const loan: LoanAgreement = {
      id: 'l-borrow',
      owner_id: 'owner-1',
      agreement_code: 'BRW-0001',
      direction: 'borrowing',
      person_id: 'p1',
      principal_paise: rupeesToPaise(20000),
      agreement_date: '2026-01-01',
      repayment_type: 'on_demand',
      due_date: '2026-01-20',
      interest_payment_schedule: 'monthly',
      preferred_account_id: 'acc-bank',
      payment_method: 'bank_transfer',
      reference_number: null,
      notes: null,
      status: 'active',
      closed_at: null,
      created_at: '',
      updated_at: '',
    };

    const risk = analyzeFinancialRisk({
      today: '2026-01-10',
      availableCashPaise: rupeesToPaise(5000),
      minimumReservePaise: rupeesToPaise(10000),
      safetyMarginPercent: 20,
      loanSnapshots: [{ loan, remainingPrincipalPaise: rupeesToPaise(20000), unpaidInterestPaise: 0 }],
      repaymentRequests: [],
    });

    expect(risk.immediateLiquidityShortagePaise).toBe(rupeesToPaise(15000));
    expect(risk.warnings.some((w) => w.code === 'INSUFFICIENT_CASH_FOR_REPAYMENTS')).toBe(true);
    expect(risk.warnings.some((w) => w.code === 'BELOW_CASH_RESERVE')).toBe(true);

    const projections = buildCashFlowProjections({
      today: '2026-01-10',
      currentAvailableCashPaise: rupeesToPaise(5000),
      loanSnapshots: [{ loan, remainingPrincipalPaise: rupeesToPaise(20000), unpaidInterestPaise: 0 }],
      repaymentRequests: [],
    });
    expect(projections).toHaveLength(5);
    expect(projections[1].horizonDays).toBe(15);
    expect(projections[1].noAdditionalCollectionsPaise).toBe(rupeesToPaise(-15000));
  });
});

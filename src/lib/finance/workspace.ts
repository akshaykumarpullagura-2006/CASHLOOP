import { todayIST, compareDates } from '@/lib/date';
import {
  computeAccountBalances,
  computeRunningCashBalances,
  buildCashFlowProjections,
  type LoanBalanceSnapshot,
  type TransactionWithRunningBalance,
} from '@/lib/finance/cashflow';
import { calculateLoanInterest, type InterestCalculationResult } from '@/lib/finance/interest';
import { calculateProfitAndPosition } from '@/lib/finance/profit';
import { analyzeFinancialRisk } from '@/lib/finance/risk';
import { createServerSupabaseClient, requireOwnerSession } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type {
  ApplicationSettings,
  FinancialAccount,
  FinancialAdjustment,
  FundingAllocation,
  InterestTerms,
  LoanAgreement,
  Notification,
  PaymentAllocation,
  Person,
  Reminder,
  RepaymentRequest,
  Transaction,
} from '@/types/finance';

export interface EnrichedLoan {
  loan: LoanAgreement;
  person: Person | undefined;
  terms: InterestTerms | undefined;
  interest: InterestCalculationResult;
  remainingPrincipalPaise: number;
  unpaidInterestPaise: number;
  totalDuePaise: number;
  isOverdue: boolean;
}

export interface PersonSummary {
  person: Person;
  totalBorrowedPaise: number;
  totalLentPaise: number;
  outstandingPayablePrincipalPaise: number;
  outstandingReceivablePrincipalPaise: number;
  interestPaidPaise: number;
  interestReceivedPaise: number;
  pendingInterestPayablePaise: number;
  pendingInterestReceivablePaise: number;
  activeLoansCount: number;
  closedLoansCount: number;
  overdueAmountPaise: number;
  pendingRequestsCount: number;
  moneyReceivedBackPaise: number;
  moneyReturnedPaise: number;
  lastTransactionDate: string | null;
  nextPaymentDate: string | null;
}

export async function loadOwnerWorkspace(asOfDate = todayIST()) {
  const { supabase, user } = await requireOwnerSession();

  // Ensure owner profile & default settings exist (using server-only admin client after owner verification)
  const admin = createAdminSupabaseClient();
  const { error: profileErr } = await admin.from('profiles').upsert(
    {
      id: user.id,
      email: user.email ?? process.env.OWNER_EMAIL ?? 'owner@cashloop.local',
      is_owner: true,
    },
    { onConflict: 'id' }
  );
  if (profileErr) {
    throw new Error(`Failed to initialize owner profile: ${profileErr.message}`);
  }

  // Initialize default ledger accounts & settings if first run
  const { error: rpcErr } = await admin.rpc('initialize_owner_ledger', { p_owner_id: user.id });
  if (rpcErr) {
    throw new Error(`Failed to initialize owner ledger: ${rpcErr.message}`);
  }

  const [
    settingsRes,
    peopleRes,
    accountsRes,
    loansRes,
    termsRes,
    txRes,
    allocRes,
    accrualsRes,
    fundingRes,
    requestsRes,
    remindersRes,
    notificationsRes,
    adjustmentsRes,
  ] = await Promise.all([
    supabase.from('application_settings').select('*').eq('owner_id', user.id).single(),
    supabase.from('people').select('*').eq('owner_id', user.id).order('full_name'),
    supabase.from('financial_accounts').select('*').eq('owner_id', user.id).order('created_at'),
    supabase.from('loan_agreements').select('*').eq('owner_id', user.id).order('agreement_date', { ascending: false }),
    supabase.from('interest_terms').select('*').eq('owner_id', user.id),
    supabase.from('transactions').select('*').eq('owner_id', user.id).order('transaction_date', { ascending: false }),
    supabase.from('payment_allocations').select('*').eq('owner_id', user.id),
    supabase.from('interest_accruals').select('*').eq('owner_id', user.id),
    supabase.from('funding_allocations').select('*').eq('owner_id', user.id),
    supabase.from('repayment_requests').select('*').eq('owner_id', user.id).order('expected_payment_date'),
    supabase.from('reminders').select('*').eq('owner_id', user.id).order('due_date'),
    supabase.from('notifications').select('*').eq('owner_id', user.id).order('created_at', { ascending: false }).limit(50),
    supabase.from('financial_adjustments').select('*').eq('owner_id', user.id).order('created_at', { ascending: false }),
  ]);

  const settings = settingsRes.data as ApplicationSettings;
  const people = (peopleRes.data ?? []) as Person[];
  const accounts = (accountsRes.data ?? []) as FinancialAccount[];
  const loans = (loansRes.data ?? []) as LoanAgreement[];
  const termsList = (termsRes.data ?? []) as InterestTerms[];
  const transactions = (txRes.data ?? []) as Transaction[];
  const paymentAllocations = (allocRes.data ?? []) as PaymentAllocation[];
  const interestAdjustments = (accrualsRes.data ?? []) as Array<{
    loan_agreement_id: string;
    accrued_paise: number;
    entry_type: 'accrual' | 'waiver' | 'correction';
  }>;
  const fundingAllocations = (fundingRes.data ?? []) as FundingAllocation[];
  const repaymentRequests = (requestsRes.data ?? []) as RepaymentRequest[];
  const reminders = (remindersRes.data ?? []) as Reminder[];
  const notifications = (notificationsRes.data ?? []) as Notification[];
  const adjustments = (adjustmentsRes.data ?? []) as FinancialAdjustment[];

  const peopleMap = new Map(people.map((p) => [p.id, p]));
  const termsMap = new Map(termsList.map((t) => [t.loan_agreement_id, t]));
  const txMap = new Map(transactions.map((t) => [t.id, t]));

  // Account balances & chronological running balance
  const { perAccount, totalAvailableCashPaise } = computeAccountBalances(
    accounts,
    transactions,
    adjustments
  );
  const runningLedger = computeRunningCashBalances(accounts, transactions, adjustments);
  const accountBalanceMap = new Map(perAccount.map((a) => [a.accountId, a.currentBalancePaise]));
  const enrichedAccounts = accounts.map((a) => ({
    ...a,
    current_balance_paise: accountBalanceMap.get(a.id) ?? a.opening_balance_paise,
  }));

  // Enrich each loan with centralized interest & remaining principal
  const enrichedLoans: EnrichedLoan[] = loans.map((loan) => {
    const terms = termsMap.get(loan.id);
    const loanPayments = paymentAllocations.filter((pa) => {
      const tx = txMap.get(pa.transaction_id);
      return pa.loan_agreement_id === loan.id && tx && !tx.is_reversed;
    });

    const principalReductions = loanPayments
      .filter((pa) => pa.principal_paise > 0)
      .map((pa) => ({
        date: txMap.get(pa.transaction_id)!.transaction_date.slice(0, 10),
        amountPaise: pa.principal_paise,
      }));

    const paidInterestPaise = loanPayments.reduce((s, pa) => s + pa.interest_paise, 0);

    const waivedInterestPaise = interestAdjustments
      .filter((ia) => ia.loan_agreement_id === loan.id && ia.entry_type === 'waiver')
      .reduce((s, ia) => s + Math.abs(ia.accrued_paise), 0);

    const correctionInterestPaise = interestAdjustments
      .filter((ia) => ia.loan_agreement_id === loan.id && ia.entry_type === 'correction')
      .reduce((s, ia) => s + ia.accrued_paise, 0);

    const interest = calculateLoanInterest({
      originalPrincipalPaise: loan.principal_paise,
      terms: terms ?? {
        frequency: 'interest_free',
        calculation_method: 'reducing_balance',
        rate_bps: 0,
        fixed_interest_paise: 0,
        monthly_billing_rule: 'anniversary',
        annual_day_count: 365,
        interest_start_date: loan.agreement_date,
        stop_interest_on_zero_principal: true,
      },
      principalReductions,
      paidInterestPaise,
      waivedInterestPaise,
      correctionInterestPaise,
      asOfDate,
    });

    const isOverdue =
      loan.status !== 'closed' &&
      loan.status !== 'cancelled' &&
      Boolean(loan.due_date && compareDates(loan.due_date, asOfDate) < 0) &&
      interest.remainingPrincipalPaise + interest.unpaidInterestPaise > 0;

    return {
      loan: { ...loan, interest_terms: terms, person: peopleMap.get(loan.person_id) },
      person: peopleMap.get(loan.person_id),
      terms,
      interest,
      remainingPrincipalPaise: interest.remainingPrincipalPaise,
      unpaidInterestPaise: interest.unpaidInterestPaise,
      totalDuePaise: interest.remainingPrincipalPaise + interest.unpaidInterestPaise,
      isOverdue,
    };
  });

  const loanSnapshots: LoanBalanceSnapshot[] = enrichedLoans.map((el) => ({
    loan: el.loan,
    remainingPrincipalPaise: el.remainingPrincipalPaise,
    unpaidInterestPaise: el.unpaidInterestPaise,
  }));

  // Aggregate metrics
  let totalOutstandingBorrowedPrincipalPaise = 0;
  let totalOutstandingLentPrincipalPaise = 0;
  let accruedInterestPayablePaise = 0;
  let accruedInterestReceivablePaise = 0;
  let overduePayablesPaise = 0;
  let overdueReceivablesPaise = 0;
  let upcomingRepayments30dPaise = 0;
  let upcomingCollections30dPaise = 0;

  for (const el of enrichedLoans) {
    if (el.loan.status === 'closed' || el.loan.status === 'cancelled') continue;
    if (el.loan.direction === 'borrowing') {
      totalOutstandingBorrowedPrincipalPaise += el.remainingPrincipalPaise;
      accruedInterestPayablePaise += el.unpaidInterestPaise;
      if (el.isOverdue) overduePayablesPaise += el.totalDuePaise;
    } else {
      totalOutstandingLentPrincipalPaise += el.remainingPrincipalPaise;
      accruedInterestReceivablePaise += el.unpaidInterestPaise;
      if (el.isOverdue) overdueReceivablesPaise += el.totalDuePaise;
    }
  }

  const profit = calculateProfitAndPosition({
    transactions,
    availableCashPaise: totalAvailableCashPaise,
    outstandingReceivablePrincipalPaise: totalOutstandingLentPrincipalPaise,
    outstandingPayablePrincipalPaise: totalOutstandingBorrowedPrincipalPaise,
    accruedCollectibleInterestPaise: accruedInterestReceivablePaise,
    accruedPayableInterestPaise: accruedInterestPayablePaise,
  });

  const risk = analyzeFinancialRisk({
    today: asOfDate,
    availableCashPaise: totalAvailableCashPaise,
    minimumReservePaise: settings?.minimum_cash_reserve_paise ?? 0,
    safetyMarginPercent: settings?.safety_margin_percent ?? 20,
    loanSnapshots,
    repaymentRequests,
  });

  upcomingRepayments30dPaise = risk.upcomingRepayments30dPaise;
  upcomingCollections30dPaise = risk.expectedCollections30dPaise;

  const projections = buildCashFlowProjections({
    today: asOfDate,
    currentAvailableCashPaise: totalAvailableCashPaise,
    loanSnapshots,
    repaymentRequests,
  });

  // Person summaries
  const personSummaries: PersonSummary[] = people.map((person) => {
    const pLoans = enrichedLoans.filter((el) => el.loan.person_id === person.id);
    const pRequests = repaymentRequests.filter(
      (r) => r.person_id === person.id && r.status !== 'completed' && r.status !== 'cancelled'
    );

    return {
      person,
      totalBorrowedPaise: pLoans
        .filter((l) => l.loan.direction === 'borrowing')
        .reduce((s, l) => s + l.loan.principal_paise, 0),
      totalLentPaise: pLoans
        .filter((l) => l.loan.direction === 'lending')
        .reduce((s, l) => s + l.loan.principal_paise, 0),
      outstandingPayablePrincipalPaise: pLoans
        .filter((l) => l.loan.direction === 'borrowing' && l.loan.status !== 'closed')
        .reduce((s, l) => s + l.remainingPrincipalPaise, 0),
      outstandingReceivablePrincipalPaise: pLoans
        .filter((l) => l.loan.direction === 'lending' && l.loan.status !== 'closed')
        .reduce((s, l) => s + l.remainingPrincipalPaise, 0),
      interestPaidPaise: pLoans
        .filter((l) => l.loan.direction === 'borrowing')
        .reduce((s, l) => s + l.interest.paidInterestPaise, 0),
      interestReceivedPaise: pLoans
        .filter((l) => l.loan.direction === 'lending')
        .reduce((s, l) => s + l.interest.paidInterestPaise, 0),
      pendingInterestPayablePaise: pLoans
        .filter((l) => l.loan.direction === 'borrowing' && l.loan.status !== 'closed')
        .reduce((s, l) => s + l.unpaidInterestPaise, 0),
      pendingInterestReceivablePaise: pLoans
        .filter((l) => l.loan.direction === 'lending' && l.loan.status !== 'closed')
        .reduce((s, l) => s + l.unpaidInterestPaise, 0),
      activeLoansCount: pLoans.filter((l) => l.loan.status !== 'closed' && l.loan.status !== 'cancelled').length,
      closedLoansCount: pLoans.filter((l) => l.loan.status === 'closed').length,
      overdueAmountPaise: pLoans.filter((l) => l.isOverdue).reduce((s, l) => s + l.totalDuePaise, 0),
      pendingRequestsCount: pRequests.length,
      moneyReceivedBackPaise: transactions
        .filter(
          (t) =>
            !t.is_reversed &&
            t.person_id === person.id &&
            (t.category === 'lent_principal_collected' ||
              t.category === 'interest_received' ||
              t.category === 'combined_collection')
        )
        .reduce((s, t) => s + t.total_amount_paise, 0),
      moneyReturnedPaise: transactions
        .filter(
          (t) =>
            !t.is_reversed &&
            t.person_id === person.id &&
            (t.category === 'borrowed_principal_repaid' ||
              t.category === 'interest_paid' ||
              t.category === 'combined_repayment')
        )
        .reduce((s, t) => s + t.total_amount_paise, 0),
      lastTransactionDate:
        transactions.find((t) => !t.is_reversed && t.person_id === person.id)?.transaction_date ??
        null,
      nextPaymentDate:
        pLoans
          .filter((l) => l.loan.status !== 'closed' && l.loan.due_date)
          .map((l) => l.loan.due_date!)
          .sort()[0] ?? null,
    };
  });

  return {
    asOfDate,
    user,
    settings,
    people,
    personSummaries,
    accounts: enrichedAccounts,
    accountSummaries: perAccount,
    loans: enrichedLoans,
    transactions,
    runningLedger: runningLedger.entries as TransactionWithRunningBalance[],
    paymentAllocations,
    fundingAllocations,
    repaymentRequests,
    reminders,
    notifications,
    adjustments,
    projections,
    profit,
    risk,
    metrics: {
      currentAvailableCashPaise: totalAvailableCashPaise,
      totalOutstandingBorrowedPrincipalPaise,
      totalOutstandingLentPrincipalPaise,
      totalAmountPayablePaise: totalOutstandingBorrowedPrincipalPaise + accruedInterestPayablePaise,
      totalAmountReceivablePaise: totalOutstandingLentPrincipalPaise + accruedInterestReceivablePaise,
      interestReceivedPaise: profit.interestReceivedPaise,
      interestPaidPaise: profit.interestPaidPaise,
      cashInterestSurplusPaise: profit.interestReceivedPaise - profit.interestPaidPaise,
      accruedInterestReceivablePaise,
      accruedInterestPayablePaise,
      actualRealizedProfitPaise: profit.realizedInterestProfitPaise,
      expectedInterestProfitPaise: profit.expectedInterestProfitPaise,
      overdueReceivablesPaise,
      overduePayablesPaise,
      upcomingRepayments30dPaise,
      upcomingCollections30dPaise,
      emergencyCashRequirementPaise: risk.immediateLiquidityShortagePaise,
      recommendedCashReservePaise: risk.recommendedReservePaise,
      netFinancialPositionPaise: profit.netFinancialPositionPaise,
      totalMoneyTakenPaise: runningLedger.totalMoneyTakenPaise,
      totalMoneyGivenPaise: runningLedger.totalMoneyGivenPaise,
      totalMoneyReceivedBackPaise: runningLedger.totalMoneyReceivedBackPaise,
      totalMoneyReturnedPaise: runningLedger.totalMoneyReturnedPaise,
      totalCashInflowPaise: runningLedger.totalCashInflowPaise,
      totalCashOutflowPaise: runningLedger.totalCashOutflowPaise,
    },
  };
}

export async function getOptionalSession() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.auth.getUser();
    return data.user ?? null;
  } catch {
    return null;
  }
}

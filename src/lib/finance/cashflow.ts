import { addDays, compareDates } from '@/lib/date';
import type {
  FinancialAccount,
  FinancialAdjustment,
  LoanAgreement,
  RepaymentRequest,
  Transaction,
} from '@/types/finance';

export interface AccountBalanceSummary {
  accountId: string;
  name: string;
  accountType: FinancialAccount['account_type'];
  includeInTotalCash: boolean;
  openingBalancePaise: number;
  inflowsPaise: number;
  outflowsPaise: number;
  adjustmentsPaise: number;
  currentBalancePaise: number;
}

/**
 * Computes authoritative balances for every financial account from opening balances,
 * non-reversed transactions, and cash reconciliation adjustments.
 * Transfers between owned accounts cancel out in total available cash.
 * UPI-linked accounts with include_in_total_cash = false are excluded from total cash to prevent double counting.
 */
export function computeAccountBalances(
  accounts: FinancialAccount[],
  transactions: Transaction[],
  adjustments: FinancialAdjustment[] = []
): {
  perAccount: AccountBalanceSummary[];
  totalAvailableCashPaise: number;
} {
  const perAccount: AccountBalanceSummary[] = accounts.map((acc) => {
    let inflowsPaise = 0;
    let outflowsPaise = 0;

    for (const tx of transactions) {
      if (tx.is_reversed) continue;

      if (tx.account_id === acc.id) {
        if (
          tx.category === 'money_borrowed' ||
          tx.category === 'lent_principal_collected' ||
          tx.category === 'interest_received' ||
          tx.category === 'combined_collection' ||
          tx.category === 'personal_capital_contribution'
        ) {
          inflowsPaise += tx.total_amount_paise;
        } else if (
          tx.category === 'money_lent' ||
          tx.category === 'borrowed_principal_repaid' ||
          tx.category === 'interest_paid' ||
          tx.category === 'combined_repayment' ||
          tx.category === 'personal_withdrawal' ||
          tx.category === 'lending_expense' ||
          tx.category === 'account_transfer'
        ) {
          outflowsPaise += tx.total_amount_paise;
        }
      }

      if (tx.to_account_id === acc.id && tx.category === 'account_transfer') {
        inflowsPaise += tx.total_amount_paise;
      }
    }

    const adjustmentsPaise = adjustments
      .filter((adj) => adj.account_id === acc.id && adj.adjustment_type === 'cash_reconciliation')
      .reduce((sum, adj) => sum + adj.difference_paise, 0);

    const currentBalancePaise =
      acc.opening_balance_paise + inflowsPaise - outflowsPaise + adjustmentsPaise;

    return {
      accountId: acc.id,
      name: acc.name,
      accountType: acc.account_type,
      includeInTotalCash: acc.include_in_total_cash,
      openingBalancePaise: acc.opening_balance_paise,
      inflowsPaise,
      outflowsPaise,
      adjustmentsPaise,
      currentBalancePaise,
    };
  });

  const totalAvailableCashPaise = perAccount
    .filter((a) => a.includeInTotalCash)
    .reduce((sum, a) => sum + a.currentBalancePaise, 0);

  return { perAccount, totalAvailableCashPaise };
}

export interface TransactionWithRunningBalance {
  transaction: Transaction;
  cashInPaise: number;
  cashOutPaise: number;
  balanceBeforePaise: number;
  balanceAfterPaise: number;
}

/**
 * Computes deterministic chronological running cash balance across all owned accounts
 * included in total cash, plus aggregate inflow/outflow totals.
 */
export function computeRunningCashBalances(
  accounts: FinancialAccount[],
  transactions: Transaction[],
  adjustments: FinancialAdjustment[] = []
): {
  entries: TransactionWithRunningBalance[];
  openingCashPaise: number;
  totalCashInflowPaise: number;
  totalCashOutflowPaise: number;
  totalMoneyTakenPaise: number;
  totalMoneyGivenPaise: number;
  totalMoneyReceivedBackPaise: number;
  totalMoneyReturnedPaise: number;
  finalCashBalancePaise: number;
} {
  const includedAccountIds = new Set(
    accounts.filter((a) => a.include_in_total_cash).map((a) => a.id)
  );
  const openingCashPaise = accounts
    .filter((a) => a.include_in_total_cash)
    .reduce((s, a) => s + a.opening_balance_paise, 0);

  const reconciliationDelta = adjustments
    .filter(
      (adj) =>
        adj.adjustment_type === 'cash_reconciliation' &&
        (!adj.account_id || includedAccountIds.has(adj.account_id))
    )
    .reduce((s, adj) => s + adj.difference_paise, 0);

  const sorted = [...transactions].sort((a, b) => {
    const dCmp = a.transaction_date.localeCompare(b.transaction_date);
    if (dCmp !== 0) return dCmp;
    const cCmp = (a.created_at || '').localeCompare(b.created_at || '');
    if (cCmp !== 0) return cCmp;
    return a.id.localeCompare(b.id);
  });

  let running = openingCashPaise;
  let totalCashInflowPaise = 0;
  let totalCashOutflowPaise = 0;
  let totalMoneyTakenPaise = 0;
  let totalMoneyGivenPaise = 0;
  let totalMoneyReceivedBackPaise = 0;
  let totalMoneyReturnedPaise = 0;

  const entries: TransactionWithRunningBalance[] = [];

  for (const tx of sorted) {
    let cashInPaise = 0;
    let cashOutPaise = 0;

    if (!tx.is_reversed) {
      const affectsIncludedAccount =
        !tx.account_id || includedAccountIds.size === 0 || includedAccountIds.has(tx.account_id);

      if (tx.category === 'money_borrowed') {
        totalMoneyTakenPaise += tx.total_amount_paise;
        if (affectsIncludedAccount) cashInPaise = tx.total_amount_paise;
      } else if (
        tx.category === 'lent_principal_collected' ||
        tx.category === 'interest_received' ||
        tx.category === 'combined_collection'
      ) {
        totalMoneyReceivedBackPaise += tx.total_amount_paise;
        if (affectsIncludedAccount) cashInPaise = tx.total_amount_paise;
      } else if (tx.category === 'personal_capital_contribution') {
        if (affectsIncludedAccount) cashInPaise = tx.total_amount_paise;
      } else if (tx.category === 'money_lent') {
        totalMoneyGivenPaise += tx.total_amount_paise;
        if (affectsIncludedAccount) cashOutPaise = tx.total_amount_paise;
      } else if (
        tx.category === 'borrowed_principal_repaid' ||
        tx.category === 'interest_paid' ||
        tx.category === 'combined_repayment'
      ) {
        totalMoneyReturnedPaise += tx.total_amount_paise;
        if (affectsIncludedAccount) cashOutPaise = tx.total_amount_paise;
      } else if (
        tx.category === 'personal_withdrawal' ||
        tx.category === 'lending_expense'
      ) {
        if (affectsIncludedAccount) cashOutPaise = tx.total_amount_paise;
      }
      // account_transfer between owned accounts does not change total cash
    }

    totalCashInflowPaise += cashInPaise;
    totalCashOutflowPaise += cashOutPaise;

    const balanceBeforePaise = running;
    running = running + cashInPaise - cashOutPaise;
    const balanceAfterPaise = running;

    entries.push({
      transaction: tx,
      cashInPaise,
      cashOutPaise,
      balanceBeforePaise,
      balanceAfterPaise,
    });
  }

  return {
    entries,
    openingCashPaise,
    totalCashInflowPaise,
    totalCashOutflowPaise,
    totalMoneyTakenPaise,
    totalMoneyGivenPaise,
    totalMoneyReceivedBackPaise,
    totalMoneyReturnedPaise,
    finalCashBalancePaise: running + reconciliationDelta,
  };
}

export type ProjectionScenario =
  | 'confirmed_cash'
  | 'scheduled_collections'
  | 'conservative_collections'
  | 'no_additional_collections';

export interface CashFlowHorizonPoint {
  horizonDays: 7 | 15 | 30 | 60 | 90;
  targetDate: string;
  confirmedCashPaise: number;
  scheduledCollectionsPaise: number;
  conservativeCollectionsPaise: number;
  noAdditionalCollectionsPaise: number;
  scheduledOutflowsPaise: number;
}

export interface LoanBalanceSnapshot {
  loan: LoanAgreement;
  remainingPrincipalPaise: number;
  unpaidInterestPaise: number;
}

/**
 * Generates 7, 15, 30, 60, and 90 day cash flow projections across the 4 required scenarios.
 */
export function buildCashFlowProjections(params: {
  today: string;
  currentAvailableCashPaise: number;
  loanSnapshots: LoanBalanceSnapshot[];
  repaymentRequests: RepaymentRequest[];
}): CashFlowHorizonPoint[] {
  const { today, currentAvailableCashPaise, loanSnapshots, repaymentRequests } = params;
  const horizons: Array<7 | 15 | 30 | 60 | 90> = [7, 15, 30, 60, 90];

  return horizons.map((horizonDays) => {
    const targetDate = addDays(today, horizonDays);

    let scheduledInflows = 0;
    let conservativeInflows = 0;
    let scheduledOutflows = 0;

    for (const snap of loanSnapshots) {
      const { loan, remainingPrincipalPaise, unpaidInterestPaise } = snap;
      if (loan.status === 'closed' || loan.status === 'cancelled' || loan.status === 'defaulted') {
        continue;
      }
      const totalDue = remainingPrincipalPaise + unpaidInterestPaise;
      if (totalDue <= 0) continue;

      if (loan.due_date && compareDates(loan.due_date, targetDate) <= 0) {
        if (loan.direction === 'lending') {
          scheduledInflows += totalDue;
          // Conservative scenario applies 60% realization on non-overdue, 25% on overdue
          const isOverdue = compareDates(loan.due_date, today) < 0;
          conservativeInflows += Math.round(totalDue * (isOverdue ? 0.25 : 0.6));
        } else {
          scheduledOutflows += totalDue;
        }
      }
    }

    // Include pending/scheduled repayment requests not already counted via fixed due_date
    for (const req of repaymentRequests) {
      if (req.status === 'completed' || req.status === 'cancelled') continue;
      const reqRemaining = Math.max(0, req.requested_paise - req.paid_paise);
      if (reqRemaining <= 0) continue;
      if (compareDates(req.expected_payment_date, targetDate) <= 0) {
        const linkedLoan = loanSnapshots.find((s) => s.loan.id === req.loan_agreement_id);
        const alreadyCountedViaDueDate =
          linkedLoan?.loan.due_date && compareDates(linkedLoan.loan.due_date, targetDate) <= 0;
        if (!alreadyCountedViaDueDate) {
          scheduledOutflows += reqRemaining;
        }
      }
    }

    return {
      horizonDays,
      targetDate,
      confirmedCashPaise: currentAvailableCashPaise,
      scheduledCollectionsPaise: currentAvailableCashPaise + scheduledInflows - scheduledOutflows,
      conservativeCollectionsPaise:
        currentAvailableCashPaise + conservativeInflows - scheduledOutflows,
      noAdditionalCollectionsPaise: currentAvailableCashPaise - scheduledOutflows,
      scheduledOutflowsPaise: scheduledOutflows,
    };
  });
}

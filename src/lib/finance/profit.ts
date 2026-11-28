import type { Transaction } from '@/types/finance';

export interface ProfitAndPositionSummary {
  interestReceivedPaise: number;
  interestPaidPaise: number;
  lendingExpensesPaise: number;
  principalLossesPaise: number;
  realizedInterestProfitPaise: number;
  netProfitAfterLossesPaise: number;
  accruedCollectibleInterestPaise: number;
  accruedPayableInterestPaise: number;
  expectedInterestProfitPaise: number;
  outstandingReceivablePrincipalPaise: number;
  outstandingPayablePrincipalPaise: number;
  availableCashPaise: number;
  netFinancialPositionPaise: number;
}

/**
 * Separates principal movements from interest profit and losses.
 * - Realized Interest Profit = Interest Received - Interest Paid - Lending Expenses
 * - Net Profit After Losses = Realized Interest Profit - Principal Losses
 * - Expected Interest Profit = (Interest Received + Accrued Collectible) - (Interest Paid + Accrued Payable) - Lending Expenses
 * - Net Financial Position = Available Cash + Receivable Principal + Accrued Collectible - Payable Principal - Accrued Payable
 */
export function calculateProfitAndPosition(params: {
  transactions: Transaction[];
  availableCashPaise: number;
  outstandingReceivablePrincipalPaise: number;
  outstandingPayablePrincipalPaise: number;
  accruedCollectibleInterestPaise: number;
  accruedPayableInterestPaise: number;
}): ProfitAndPositionSummary {
  const {
    transactions,
    availableCashPaise,
    outstandingReceivablePrincipalPaise,
    outstandingPayablePrincipalPaise,
    accruedCollectibleInterestPaise,
    accruedPayableInterestPaise,
  } = params;

  let interestReceivedPaise = 0;
  let interestPaidPaise = 0;
  let lendingExpensesPaise = 0;
  let principalLossesPaise = 0;

  for (const tx of transactions) {
    if (tx.is_reversed) continue;

    if (tx.category === 'interest_received') {
      interestReceivedPaise += tx.total_amount_paise;
    } else if (tx.category === 'combined_collection') {
      interestReceivedPaise += tx.interest_component_paise;
    } else if (tx.category === 'interest_paid') {
      interestPaidPaise += tx.total_amount_paise;
    } else if (tx.category === 'combined_repayment') {
      interestPaidPaise += tx.interest_component_paise;
    } else if (tx.category === 'lending_expense') {
      lendingExpensesPaise += tx.total_amount_paise;
    } else if (tx.category === 'principal_loss') {
      principalLossesPaise += tx.total_amount_paise;
    }
  }

  const realizedInterestProfitPaise =
    interestReceivedPaise - interestPaidPaise - lendingExpensesPaise;

  const netProfitAfterLossesPaise = realizedInterestProfitPaise - principalLossesPaise;

  const expectedInterestProfitPaise =
    interestReceivedPaise +
    accruedCollectibleInterestPaise -
    (interestPaidPaise + accruedPayableInterestPaise) -
    lendingExpensesPaise;

  const netFinancialPositionPaise =
    availableCashPaise +
    outstandingReceivablePrincipalPaise +
    accruedCollectibleInterestPaise -
    outstandingPayablePrincipalPaise -
    accruedPayableInterestPaise;

  return {
    interestReceivedPaise,
    interestPaidPaise,
    lendingExpensesPaise,
    principalLossesPaise,
    realizedInterestProfitPaise,
    netProfitAfterLossesPaise,
    accruedCollectibleInterestPaise,
    accruedPayableInterestPaise,
    expectedInterestProfitPaise,
    outstandingReceivablePrincipalPaise,
    outstandingPayablePrincipalPaise,
    availableCashPaise,
    netFinancialPositionPaise,
  };
}

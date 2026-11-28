import { addDays, compareDates } from '@/lib/date';
import type { LoanBalanceSnapshot } from '@/lib/finance/cashflow';
import type { RepaymentRequest } from '@/types/finance';

export interface RiskWarning {
  code:
    | 'INSUFFICIENT_CASH_FOR_REPAYMENTS'
    | 'HIGH_ON_DEMAND_DEBT'
    | 'OVERDUE_COLLECTIONS'
    | 'BELOW_CASH_RESERVE'
    | 'LENDING_CREATES_SHORTAGE'
    | 'BORROWING_TO_REPAY_DEPENDENCY';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
}

export interface RiskAnalysisResult {
  availableCashPaise: number;
  minimumReservePaise: number;
  recommendedReservePaise: number;
  cashReserveShortfallPaise: number;
  upcomingRepayments30dPaise: number;
  immediateLiquidityShortagePaise: number;
  onDemandBorrowingExposurePaise: number;
  onDemandBorrowingRatioPct: number;
  overdueReceivablesPaise: number;
  overduePayablesPaise: number;
  topBorrowerConcentrationPct: number;
  topBorrowerPersonId: string | null;
  expectedCollections30dPaise: number;
  dependencyOnCollectionsPct: number;
  shortTermCoverageRatio: number;
  lendingAffordabilityPaise: number;
  warnings: RiskWarning[];
}

/**
 * Transparent, formula-driven financial risk & reserve analysis.
 */
export function analyzeFinancialRisk(params: {
  today: string;
  availableCashPaise: number;
  minimumReservePaise: number;
  safetyMarginPercent: number;
  loanSnapshots: LoanBalanceSnapshot[];
  repaymentRequests: RepaymentRequest[];
  proposedLendingPaise?: number;
}): RiskAnalysisResult {
  const {
    today,
    availableCashPaise,
    minimumReservePaise,
    safetyMarginPercent,
    loanSnapshots,
    repaymentRequests,
    proposedLendingPaise = 0,
  } = params;

  const horizon30 = addDays(today, 30);

  let totalBorrowedPrincipal = 0;
  let onDemandBorrowingExposurePaise = 0;
  let totalReceivablePrincipal = 0;
  let overdueReceivablesPaise = 0;
  let overduePayablesPaise = 0;
  let upcomingRepayments30dPaise = 0;
  let expectedCollections30dPaise = 0;

  const borrowerTotals = new Map<string, number>();

  for (const { loan, remainingPrincipalPaise, unpaidInterestPaise } of loanSnapshots) {
    if (loan.status === 'closed' || loan.status === 'cancelled') continue;
    const totalDue = remainingPrincipalPaise + unpaidInterestPaise;
    if (totalDue <= 0) continue;

    if (loan.direction === 'borrowing') {
      totalBorrowedPrincipal += remainingPrincipalPaise;
      if (loan.repayment_type === 'on_demand') {
        onDemandBorrowingExposurePaise += totalDue;
      }
      if (loan.due_date) {
        if (compareDates(loan.due_date, today) < 0) {
          overduePayablesPaise += totalDue;
          upcomingRepayments30dPaise += totalDue;
        } else if (compareDates(loan.due_date, horizon30) <= 0) {
          upcomingRepayments30dPaise += totalDue;
        }
      }
    } else {
      totalReceivablePrincipal += remainingPrincipalPaise;
      borrowerTotals.set(
        loan.person_id,
        (borrowerTotals.get(loan.person_id) ?? 0) + remainingPrincipalPaise
      );
      if (loan.due_date) {
        if (compareDates(loan.due_date, today) < 0) {
          overdueReceivablesPaise += totalDue;
        } else if (compareDates(loan.due_date, horizon30) <= 0) {
          expectedCollections30dPaise += totalDue;
        }
      }
    }
  }

  // Add pending repayment requests not already counted via due_date
  let pendingRequestsPaise = 0;
  for (const req of repaymentRequests) {
    if (req.status === 'completed' || req.status === 'cancelled') continue;
    const rem = Math.max(0, req.requested_paise - req.paid_paise);
    if (rem <= 0) continue;
    pendingRequestsPaise += rem;
    const linked = loanSnapshots.find((s) => s.loan.id === req.loan_agreement_id);
    const countedIn30d =
      linked?.loan.due_date && compareDates(linked.loan.due_date, horizon30) <= 0;
    if (!countedIn30d && compareDates(req.expected_payment_date, horizon30) <= 0) {
      upcomingRepayments30dPaise += rem;
    }
  }

  const onDemandBorrowingRatioPct =
    totalBorrowedPrincipal > 0
      ? Math.round((onDemandBorrowingExposurePaise / totalBorrowedPrincipal) * 100)
      : 0;

  let topBorrowerPersonId: string | null = null;
  let topBorrowerAmount = 0;
  for (const [pid, amt] of borrowerTotals.entries()) {
    if (amt > topBorrowerAmount) {
      topBorrowerAmount = amt;
      topBorrowerPersonId = pid;
    }
  }
  const topBorrowerConcentrationPct =
    totalReceivablePrincipal > 0
      ? Math.round((topBorrowerAmount / totalReceivablePrincipal) * 100)
      : 0;

  // Recommended reserve = max(configured minimum, upcoming 30d obligations + 25% of on-demand exposure) * (1 + safetyMargin%)
  const baseObligations = upcomingRepayments30dPaise + Math.round(onDemandBorrowingExposurePaise * 0.25);
  const marginAdjusted = Math.round(baseObligations * (1 + safetyMarginPercent / 100));
  const recommendedReservePaise = Math.max(minimumReservePaise, marginAdjusted);

  const cashReserveShortfallPaise = Math.max(0, minimumReservePaise - availableCashPaise);
  const immediateLiquidityShortagePaise = Math.max(
    0,
    upcomingRepayments30dPaise - availableCashPaise
  );

  const dependencyOnCollectionsPct =
    upcomingRepayments30dPaise > 0
      ? Math.min(
          100,
          Math.round(
            (Math.max(0, upcomingRepayments30dPaise - availableCashPaise) /
              upcomingRepayments30dPaise) *
              100
          )
        )
      : 0;

  const shortTermCoverageRatio =
    upcomingRepayments30dPaise > 0
      ? Number((availableCashPaise / upcomingRepayments30dPaise).toFixed(2))
      : availableCashPaise > 0
      ? 99
      : 1;

  const lendingAffordabilityPaise = Math.max(
    0,
    availableCashPaise - Math.max(minimumReservePaise, upcomingRepayments30dPaise)
  );

  const warnings: RiskWarning[] = [];

  if (availableCashPaise < upcomingRepayments30dPaise) {
    warnings.push({
      code: 'INSUFFICIENT_CASH_FOR_REPAYMENTS',
      severity: 'critical',
      title: 'Insufficient cash for upcoming repayments',
      message: 'Your available cash is insufficient for upcoming 30-day repayment obligations and pending requests.',
    });
  }

  if (onDemandBorrowingRatioPct >= 50 && onDemandBorrowingExposurePaise > 0) {
    warnings.push({
      code: 'HIGH_ON_DEMAND_DEBT',
      severity: 'warning',
      title: 'High on-demand debt exposure',
      message: `${onDemandBorrowingRatioPct}% of your outstanding borrowed debt is repayable on demand.`,
    });
  }

  if (overdueReceivablesPaise > 0) {
    warnings.push({
      code: 'OVERDUE_COLLECTIONS',
      severity: 'warning',
      title: 'Overdue expected collections',
      message: 'You have overdue lending receivables. Follow up before committing cash elsewhere.',
    });
  }

  if (availableCashPaise < minimumReservePaise) {
    warnings.push({
      code: 'BELOW_CASH_RESERVE',
      severity: 'warning',
      title: 'Available cash below reserve',
      message: 'Your available cash is below your configured minimum cash reserve.',
    });
  }

  if (proposedLendingPaise > 0 && availableCashPaise - proposedLendingPaise < minimumReservePaise) {
    warnings.push({
      code: 'LENDING_CREATES_SHORTAGE',
      severity: 'critical',
      title: 'Lending reduces cash below reserve',
      message: 'This new lending transaction will reduce your available cash below the required reserve.',
    });
  }

  if (pendingRequestsPaise > availableCashPaise && upcomingRepayments30dPaise > availableCashPaise) {
    warnings.push({
      code: 'BORROWING_TO_REPAY_DEPENDENCY',
      severity: 'warning',
      title: 'Collection dependency risk',
      message: 'Repaying upcoming obligations depends heavily on collecting lent funds or holding more cash.',
    });
  }

  return {
    availableCashPaise,
    minimumReservePaise,
    recommendedReservePaise,
    cashReserveShortfallPaise,
    upcomingRepayments30dPaise,
    immediateLiquidityShortagePaise,
    onDemandBorrowingExposurePaise,
    onDemandBorrowingRatioPct,
    overdueReceivablesPaise,
    overduePayablesPaise,
    topBorrowerConcentrationPct,
    topBorrowerPersonId,
    expectedCollections30dPaise,
    dependencyOnCollectionsPct,
    shortTermCoverageRatio,
    lendingAffordabilityPaise,
    warnings,
  };
}

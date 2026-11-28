'use client';

import { useState, useEffect, useCallback } from 'react';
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
import type { InterestCalculationResult } from '@/lib/finance/interest';
import type { CashFlowHorizonPoint, TransactionWithRunningBalance } from '@/lib/finance/cashflow';
import type { RiskAnalysisResult } from '@/lib/finance/risk';
import type { ProfitAndPositionSummary } from '@/lib/finance/profit';

export interface WorkspaceData {
  asOfDate: string;
  settings: ApplicationSettings;
  people: Person[];
  personSummaries: Array<{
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
  }>;
  accounts: FinancialAccount[];
  loans: Array<{
    loan: LoanAgreement;
    person: Person | undefined;
    terms: InterestTerms | undefined;
    interest: InterestCalculationResult;
    remainingPrincipalPaise: number;
    unpaidInterestPaise: number;
    totalDuePaise: number;
    isOverdue: boolean;
  }>;
  transactions: Transaction[];
  runningLedger: TransactionWithRunningBalance[];
  paymentAllocations: PaymentAllocation[];
  fundingAllocations: FundingAllocation[];
  repaymentRequests: RepaymentRequest[];
  reminders: Reminder[];
  notifications: Notification[];
  adjustments: FinancialAdjustment[];
  projections: CashFlowHorizonPoint[];
  profit: ProfitAndPositionSummary;
  risk: RiskAnalysisResult;
  metrics: {
    currentAvailableCashPaise: number;
    totalOutstandingBorrowedPrincipalPaise: number;
    totalOutstandingLentPrincipalPaise: number;
    totalAmountPayablePaise: number;
    totalAmountReceivablePaise: number;
    interestReceivedPaise: number;
    interestPaidPaise: number;
    cashInterestSurplusPaise: number;
    accruedInterestReceivablePaise: number;
    accruedInterestPayablePaise: number;
    actualRealizedProfitPaise: number;
    expectedInterestProfitPaise: number;
    overdueReceivablesPaise: number;
    overduePayablesPaise: number;
    upcomingRepayments30dPaise: number;
    upcomingCollections30dPaise: number;
    emergencyCashRequirementPaise: number;
    recommendedCashReservePaise: number;
    netFinancialPositionPaise: number;
    totalMoneyTakenPaise: number;
    totalMoneyGivenPaise: number;
    totalMoneyReceivedBackPaise: number;
    totalMoneyReturnedPaise: number;
    totalCashInflowPaise: number;
    totalCashOutflowPaise: number;
  };
}

// In-memory stale-while-revalidate cache for instant page transitions
const workspaceCache = new Map<string, WorkspaceData>();

export function useWorkspace(asOfDate?: string) {
  const cacheKey = asOfDate ?? 'latest';
  const cached = workspaceCache.get(cacheKey) ?? null;

  const [data, setData] = useState<WorkspaceData | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (workspaceCache.has(cacheKey)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const qs = asOfDate ? `?asOf=${encodeURIComponent(asOfDate)}` : '';
      const res = await fetch(`/api/dashboard${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to load financial workspace');
      }
      const ws = json as WorkspaceData;
      workspaceCache.set(cacheKey, ws);
      setData(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch financial data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [asOfDate, cacheKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { data, loading, refreshing, error, refresh };
}

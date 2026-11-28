'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { LoanFormModal } from '@/components/forms/LoanFormModal';
import { PaymentModal } from '@/components/forms/PaymentModal';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  Skeleton,
} from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { formatDisplayDate } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  ChevronDown,
  ChevronUp,
  HandCoins,
  RefreshCw,
  Send,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';

export default function DashboardPage() {
  const { data, loading, refreshing, error, refresh } = useWorkspace();
  const [takeOpen, setTakeOpen] = useState(false);
  const [giveOpen, setGiveOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [showCharts, setShowCharts] = useState(false);

  // Settlement Simulator Filter
  const [simScope, setSimScope] = useState<'all' | 'person' | 'loan'>('all');
  const [simPersonId, setSimPersonId] = useState('');
  const [simLoanId, setSimLoanId] = useState('');

  const m = data?.metrics;

  const peopleWhoOweMeCount = useMemo(
    () =>
      (data?.personSummaries ?? []).filter(
        (p) => p.outstandingReceivablePrincipalPaise + p.pendingInterestReceivablePaise > 0
      ).length,
    [data]
  );

  const peopleIOweCount = useMemo(
    () =>
      (data?.personSummaries ?? []).filter(
        (p) => p.outstandingPayablePrincipalPaise + p.pendingInterestPayablePaise > 0
      ).length,
    [data]
  );

  const simulation = useMemo(() => {
    if (!data || !m) return null;
    const cash = m.currentAvailableCashPaise;
    let recv = m.totalAmountReceivablePaise;
    let pay = m.totalAmountPayablePaise;

    if (simScope === 'person' && simPersonId) {
      const p = data.personSummaries.find((x) => x.person.id === simPersonId);
      recv = p ? p.outstandingReceivablePrincipalPaise + p.pendingInterestReceivablePaise : 0;
      pay = p ? p.outstandingPayablePrincipalPaise + p.pendingInterestPayablePaise : 0;
    } else if (simScope === 'loan' && simLoanId) {
      const l = data.loans.find((x) => x.loan.id === simLoanId);
      recv = l && l.loan.direction === 'lending' ? l.totalDuePaise : 0;
      pay = l && l.loan.direction === 'borrowing' ? l.totalDuePaise : 0;
    }

    return {
      cash,
      recv,
      pay,
      estimatedAfter: cash + recv - pay,
    };
  }, [data, m, simScope, simPersonId, simLoanId]);

  const activeBorrowings = (data?.loans ?? []).filter(
    (l) => l.loan.direction === 'borrowing' && l.loan.status !== 'closed'
  );

  const borrowVsLendData = m
    ? [
        {
          name: 'Original Amount',
          'Money Taken': Math.round(m.totalOutstandingBorrowedPrincipalPaise / 100),
          'Money Given': Math.round(m.totalOutstandingLentPrincipalPaise / 100),
        },
        {
          name: 'With Interest',
          'Money Taken': Math.round(m.totalAmountPayablePaise / 100),
          'Money Given': Math.round(m.totalAmountReceivablePaise / 100),
        },
      ]
    : [];

  return (
    <AppShell
      title="Home"
      subtitle="Clear view of money with you, money you need to receive, and money you need to give"
      actions={
        <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </Button>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-36" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        </div>
      ) : error || !data || !m ? (
        <Card>
          <CardContent className="py-10 text-center space-y-2">
            <div className="text-sm font-medium text-red-500">
              {error ?? 'Unable to load dashboard. No fabricated balances are shown.'}
            </div>
            <Button size="sm" variant="outline" onClick={refresh}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Risk Warnings */}
          {data.risk.warnings.length > 0 && (
            <div className="space-y-2">
              {data.risk.warnings.map((w) => (
                <div
                  key={w.code}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs ${
                    w.severity === 'critical'
                      ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                  }`}
                >
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{w.title}</div>
                    <div className="opacity-90">{w.message}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* PRIMARY CARDS (Highest Visual Priority) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Card 1 — Largest & Most Prominent: Money With Me */}
            <Card className="lg:col-span-1 border-2 border-[#0F172A]/20 dark:border-emerald-500/30 bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white">
              <CardContent className="pt-6 pb-6 space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                  <span>Money With Me</span>
                  <Wallet className="h-4 w-4 text-[#10B981]" />
                </div>
                <div className="text-4xl font-bold tracking-tight tabular-nums text-white">
                  {formatINR(m.currentAvailableCashPaise)}
                </div>
                <p className="text-xs text-slate-300">
                  Money currently available in my cash and bank accounts.
                </p>
                <div className="pt-2 flex gap-4 text-[11px] text-slate-300 border-t border-slate-700/70">
                  <span>Money Coming In: {formatINR(m.totalCashInflowPaise)}</span>
                  <span>Money Going Out: {formatINR(m.totalCashOutflowPaise)}</span>
                </div>
              </CardContent>
            </Card>

            {/* Card 2 — Others Need to Give Me */}
            <Card>
              <CardContent className="pt-5 pb-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                  <span>Others Need to Give Me</span>
                  <Badge variant="emerald">{peopleWhoOweMeCount} {peopleWhoOweMeCount === 1 ? 'person' : 'people'}</Badge>
                </div>
                <div className="text-3xl font-bold tracking-tight tabular-nums text-[#10B981]">
                  {formatINR(m.totalAmountReceivablePaise)}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                  <div>
                    <div className="text-[var(--text-muted)]">Pending Original</div>
                    <div className="font-semibold tabular-nums">
                      {formatINR(m.totalOutstandingLentPrincipalPaise)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Interest Till Today</div>
                    <div className="font-semibold tabular-nums">
                      {formatINR(m.accruedInterestReceivablePaise)}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Card 3 — I Need to Give Others */}
            <Card>
              <CardContent className="pt-5 pb-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                  <span>I Need to Give Others</span>
                  <Badge variant="red">{peopleIOweCount} {peopleIOweCount === 1 ? 'person' : 'people'}</Badge>
                </div>
                <div className="text-3xl font-bold tracking-tight tabular-nums text-[#EF4444]">
                  {formatINR(m.totalAmountPayablePaise)}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                  <div>
                    <div className="text-[var(--text-muted)]">Pending Original</div>
                    <div className="font-semibold tabular-nums">
                      {formatINR(m.totalOutstandingBorrowedPrincipalPaise)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Interest Till Today</div>
                    <div className="font-semibold tabular-nums">
                      {formatINR(m.accruedInterestPayablePaise)}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* 4 LARGE QUICK ACTION BUTTONS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setTakeOpen(true)}
              className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left hover:border-[#0F172A] dark:hover:border-slate-500 transition-colors cursor-pointer"
            >
              <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <ArrowDownLeft className="h-5 w-5 text-[var(--text-primary)]" />
              </div>
              <div>
                <div className="text-sm font-semibold">Take Money</div>
                <div className="text-[11px] text-[var(--text-muted)]">Money taken from someone</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setGiveOpen(true)}
              className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left hover:border-[#10B981] transition-colors cursor-pointer"
            >
              <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center shrink-0">
                <ArrowUpRight className="h-5 w-5 text-[#10B981]" />
              </div>
              <div>
                <div className="text-sm font-semibold">Give Money</div>
                <div className="text-[11px] text-[var(--text-muted)]">Give money to someone</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setReceiveOpen(true)}
              className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left hover:border-[#10B981] transition-colors cursor-pointer"
            >
              <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center shrink-0">
                <HandCoins className="h-5 w-5 text-[#10B981]" />
              </div>
              <div>
                <div className="text-sm font-semibold">Receive Money</div>
                <div className="text-[11px] text-[var(--text-muted)]">Someone returns money</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setReturnOpen(true)}
              className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left hover:border-[#EF4444] transition-colors cursor-pointer"
            >
              <div className="h-10 w-10 rounded-xl bg-red-50 dark:bg-red-950/50 flex items-center justify-center shrink-0">
                <Send className="h-5 w-5 text-[#EF4444]" />
              </div>
              <div>
                <div className="text-sm font-semibold">Return Money</div>
                <div className="text-[11px] text-[var(--text-muted)]">Pay back money taken</div>
              </div>
            </button>
          </div>

          {/* SECONDARY DASHBOARD CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <SmallStat label="Total Money Taken" value={m.totalMoneyTakenPaise} tone="neutral" />
            <SmallStat label="Total Money Given" value={m.totalMoneyGivenPaise} tone="neutral" />
            <SmallStat label="Total Money Received Back" value={m.totalMoneyReceivedBackPaise} tone="emerald" />
            <SmallStat label="Total Money Returned" value={m.totalMoneyReturnedPaise} tone="red" />
            <SmallStat label="Total Interest Received" value={m.interestReceivedPaise} tone="emerald" />
            <SmallStat label="Total Interest Paid" value={m.interestPaidPaise} tone="red" />
            <SmallStat label="Pending Interest to Receive" value={m.accruedInterestReceivablePaise} tone="emerald" />
            <SmallStat label="Pending Interest to Pay" value={m.accruedInterestPayablePaise} tone="red" />
          </div>

          {/* FINAL SETTLEMENT SUMMARY ("If I Settle Everything Today") */}
          {simulation && (
            <Card>
              <CardHeader className="flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-[#10B981]" />
                  <CardTitle>If I Settle Everything Today</CardTitle>
                  <Badge variant="neutral">Simulation Only</Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Select
                    className="h-8 text-xs w-36"
                    value={simScope}
                    onChange={(e) => setSimScope(e.target.value as 'all' | 'person' | 'loan')}
                  >
                    <option value="all">All People</option>
                    <option value="person">One Person</option>
                    <option value="loan">One Agreement</option>
                  </Select>
                  {simScope === 'person' && (
                    <Select
                      className="h-8 text-xs w-44"
                      value={simPersonId}
                      onChange={(e) => setSimPersonId(e.target.value)}
                    >
                      <option value="">Select person...</option>
                      {data.people.map((p) => (
                        <option key={p.id} value={p.id}>{p.full_name}</option>
                      ))}
                    </Select>
                  )}
                  {simScope === 'loan' && (
                    <Select
                      className="h-8 text-xs w-52"
                      value={simLoanId}
                      onChange={(e) => setSimLoanId(e.target.value)}
                    >
                      <option value="">Select agreement...</option>
                      {data.loans.filter((l) => l.loan.status !== 'closed').map((l) => (
                        <option key={l.loan.id} value={l.loan.id}>
                          {l.person?.full_name} ({l.loan.agreement_code})
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg bg-[var(--bg-muted)]/60 p-3">
                    <div className="text-[var(--text-muted)]">Money With Me</div>
                    <div className="text-base font-bold tabular-nums mt-0.5">{formatINR(simulation.cash)}</div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-muted)]/60 p-3">
                    <div className="text-[var(--text-muted)]">+ Money I Need to Receive</div>
                    <div className="text-base font-bold text-[#10B981] tabular-nums mt-0.5">
                      {formatINR(simulation.recv)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-muted)]/60 p-3">
                    <div className="text-[var(--text-muted)]">− Money I Need to Give</div>
                    <div className="text-base font-bold text-[#EF4444] tabular-nums mt-0.5">
                      {formatINR(simulation.pay)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3">
                    <div className="text-[var(--text-muted)]">
                      {simulation.estimatedAfter >= 0
                        ? 'Estimated Money After Settlement'
                        : 'Additional Money Required'}
                    </div>
                    <div
                      className={`text-base font-bold tabular-nums mt-0.5 ${
                        simulation.estimatedAfter >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {formatINR(Math.abs(simulation.estimatedAfter))}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Estimate only — assumes all pending receivables are collected in full and excludes future unearned interest or unrecorded expenses. Does not create any transaction.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Recent Activity & Expandable Advanced Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Recent History</CardTitle>
                <Link href="/transactions" className="text-xs text-[#10B981] hover:underline">
                  Full History →
                </Link>
              </CardHeader>
              <CardContent className="space-y-2">
                {(data.runningLedger ?? []).slice(-6).reverse().map((entry) => {
                  const tx = entry.transaction;
                  const personName = tx.person_id
                    ? data.people.find((p) => p.id === tx.person_id)?.full_name ?? ''
                    : 'Owner';
                  return (
                    <div key={tx.id} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border-subtle)]/60">
                      <div>
                        <div className="font-medium">
                          {personName ? `${personName} • ` : ''}
                          {friendlyAction(tx.category)}
                        </div>
                        <div className="text-[var(--text-muted)]">{formatDisplayDate(tx.transaction_date)}</div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className={`font-semibold ${entry.cashInPaise > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                          {entry.cashInPaise > 0 ? `+${formatINR(entry.cashInPaise)}` : `-${formatINR(entry.cashOutPaise)}`}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Balance: {formatINR(entry.balanceAfterPaise)}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {data.transactions.length === 0 && (
                  <p className="text-xs text-[var(--text-muted)]">No transactions recorded yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Cash Interest Surplus vs Profit</CardTitle>
                <Link href="/interest" className="text-xs text-[#10B981] hover:underline">
                  Interest Details →
                </Link>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-[var(--bg-muted)]/60 p-3">
                  <div className="text-[var(--text-muted)]">Cash Interest Surplus</div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {formatINR(m.cashInterestSurplusPaise)}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">Received − Paid</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-muted)]/60 p-3">
                  <div className="text-[var(--text-muted)]">Expected Final Profit</div>
                  <div className="text-base font-bold text-[#F59E0B] tabular-nums mt-0.5">
                    {formatINR(m.expectedInterestProfitPaise)}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">After pending interest</div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Expandable Charts */}
          <div>
            <button
              type="button"
              onClick={() => setShowCharts(!showCharts)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showCharts ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {showCharts ? 'Hide Charts & Advanced Details' : 'Show Charts & Advanced Details'}
            </button>

            {showCharts && (
              <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card>
                  <CardHeader><CardTitle>Money Taken vs Money Given</CardTitle></CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={borrowVsLendData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis dataKey="name" fontSize={12} />
                        <YAxis fontSize={12} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="Money Taken" fill="#EF4444" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Money Given" fill="#10B981" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Action Modals */}
      {data && (
        <>
          <LoanFormModal
            open={takeOpen}
            onClose={() => setTakeOpen(false)}
            direction="borrowing"
            people={data.people}
            accounts={data.accounts}
            activeBorrowings={[]}
            availableCashPaise={m?.currentAvailableCashPaise ?? 0}
            minimumReservePaise={data.settings?.minimum_cash_reserve_paise ?? 0}
            onSuccess={refresh}
          />
          <LoanFormModal
            open={giveOpen}
            onClose={() => setGiveOpen(false)}
            direction="lending"
            people={data.people}
            accounts={data.accounts}
            activeBorrowings={activeBorrowings}
            availableCashPaise={m?.currentAvailableCashPaise ?? 0}
            minimumReservePaise={data.settings?.minimum_cash_reserve_paise ?? 0}
            onSuccess={refresh}
          />
          <PaymentModal
            open={receiveOpen}
            onClose={() => setReceiveOpen(false)}
            loanItem={null}
            allLoans={data.loans}
            directionOverride="lending"
            accounts={data.accounts}
            availableCashPaise={m?.currentAvailableCashPaise ?? 0}
            onSuccess={refresh}
          />
          <PaymentModal
            open={returnOpen}
            onClose={() => setReturnOpen(false)}
            loanItem={null}
            allLoans={data.loans}
            directionOverride="borrowing"
            accounts={data.accounts}
            availableCashPaise={m?.currentAvailableCashPaise ?? 0}
            onSuccess={refresh}
          />
        </>
      )}
    </AppShell>
  );
}

function SmallStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'emerald' | 'red' | 'neutral';
}) {
  const color =
    tone === 'emerald'
      ? 'text-[#10B981]'
      : tone === 'red'
      ? 'text-[#EF4444]'
      : 'text-[var(--text-primary)]';
  return (
    <Card>
      <CardContent className="pt-3.5 pb-3.5">
        <div className="text-[11px] text-[var(--text-muted)] truncate">{label}</div>
        <div className={`text-base font-bold tabular-nums mt-0.5 ${color}`}>{formatINR(value)}</div>
      </CardContent>
    </Card>
  );
}

function friendlyAction(cat: string): string {
  switch (cat) {
    case 'money_borrowed':
      return 'Take Money';
    case 'money_lent':
      return 'Give Money';
    case 'lent_principal_collected':
    case 'interest_received':
    case 'combined_collection':
      return 'Receive Money';
    case 'borrowed_principal_repaid':
    case 'interest_paid':
    case 'combined_repayment':
      return 'Return Money';
    case 'personal_capital_contribution':
      return 'Add My Own Money';
    case 'personal_withdrawal':
      return 'Personal Withdrawal';
    default:
      return cat.replace(/_/g, ' ');
  }
}

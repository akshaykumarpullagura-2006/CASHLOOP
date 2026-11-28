'use client';

import React, { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { LoanFormModal } from '@/components/forms/LoanFormModal';
import { PaymentModal } from '@/components/forms/PaymentModal';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Skeleton } from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { formatDisplayDate } from '@/lib/date';
import { formatINR, formatRate } from '@/lib/finance/money';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, HandCoins, Send } from 'lucide-react';

export default function PersonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, refresh } = useWorkspace();
  const [takeOpen, setTakeOpen] = useState(false);
  const [giveOpen, setGiveOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);

  const summary = data?.personSummaries.find((s) => s.person.id === id);
  const personLoans = (data?.loans ?? []).filter((l) => l.loan.person_id === id);
  const personTxs = (data?.transactions ?? []).filter((t) => t.person_id === id);
  const personReqs = (data?.repaymentRequests ?? []).filter((r) => r.person_id === id);

  const iNeedToGive = summary
    ? summary.outstandingPayablePrincipalPaise + summary.pendingInterestPayablePaise
    : 0;
  const needsToGiveMe = summary
    ? summary.outstandingReceivablePrincipalPaise + summary.pendingInterestReceivablePaise
    : 0;

  return (
    <AppShell
      title={summary?.person.full_name ?? 'Person Profile'}
      subtitle={
        summary
          ? `${summary.person.relationship_category} • ${summary.person.phone ?? 'No phone'}`
          : 'Loading profile...'
      }
      actions={
        <Link
          href="/people"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to People
        </Link>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error || !summary || !data ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-red-500">
            {error ?? 'Person not found'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Context-Specific Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => setTakeOpen(true)}>
              <ArrowDownLeft className="h-3.5 w-3.5" />
              Take More Money
            </Button>
            <Button size="sm" variant="emerald" onClick={() => setGiveOpen(true)}>
              <ArrowUpRight className="h-3.5 w-3.5" />
              Give More Money
            </Button>
            {needsToGiveMe > 0 && (
              <Button size="sm" variant="outline" onClick={() => setReceiveOpen(true)}>
                <HandCoins className="h-3.5 w-3.5 text-[#10B981]" />
                Receive Money
              </Button>
            )}
            {iNeedToGive > 0 && (
              <Button size="sm" variant="outline" onClick={() => setReturnOpen(true)}>
                <Send className="h-3.5 w-3.5 text-[#EF4444]" />
                Return Money
              </Button>
            )}
            <Link href="/repayment-requests">
              <Button size="sm" variant="outline">Record Money Request</Button>
            </Link>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Money I Took</div>
                <div className="text-lg font-bold tabular-nums">{formatINR(summary.totalBorrowedPaise)}</div>
                <div className="text-xs text-[#EF4444] mt-1">
                  I need to give: {formatINR(iNeedToGive)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Money I Gave</div>
                <div className="text-lg font-bold tabular-nums">{formatINR(summary.totalLentPaise)}</div>
                <div className="text-xs text-[#10B981] mt-1">
                  Needs to give me: {formatINR(needsToGiveMe)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Interest Paid / Received</div>
                <div className="text-sm font-semibold tabular-nums mt-1">
                  Paid: <span className="text-[#EF4444]">{formatINR(summary.interestPaidPaise)}</span>
                </div>
                <div className="text-sm font-semibold tabular-nums">
                  Received: <span className="text-[#10B981]">{formatINR(summary.interestReceivedPaise)}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Pending Interest</div>
                <div className="text-sm font-semibold tabular-nums mt-1">
                  To Pay: <span className="text-[#EF4444]">{formatINR(summary.pendingInterestPayablePaise)}</span>
                </div>
                <div className="text-sm font-semibold tabular-nums">
                  To Receive: <span className="text-[#10B981]">{formatINR(summary.pendingInterestReceivablePaise)}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Money Agreements ({personLoans.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {personLoans.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No money agreements yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                        <th className="py-2 pr-3">Agreement</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Interest</th>
                        <th className="py-2 pr-3 text-right">Pending Original</th>
                        <th className="py-2 pr-3 text-right">Pending Interest</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {personLoans.map((item) => (
                        <tr key={item.loan.id} className="border-b border-[var(--border-subtle)]/60">
                          <td className="py-2.5 pr-3 font-medium">{item.loan.agreement_code}</td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={item.loan.direction === 'lending' ? 'emerald' : 'red'}>
                              {item.loan.direction === 'lending' ? 'Money Given' : 'Money Taken'}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3">{formatDisplayDate(item.loan.agreement_date)}</td>
                          <td className="py-2.5 pr-3">
                            {item.terms
                              ? item.terms.calculation_method === 'fixed_amount' && item.terms.frequency === 'monthly'
                                ? `${formatINR(item.terms.fixed_interest_paise)}/mo fixed`
                                : `${formatRate(item.terms.rate_bps)} (${item.terms.frequency})`
                              : 'No interest'}
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums font-medium">
                            {formatINR(item.remainingPrincipalPaise)}
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">
                            {formatINR(item.unpaidInterestPaise)}
                          </td>
                          <td className="py-2.5">
                            <Badge variant={item.isOverdue ? 'amber' : item.loan.status === 'closed' ? 'neutral' : 'emerald'}>
                              {item.isOverdue ? 'overdue' : item.loan.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {personReqs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Money Requests ({personReqs.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {personReqs.map((r) => (
                  <div key={r.id} className="flex justify-between text-xs border-b border-[var(--border-subtle)] pb-2">
                    <span>Expected {formatDisplayDate(r.expected_payment_date)} • {r.priority}</span>
                    <span className="font-semibold tabular-nums">{formatINR(r.requested_paise - r.paid_paise)} ({r.status})</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Transaction Timeline ({personTxs.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {personTxs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No transactions recorded.</p>
              ) : (
                <div className="space-y-2">
                  {personTxs.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between text-xs py-2 border-b border-[var(--border-subtle)]/60"
                    >
                      <div>
                        <div className="font-medium capitalize">{tx.category.replace(/_/g, ' ')}</div>
                        <div className="text-[var(--text-muted)]">
                          {formatDisplayDate(tx.transaction_date)} • {tx.payment_method}
                        </div>
                      </div>
                      <div className="text-right tabular-nums font-semibold">
                        {formatINR(tx.total_amount_paise)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <LoanFormModal
            open={takeOpen}
            onClose={() => setTakeOpen(false)}
            direction="borrowing"
            people={data.people}
            accounts={data.accounts}
            activeBorrowings={[]}
            availableCashPaise={data.metrics.currentAvailableCashPaise}
            minimumReservePaise={data.settings?.minimum_cash_reserve_paise ?? 0}
            defaultPersonId={id}
            onSuccess={refresh}
          />
          <LoanFormModal
            open={giveOpen}
            onClose={() => setGiveOpen(false)}
            direction="lending"
            people={data.people}
            accounts={data.accounts}
            activeBorrowings={data.loans.filter((l) => l.loan.direction === 'borrowing' && l.loan.status !== 'closed')}
            availableCashPaise={data.metrics.currentAvailableCashPaise}
            minimumReservePaise={data.settings?.minimum_cash_reserve_paise ?? 0}
            defaultPersonId={id}
            onSuccess={refresh}
          />
          <PaymentModal
            open={receiveOpen}
            onClose={() => setReceiveOpen(false)}
            loanItem={null}
            allLoans={personLoans}
            directionOverride="lending"
            accounts={data.accounts}
            availableCashPaise={data.metrics.currentAvailableCashPaise}
            onSuccess={refresh}
          />
          <PaymentModal
            open={returnOpen}
            onClose={() => setReturnOpen(false)}
            loanItem={null}
            allLoans={personLoans}
            directionOverride="borrowing"
            accounts={data.accounts}
            availableCashPaise={data.metrics.currentAvailableCashPaise}
            onSuccess={refresh}
          />
        </div>
      )}
    </AppShell>
  );
}

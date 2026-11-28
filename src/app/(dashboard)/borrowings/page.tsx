'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { LoanFormModal } from '@/components/forms/LoanFormModal';
import { PaymentModal } from '@/components/forms/PaymentModal';
import { EditLoanModal } from '@/components/forms/EditLoanModal';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Modal,
  Skeleton,
} from '@/components/ui/primitives';
import { useWorkspace, type WorkspaceData } from '@/hooks/useWorkspace';
import { formatDisplayDate } from '@/lib/date';
import { formatINR, formatRate } from '@/lib/finance/money';
import { ArrowDownLeft, Edit2, Plus } from 'lucide-react';

export default function BorrowingsPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [createOpen, setCreateOpen] = useState(false);
  const [payLoan, setPayLoan] = useState<WorkspaceData['loans'][number] | null>(null);
  const [editLoan, setEditLoan] = useState<WorkspaceData['loans'][number] | null>(null);
  const [breakdownLoan, setBreakdownLoan] = useState<WorkspaceData['loans'][number] | null>(null);

  const borrowings = (data?.loans ?? []).filter((l) => l.loan.direction === 'borrowing');

  return (
    <AppShell
      title="Money Taken"
      subtitle="Money taken from people, pending balances, and interest payable"
      actions={
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Take Money
        </Button>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent>
        </Card>
      ) : borrowings.length === 0 ? (
        <EmptyState
          icon={<ArrowDownLeft className="h-6 w-6" />}
          title="No borrowings recorded"
          description="Record money borrowed from friends to track principal, interest, and repayment deadlines."
          action={
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Record Borrowing
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {borrowings.map((item) => (
            <Card key={item.loan.id}>
              <CardContent className="pt-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-sm font-semibold">
                      {item.person?.full_name ?? 'Unknown'}{' '}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        ({item.loan.agreement_code})
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      Borrowed {formatDisplayDate(item.loan.agreement_date)} •{' '}
                      {item.loan.repayment_type.replace('_', ' ')}
                      {item.loan.due_date ? ` • Due ${formatDisplayDate(item.loan.due_date)}` : ''}
                    </div>
                  </div>
                  <Badge variant={item.isOverdue ? 'red' : item.loan.status === 'closed' ? 'neutral' : 'amber'}>
                    {item.isOverdue ? 'Overdue' : item.loan.status}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-muted)] p-3 text-xs">
                  <div>
                    <div className="text-[var(--text-muted)]">Original</div>
                    <div className="font-semibold tabular-nums">{formatINR(item.loan.principal_paise)}</div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Remaining</div>
                    <div className="font-semibold text-[#EF4444] tabular-nums">
                      {formatINR(item.remainingPrincipalPaise)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Unpaid Interest</div>
                    <div className="font-semibold tabular-nums">{formatINR(item.unpaidInterestPaise)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[var(--text-muted)]">
                    {item.terms
                      ? item.terms.calculation_method === 'fixed_amount' && item.terms.frequency === 'monthly'
                        ? `${formatINR(item.terms.fixed_interest_paise)}/mo fixed`
                        : item.terms.frequency === 'fixed'
                        ? `${formatINR(item.terms.fixed_interest_paise)} total fixed`
                        : `${formatRate(item.terms.rate_bps)} ${item.terms.frequency} (${item.terms.calculation_method.replace('_', ' ')})`
                      : 'Interest-free'}
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditLoan(item)}>
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setBreakdownLoan(item)}>
                      Interest Details
                    </Button>
                    {item.loan.status !== 'closed' && (
                      <Button size="sm" variant="primary" onClick={() => setPayLoan(item)}>
                        Return Money
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {data && (
        <LoanFormModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          direction="borrowing"
          people={data.people}
          accounts={data.accounts}
          activeBorrowings={[]}
          availableCashPaise={data.metrics.currentAvailableCashPaise}
          minimumReservePaise={data.settings?.minimum_cash_reserve_paise ?? 0}
          onSuccess={refresh}
        />
      )}

      <PaymentModal
        open={Boolean(payLoan)}
        onClose={() => setPayLoan(null)}
        loanItem={payLoan}
        accounts={data?.accounts ?? []}
        availableCashPaise={data?.metrics.currentAvailableCashPaise ?? 0}
        onSuccess={refresh}
      />

      <EditLoanModal
        open={Boolean(editLoan)}
        onClose={() => setEditLoan(null)}
        loanItem={editLoan}
        onSuccess={refresh}
      />

      <Modal
        open={Boolean(breakdownLoan)}
        onClose={() => setBreakdownLoan(null)}
        title={`Interest Breakdown — ${breakdownLoan?.loan.agreement_code ?? ''}`}
      >
        {breakdownLoan && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span>Total Accrued:</span>
              <span className="font-semibold tabular-nums">
                {formatINR(breakdownLoan.interest.totalAccruedPaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Paid Interest:</span>
              <span className="font-semibold tabular-nums">
                {formatINR(breakdownLoan.interest.paidInterestPaise)}
              </span>
            </div>
            <div className="flex justify-between border-b border-[var(--border-subtle)] pb-2">
              <span>Unpaid Interest:</span>
              <span className="font-semibold text-[#EF4444] tabular-nums">
                {formatINR(breakdownLoan.interest.unpaidInterestPaise)}
              </span>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {breakdownLoan.interest.breakdown.map((seg, i) => (
                <div key={i} className="rounded-lg bg-[var(--bg-muted)] p-2.5 flex justify-between">
                  <div>
                    <div className="font-medium">
                      {formatDisplayDate(seg.periodStart)} → {formatDisplayDate(seg.periodEnd)}
                    </div>
                    <div className="text-[var(--text-muted)]">
                      Base: {formatINR(seg.principalBasePaise)} • {seg.methodNote}
                    </div>
                  </div>
                  <div className="font-semibold tabular-nums">{formatINR(seg.accruedPaise)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}

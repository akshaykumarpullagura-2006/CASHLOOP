'use client';

import React, { useState, useMemo } from 'react';
import { Button, Input, Label, Modal, Select, Textarea } from '@/components/ui/primitives';
import { allocatePayment } from '@/lib/finance/allocations';
import { formatINR, rupeesToPaise } from '@/lib/finance/money';
import { todayIST } from '@/lib/date';
import type { FinancialAccount } from '@/types/finance';
import type { WorkspaceData } from '@/hooks/useWorkspace';
import { toast } from 'sonner';

type SimplePaymentType = 'original_only' | 'interest_only' | 'both';

export function PaymentModal({
  open,
  onClose,
  loanItem,
  allLoans = [],
  directionOverride,
  accounts,
  availableCashPaise = 0,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  loanItem: WorkspaceData['loans'][number] | null;
  allLoans?: WorkspaceData['loans'];
  directionOverride?: 'borrowing' | 'lending';
  accounts: FinancialAccount[];
  availableCashPaise?: number;
  onSuccess: () => void;
}) {
  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [totalRupees, setTotalRupees] = useState('');
  const [paymentType, setPaymentType] = useState<SimplePaymentType>('interest_only');
  const [manualOriginal, setManualOriginal] = useState('0');
  const [manualInterest, setManualInterest] = useState('0');
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'wallet' | 'other'>('cash');
  const [notes, setNotes] = useState('');

  const activeLoan = useMemo(() => {
    if (loanItem) return loanItem;
    return allLoans.find((l) => l.loan.id === selectedLoanId) ?? null;
  }, [loanItem, allLoans, selectedLoanId]);

  const selectableLoans = useMemo(() => {
    return allLoans.filter(
      (l) =>
        l.loan.status !== 'closed' &&
        (!directionOverride || l.loan.direction === directionOverride)
    );
  }, [allLoans, directionOverride]);

  const direction = activeLoan?.loan.direction ?? directionOverride ?? 'lending';
  const isReturning = direction === 'borrowing';

  let preview: ReturnType<typeof allocatePayment> | null = null;
  let previewError: string | null = null;
  const totalPaise = totalRupees ? (() => { try { return rupeesToPaise(totalRupees); } catch { return 0; } })() : 0;

  if (activeLoan && totalPaise > 0) {
    try {
      const manualPrincipalPaise =
        paymentType === 'original_only'
          ? totalPaise
          : paymentType === 'interest_only'
          ? 0
          : rupeesToPaise(manualOriginal || '0');

      const manualInterestPaise =
        paymentType === 'interest_only'
          ? totalPaise
          : paymentType === 'original_only'
          ? 0
          : rupeesToPaise(manualInterest || '0');

      preview = allocatePayment({
        totalPaymentPaise: totalPaise,
        remainingPrincipalPaise: activeLoan.remainingPrincipalPaise,
        unpaidInterestPaise: activeLoan.unpaidInterestPaise,
        mode: 'manual',
        manualPrincipalPaise,
        manualInterestPaise,
      });
    } catch (err) {
      previewError = err instanceof Error ? err.message : 'Invalid payment split';
    }
  }

  const cashAfterPaise = isReturning
    ? availableCashPaise - totalPaise
    : availableCashPaise + totalPaise;

  const handleSettleFull = () => {
    if (!activeLoan) return;
    const total = ((activeLoan.remainingPrincipalPaise + activeLoan.unpaidInterestPaise) / 100).toFixed(2);
    setTotalRupees(total);
    setPaymentType('both');
    setManualOriginal((activeLoan.remainingPrincipalPaise / 100).toFixed(2));
    setManualInterest((activeLoan.unpaidInterestPaise / 100).toFixed(2));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !activeLoan) return;
    if (previewError || !preview) {
      toast.error(previewError || 'Enter a valid payment amount');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loan_agreement_id: activeLoan.loan.id,
          account_id: accountId || null,
          total_amount_rupees: Number(totalRupees),
          allocation_mode: 'manual',
          principal_component_rupees: preview.principalPaise / 100,
          interest_component_rupees: preview.interestPaise / 100,
          payment_date: paymentDate,
          payment_method: paymentMethod,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to record payment');
      toast.success(isReturning ? 'Money Returned recorded!' : 'Money Received recorded!');
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isReturning ? 'Return Money' : 'Receive Money'}
      subtitle={
        isReturning
          ? 'Record money you returned to someone who gave you money.'
          : 'Record money someone returned back to you.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!loanItem && (
          <div>
            <Label>Select Person & Agreement *</Label>
            <Select
              value={selectedLoanId}
              onChange={(e) => setSelectedLoanId(e.target.value)}
              required
            >
              <option value="">Choose agreement...</option>
              {selectableLoans.map((l) => (
                <option key={l.loan.id} value={l.loan.id}>
                  {l.person?.full_name} ({l.loan.agreement_code}) — Pending: {formatINR(l.totalDuePaise)}
                </option>
              ))}
            </Select>
          </div>
        )}

        {activeLoan && (
          <div className="flex items-center justify-between rounded-xl bg-[var(--bg-muted)] p-3 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">
                {activeLoan.person?.full_name} • Pending Original: {formatINR(activeLoan.remainingPrincipalPaise)} • Pending Interest: {formatINR(activeLoan.unpaidInterestPaise)}
              </div>
              <div className="text-base font-semibold tabular-nums mt-0.5">
                Total Pending: {formatINR(activeLoan.totalDuePaise)}
              </div>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleSettleFull}>
              Settle Full
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>{isReturning ? 'Amount Returned (₹) *' : 'Amount Received (₹) *'}</Label>
            <Input
              type="number"
              step="0.01"
              min="1"
              required
              value={totalRupees}
              onChange={(e) => setTotalRupees(e.target.value)}
              placeholder="e.g. 1000"
            />
          </div>
          <div>
            <Label>Payment Type</Label>
            <Select
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value as SimplePaymentType)}
            >
              <option value="interest_only">Interest Only</option>
              <option value="original_only">Original Amount Only</option>
              <option value="both">Both Original Amount & Interest</option>
            </Select>
          </div>

          {paymentType === 'both' && (
            <>
              <div>
                <Label>Original Amount Component (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={manualOriginal}
                  onChange={(e) => setManualOriginal(e.target.value)}
                />
              </div>
              <div>
                <Label>Interest Component (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={manualInterest}
                  onChange={(e) => setManualInterest(e.target.value)}
                />
              </div>
            </>
          )}

          <div>
            <Label>{isReturning ? 'Return Date' : 'Date Received'}</Label>
            <Input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
          </div>
          <div>
            <Label>{isReturning ? 'Paying Account (Optional)' : 'Receiving Account (Optional)'}</Label>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">No specific account</option>
              {accounts
                .filter((a) => a.is_active)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatINR(a.current_balance_paise ?? 0)})
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Payment Method</Label>
            <Select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(
                  e.target.value as 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'wallet' | 'other'
                )
              }
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="wallet">Wallet</option>
              <option value="cheque">Cheque</option>
            </Select>
          </div>
          <div>
            <Label>Notes (Optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={1} />
          </div>
        </div>

        {previewError && (
          <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 p-2.5 text-xs text-red-700 dark:text-red-300">
            {previewError}
          </div>
        )}

        {activeLoan && preview && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-900 p-3.5 text-xs space-y-1">
            <div className="font-semibold text-emerald-800 dark:text-emerald-300">
              Before & After Preview
            </div>
            <div className="flex justify-between">
              <span>Previous Money With Me:</span>
              <span className="tabular-nums">{formatINR(availableCashPaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Updated Money With Me:</span>
              <span className="font-bold tabular-nums">{formatINR(cashAfterPaise)}</span>
            </div>
            <div className="flex justify-between border-t border-emerald-200 dark:border-emerald-800 pt-1">
              <span>Previous Pending ({activeLoan.person?.full_name}):</span>
              <span className="tabular-nums">{formatINR(activeLoan.totalDuePaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Updated Pending ({activeLoan.person?.full_name}):</span>
              <span className="font-bold tabular-nums">
                {formatINR(preview.remainingPrincipalAfterPaise + preview.remainingInterestAfterPaise)}
              </span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Remaining Original / Interest:</span>
              <span className="tabular-nums">
                {formatINR(preview.remainingPrincipalAfterPaise)} / {formatINR(preview.remainingInterestAfterPaise)}
              </span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="emerald"
            disabled={submitting || !activeLoan || Boolean(previewError)}
          >
            {submitting
              ? 'Saving...'
              : isReturning
              ? 'Confirm Return Money'
              : 'Confirm Receive Money'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

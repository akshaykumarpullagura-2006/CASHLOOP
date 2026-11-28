'use client';

import React, { useState, useMemo } from 'react';
import { Button, Input, Label, Modal, Select, Textarea } from '@/components/ui/primitives';
import { formatINR } from '@/lib/finance/money';
import { todayIST } from '@/lib/date';
import type { FinancialAccount, LoanDirection, Person } from '@/types/finance';
import type { WorkspaceData } from '@/hooks/useWorkspace';
import { toast } from 'sonner';
import { AlertTriangle, ChevronDown, ChevronUp, UserPlus } from 'lucide-react';

export function LoanFormModal({
  open,
  onClose,
  direction,
  people,
  accounts,
  activeBorrowings,
  availableCashPaise,
  minimumReservePaise,
  defaultPersonId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  direction: LoanDirection;
  people: Person[];
  accounts: FinancialAccount[];
  activeBorrowings: WorkspaceData['loans'];
  availableCashPaise: number;
  minimumReservePaise: number;
  defaultPersonId?: string;
  onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [personId, setPersonId] = useState(defaultPersonId ?? '');
  const [quickPersonOpen, setQuickPersonOpen] = useState(false);
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonPhone, setNewPersonPhone] = useState('');

  const [principalRupees, setPrincipalRupees] = useState('');
  const [agreementDate, setAgreementDate] = useState(todayIST());
  const [repaymentType, setRepaymentType] = useState<'fixed_date' | 'on_demand' | 'installment'>('on_demand');
  const [dueDate, setDueDate] = useState('');

  // Simple V2.0 Interest Inputs
  const [interestKind, setInterestKind] = useState<'fixed_amount' | 'percentage' | 'none'>('fixed_amount');
  const [interestPeriod, setInterestPeriod] = useState<'monthly' | 'daily' | 'one_time'>('monthly');
  const [fixedInterestRupees, setFixedInterestRupees] = useState('');
  const [ratePercent, setRatePercent] = useState('');
  const [calculationMethod, setCalculationMethod] = useState<'reducing_balance' | 'original_principal'>('reducing_balance');
  const [monthlyRule, setMonthlyRule] = useState<'calendar_month' | 'anniversary' | 'prorated' | 'full_month'>('anniversary');
  const [annualDayCount, setAnnualDayCount] = useState<'365' | '366' | '360'>('365');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'wallet' | 'other'>('cash');
  const [notes, setNotes] = useState('');

  // Money Source (for Give Money)
  const [moneySourceMode, setMoneySourceMode] = useState<
    'general_balance' | 'own_cash' | 'borrowing_loan' | 'multiple'
  >('general_balance');
  const [sourceLoanId, setSourceLoanId] = useState('');

  const principalPaise = Math.round((Number(principalRupees) || 0) * 100);
  const fixedInterestPaise = Math.round((Number(fixedInterestRupees) || 0) * 100);

  const estimatedPeriodInterestPaise = useMemo(() => {
    if (interestKind === 'none' || principalPaise <= 0) return 0;
    if (interestKind === 'fixed_amount') return fixedInterestPaise;
    const pct = Number(ratePercent) || 0;
    return Math.round((principalPaise * pct) / 100);
  }, [interestKind, principalPaise, fixedInterestPaise, ratePercent]);

  const equivalentRatePct = useMemo(() => {
    if (principalPaise <= 0 || estimatedPeriodInterestPaise <= 0) return 0;
    return Number(((estimatedPeriodInterestPaise / principalPaise) * 100).toFixed(2));
  }, [principalPaise, estimatedPeriodInterestPaise]);

  const cashAfterPaise =
    direction === 'borrowing'
      ? availableCashPaise + principalPaise
      : availableCashPaise - principalPaise;

  const wouldDropBelowReserve =
    direction === 'lending' &&
    principalPaise > 0 &&
    cashAfterPaise < minimumReservePaise;

  const insufficientCash =
    direction === 'lending' && principalPaise > availableCashPaise && accounts.length > 0;

  const handleQuickAddPerson = async () => {
    if (!newPersonName.trim()) {
      toast.error('Enter person name');
      return;
    }
    try {
      const res = await fetch('/api/people', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: newPersonName.trim(),
          phone: newPersonPhone.trim() || null,
          relationship_category: 'friend',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add person');
      toast.success(`Added ${json.person.full_name}`);
      setPersonId(json.person.id);
      setNewPersonName('');
      setNewPersonPhone('');
      setQuickPersonOpen(false);
      onSuccess();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add person');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!personId) {
      toast.error('Please select or add a person');
      return;
    }

    setSubmitting(true);
    try {
      const mappedFrequency =
        interestKind === 'none'
          ? 'interest_free'
          : interestPeriod === 'one_time'
          ? 'fixed'
          : interestPeriod;

      const mappedMethod =
        interestKind === 'fixed_amount' || mappedFrequency === 'fixed'
          ? 'fixed_amount'
          : calculationMethod;

      const payload: Record<string, unknown> = {
        direction,
        person_id: personId,
        principal_rupees: Number(principalRupees),
        agreement_date: agreementDate,
        repayment_type: repaymentType,
        due_date: dueDate || null,
        interest_payment_schedule: interestPeriod === 'one_time' ? 'at_maturity' : interestPeriod,
        account_id: accountId || null,
        payment_method: paymentMethod,
        notes: notes || null,
        interest_frequency: mappedFrequency,
        interest_calculation_method: mappedMethod,
        interest_rate_percent: interestKind === 'percentage' ? Number(ratePercent || 0) : 0,
        fixed_interest_rupees:
          interestKind === 'fixed_amount' ? Number(fixedInterestRupees || 0) : 0,
        monthly_billing_rule: monthlyRule,
        annual_day_count: Number(annualDayCount),
      };

      if (direction === 'lending') {
        if (moneySourceMode === 'borrowing_loan' && sourceLoanId) {
          payload.funding_sources = [
            {
              source_type: 'borrowing_loan',
              source_loan_id: sourceLoanId,
              allocated_rupees: Number(principalRupees),
            },
          ];
        } else if (moneySourceMode === 'own_cash') {
          payload.funding_sources = [
            {
              source_type: 'own_cash',
              source_loan_id: null,
              allocated_rupees: Number(principalRupees),
            },
          ];
        }
      }

      const res = await fetch('/api/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save agreement');

      if (json.reserveWarning) toast.warning(json.reserveWarning);
      toast.success(
        direction === 'borrowing'
          ? 'Money Taken recorded — Money With Me updated!'
          : 'Money Given recorded — Money With Me updated!'
      );
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={direction === 'borrowing' ? 'Take Money' : 'Give Money'}
      subtitle={
        direction === 'borrowing'
          ? 'Record money you took from someone. Increases your Money With Me.'
          : 'Record money you gave to someone. Decreases your Money With Me.'
      }
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Person Selection + Inline Add */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>{direction === 'borrowing' ? 'Who gave you money? *' : 'Who are you giving money to? *'}</Label>
            <button
              type="button"
              onClick={() => setQuickPersonOpen(!quickPersonOpen)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981] hover:underline cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {quickPersonOpen ? 'Cancel New Person' : 'Add New Person'}
            </button>
          </div>

          {quickPersonOpen ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                placeholder="Full Name *"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
              />
              <Input
                placeholder="Phone (Optional)"
                value={newPersonPhone}
                onChange={(e) => setNewPersonPhone(e.target.value)}
              />
              <Button type="button" variant="emerald" size="sm" onClick={handleQuickAddPerson}>
                Save & Select
              </Button>
            </div>
          ) : (
            <Select value={personId} onChange={(e) => setPersonId(e.target.value)} required>
              <option value="">Select person...</option>
              {people
                .filter((p) => p.status === 'active')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.person_code})
                  </option>
                ))}
            </Select>
          )}
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>{direction === 'borrowing' ? 'Amount Taken (₹) *' : 'Amount Given (₹) *'}</Label>
            <Input
              type="number"
              step="0.01"
              min="1"
              required
              value={principalRupees}
              onChange={(e) => setPrincipalRupees(e.target.value)}
              placeholder="e.g. 5000"
            />
          </div>
          <div>
            <Label>{direction === 'borrowing' ? 'Date Taken *' : 'Date Given *'}</Label>
            <Input
              type="date"
              required
              value={agreementDate}
              onChange={(e) => setAgreementDate(e.target.value)}
            />
          </div>
        </div>

        {/* Simple Interest Section */}
        <div className="rounded-xl border border-[var(--border-subtle)] p-3.5 space-y-3">
          <div className="text-xs font-semibold text-[var(--text-primary)]">Interest Agreement</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Interest Type</Label>
              <Select
                value={interestKind}
                onChange={(e) =>
                  setInterestKind(e.target.value as 'fixed_amount' | 'percentage' | 'none')
                }
              >
                <option value="fixed_amount">Fixed Interest Amount (₹)</option>
                <option value="percentage">Percentage-Based (%)</option>
                <option value="none">No Interest (₹0)</option>
              </Select>
            </div>

            {interestKind !== 'none' && (
              <>
                <div>
                  <Label>Interest Period</Label>
                  <Select
                    value={interestPeriod}
                    onChange={(e) =>
                      setInterestPeriod(e.target.value as 'monthly' | 'daily' | 'one_time')
                    }
                  >
                    <option value="monthly">Monthly</option>
                    <option value="one_time">One-Time</option>
                    <option value="daily">Daily</option>
                  </Select>
                </div>

                {interestKind === 'fixed_amount' ? (
                  <div>
                    <Label>
                      {interestPeriod === 'monthly'
                        ? 'Interest per Month (₹)'
                        : interestPeriod === 'daily'
                        ? 'Interest per Day (₹)'
                        : 'One-Time Interest (₹)'}
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={fixedInterestRupees}
                      onChange={(e) => setFixedInterestRupees(e.target.value)}
                      placeholder="e.g. 1500"
                    />
                  </div>
                ) : (
                  <div>
                    <Label>Interest Rate (%)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={ratePercent}
                      onChange={(e) => setRatePercent(e.target.value)}
                      placeholder="e.g. 2"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {principalPaise > 0 && estimatedPeriodInterestPaise > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-muted)]/60 px-3 py-2 text-xs">
              <span>
                Equivalent Rate: <strong>{equivalentRatePct}%</strong> per {interestPeriod.replace('_', ' ')}
              </span>
              {equivalentRatePct > 10 && (
                <span className="inline-flex items-center gap-1 text-[#F59E0B] font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" /> High interest rate ({equivalentRatePct}%)
                </span>
              )}
            </div>
          )}

          {/* Collapsed Advanced Interest Settings */}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Advanced Interest Settings
          </button>

          {showAdvanced && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <Label>Monthly Calculation Rule</Label>
                <Select
                  value={monthlyRule}
                  onChange={(e) =>
                    setMonthlyRule(
                      e.target.value as 'calendar_month' | 'anniversary' | 'prorated' | 'full_month'
                    )
                  }
                >
                  <option value="anniversary">Anniversary + Prorated</option>
                  <option value="calendar_month">Calendar Month</option>
                  <option value="full_month">Full Month Minimum</option>
                </Select>
              </div>
              {interestKind === 'percentage' && (
                <div>
                  <Label>Percentage Principal Base</Label>
                  <Select
                    value={calculationMethod}
                    onChange={(e) =>
                      setCalculationMethod(
                        e.target.value as 'reducing_balance' | 'original_principal'
                      )
                    }
                  >
                    <option value="reducing_balance">Reducing Original Amount</option>
                    <option value="original_principal">Full Original Amount</option>
                  </Select>
                </div>
              )}
              <div>
                <Label>Return Type</Label>
                <Select
                  value={repaymentType}
                  onChange={(e) =>
                    setRepaymentType(e.target.value as 'fixed_date' | 'on_demand' | 'installment')
                  }
                >
                  <option value="on_demand">Whenever Requested</option>
                  <option value="fixed_date">Fixed Return Date</option>
                  <option value="installment">Installments</option>
                </Select>
              </div>
              {repaymentType !== 'on_demand' && (
                <div>
                  <Label>Return Date</Label>
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Money Source (For Give Money) */}
        {direction === 'lending' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Where did this money come from? (Money Source)</Label>
              <Select
                value={moneySourceMode}
                onChange={(e) => setMoneySourceMode(e.target.value as typeof moneySourceMode)}
              >
                <option value="general_balance">General Available Balance</option>
                <option value="own_cash">My Own Money</option>
                <option value="borrowing_loan">Money Taken From Another Person</option>
                <option value="multiple">Multiple Money Sources</option>
              </Select>
            </div>
            {(moneySourceMode === 'borrowing_loan' || moneySourceMode === 'multiple') && (
              <div>
                <Label>Select Person / Money Taken Agreement</Label>
                <Select value={sourceLoanId} onChange={(e) => setSourceLoanId(e.target.value)}>
                  <option value="">Select source...</option>
                  {activeBorrowings.map((b) => (
                    <option key={b.loan.id} value={b.loan.id}>
                      {b.person?.full_name} — {formatINR(b.loan.principal_paise)} taken ({b.loan.agreement_code})
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>
        )}

        {/* Account & Method */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>{direction === 'borrowing' ? 'Receiving Account (Optional)' : 'Paying Account (Optional)'}</Label>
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
              <option value="other">Other</option>
            </Select>
          </div>
        </div>

        <div>
          <Label>Notes (Optional)</Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Any agreed details..."
          />
        </div>

        {/* Before & After Confirmation Preview */}
        {principalPaise > 0 && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25 p-3.5 text-xs space-y-1.5">
            <div className="font-semibold text-[var(--text-primary)]">Transaction Preview</div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Money previously with me:</span>
              <span className="font-medium tabular-nums">{formatINR(availableCashPaise)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {direction === 'borrowing' ? 'Money being taken:' : 'Money being given:'}
              </span>
              <span
                className={`font-semibold tabular-nums ${
                  direction === 'borrowing' ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {direction === 'borrowing' ? '+' : '-'}
                {formatINR(principalPaise)}
              </span>
            </div>
            <div className="flex justify-between border-t border-emerald-200 dark:border-emerald-800 pt-1">
              <span className="font-medium">Money with me after saving:</span>
              <span className="font-bold tabular-nums">{formatINR(cashAfterPaise)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)] pt-1">
              <span>
                Expected total {direction === 'borrowing' ? 'to return' : 'to receive'} after 1 period:
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {formatINR(principalPaise + estimatedPeriodInterestPaise)}
              </span>
            </div>
          </div>
        )}

        {(insufficientCash || wouldDropBelowReserve) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200">
            {insufficientCash
              ? `Warning: You only have ${formatINR(availableCashPaise)} available. Giving ${formatINR(principalPaise)} exceeds your recorded cash.`
              : `Warning: This reduces your Money With Me below your minimum safety reserve (${formatINR(minimumReservePaise)}).`}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="emerald" disabled={submitting}>
            {submitting
              ? 'Saving...'
              : direction === 'borrowing'
              ? 'Confirm Take Money'
              : 'Confirm Give Money'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

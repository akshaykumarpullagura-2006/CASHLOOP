'use client';

import React, { useState, useEffect } from 'react';
import { Button, Input, Label, Modal, Select, Textarea } from '@/components/ui/primitives';
import type { WorkspaceData } from '@/hooks/useWorkspace';
import { toast } from 'sonner';

export function EditLoanModal({
  open,
  onClose,
  loanItem,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  loanItem: WorkspaceData['loans'][number] | null;
  onSuccess: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [agreementDate, setAgreementDate] = useState('');
  const [repaymentType, setRepaymentType] = useState<'fixed_date' | 'on_demand' | 'installment'>('on_demand');
  const [dueDate, setDueDate] = useState('');
  const [interestKind, setInterestKind] = useState<'fixed_amount' | 'percentage' | 'none'>('fixed_amount');
  const [interestPeriod, setInterestPeriod] = useState<'monthly' | 'daily' | 'one_time'>('monthly');
  const [fixedInterestRupees, setFixedInterestRupees] = useState('0');
  const [ratePercent, setRatePercent] = useState('0');
  const [monthlyRule, setMonthlyRule] = useState<'calendar_month' | 'anniversary' | 'prorated' | 'full_month'>('anniversary');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!loanItem) return;
    const { loan, terms } = loanItem;
    setAgreementDate(loan.agreement_date);
    setRepaymentType(loan.repayment_type);
    setDueDate(loan.due_date ?? '');
    setNotes(loan.notes ?? '');

    if (!terms || terms.frequency === 'interest_free') {
      setInterestKind('none');
      setInterestPeriod('monthly');
      setFixedInterestRupees('0');
      setRatePercent('0');
    } else if (terms.frequency === 'fixed' || terms.calculation_method === 'fixed_amount') {
      setInterestKind('fixed_amount');
      setInterestPeriod(
        terms.frequency === 'fixed' ? 'one_time' : terms.frequency === 'daily' ? 'daily' : 'monthly'
      );
      setFixedInterestRupees(String(terms.fixed_interest_paise / 100));
      setRatePercent('0');
    } else {
      setInterestKind('percentage');
      setInterestPeriod(terms.frequency === 'daily' ? 'daily' : 'monthly');
      setRatePercent(String(terms.rate_bps / 100));
      setFixedInterestRupees('0');
    }
    setMonthlyRule(terms?.monthly_billing_rule ?? 'anniversary');
  }, [loanItem]);

  if (!loanItem) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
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
          : loanItem.terms?.calculation_method === 'original_principal'
          ? 'original_principal'
          : 'reducing_balance';

      const res = await fetch(`/api/loans/${loanItem.loan.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agreement_date: agreementDate,
          repayment_type: repaymentType,
          due_date: repaymentType === 'on_demand' ? null : dueDate || null,
          notes: notes || null,
          interest_frequency: mappedFrequency,
          interest_calculation_method: mappedMethod,
          interest_rate_percent: interestKind === 'percentage' ? Number(ratePercent || 0) : 0,
          fixed_interest_rupees: interestKind === 'fixed_amount' ? Number(fixedInterestRupees || 0) : 0,
          monthly_billing_rule: monthlyRule,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update agreement');
      toast.success('Agreement updated');
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Edit ${loanItem.loan.agreement_code}`}
      subtitle={`${loanItem.person?.full_name ?? 'Contact'} • Update dates, interest terms, or notes`}
    >
      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Agreement Date</Label>
            <Input type="date" required value={agreementDate} onChange={(e) => setAgreementDate(e.target.value)} />
          </div>
          <div>
            <Label>Return Type</Label>
            <Select
              value={repaymentType}
              onChange={(e) => setRepaymentType(e.target.value as 'fixed_date' | 'on_demand' | 'installment')}
            >
              <option value="on_demand">Whenever Requested</option>
              <option value="fixed_date">Fixed Return Date</option>
              <option value="installment">Installments</option>
            </Select>
          </div>
          {repaymentType !== 'on_demand' && (
            <div>
              <Label>Return Due Date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          )}
          <div>
            <Label>Monthly Calculation Rule</Label>
            <Select
              value={monthlyRule}
              onChange={(e) =>
                setMonthlyRule(e.target.value as 'calendar_month' | 'anniversary' | 'prorated' | 'full_month')
              }
            >
              <option value="anniversary">Anniversary + Prorated</option>
              <option value="calendar_month">Calendar Month</option>
              <option value="full_month">Full Month Minimum</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label>Interest Type</Label>
            <Select
              value={interestKind}
              onChange={(e) => setInterestKind(e.target.value as 'fixed_amount' | 'percentage' | 'none')}
            >
              <option value="fixed_amount">Fixed Amount (₹)</option>
              <option value="percentage">Percentage (%)</option>
              <option value="none">No Interest (₹0)</option>
            </Select>
          </div>
          {interestKind !== 'none' && (
            <>
              <div>
                <Label>Period</Label>
                <Select
                  value={interestPeriod}
                  onChange={(e) => setInterestPeriod(e.target.value as 'monthly' | 'daily' | 'one_time')}
                >
                  <option value="monthly">Monthly</option>
                  <option value="one_time">One-Time</option>
                  <option value="daily">Daily</option>
                </Select>
              </div>
              {interestKind === 'fixed_amount' ? (
                <div>
                  <Label>Interest Amount (₹)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={fixedInterestRupees}
                    onChange={(e) => setFixedInterestRupees(e.target.value)}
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
                  />
                </div>
              )}
            </>
          )}
        </div>

        <div>
          <Label>Notes</Label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="emerald" disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

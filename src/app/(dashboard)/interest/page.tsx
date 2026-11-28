'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
} from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { formatDisplayDate, todayIST } from '@/lib/date';
import { formatINR, formatRate } from '@/lib/finance/money';
import { toast } from 'sonner';

export default function InterestManagementPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [waiveOpen, setWaiveOpen] = useState(false);
  const [waiveLoanId, setWaiveLoanId] = useState('');
  const [waiveRupees, setWaiveRupees] = useState('');
  const [waiveNotes, setWaiveNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleWaive = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'interest_waiver',
          loan_agreement_id: waiveLoanId,
          amount_rupees: Number(waiveRupees),
          transaction_date: todayIST(),
          notes: waiveNotes || 'Interest waiver',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to record waiver');
      toast.success('Interest waiver recorded');
      setWaiveOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Interest Management"
      subtitle="Accrued interest, realized vs expected profit, and recorded waivers"
      actions={
        <Button variant="outline" size="sm" onClick={() => setWaiveOpen(true)}>
          Record Interest Waiver
        </Button>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Interest Received</div>
                <div className="text-lg font-bold text-[#10B981] tabular-nums">
                  {formatINR(data?.metrics.interestReceivedPaise ?? 0)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Interest Paid</div>
                <div className="text-lg font-bold text-[#EF4444] tabular-nums">
                  {formatINR(data?.metrics.interestPaidPaise ?? 0)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Realized Interest Profit</div>
                <div className="text-lg font-bold tabular-nums">
                  {formatINR(data?.metrics.actualRealizedProfitPaise ?? 0)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-[var(--text-muted)]">Expected Interest Profit</div>
                <div className="text-lg font-bold text-[#F59E0B] tabular-nums">
                  {formatINR(data?.metrics.expectedInterestProfitPaise ?? 0)}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Loan-Wise Interest Ledger (as of {formatDisplayDate(data?.asOfDate)})</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Loan</th>
                    <th className="py-2 pr-3">Person</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3 text-right">Accrued</th>
                    <th className="py-2 pr-3 text-right">Waived</th>
                    <th className="py-2 pr-3 text-right">Paid</th>
                    <th className="py-2 text-right">Unpaid</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.loans ?? []).map((item) => (
                    <tr key={item.loan.id} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-2.5 pr-3 font-medium">
                        {item.loan.agreement_code}{' '}
                        <Badge variant={item.loan.direction === 'lending' ? 'emerald' : 'red'}>
                          {item.loan.direction}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3">{item.person?.full_name}</td>
                      <td className="py-2.5 pr-3">
                        {item.terms
                          ? item.terms.calculation_method === 'fixed_amount' && item.terms.frequency === 'monthly'
                            ? `${formatINR(item.terms.fixed_interest_paise)}/mo fixed`
                            : item.terms.frequency === 'fixed'
                            ? `${formatINR(item.terms.fixed_interest_paise)} total fixed`
                            : `${formatRate(item.terms.rate_bps)} ${item.terms.frequency} (${item.terms.calculation_method.replace('_', ' ')})`
                          : 'Interest-free'}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {formatINR(item.interest.totalAccruedPaise)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {formatINR(item.interest.totalWaivedPaise)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {formatINR(item.interest.paidInterestPaise)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums font-semibold">
                        {formatINR(item.unpaidInterestPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      <Modal open={waiveOpen} onClose={() => setWaiveOpen(false)} title="Record Interest Waiver">
        <form onSubmit={handleWaive} className="space-y-3">
          <div>
            <Label>Loan Agreement *</Label>
            <Select value={waiveLoanId} onChange={(e) => setWaiveLoanId(e.target.value)} required>
              <option value="">Select loan...</option>
              {(data?.loans ?? [])
                .filter((l) => l.unpaidInterestPaise > 0)
                .map((l) => (
                  <option key={l.loan.id} value={l.loan.id}>
                    {l.loan.agreement_code} — {l.person?.full_name} (Unpaid: {formatINR(l.unpaidInterestPaise)})
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Waiver Amount (INR) *</Label>
            <Input type="number" step="0.01" min="1" required value={waiveRupees} onChange={(e) => setWaiveRupees(e.target.value)} />
          </div>
          <div>
            <Label>Reason / Notes</Label>
            <Input value={waiveNotes} onChange={(e) => setWaiveNotes(e.target.value)} placeholder="Agreed interest discount" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setWaiveOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Recording...' : 'Record Waiver'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

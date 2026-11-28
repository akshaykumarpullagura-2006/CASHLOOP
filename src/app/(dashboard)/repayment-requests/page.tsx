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
  EmptyState,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { compareDates, formatDisplayDate, todayIST } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';
import { AlertTriangle, Plus } from 'lucide-react';
import { toast } from 'sonner';

export default function MoneyRequestsPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [modalOpen, setModalOpen] = useState(false);
  const [loanId, setLoanId] = useState('');
  const [requestedRupees, setRequestedRupees] = useState('');
  const [expectedDate, setExpectedDate] = useState(todayIST());
  const [priority, setPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('high');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const activeBorrowings = (data?.loans ?? []).filter(
    (l) => l.loan.direction === 'borrowing' && l.loan.status !== 'closed'
  );
  const activeLendings = (data?.loans ?? []).filter(
    (l) => l.loan.direction === 'lending' && l.loan.status !== 'closed'
  );
  const availableCash = data?.metrics.currentAvailableCashPaise ?? 0;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedLoan = activeBorrowings.find((b) => b.loan.id === loanId);
    if (!selectedLoan) return;

    setSaving(true);
    try {
      const res = await fetch('/api/repayment-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          person_id: selectedLoan.loan.person_id,
          loan_agreement_id: loanId,
          requested_rupees: Number(requestedRupees),
          request_date: todayIST(),
          expected_payment_date: expectedDate,
          priority,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to record money request');
      toast.success('Money request recorded (does not change Money With Me until paid)');
      setModalOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    const res = await fetch(`/api/repayment-requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success(`Request marked ${status}`);
      refresh();
    }
  };

  return (
    <AppShell
      title="Money Requests"
      subtitle="Track when someone asks for their money back and see how much extra cash you need"
      actions={
        <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          New Money Request
        </Button>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
      ) : (data?.repaymentRequests ?? []).length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" />}
          title="No money requests"
          description="When someone asks you to return money unexpectedly, record it here to see your immediate shortage."
          action={
            <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Record Money Request
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {(data?.repaymentRequests ?? []).map((req) => {
            const person = data?.people.find((p) => p.id === req.person_id);
            const remainingReq = Math.max(0, req.requested_paise - req.paid_paise);
            const immediateShortage = Math.max(0, remainingReq - availableCash);
            const expectedCollectionsBeforeDeadline = activeLendings
              .filter((l) => l.loan.due_date && compareDates(l.loan.due_date, req.expected_payment_date) <= 0)
              .reduce((s, l) => s + l.totalDuePaise, 0);

            return (
              <Card key={req.id}>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <CardTitle>{person?.full_name ?? 'Person'} asks for {formatINR(remainingReq)}</CardTitle>
                    <Badge variant={req.priority === 'critical' ? 'red' : 'amber'}>{req.priority}</Badge>
                    <Badge variant={req.status === 'completed' ? 'emerald' : 'neutral'}>{req.status}</Badge>
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Expected by: {formatDisplayDate(req.expected_payment_date)}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-[var(--bg-muted)] p-3 text-xs">
                    <div>
                      <div className="text-[var(--text-muted)]">Amount Requested</div>
                      <div className="font-semibold tabular-nums">{formatINR(remainingReq)}</div>
                    </div>
                    <div>
                      <div className="text-[var(--text-muted)]">Money With Me</div>
                      <div className="font-semibold text-[#10B981] tabular-nums">{formatINR(availableCash)}</div>
                    </div>
                    <div>
                      <div className="text-[var(--text-muted)]">Conservative Shortage</div>
                      <div className="font-bold text-[#EF4444] tabular-nums">{formatINR(immediateShortage)}</div>
                    </div>
                    <div>
                      <div className="text-[var(--text-muted)]">Unconfirmed Collections</div>
                      <div className="font-semibold text-[#F59E0B] tabular-nums">
                        {formatINR(expectedCollectionsBeforeDeadline)}
                      </div>
                    </div>
                  </div>

                  {activeLendings.length > 0 && (
                    <div className="text-xs space-y-1">
                      <div className="font-medium text-[var(--text-secondary)]">
                        People who need to return money to me (not guaranteed until received):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeLendings.map((l) => (
                          <Badge key={l.loan.id} variant="neutral">
                            {l.person?.full_name}: {formatINR(l.totalDuePaise)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2">
                    {req.status !== 'completed' && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => updateStatus(req.id, 'scheduled')}>
                          Mark Scheduled
                        </Button>
                        <Button size="sm" variant="emerald" onClick={() => updateStatus(req.id, 'completed')}>
                          Mark Completed
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Money Request">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <Label>Who is requesting money? *</Label>
            <Select value={loanId} onChange={(e) => setLoanId(e.target.value)} required>
              <option value="">Select Money Taken agreement...</option>
              {activeBorrowings.map((b) => (
                <option key={b.loan.id} value={b.loan.id}>
                  {b.person?.full_name} ({b.loan.agreement_code}) — Pending: {formatINR(b.totalDuePaise)}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Amount Requested (₹) *</Label>
              <Input type="number" step="0.01" min="1" required value={requestedRupees} onChange={(e) => setRequestedRupees(e.target.value)} />
            </div>
            <div>
              <Label>Expected Return Date *</Label>
              <Input type="date" required value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Priority</Label>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as 'critical' | 'high' | 'medium' | 'low')}>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Money Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

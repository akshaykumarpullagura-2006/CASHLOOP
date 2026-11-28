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
import { formatINR } from '@/lib/finance/money';
import { ArrowLeftRight, CheckCircle2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export default function CashFlowPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [accOpen, setAccOpen] = useState(false);
  const [xferOpen, setXferOpen] = useState(false);
  const [recOpen, setRecOpen] = useState(false);

  // Add account state
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'cash_in_hand' | 'bank_account' | 'upi_linked' | 'digital_wallet' | 'other'>('bank_account');
  const [linkedBankId, setLinkedBankId] = useState('');
  const [openingRupees, setOpeningRupees] = useState('0');
  const [saving, setSaving] = useState(false);

  // Transfer state
  const [fromAcc, setFromAcc] = useState('');
  const [toAcc, setToAcc] = useState('');
  const [xferRupees, setXferRupees] = useState('');

  // Reconcile state
  const [recAcc, setRecAcc] = useState('');
  const [recRupees, setRecRupees] = useState('');
  const [recReason, setRecReason] = useState('');

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: accName,
          account_type: accType,
          linked_bank_account_id: accType === 'upi_linked' && linkedBankId ? linkedBankId : null,
          include_in_total_cash: !(accType === 'upi_linked' && linkedBankId),
          opening_balance_rupees: Number(openingRupees || 0),
          opening_balance_date: todayIST(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add account');
      toast.success('Cash account created');
      setAccOpen(false);
      setAccName('');
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/accounts/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_account_id: fromAcc,
          to_account_id: toAcc,
          amount_rupees: Number(xferRupees),
          transfer_date: todayIST(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Transfer failed');
      toast.success('Internal transfer recorded');
      setXferOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/accounts/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_id: recAcc,
          actual_balance_rupees: Number(recRupees),
          reason: recReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Reconciliation failed');
      toast.success('Account reconciled with auditable adjustment');
      setRecOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const chartData = (data?.projections ?? []).map((p) => ({
    horizon: `${p.horizonDays}d`,
    Scheduled: Math.round(p.scheduledCollectionsPaise / 100),
    Conservative: Math.round(p.conservativeCollectionsPaise / 100),
    NoCollections: Math.round(p.noAdditionalCollectionsPaise / 100),
  }));

  return (
    <AppShell
      title="Cash Flow & Accounts"
      subtitle="Owned cash/bank accounts, internal transfers, reconciliation, and 7–90 day projections"
      actions={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setRecOpen(true)}>
            <CheckCircle2 className="h-4 w-4" />
            Reconcile
          </Button>
          <Button variant="outline" size="sm" onClick={() => setXferOpen(true)}>
            <ArrowLeftRight className="h-4 w-4" />
            Transfer
          </Button>
          <Button variant="emerald" size="sm" onClick={() => setAccOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Account
          </Button>
        </div>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(data?.accounts ?? []).map((acc) => (
              <Card key={acc.id}>
                <CardContent className="pt-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-sm">{acc.name}</div>
                    <Badge variant={acc.include_in_total_cash ? 'emerald' : 'neutral'}>
                      {acc.include_in_total_cash ? acc.account_type.replace(/_/g, ' ') : 'Linked UPI (Excluded)'}
                    </Badge>
                  </div>
                  <div className="text-xl font-bold tabular-nums">
                    {formatINR(acc.current_balance_paise ?? 0)}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Opening: {formatINR(acc.opening_balance_paise)}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Cash Flow Projections (7, 15, 30, 60, 90 Days)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="horizon" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Area type="monotone" dataKey="Scheduled" stroke="#10B981" fill="#10B981" fillOpacity={0.15} />
                    <Area type="monotone" dataKey="Conservative" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.12} />
                    <Area type="monotone" dataKey="NoCollections" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                      <th className="py-2 pr-3">Horizon</th>
                      <th className="py-2 pr-3">Target Date</th>
                      <th className="py-2 pr-3 text-right">Confirmed Cash</th>
                      <th className="py-2 pr-3 text-right">Scheduled Collections</th>
                      <th className="py-2 pr-3 text-right">Conservative</th>
                      <th className="py-2 text-right">No Collections</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.projections ?? []).map((p) => (
                      <tr key={p.horizonDays} className="border-b border-[var(--border-subtle)]/60">
                        <td className="py-2.5 pr-3 font-medium">Next {p.horizonDays} days</td>
                        <td className="py-2.5 pr-3">{formatDisplayDate(p.targetDate)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{formatINR(p.confirmedCashPaise)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[#10B981]">
                          {formatINR(p.scheduledCollectionsPaise)}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[#F59E0B]">
                          {formatINR(p.conservativeCollectionsPaise)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-[#EF4444]">
                          {formatINR(p.noAdditionalCollectionsPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Modal open={accOpen} onClose={() => setAccOpen(false)} title="Add Financial Account">
        <form onSubmit={handleAddAccount} className="space-y-3">
          <div>
            <Label>Account Name *</Label>
            <Input required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="e.g. HDFC Savings / Cash Wallet" />
          </div>
          <div>
            <Label>Account Type</Label>
            <Select value={accType} onChange={(e) => setAccType(e.target.value as typeof accType)}>
              <option value="bank_account">Bank Account</option>
              <option value="cash_in_hand">Cash in Hand</option>
              <option value="upi_linked">UPI-Linked Account</option>
              <option value="digital_wallet">Digital Wallet</option>
              <option value="other">Other</option>
            </Select>
          </div>
          {accType === 'upi_linked' && (
            <div>
              <Label>Underlying Bank Account (prevents double-counting)</Label>
              <Select value={linkedBankId} onChange={(e) => setLinkedBankId(e.target.value)}>
                <option value="">None (Standalone)</option>
                {(data?.accounts ?? [])
                  .filter((a) => a.account_type === 'bank_account')
                  .map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
              </Select>
            </div>
          )}
          <div>
            <Label>Opening Balance (INR)</Label>
            <Input type="number" step="0.01" min="0" required value={openingRupees} onChange={(e) => setOpeningRupees(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAccOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald" disabled={saving}>
              {saving ? 'Creating...' : 'Save Account'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={xferOpen} onClose={() => setXferOpen(false)} title="Internal Account Transfer">
        <form onSubmit={handleTransfer} className="space-y-3">
          <div>
            <Label>From Account *</Label>
            <Select value={fromAcc} onChange={(e) => setFromAcc(e.target.value)} required>
              <option value="">Select source...</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({formatINR(a.current_balance_paise ?? 0)})</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>To Account *</Label>
            <Select value={toAcc} onChange={(e) => setToAcc(e.target.value)} required>
              <option value="">Select destination...</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Amount (INR) *</Label>
            <Input type="number" step="0.01" min="1" required value={xferRupees} onChange={(e) => setXferRupees(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setXferOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald" disabled={saving}>
              {saving ? 'Transferring...' : 'Confirm Transfer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={recOpen} onClose={() => setRecOpen(false)} title="Reconcile Cash / Bank Balance">
        <form onSubmit={handleReconcile} className="space-y-3">
          <div>
            <Label>Account *</Label>
            <Select value={recAcc} onChange={(e) => setRecAcc(e.target.value)} required>
              <option value="">Select account...</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.name} (System: {formatINR(a.current_balance_paise ?? 0)})</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Actual Bank/Cash Balance (INR) *</Label>
            <Input type="number" step="0.01" min="0" required value={recRupees} onChange={(e) => setRecRupees(e.target.value)} />
          </div>
          <div>
            <Label>Reason for Adjustment *</Label>
            <Input required value={recReason} onChange={(e) => setRecReason(e.target.value)} placeholder="e.g. Bank charges or cash count variance" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRecOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Reconciling...' : 'Record Reconciliation'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

'use client';

import React, { useState, useMemo } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { formatDisplayDateTimeIST, todayIST } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';
import { Download, Plus, ReceiptText, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';

function simpleActionLabel(cat: string): string {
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
    case 'account_transfer':
      return 'Account Transfer';
    default:
      return cat.replace(/_/g, ' ');
  }
}

export default function HistoryPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [personFilter, setPersonFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [newOpen, setNewOpen] = useState(false);
  const [category, setCategory] = useState('personal_capital_contribution');
  const [accountId, setAccountId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [txDate, setTxDate] = useState(todayIST());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const peopleMap = useMemo(
    () => new Map((data?.people ?? []).map((p) => [p.id, p.full_name])),
    [data]
  );
  const accountMap = useMemo(
    () => new Map((data?.accounts ?? []).map((a) => [a.id, a.name])),
    [data]
  );
  const loanMap = useMemo(
    () => new Map((data?.loans ?? []).map((l) => [l.loan.id, l.loan.agreement_code])),
    [data]
  );

  // Reverse chronological display while preserving exact running balances computed chronologically
  const filtered = useMemo(() => {
    const entries = [...(data?.runningLedger ?? [])].reverse();
    return entries.filter(({ transaction: tx }) => {
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (personFilter !== 'all' && tx.person_id !== personFilter) return false;
      if (accountFilter !== 'all' && tx.account_id !== accountFilter) return false;
      const d = tx.transaction_date.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      if (search) {
        const q = search.toLowerCase();
        const pName = tx.person_id ? (peopleMap.get(tx.person_id) ?? '').toLowerCase() : '';
        const note = (tx.notes ?? '').toLowerCase();
        const action = simpleActionLabel(tx.category).toLowerCase();
        if (!pName.includes(q) && !note.includes(q) && !action.includes(q)) return false;
      }
      return true;
    });
  }, [data, categoryFilter, personFilter, accountFilter, startDate, endDate, search, peopleMap]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          account_id: accountId || data?.accounts[0]?.id || null,
          amount_rupees: Number(amountRupees),
          transaction_date: txDate,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to record entry');
      toast.success('Recorded and Money With Me updated');
      setNewOpen(false);
      setAmountRupees('');
      setNotes('');
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async () => {
    if (!reverseId) return;
    const res = await fetch(`/api/transactions/${reverseId}/reverse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reverseReason || 'Owner reversal' }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'Failed to reverse transaction');
    } else {
      toast.success('Transaction reversed with audit entry');
      setReverseId(null);
      setReverseReason('');
      refresh();
    }
  };

  const exportCSV = () => {
    const header = [
      'Date & Time',
      'Person',
      'Action',
      'Money In (INR)',
      'Money Out (INR)',
      'Original (INR)',
      'Interest (INR)',
      'Money With Me Before',
      'Money With Me After',
      'Agreement',
      'Notes',
    ];
    const rows = filtered.map((e) => [
      formatDisplayDateTimeIST(e.transaction.transaction_date),
      e.transaction.person_id ? peopleMap.get(e.transaction.person_id) ?? '' : 'Owner',
      simpleActionLabel(e.transaction.category),
      (e.cashInPaise / 100).toFixed(2),
      (e.cashOutPaise / 100).toFixed(2),
      (e.transaction.principal_component_paise / 100).toFixed(2),
      (e.transaction.interest_component_paise / 100).toFixed(2),
      (e.balanceBeforePaise / 100).toFixed(2),
      (e.balanceAfterPaise / 100).toFixed(2),
      e.transaction.loan_agreement_id ? loanMap.get(e.transaction.loan_agreement_id) ?? '' : '',
      (e.transaction.notes ?? '').replace(/"/g, '""'),
    ]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cashloop-history-${todayIST()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell
      title="History"
      subtitle="Complete money movement history with running Money With Me balance"
      actions={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button variant="emerald" size="sm" onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Own Money / Withdraw
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-[var(--text-muted)]" />
            <Input
              className="pl-9"
              placeholder="Search person, action, notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)}>
            <option value="all">All People</option>
            {(data?.people ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.full_name}</option>
            ))}
          </Select>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All Actions</option>
            <option value="money_borrowed">Take Money</option>
            <option value="money_lent">Give Money</option>
            <option value="combined_collection">Receive Money</option>
            <option value="combined_repayment">Return Money</option>
            <option value="personal_capital_contribution">Add My Own Money</option>
            <option value="personal_withdrawal">Personal Withdrawal</option>
            <option value="account_transfer">Account Transfer</option>
          </Select>
          <Select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
            <option value="all">All Accounts</option>
            {(data?.accounts ?? []).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap gap-2 items-center text-xs">
          <span>Date Range:</span>
          <Input type="date" className="w-40" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <span>to</span>
          <Input type="date" className="w-40" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>

        {loading ? (
          <Skeleton className="h-64" />
        ) : error ? (
          <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="h-6 w-6" />}
            title="No history entries match your filters"
            description="Every Take Money, Give Money, Receive Money, and Return Money action appears here."
          />
        ) : (
          <Card>
            <CardContent className="pt-4 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Date & Time</th>
                    <th className="py-2 pr-3">Person</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 pr-3 text-right">Original / Interest</th>
                    <th className="py-2 pr-3 text-right">Money With Me</th>
                    <th className="py-2 pr-3">Agreement</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map(({ transaction: tx, cashInPaise, cashOutPaise, balanceBeforePaise, balanceAfterPaise }) => (
                    <tr key={tx.id} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-2.5 pr-3 whitespace-nowrap text-[var(--text-muted)]">
                        {formatDisplayDateTimeIST(tx.transaction_date)}
                      </td>
                      <td className="py-2.5 pr-3 font-medium">
                        {tx.person_id ? peopleMap.get(tx.person_id) ?? '—' : 'My Account'}
                        {tx.account_id && (
                          <div className="text-[10px] text-[var(--text-muted)] font-normal">
                            {accountMap.get(tx.account_id)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium">{simpleActionLabel(tx.category)}</span>
                        {tx.is_reversed && <Badge variant="red" className="ml-1.5">Reversed</Badge>}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">
                        {cashInPaise > 0 ? (
                          <span className="text-[#10B981]">+{formatINR(cashInPaise)}</span>
                        ) : cashOutPaise > 0 ? (
                          <span className="text-[#EF4444]">-{formatINR(cashOutPaise)}</span>
                        ) : (
                          <span>{formatINR(tx.total_amount_paise)}</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-muted)]">
                        {formatINR(tx.principal_component_paise)} / {formatINR(tx.interest_component_paise)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        <div className="font-semibold">{formatINR(balanceAfterPaise)}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          was {formatINR(balanceBeforePaise)}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-[var(--text-muted)]">
                        {tx.loan_agreement_id ? loanMap.get(tx.loan_agreement_id) ?? '—' : '—'}
                      </td>
                      <td className="py-2.5 text-right">
                        {!tx.is_reversed && tx.category !== 'transaction_reversal' && (
                          <button
                            type="button"
                            onClick={() => setReverseId(tx.id)}
                            className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex items-center justify-between pt-4 text-xs text-[var(--text-muted)]">
                <span>Showing {paginated.length} of {filtered.length} entries</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Add My Own Money / Personal Withdrawal">
        <form onSubmit={handleCreateTx} className="space-y-3">
          <div>
            <Label>Action</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="personal_capital_contribution">Add My Own Money</option>
              <option value="personal_withdrawal">Personal Withdrawal</option>
              <option value="lending_expense">Recorded Expense</option>
              <option value="principal_loss">Recorded Principal Loss</option>
            </Select>
          </div>
          <div>
            <Label>Account (Optional)</Label>
            <Select value={accountId || data?.accounts[0]?.id || ''} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Default Cash Pool</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({formatINR(a.current_balance_paise ?? 0)})</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Amount (₹)</Label>
              <Input type="number" step="0.01" min="1" required value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} />
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald" disabled={submitting}>
              {submitting ? 'Saving...' : 'Confirm'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(reverseId)} onClose={() => setReverseId(null)} title="Confirm Transaction Reversal">
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">
            Reversing creates an immutable compensating entry and marks this transaction as reversed.
          </p>
          <div>
            <Label>Reason for Reversal</Label>
            <Input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g. Duplicate entry" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setReverseId(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleReverse}>Confirm Reversal</Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}

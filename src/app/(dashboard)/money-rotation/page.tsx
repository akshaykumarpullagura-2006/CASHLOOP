'use client';

import React, { useState, useMemo } from 'react';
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
} from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { formatDisplayDate } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';
import { ArrowRight, GitFork, Plus, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';

export default function MoneyFlowPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [linkOpen, setLinkOpen] = useState(false);
  const [lendingLoanId, setLendingLoanId] = useState('');
  const [sourceType, setSourceType] = useState<'borrowing_loan' | 'own_cash' | 'reinvested_collection'>('borrowing_loan');
  const [sourceLoanId, setSourceLoanId] = useState('');
  const [allocatedRupees, setAllocatedRupees] = useState('');
  const [saving, setSaving] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [inspectPersonId, setInspectPersonId] = useState<string | null>(null);

  const borrowings = (data?.loans ?? []).filter((l) => l.loan.direction === 'borrowing');
  const lendings = (data?.loans ?? []).filter((l) => l.loan.direction === 'lending');
  const allocations = data?.fundingAllocations ?? [];

  const filteredTxs = useMemo(() => {
    return (data?.transactions ?? []).filter((t) => {
      if (t.is_reversed) return false;
      const d = t.transaction_date.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
  }, [data, startDate, endDate]);

  // Aggregate directional flows per person
  const incomingPeople = useMemo(() => {
    return (data?.personSummaries ?? []).filter(
      (p) => p.totalBorrowedPaise > 0 || p.moneyReturnedPaise > 0
    );
  }, [data]);

  const outgoingPeople = useMemo(() => {
    return (data?.personSummaries ?? []).filter(
      (p) => p.totalLentPaise > 0 || p.moneyReceivedBackPaise > 0
    );
  }, [data]);

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/funding-allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lending_loan_id: lendingLoanId,
          source_type: sourceType,
          source_loan_id: sourceType === 'borrowing_loan' ? sourceLoanId : null,
          allocated_rupees: Number(allocatedRupees),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to link money source');
      toast.success('Money source linked');
      setLinkOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLink = async (id: string) => {
    const res = await fetch(`/api/funding-allocations?id=${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Money source link removed');
      refresh();
    }
  };

  const inspectedPerson = data?.people.find((p) => p.id === inspectPersonId);
  const inspectedTxs = filteredTxs.filter((t) => t.person_id === inspectPersonId);

  return (
    <AppShell
      title="Money Flow"
      subtitle="Visual map of where your money came from, where it went, and what is currently with you"
      actions={
        <Button variant="emerald" size="sm" onClick={() => setLinkOpen(true)}>
          <Plus className="h-4 w-4" />
          Link Money Source
        </Button>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-3 items-center text-xs">
            <span>Filter by Date:</span>
            <Input type="date" className="w-40" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            <span>to</span>
            <Input type="date" className="w-40" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Interactive Money Flow Diagram</CardTitle>
              <span className="text-xs text-[var(--text-muted)]">Click any person to inspect transactions</span>
            </CardHeader>
            <CardContent>
              {incomingPeople.length === 0 && outgoingPeople.length === 0 ? (
                <EmptyState
                  icon={<GitFork className="h-6 w-6" />}
                  title="No money flow yet"
                  description="Record Take Money and Give Money transactions to see how money rotates."
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
                  {/* Left: People who gave me money */}
                  <div className="space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Money Sources (Gave Me Money)
                    </div>
                    {incomingPeople.map((p) => {
                      const iOwe = p.outstandingPayablePrincipalPaise + p.pendingInterestPayablePaise;
                      return (
                        <button
                          key={p.person.id}
                          type="button"
                          onClick={() => setInspectPersonId(p.person.id)}
                          className="w-full text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 hover:border-[#10B981] transition-colors space-y-1.5 cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-sm">{p.person.full_name}</span>
                            <Badge variant="red">I owe {formatINR(iOwe)}</Badge>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-[#10B981] font-medium">
                            <span>{p.person.full_name}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                            <span>{formatINR(p.totalBorrowedPaise)}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                            <span>Me</span>
                          </div>
                          {p.moneyReturnedPaise > 0 && (
                            <div className="flex items-center gap-1.5 text-xs text-[#EF4444]">
                              <span>Me</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                              <span>{formatINR(p.moneyReturnedPaise)}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                              <span>{p.person.full_name} (Returned)</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Center: Me */}
                  <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#10B981]/50 bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white p-6 text-center space-y-2 shadow-lg">
                    <Wallet className="h-6 w-6 text-[#10B981]" />
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Me (Central Cash Pool)
                    </div>
                    <div className="text-3xl font-bold tabular-nums">
                      {formatINR(data?.metrics.currentAvailableCashPaise ?? 0)}
                    </div>
                    <div className="text-xs text-slate-300">Current Money With Me</div>
                  </div>

                  {/* Right: People who took my money */}
                  <div className="space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Destinations (Took My Money)
                    </div>
                    {outgoingPeople.map((p) => {
                      const owesMe = p.outstandingReceivablePrincipalPaise + p.pendingInterestReceivablePaise;
                      return (
                        <button
                          key={p.person.id}
                          type="button"
                          onClick={() => setInspectPersonId(p.person.id)}
                          className="w-full text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 hover:border-[#10B981] transition-colors space-y-1.5 cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-sm">{p.person.full_name}</span>
                            <Badge variant="emerald">Owes me {formatINR(owesMe)}</Badge>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-[#EF4444] font-medium">
                            <span>Me</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                            <span>{formatINR(p.totalLentPaise)}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                            <span>{p.person.full_name}</span>
                          </div>
                          {p.moneyReceivedBackPaise > 0 && (
                            <div className="flex items-center gap-1.5 text-xs text-[#10B981]">
                              <span>{p.person.full_name}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                              <span>{formatINR(p.moneyReceivedBackPaise)}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                              <span>Me (Received Back)</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Explicit Money Source Links */}
          <Card>
            <CardHeader>
              <CardTitle>Explicitly Linked Money Sources ({allocations.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {allocations.length === 0 ? (
                <p className="text-[var(--text-muted)]">
                  No explicit links recorded yet. Unlinked money is tracked as pooled/unallocated cash.
                </p>
              ) : (
                allocations.map((lk) => {
                  const dest = lendings.find((l) => l.loan.id === lk.lending_loan_id);
                  const src = borrowings.find((b) => b.loan.id === lk.source_loan_id);
                  return (
                    <div key={lk.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
                      <div>
                        <span className="font-semibold">
                          {src ? `${src.person?.full_name} (${src.loan.agreement_code})` : lk.source_type.replace('_', ' ')}
                        </span>
                        <span className="mx-2 text-[var(--text-muted)]">→</span>
                        <span className="font-semibold">
                          {dest ? `${dest.person?.full_name} (${dest.loan.agreement_code})` : lk.lending_loan_id}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold tabular-nums">{formatINR(lk.allocated_paise)}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteLink(lk.id)}
                          className="text-red-500 cursor-pointer"
                          aria-label="Remove link"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Modal
        open={Boolean(inspectPersonId)}
        onClose={() => setInspectPersonId(null)}
        title={`Money Flow — ${inspectedPerson?.full_name ?? ''}`}
      >
        <div className="space-y-2 text-xs">
          {inspectedTxs.map((t) => (
            <div key={t.id} className="flex justify-between border-b border-[var(--border-subtle)] pb-2">
              <div>
                <div className="font-medium capitalize">{t.category.replace(/_/g, ' ')}</div>
                <div className="text-[var(--text-muted)]">{formatDisplayDate(t.transaction_date)}</div>
              </div>
              <div className="font-semibold tabular-nums">{formatINR(t.total_amount_paise)}</div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={linkOpen} onClose={() => setLinkOpen(false)} title="Link Money Source">
        <form onSubmit={handleLink} className="space-y-3">
          <div>
            <Label>Money Given Agreement *</Label>
            <Select value={lendingLoanId} onChange={(e) => setLendingLoanId(e.target.value)} required>
              <option value="">Select agreement...</option>
              {lendings.map((l) => (
                <option key={l.loan.id} value={l.loan.id}>
                  {l.person?.full_name} ({l.loan.agreement_code}) — {formatINR(l.loan.principal_paise)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Source Type</Label>
            <Select
              value={sourceType}
              onChange={(e) =>
                setSourceType(e.target.value as 'borrowing_loan' | 'own_cash' | 'reinvested_collection')
              }
            >
              <option value="borrowing_loan">Money Taken From Another Person</option>
              <option value="own_cash">My Own Money</option>
              <option value="reinvested_collection">Money Received Back</option>
            </Select>
          </div>
          {sourceType === 'borrowing_loan' && (
            <div>
              <Label>Source Person / Agreement *</Label>
              <Select value={sourceLoanId} onChange={(e) => setSourceLoanId(e.target.value)} required>
                <option value="">Select source...</option>
                {borrowings.map((b) => (
                  <option key={b.loan.id} value={b.loan.id}>
                    {b.person?.full_name} ({b.loan.agreement_code}) — {formatINR(b.loan.principal_paise)}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label>Amount Linked (₹) *</Label>
            <Input
              type="number"
              step="0.01"
              min="1"
              required
              value={allocatedRupees}
              onChange={(e) => setAllocatedRupees(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setLinkOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald" disabled={saving}>
              {saving ? 'Linking...' : 'Save Link'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

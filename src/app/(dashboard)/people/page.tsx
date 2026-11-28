'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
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
import { formatDisplayDate } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';
import { Archive, Edit2, Plus, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { Person, RelationshipCategory } from '@/types/finance';

export default function PeoplePage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'name' | 'owe_me' | 'i_owe'>('name');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState<RelationshipCategory>('friend');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setPhone('');
    setAddress('');
    setCategory('friend');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (p: Person) => {
    setEditing(p);
    setFullName(p.full_name);
    setPhone(p.phone ?? '');
    setAddress(p.address ?? '');
    setCategory(p.relationship_category);
    setNotes(p.notes ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/people/${editing.id}` : '/api/people';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          phone: phone || null,
          address: address || null,
          relationship_category: category,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save person');
      toast.success(editing ? 'Person updated' : 'Person added');
      setModalOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (p: Person) => {
    const nextStatus = p.status === 'active' ? 'archived' : 'active';
    const res = await fetch(`/api/people/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast.success(nextStatus === 'archived' ? 'Contact archived' : 'Contact restored');
      refresh();
    } else {
      toast.error('Failed to update status');
    }
  };

  const filtered = useMemo(() => {
    const list = data?.personSummaries ?? [];
    return list
      .filter((s) => (statusFilter === 'all' ? true : s.person.status === statusFilter))
      .filter(
        (s) =>
          s.person.full_name.toLowerCase().includes(search.toLowerCase()) ||
          s.person.person_code.toLowerCase().includes(search.toLowerCase()) ||
          (s.person.phone ?? '').includes(search)
      )
      .sort((a, b) => {
        if (sortBy === 'i_owe') return b.outstandingPayablePrincipalPaise - a.outstandingPayablePrincipalPaise;
        if (sortBy === 'owe_me') return b.outstandingReceivablePrincipalPaise - a.outstandingReceivablePrincipalPaise;
        return a.person.full_name.localeCompare(b.person.full_name);
      });
  }, [data, search, statusFilter, sortBy]);

  return (
    <AppShell
      title="People"
      subtitle="See how much you owe each person and how much each person owes you"
      actions={
        <Button variant="emerald" size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Person
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-[var(--text-muted)]" />
            <Input
              className="pl-9"
              placeholder="Search by name or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="sm:w-40"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </Select>
          <Select
            className="sm:w-48"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'owe_me' | 'i_owe')}
          >
            <option value="name">Sort: Name</option>
            <option value="owe_me">Sort: Owes Me Most</option>
            <option value="i_owe">Sort: I Owe Most</option>
          </Select>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-48" />
            ))}
          </div>
        ) : error ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No people added yet"
            description="Add friends or contacts you take money from or give money to."
            action={
              <Button variant="emerald" size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add First Person
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((item) => {
              const iNeedToGive =
                item.outstandingPayablePrincipalPaise + item.pendingInterestPayablePaise;
              const needsToGiveMe =
                item.outstandingReceivablePrincipalPaise + item.pendingInterestReceivablePaise;

              return (
                <Card key={item.person.id} className="hover:border-slate-300 dark:hover:border-slate-700">
                  <CardContent className="pt-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/people/${item.person.id}`}
                          className="font-semibold text-base hover:text-[#10B981] transition-colors"
                        >
                          {item.person.full_name}
                        </Link>
                        <div className="text-xs text-[var(--text-muted)]">
                          {item.person.relationship_category} • Last activity:{' '}
                          {formatDisplayDate(item.lastTransactionDate)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Badge variant={item.person.status === 'active' ? 'emerald' : 'neutral'}>
                          {item.person.status}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => openEdit(item.person)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] text-[var(--text-muted)] cursor-pointer"
                          aria-label="Edit person"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleArchive(item.person)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] text-[var(--text-muted)] cursor-pointer"
                          aria-label="Archive person"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Plain-English Net Statements (Never silently offset!) */}
                    <div className="space-y-1.5">
                      {iNeedToGive > 0 && (
                        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2 text-xs font-medium text-[#EF4444]">
                          I need to give {item.person.full_name} {formatINR(iNeedToGive)}
                        </div>
                      )}
                      {needsToGiveMe > 0 && (
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-xs font-medium text-[#10B981]">
                          {item.person.full_name} needs to give me {formatINR(needsToGiveMe)}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                      <div>
                        <div className="text-[var(--text-muted)]">Money I Took</div>
                        <div className="font-semibold tabular-nums">{formatINR(item.totalBorrowedPaise)}</div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Money I Gave</div>
                        <div className="font-semibold tabular-nums">{formatINR(item.totalLentPaise)}</div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Money Returned</div>
                        <div className="font-medium tabular-nums">{formatINR(item.moneyReturnedPaise)}</div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Received Back</div>
                        <div className="font-medium tabular-nums">{formatINR(item.moneyReceivedBackPaise)}</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-[var(--text-muted)]">
                        {item.nextPaymentDate ? `Next due: ${formatDisplayDate(item.nextPaymentDate)}` : 'No fixed due date'}
                      </span>
                      <Link
                        href={`/people/${item.person.id}`}
                        className="font-medium text-[#10B981] hover:underline"
                      >
                        Open profile →
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Person' : 'Add New Person'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <Label>Full Name *</Label>
            <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Phone (Optional)</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <Label>Category</Label>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as RelationshipCategory)}
              >
                <option value="friend">Friend</option>
                <option value="family">Family</option>
                <option value="colleague">Colleague</option>
                <option value="business">Business</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Address (Optional)</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={saving}>
              {saving ? 'Saving...' : 'Save Person'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

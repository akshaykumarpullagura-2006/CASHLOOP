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
import { Bell, Check, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export default function RemindersPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(todayIST());
  const [daysBefore, setDaysBefore] = useState('1');
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          due_date: dueDate,
          days_before: Number(daysBefore),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create reminder');
      toast.success('Reminder scheduled');
      setOpen(false);
      setTitle('');
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const toggleDone = async (id: string, isCompleted: boolean) => {
    await fetch(`/api/reminders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_completed: !isCompleted }),
    });
    refresh();
  };

  const remove = async (id: string) => {
    await fetch(`/api/reminders/${id}`, { method: 'DELETE' });
    toast.success('Reminder deleted');
    refresh();
  };

  return (
    <AppShell
      title="Reminders & Alerts"
      subtitle="Owner-only due date alerts (no automated messages are ever sent to contacts)"
      actions={
        <Button variant="emerald" size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New Reminder
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-xs text-[var(--text-muted)] flex items-start gap-2.5">
          <Bell className="h-4 w-4 text-[#10B981] shrink-0 mt-0.5" />
          <span>
            In-app reminders work across all devices. Browser Web Push notifications require explicit
            permission and vary on iOS Safari (requires installing CashLoop to Home Screen as a PWA).
          </span>
        </div>

        {loading ? (
          <Skeleton className="h-48" />
        ) : error ? (
          <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
        ) : (
          <Card>
            <CardHeader><CardTitle>Scheduled Reminders</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(data?.reminders ?? []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No reminders yet.</p>
              ) : (
                (data?.reminders ?? []).map((rem) => (
                  <div key={rem.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                    <div className={rem.is_completed ? 'line-through opacity-60' : ''}>
                      <div className="font-semibold">{rem.title}</div>
                      <div className="text-[var(--text-muted)]">
                        Due {formatDisplayDate(rem.due_date)} • {rem.days_before === 0 ? 'On due date' : `${rem.days_before}d before`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={rem.is_completed ? 'emerald' : 'amber'}>
                        {rem.is_completed ? 'Done' : 'Active'}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => toggleDone(rem.id, rem.is_completed)}
                        className="p-1.5 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                        aria-label="Toggle completed"
                      >
                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(rem.id)}
                        className="p-1.5 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                        aria-label="Delete reminder"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Custom Reminder">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <Label>Reminder Title *</Label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Follow up with Rahul on interest" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Due Date *</Label>
              <Input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <Label>Notify</Label>
              <Select value={daysBefore} onChange={(e) => setDaysBefore(e.target.value)}>
                <option value="0">On the due date</option>
                <option value="1">1 day before</option>
                <option value="3">3 days before</option>
                <option value="7">7 days before</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald" disabled={saving}>
              {saving ? 'Saving...' : 'Save Reminder'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

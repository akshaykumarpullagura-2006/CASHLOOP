'use client';

import React, { useState, useMemo } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Skeleton } from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { formatDisplayDate, todayIST, addDays, compareDates } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';

type ViewMode = 'month' | 'week' | 'day' | 'agenda';

export default function CalendarPage() {
  const { data, loading, error } = useWorkspace();
  const [view, setView] = useState<ViewMode>('agenda');
  const today = data?.asOfDate ?? todayIST();

  const events = useMemo(() => {
    const items: Array<{
      id: string;
      date: string;
      title: string;
      amountPaise?: number;
      tone: 'emerald' | 'red' | 'amber' | 'neutral';
    }> = [];

    for (const l of data?.loans ?? []) {
      if (l.loan.status === 'closed' || !l.loan.due_date) continue;
      items.push({
        id: l.loan.id,
        date: l.loan.due_date,
        title: `${l.loan.direction === 'lending' ? 'Collection Due' : 'Repayment Due'}: ${l.person?.full_name} (${l.loan.agreement_code})`,
        amountPaise: l.totalDuePaise,
        tone: l.isOverdue ? 'red' : l.loan.direction === 'lending' ? 'emerald' : 'amber',
      });
    }

    for (const r of data?.repaymentRequests ?? []) {
      if (r.status === 'completed' || r.status === 'cancelled') continue;
      const p = data?.people.find((x) => x.id === r.person_id);
      items.push({
        id: r.id,
        date: r.expected_payment_date,
        title: `Repayment Request: ${p?.full_name ?? 'Lender'}`,
        amountPaise: r.requested_paise - r.paid_paise,
        tone: 'red',
      });
    }

    for (const rem of data?.reminders ?? []) {
      if (rem.is_completed) continue;
      items.push({
        id: rem.id,
        date: rem.due_date,
        title: `Reminder: ${rem.title}`,
        tone: 'neutral',
      });
    }

    return items.sort((a, b) => compareDates(a.date, b.date));
  }, [data]);

  const visibleEvents = useMemo(() => {
    if (view === 'day') return events.filter((e) => e.date === today);
    if (view === 'week') return events.filter((e) => compareDates(e.date, today) >= 0 && compareDates(e.date, addDays(today, 7)) <= 0);
    if (view === 'month') return events.filter((e) => e.date.slice(0, 7) === today.slice(0, 7));
    return events;
  }, [events, view, today]);

  return (
    <AppShell
      title="Financial Calendar"
      subtitle="Due dates, collections, repayment requests, and custom reminders"
      actions={
        <div className="flex gap-1">
          {(['day', 'week', 'month', 'agenda'] as ViewMode[]).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? 'primary' : 'outline'}
              onClick={() => setView(v)}
            >
              {v.charAt(0).toUpperCase() + v.slice(1)}
            </Button>
          ))}
        </div>
      }
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{view.toUpperCase()} VIEW ({visibleEvents.length} events)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {visibleEvents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No scheduled obligations in this view.</p>
            ) : (
              visibleEvents.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                  <div className="flex items-center gap-3">
                    <Badge variant={ev.tone}>{formatDisplayDate(ev.date)}</Badge>
                    <span className="font-medium">{ev.title}</span>
                  </div>
                  {ev.amountPaise !== undefined && (
                    <span className="font-semibold tabular-nums">{formatINR(ev.amountPaise)}</span>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </AppShell>
  );
}

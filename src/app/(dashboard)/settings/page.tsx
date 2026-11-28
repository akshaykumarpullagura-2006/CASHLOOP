'use client';

import React, { useState, useEffect } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Skeleton,
} from '@/components/ui/primitives';
import { useWorkspace } from '@/hooks/useWorkspace';
import { Download, Upload } from 'lucide-react';
import { toast } from 'sonner';

export default function SettingsPage() {
  const { data, loading, error, refresh } = useWorkspace();
  const [minReserveRupees, setMinReserveRupees] = useState('0');
  const [safetyMargin, setSafetyMargin] = useState('20');
  const [defaultFreq, setDefaultFreq] = useState('monthly');
  const [defaultMethod, setDefaultMethod] = useState('reducing_balance');
  const [defaultAllocation, setDefaultAllocation] = useState('interest_first');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.settings) {
      setMinReserveRupees(String(data.settings.minimum_cash_reserve_paise / 100));
      setSafetyMargin(String(data.settings.safety_margin_percent));
      setDefaultFreq(data.settings.default_interest_frequency);
      setDefaultMethod(data.settings.default_interest_method);
      setDefaultAllocation(data.settings.default_payment_allocation);
    }
  }, [data?.settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          minimum_cash_reserve_rupees: Number(minReserveRupees),
          safety_margin_percent: Number(safetyMargin),
          default_interest_frequency: defaultFreq,
          default_interest_method: defaultMethod,
          default_payment_allocation: defaultAllocation,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update settings');
      toast.success('Settings saved');
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleValidateBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch('/api/backup/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Invalid backup file');
      toast.success(
        `Backup valid: ${result.summary.people} people, ${result.summary.loans} loans, ${result.summary.transactions} transactions`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to validate backup');
    }
  };

  return (
    <AppShell
      title="Settings & Backup"
      subtitle="Financial defaults, cash reserve thresholds, and data export/recovery"
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error}</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader><CardTitle>Financial & Risk Preferences</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <Label>Currency</Label>
                    <Input disabled value="INR (₹)" />
                  </div>
                  <div>
                    <Label>Timezone</Label>
                    <Input disabled value="Asia/Kolkata (DD/MM/YYYY)" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Minimum Cash Reserve (INR)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={minReserveRupees}
                      onChange={(e) => setMinReserveRupees(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Reserve Safety Margin (%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={safetyMargin}
                      onChange={(e) => setSafetyMargin(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <Label>Default Interest Frequency</Label>
                  <Select value={defaultFreq} onChange={(e) => setDefaultFreq(e.target.value)}>
                    <option value="monthly">Monthly</option>
                    <option value="daily">Daily</option>
                    <option value="annual">Annual</option>
                    <option value="fixed">Fixed</option>
                    <option value="interest_free">Interest-Free</option>
                  </Select>
                </div>
                <div>
                  <Label>Default Interest Method</Label>
                  <Select value={defaultMethod} onChange={(e) => setDefaultMethod(e.target.value)}>
                    <option value="reducing_balance">Simple Interest on Reducing Principal</option>
                    <option value="original_principal">Simple Interest on Original Principal</option>
                    <option value="fixed_amount">Fixed Amount</option>
                  </Select>
                </div>
                <div>
                  <Label>Default Payment Allocation</Label>
                  <Select value={defaultAllocation} onChange={(e) => setDefaultAllocation(e.target.value)}>
                    <option value="interest_first">Interest First</option>
                    <option value="principal_first">Principal First</option>
                    <option value="manual">Manual Split</option>
                  </Select>
                </div>
                <Button type="submit" variant="emerald" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Settings'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Backup & Data Recovery</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-xs">
              <p className="text-[var(--text-muted)]">
                Export your entire CashLoop dataset in versioned JSON format with balance checksums.
                Automated daily database snapshots depend on your Supabase plan; manual JSON exports
                are always available here.
              </p>

              <div className="flex flex-wrap gap-3">
                <a href="/api/backup/export">
                  <Button type="button" variant="primary" size="sm">
                    <Download className="h-4 w-4" />
                    Download Full JSON Backup
                  </Button>
                </a>

                <label className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium cursor-pointer hover:bg-[var(--bg-muted)]">
                  <Upload className="h-4 w-4" />
                  <span>Validate Backup JSON</span>
                  <input type="file" accept=".json" className="hidden" onChange={handleValidateBackup} />
                </label>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

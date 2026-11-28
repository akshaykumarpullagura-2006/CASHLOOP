'use client';

import React, { useState } from 'react';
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
import {
  buildReportData,
  downloadReportCSV,
  downloadReportExcel,
  downloadReportPDF,
  type ReportType,
} from '@/lib/exports/reports';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';

const REPORT_OPTIONS: Array<{ value: ReportType; label: string }> = [
  { value: 'complete_summary', label: 'Complete Financial Summary' },
  { value: 'borrowing_report', label: 'Borrowing Report' },
  { value: 'lending_report', label: 'Lending Report' },
  { value: 'person_statement', label: 'Person-Wise Statement' },
  { value: 'loan_statement', label: 'Loan-Wise Statement' },
  { value: 'transaction_statement', label: 'Transaction Statement' },
  { value: 'outstanding_payable', label: 'Outstanding Payable Report' },
  { value: 'outstanding_receivable', label: 'Outstanding Receivable Report' },
  { value: 'interest_income', label: 'Interest Income Report' },
  { value: 'interest_expense', label: 'Interest Expense Report' },
  { value: 'profit_and_loss', label: 'Profit and Loss Report' },
  { value: 'cash_flow', label: 'Cash Flow Projection Report' },
  { value: 'overdue_payments', label: 'Overdue Payments Report' },
  { value: 'money_rotation', label: 'Money Rotation Report' },
  { value: 'emergency_repayment', label: 'Emergency Repayment Report' },
];

export default function ReportsPage() {
  const { data, loading, error } = useWorkspace();
  const [reportType, setReportType] = useState<ReportType>('complete_summary');
  const [personId, setPersonId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const built = data
    ? buildReportData(reportType, data, { personId: personId || undefined, startDate, endDate })
    : null;

  return (
    <AppShell
      title="Reports & Analytics"
      subtitle="Export audit-ready financial reports to PDF, Excel, or CSV"
    >
      {loading ? (
        <Skeleton className="h-64" />
      ) : error || !built ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-500">{error ?? 'No data'}</CardContent></Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <Label>Report Type</Label>
                <Select value={reportType} onChange={(e) => setReportType(e.target.value as ReportType)}>
                  {REPORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Person Filter (Optional)</Label>
                <Select value={personId} onChange={(e) => setPersonId(e.target.value)}>
                  <option value="">All People</option>
                  {(data?.people ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.full_name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Start Date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div>
                <Label>End Date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{built.title}</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => downloadReportCSV(built)}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button size="sm" variant="outline" onClick={() => downloadReportExcel(built)}>
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
                </Button>
                <Button size="sm" variant="emerald" onClick={() => downloadReportPDF(built)}>
                  <FileText className="h-3.5 w-3.5" /> PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                    {built.columns.map((c) => (
                      <th key={c} className="py-2 pr-3">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {built.rows.map((row, idx) => (
                    <tr key={idx} className="border-b border-[var(--border-subtle)]/60">
                      {row.map((cell, ci) => (
                        <td key={ci} className="py-2 pr-3 tabular-nums">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

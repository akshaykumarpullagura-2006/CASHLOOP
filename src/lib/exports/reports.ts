import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import { formatDisplayDate, todayIST } from '@/lib/date';
import { formatINR } from '@/lib/finance/money';
import type { WorkspaceData } from '@/hooks/useWorkspace';

export type ReportType =
  | 'complete_summary'
  | 'borrowing_report'
  | 'lending_report'
  | 'person_statement'
  | 'loan_statement'
  | 'transaction_statement'
  | 'outstanding_payable'
  | 'outstanding_receivable'
  | 'interest_income'
  | 'interest_expense'
  | 'profit_and_loss'
  | 'cash_flow'
  | 'overdue_payments'
  | 'money_rotation'
  | 'emergency_repayment';

export interface BuiltReport {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  totalsLine?: string;
}

export function buildReportData(
  type: ReportType,
  data: WorkspaceData,
  filters?: { personId?: string; startDate?: string; endDate?: string }
): BuiltReport {
  const start = filters?.startDate || '1900-01-01';
  const end = filters?.endDate || '2999-12-31';

  switch (type) {
    case 'complete_summary':
      return {
        title: 'Complete Financial Summary',
        columns: ['Metric', 'Amount (INR)'],
        rows: [
          ['Current Available Cash', formatINR(data.metrics.currentAvailableCashPaise)],
          ['Outstanding Borrowed Principal', formatINR(data.metrics.totalOutstandingBorrowedPrincipalPaise)],
          ['Outstanding Lent Principal', formatINR(data.metrics.totalOutstandingLentPrincipalPaise)],
          ['Total Payable (Principal + Interest)', formatINR(data.metrics.totalAmountPayablePaise)],
          ['Total Receivable (Principal + Interest)', formatINR(data.metrics.totalAmountReceivablePaise)],
          ['Realized Interest Profit', formatINR(data.metrics.actualRealizedProfitPaise)],
          ['Expected Interest Profit', formatINR(data.metrics.expectedInterestProfitPaise)],
          ['Net Financial Position', formatINR(data.metrics.netFinancialPositionPaise)],
        ],
      };

    case 'borrowing_report':
    case 'outstanding_payable': {
      const list = data.loans.filter(
        (l) =>
          l.loan.direction === 'borrowing' &&
          (type === 'borrowing_report' || l.loan.status !== 'closed')
      );
      return {
        title: type === 'borrowing_report' ? 'Borrowing Report' : 'Outstanding Payable Report',
        columns: ['Code', 'Lender', 'Date', 'Due Date', 'Original', 'Remaining', 'Unpaid Interest', 'Status'],
        rows: list.map((l) => [
          l.loan.agreement_code,
          l.person?.full_name ?? '',
          formatDisplayDate(l.loan.agreement_date),
          formatDisplayDate(l.loan.due_date),
          formatINR(l.loan.principal_paise),
          formatINR(l.remainingPrincipalPaise),
          formatINR(l.unpaidInterestPaise),
          l.isOverdue ? 'Overdue' : l.loan.status,
        ]),
      };
    }

    case 'lending_report':
    case 'outstanding_receivable': {
      const list = data.loans.filter(
        (l) =>
          l.loan.direction === 'lending' &&
          (type === 'lending_report' || l.loan.status !== 'closed')
      );
      return {
        title: type === 'lending_report' ? 'Lending Report' : 'Outstanding Receivable Report',
        columns: ['Code', 'Borrower', 'Date', 'Return Date', 'Original', 'Remaining', 'Unpaid Interest', 'Status'],
        rows: list.map((l) => [
          l.loan.agreement_code,
          l.person?.full_name ?? '',
          formatDisplayDate(l.loan.agreement_date),
          formatDisplayDate(l.loan.due_date),
          formatINR(l.loan.principal_paise),
          formatINR(l.remainingPrincipalPaise),
          formatINR(l.unpaidInterestPaise),
          l.isOverdue ? 'Overdue' : l.loan.status,
        ]),
      };
    }

    case 'person_statement':
      return {
        title: 'Person-Wise Financial Statement',
        columns: ['Code', 'Name', 'Borrowed', 'Lent', 'Payable', 'Receivable', 'Int. Paid', 'Int. Recv'],
        rows: data.personSummaries
          .filter((p) => !filters?.personId || p.person.id === filters.personId)
          .map((p) => [
            p.person.person_code,
            p.person.full_name,
            formatINR(p.totalBorrowedPaise),
            formatINR(p.totalLentPaise),
            formatINR(p.outstandingPayablePrincipalPaise),
            formatINR(p.outstandingReceivablePrincipalPaise),
            formatINR(p.interestPaidPaise),
            formatINR(p.interestReceivedPaise),
          ]),
      };

    case 'loan_statement':
      return {
        title: 'Loan-Wise Statement',
        columns: ['Code', 'Direction', 'Person', 'Principal', 'Remaining', 'Accrued Int.', 'Paid Int.', 'Unpaid Int.'],
        rows: data.loans.map((l) => [
          l.loan.agreement_code,
          l.loan.direction,
          l.person?.full_name ?? '',
          formatINR(l.loan.principal_paise),
          formatINR(l.remainingPrincipalPaise),
          formatINR(l.interest.totalAccruedPaise),
          formatINR(l.interest.paidInterestPaise),
          formatINR(l.unpaidInterestPaise),
        ]),
      };

    case 'transaction_statement':
      return {
        title: 'Transaction Statement',
        columns: ['Date', 'Category', 'Principal', 'Interest', 'Total', 'Method', 'Reversed'],
        rows: data.transactions
          .filter((t) => {
            const d = t.transaction_date.slice(0, 10);
            return d >= start && d <= end;
          })
          .map((t) => [
            formatDisplayDate(t.transaction_date),
            t.category.replace(/_/g, ' '),
            formatINR(t.principal_component_paise),
            formatINR(t.interest_component_paise),
            formatINR(t.total_amount_paise),
            t.payment_method,
            t.is_reversed ? 'Yes' : 'No',
          ]),
      };

    case 'interest_income':
    case 'interest_expense': {
      const dir = type === 'interest_income' ? 'lending' : 'borrowing';
      return {
        title: type === 'interest_income' ? 'Interest Income Report' : 'Interest Expense Report',
        columns: ['Loan', 'Person', 'Accrued', 'Paid/Collected', 'Unpaid'],
        rows: data.loans
          .filter((l) => l.loan.direction === dir)
          .map((l) => [
            l.loan.agreement_code,
            l.person?.full_name ?? '',
            formatINR(l.interest.totalAccruedPaise),
            formatINR(l.interest.paidInterestPaise),
            formatINR(l.unpaidInterestPaise),
          ]),
      };
    }

    case 'profit_and_loss':
      return {
        title: 'Profit and Loss Report',
        columns: ['Line Item', 'Amount (INR)'],
        rows: [
          ['Interest Received', formatINR(data.profit.interestReceivedPaise)],
          ['Interest Paid', formatINR(data.profit.interestPaidPaise)],
          ['Lending Expenses', formatINR(data.profit.lendingExpensesPaise)],
          ['Realized Interest Profit', formatINR(data.profit.realizedInterestProfitPaise)],
          ['Recorded Principal Losses', formatINR(data.profit.principalLossesPaise)],
          ['Net Profit After Losses', formatINR(data.profit.netProfitAfterLossesPaise)],
        ],
      };

    case 'cash_flow':
      return {
        title: 'Cash Flow Projection Report',
        columns: ['Horizon', 'Target Date', 'Confirmed Cash', 'Scheduled', 'Conservative', 'No Collections'],
        rows: data.projections.map((p) => [
          `${p.horizonDays} days`,
          formatDisplayDate(p.targetDate),
          formatINR(p.confirmedCashPaise),
          formatINR(p.scheduledCollectionsPaise),
          formatINR(p.conservativeCollectionsPaise),
          formatINR(p.noAdditionalCollectionsPaise),
        ]),
      };

    case 'overdue_payments':
      return {
        title: 'Overdue Payments Report',
        columns: ['Code', 'Direction', 'Person', 'Due Date', 'Total Overdue'],
        rows: data.loans
          .filter((l) => l.isOverdue)
          .map((l) => [
            l.loan.agreement_code,
            l.loan.direction,
            l.person?.full_name ?? '',
            formatDisplayDate(l.loan.due_date),
            formatINR(l.totalDuePaise),
          ]),
      };

    case 'money_rotation':
      return {
        title: 'Money Rotation Report',
        columns: ['Lending Loan', 'Source Type', 'Source Loan', 'Allocated Amount'],
        rows: data.fundingAllocations.map((fa) => [
          fa.lending_loan_id,
          fa.source_type,
          fa.source_loan_id ?? 'Own Cash',
          formatINR(fa.allocated_paise),
        ]),
      };

    case 'emergency_repayment':
      return {
        title: 'Emergency Repayment Requests Report',
        columns: ['Request Date', 'Expected Date', 'Priority', 'Requested', 'Paid', 'Status'],
        rows: data.repaymentRequests.map((r) => [
          formatDisplayDate(r.request_date),
          formatDisplayDate(r.expected_payment_date),
          r.priority,
          formatINR(r.requested_paise),
          formatINR(r.paid_paise),
          r.status,
        ]),
      };
  }
}

export function downloadReportCSV(report: BuiltReport) {
  const meta = [
    [`CashLoop — ${report.title}`],
    [`Generated: ${formatDisplayDate(todayIST())} | Currency: INR | Timezone: Asia/Kolkata`],
    [],
    report.columns,
    ...report.rows,
  ];
  const csv = meta.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.title.toLowerCase().replace(/\s+/g, '-')}-${todayIST()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadReportPDF(report: BuiltReport) {
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text(`CashLoop — ${report.title}`, 14, 16);
  doc.setFontSize(9);
  doc.text(`Generated: ${formatDisplayDate(todayIST())} | Currency: INR (Asia/Kolkata)`, 14, 22);
  autoTable(doc, {
    startY: 28,
    head: [report.columns],
    body: report.rows,
    styles: { fontSize: 8 },
  });
  doc.save(`${report.title.toLowerCase().replace(/\s+/g, '-')}-${todayIST()}.pdf`);
}

export async function downloadReportExcel(report: BuiltReport) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Report');
  ws.addRow([`CashLoop — ${report.title}`]);
  ws.addRow([`Generated: ${formatDisplayDate(todayIST())} | Currency: INR`]);
  ws.addRow([]);
  ws.addRow(report.columns);
  for (const row of report.rows) {
    ws.addRow(row);
  }
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.title.toLowerCase().replace(/\s+/g, '-')}-${todayIST()}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

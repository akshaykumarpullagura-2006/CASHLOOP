import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    const backup = {
      schemaVersion: '1.0.0',
      application: 'CashLoop',
      exportedAt: new Date().toISOString(),
      currency: ws.settings?.currency ?? 'INR',
      timezone: ws.settings?.timezone ?? 'Asia/Kolkata',
      data: {
        settings: ws.settings,
        people: ws.people,
        financial_accounts: ws.accounts,
        loan_agreements: ws.loans.map((l) => l.loan),
        transactions: ws.transactions,
        payment_allocations: ws.paymentAllocations,
        funding_allocations: ws.fundingAllocations,
        repayment_requests: ws.repaymentRequests,
        reminders: ws.reminders,
        financial_adjustments: ws.adjustments,
      },
      checksumSummary: {
        peopleCount: ws.people.length,
        accountsCount: ws.accounts.length,
        loansCount: ws.loans.length,
        transactionsCount: ws.transactions.length,
        totalAvailableCashPaise: ws.metrics.currentAvailableCashPaise,
      },
    };

    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="cashloop-backup-${ws.asOfDate}.json"`,
      },
    });
  });
}

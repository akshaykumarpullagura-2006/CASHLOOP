import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withOwnerAuth } from '@/lib/api/helpers';

const backupPayloadSchema = z.object({
  schemaVersion: z.string(),
  application: z.literal('CashLoop'),
  data: z.object({
    people: z.array(z.record(z.string(), z.unknown())).default([]),
    financial_accounts: z.array(z.record(z.string(), z.unknown())).default([]),
    loan_agreements: z.array(z.record(z.string(), z.unknown())).default([]),
    transactions: z.array(z.record(z.string(), z.unknown())).default([]),
  }),
});

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = backupPayloadSchema.parse(body);

    // Validate duplicate idempotency keys in transactions
    const seenKeys = new Set<string>();
    for (const tx of parsed.data.transactions) {
      const key = String(tx.idempotency_key ?? '');
      if (key && seenKeys.has(key)) {
        throw new Error(`Duplicate transaction idempotency_key detected in backup: ${key}`);
      }
      if (key) seenKeys.add(key);
    }

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'BACKUP_VALIDATED',
      entity_type: 'backup',
      new_values: {
        schemaVersion: parsed.schemaVersion,
        people: parsed.data.people.length,
        accounts: parsed.data.financial_accounts.length,
        loans: parsed.data.loan_agreements.length,
        transactions: parsed.data.transactions.length,
      },
    });

    return NextResponse.json({
      valid: true,
      summary: {
        people: parsed.data.people.length,
        accounts: parsed.data.financial_accounts.length,
        loans: parsed.data.loan_agreements.length,
        transactions: parsed.data.transactions.length,
      },
    });
  });
}

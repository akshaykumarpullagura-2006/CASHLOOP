import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { repaymentRequestSchema } from '@/lib/validators/finance';

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({ repaymentRequests: ws.repaymentRequests });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = repaymentRequestSchema.parse(body);

    const { data, error } = await supabase
      .from('repayment_requests')
      .insert({
        owner_id: user.id,
        person_id: parsed.person_id,
        loan_agreement_id: parsed.loan_agreement_id,
        requested_paise: rupeesToPaise(parsed.requested_rupees),
        principal_component_paise: rupeesToPaise(parsed.principal_component_rupees),
        interest_component_paise: rupeesToPaise(parsed.interest_component_rupees),
        request_date: parsed.request_date,
        expected_payment_date: parsed.expected_payment_date,
        priority: parsed.priority,
        status: 'pending',
        notes: parsed.notes || null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ repaymentRequest: data }, { status: 201 });
  });
}

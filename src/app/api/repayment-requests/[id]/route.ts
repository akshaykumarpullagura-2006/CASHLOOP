import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withOwnerAuth } from '@/lib/api/helpers';
import { rupeesToPaise } from '@/lib/finance/money';

const updateRequestSchema = z.object({
  status: z.enum(['pending', 'partially_paid', 'scheduled', 'completed', 'cancelled', 'overdue']).optional(),
  paid_rupees: z.coerce.number().min(0).optional(),
  expected_payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  notes: z.string().max(1000).optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateRequestSchema.parse(body);

    const payload: Record<string, unknown> = { ...parsed };
    if (parsed.paid_rupees !== undefined) {
      payload.paid_paise = rupeesToPaise(parsed.paid_rupees);
      delete payload.paid_rupees;
    }

    const { data, error } = await supabase
      .from('repayment_requests')
      .update(payload)
      .eq('id', id)
      .eq('owner_id', user.id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ repaymentRequest: data });
  });
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withOwnerAuth } from '@/lib/api/helpers';
import { percentToBps, rupeesToPaise } from '@/lib/finance/money';

const editLoanSchema = z.object({
  agreement_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  repayment_type: z.enum(['fixed_date', 'on_demand', 'installment']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  interest_frequency: z.enum(['daily', 'monthly', 'annual', 'fixed', 'interest_free']),
  interest_calculation_method: z.enum(['reducing_balance', 'original_principal', 'fixed_amount']),
  interest_rate_percent: z.coerce.number().min(0).max(500).default(0),
  fixed_interest_rupees: z.coerce.number().min(0).default(0),
  monthly_billing_rule: z
    .enum(['calendar_month', 'anniversary', 'prorated', 'full_month'])
    .default('anniversary'),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = editLoanSchema.parse(body);

    const { data: loan, error: loanErr } = await supabase
      .from('loan_agreements')
      .update({
        agreement_date: parsed.agreement_date,
        repayment_type: parsed.repayment_type,
        due_date: parsed.repayment_type === 'on_demand' ? null : parsed.due_date || null,
        notes: parsed.notes || null,
      })
      .eq('id', id)
      .eq('owner_id', user.id)
      .select()
      .single();

    if (loanErr) throw new Error(loanErr.message);

    const { error: termsErr } = await supabase
      .from('interest_terms')
      .update({
        frequency: parsed.interest_frequency,
        calculation_method: parsed.interest_calculation_method,
        rate_bps: percentToBps(parsed.interest_rate_percent),
        fixed_interest_paise: rupeesToPaise(parsed.fixed_interest_rupees),
        monthly_billing_rule: parsed.monthly_billing_rule,
        interest_start_date: parsed.agreement_date,
      })
      .eq('loan_agreement_id', id)
      .eq('owner_id', user.id);

    if (termsErr) throw new Error(termsErr.message);

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'UPDATE_LOAN_AGREEMENT',
      entity_type: 'loan_agreements',
      entity_id: id,
      new_values: parsed,
    });

    return NextResponse.json({ loan });
  });
}

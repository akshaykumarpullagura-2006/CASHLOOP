import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withOwnerAuth } from '@/lib/api/helpers';
import { rupeesToPaise } from '@/lib/finance/money';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';

const fundingSchema = z.object({
  lending_loan_id: z.string().uuid(),
  source_type: z.enum(['borrowing_loan', 'own_cash', 'reinvested_collection']),
  source_loan_id: z.string().uuid().optional().nullable(),
  allocated_rupees: z.coerce.number().positive(),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({ fundingAllocations: ws.fundingAllocations });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = fundingSchema.parse(body);

    const { data, error } = await supabase
      .from('funding_allocations')
      .insert({
        owner_id: user.id,
        lending_loan_id: parsed.lending_loan_id,
        source_type: parsed.source_type,
        source_loan_id: parsed.source_loan_id || null,
        allocated_paise: rupeesToPaise(parsed.allocated_rupees),
        notes: parsed.notes || null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ fundingAllocation: data }, { status: 201 });
  });
}

export async function DELETE(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) throw new Error('Missing id');

    const { error } = await supabase
      .from('funding_allocations')
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id);

    if (error) throw new Error(error.message);
    return NextResponse.json({ deleted: true });
  });
}

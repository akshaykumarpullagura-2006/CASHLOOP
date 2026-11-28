import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { personSchema } from '@/lib/validators/finance';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({ people: ws.personSummaries });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = personSchema.parse(body);

    const { count } = await supabase
      .from('people')
      .select('*', { count: 'exact', head: true })
      .eq('owner_id', user.id);

    const personCode = `PER-${String((count ?? 0) + 1).padStart(4, '0')}`;

    const { data, error } = await supabase
      .from('people')
      .insert({
        owner_id: user.id,
        person_code: personCode,
        ...parsed,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'CREATE_PERSON',
      entity_type: 'people',
      entity_id: data.id,
      new_values: data,
    });

    return NextResponse.json({ person: data }, { status: 201 });
  });
}

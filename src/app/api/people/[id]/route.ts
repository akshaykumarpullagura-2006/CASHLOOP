import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { personSchema } from '@/lib/validators/finance';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const body = await request.json();

    if (body.status === 'archived' || body.status === 'active') {
      const { data, error } = await supabase
        .from('people')
        .update({ status: body.status })
        .eq('id', id)
        .eq('owner_id', user.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ person: data });
    }

    const parsed = personSchema.partial().parse(body);
    const { data, error } = await supabase
      .from('people')
      .update(parsed)
      .eq('id', id)
      .eq('owner_id', user.id)
      .select()
      .single();

    if (error) throw new Error(error.message);

    await supabase.from('audit_logs').insert({
      owner_id: user.id,
      action: 'UPDATE_PERSON',
      entity_type: 'people',
      entity_id: id,
      new_values: parsed,
    });

    return NextResponse.json({ person: data });
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const { error } = await supabase
      .from('people')
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id);

    if (error) throw new Error(error.message);
    return NextResponse.json({ deleted: true });
  });
}

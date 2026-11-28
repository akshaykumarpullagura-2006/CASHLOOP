import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const body = await request.json();
    const { data, error } = await supabase
      .from('reminders')
      .update({ is_completed: Boolean(body.is_completed) })
      .eq('id', id)
      .eq('owner_id', user.id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ reminder: data });
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const { id } = await context.params;
    const { error } = await supabase
      .from('reminders')
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id);

    if (error) throw new Error(error.message);
    return NextResponse.json({ deleted: true });
  });
}

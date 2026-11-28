import { NextResponse } from 'next/server';
import { withOwnerAuth } from '@/lib/api/helpers';
import { addDays } from '@/lib/date';
import { loadOwnerWorkspace } from '@/lib/finance/workspace';
import { reminderSchema } from '@/lib/validators/finance';

export async function GET() {
  return withOwnerAuth(async () => {
    const ws = await loadOwnerWorkspace();
    return NextResponse.json({
      reminders: ws.reminders,
      notifications: ws.notifications,
    });
  });
}

export async function POST(request: Request) {
  return withOwnerAuth(async ({ supabase, user }) => {
    const body = await request.json();
    const parsed = reminderSchema.parse(body);

    const remindDate = addDays(parsed.due_date, -parsed.days_before);

    const { data, error } = await supabase
      .from('reminders')
      .insert({
        owner_id: user.id,
        title: parsed.title,
        description: parsed.description || null,
        loan_agreement_id: parsed.loan_agreement_id || null,
        repayment_request_id: parsed.repayment_request_id || null,
        due_date: parsed.due_date,
        remind_at: `${remindDate}T09:00:00+05:30`,
        days_before: parsed.days_before,
        is_custom: true,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ reminder: data }, { status: 201 });
  });
}

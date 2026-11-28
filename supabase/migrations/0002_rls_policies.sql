-- CashLoop Row Level Security (RLS) Policies & Storage Security
-- Strictly single-owner private access. Every table is isolated to owner_id = auth.uid()
-- and verified against profiles.is_owner = TRUE.

CREATE OR REPLACE FUNCTION public.is_cashloop_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.is_owner = TRUE
    );
$$;

-- Enable RLS on all 19 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interest_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interest_accruals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funding_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repayment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.installment_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: owner can read and update their own profile
CREATE POLICY "Owner can view own profile" ON public.profiles
    FOR SELECT USING (id = auth.uid() AND is_owner = TRUE);

CREATE POLICY "Owner can update own profile" ON public.profiles
    FOR UPDATE USING (id = auth.uid() AND is_owner = TRUE)
    WITH CHECK (id = auth.uid() AND is_owner = TRUE);

-- Macro for standard owner_id tables
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOR tbl IN SELECT unnest(ARRAY[
        'application_settings', 'people', 'financial_accounts',
        'loan_agreements', 'interest_terms', 'interest_accruals',
        'transactions', 'payment_allocations', 'ledger_accounts',
        'ledger_entries', 'funding_allocations', 'repayment_requests',
        'installment_schedules', 'reminders', 'notifications',
        'financial_adjustments', 'attachments'
    ])
    LOOP
        EXECUTE format(
            'CREATE POLICY "Owner select %s" ON public.%I FOR SELECT USING (owner_id = auth.uid() AND public.is_cashloop_owner());
             CREATE POLICY "Owner insert %s" ON public.%I FOR INSERT WITH CHECK (owner_id = auth.uid() AND public.is_cashloop_owner());
             CREATE POLICY "Owner update %s" ON public.%I FOR UPDATE USING (owner_id = auth.uid() AND public.is_cashloop_owner()) WITH CHECK (owner_id = auth.uid() AND public.is_cashloop_owner());
             CREATE POLICY "Owner delete %s" ON public.%I FOR DELETE USING (owner_id = auth.uid() AND public.is_cashloop_owner());',
            tbl, tbl, tbl, tbl, tbl, tbl, tbl, tbl
        );
    END LOOP;
END;
$$;

-- Audit logs: append-only (select and insert only; no update/delete)
CREATE POLICY "Owner select audit_logs" ON public.audit_logs
    FOR SELECT USING (owner_id = auth.uid() AND public.is_cashloop_owner());

CREATE POLICY "Owner insert audit_logs" ON public.audit_logs
    FOR INSERT WITH CHECK (owner_id = auth.uid() AND public.is_cashloop_owner());

-- Private Storage Bucket for Attachments
INSERT INTO storage.buckets (id, name, public)
VALUES ('cashloop-attachments', 'cashloop-attachments', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Owner can manage private attachments" ON storage.objects
    FOR ALL
    USING (bucket_id = 'cashloop-attachments' AND auth.uid()::text = (storage.foldername(name))[1] AND public.is_cashloop_owner())
    WITH CHECK (bucket_id = 'cashloop-attachments' AND auth.uid()::text = (storage.foldername(name))[1] AND public.is_cashloop_owner());

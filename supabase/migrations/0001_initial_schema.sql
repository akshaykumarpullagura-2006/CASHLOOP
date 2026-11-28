-- CashLoop Initial PostgreSQL Schema (Supabase)
-- All monetary amounts are stored in integer paise (1 INR = 100 paise) using BIGINT.
-- Timezone defaults to Asia/Kolkata.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES (Single-owner profile linked to auth.users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL DEFAULT 'Owner',
    phone TEXT,
    avatar_url TEXT,
    is_owner BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. APPLICATION SETTINGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.application_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    currency TEXT NOT NULL DEFAULT 'INR',
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
    number_format TEXT NOT NULL DEFAULT 'en-IN',
    default_interest_frequency TEXT NOT NULL DEFAULT 'monthly'
        CHECK (default_interest_frequency IN ('daily', 'monthly', 'annual', 'fixed', 'interest_free')),
    default_interest_method TEXT NOT NULL DEFAULT 'reducing_balance'
        CHECK (default_interest_method IN ('reducing_balance', 'original_principal', 'fixed_amount')),
    default_monthly_billing_rule TEXT NOT NULL DEFAULT 'anniversary'
        CHECK (default_monthly_billing_rule IN ('calendar_month', 'anniversary', 'prorated', 'full_month')),
    default_payment_allocation TEXT NOT NULL DEFAULT 'interest_first'
        CHECK (default_payment_allocation IN ('interest_first', 'principal_first', 'manual')),
    minimum_cash_reserve_paise BIGINT NOT NULL DEFAULT 0 CHECK (minimum_cash_reserve_paise >= 0),
    safety_margin_percent INTEGER NOT NULL DEFAULT 20 CHECK (safety_margin_percent >= 0 AND safety_margin_percent <= 100),
    theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
    reminder_days_before INTEGER[] NOT NULL DEFAULT ARRAY[0, 1, 3, 7],
    email_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    push_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. PEOPLE (Contacts — can be both lender and borrower simultaneously)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.people (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    person_code TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT,
    avatar_url TEXT,
    address TEXT,
    notes TEXT,
    relationship_category TEXT NOT NULL DEFAULT 'friend'
        CHECK (relationship_category IN ('friend', 'family', 'colleague', 'business', 'other')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_id, person_code)
);

CREATE INDEX idx_people_owner_status ON public.people(owner_id, status);
CREATE INDEX idx_people_owner_name ON public.people(owner_id, full_name);

-- ============================================================================
-- 4. FINANCIAL ACCOUNTS (Cash, Bank, UPI-linked, Digital Wallet, Other)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.financial_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL
        CHECK (account_type IN ('cash_in_hand', 'bank_account', 'upi_linked', 'digital_wallet', 'other')),
    linked_bank_account_id UUID REFERENCES public.financial_accounts(id) ON DELETE SET NULL,
    include_in_total_cash BOOLEAN NOT NULL DEFAULT TRUE,
    opening_balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (opening_balance_paise >= 0),
    opening_balance_date DATE NOT NULL DEFAULT CURRENT_DATE,
    institution_name TEXT,
    account_number_last4 TEXT,
    upi_id TEXT,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_upi_not_double_counted CHECK (
        linked_bank_account_id IS NULL OR include_in_total_cash = FALSE
    )
);

CREATE INDEX idx_financial_accounts_owner ON public.financial_accounts(owner_id, is_active);

-- ============================================================================
-- 5. LOAN AGREEMENTS (Unified Borrowing & Lending Agreements)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.loan_agreements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    agreement_code TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('borrowing', 'lending')),
    person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
    principal_paise BIGINT NOT NULL CHECK (principal_paise > 0),
    agreement_date DATE NOT NULL,
    repayment_type TEXT NOT NULL
        CHECK (repayment_type IN ('fixed_date', 'on_demand', 'installment')),
    due_date DATE,
    interest_payment_schedule TEXT NOT NULL DEFAULT 'monthly'
        CHECK (interest_payment_schedule IN ('daily', 'weekly', 'monthly', 'at_maturity', 'on_demand', 'none')),
    preferred_account_id UUID REFERENCES public.financial_accounts(id) ON DELETE SET NULL,
    payment_method TEXT NOT NULL DEFAULT 'bank_transfer'
        CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'cheque', 'wallet', 'other')),
    reference_number TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'partially_settled', 'closed', 'overdue', 'defaulted', 'cancelled')),
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_id, agreement_code)
);

CREATE INDEX idx_loan_agreements_owner_dir_status ON public.loan_agreements(owner_id, direction, status);
CREATE INDEX idx_loan_agreements_person ON public.loan_agreements(owner_id, person_id);
CREATE INDEX idx_loan_agreements_due_date ON public.loan_agreements(owner_id, due_date) WHERE due_date IS NOT NULL;

-- ============================================================================
-- 6. INTEREST TERMS (Stored per loan agreement)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.interest_terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    loan_agreement_id UUID NOT NULL UNIQUE REFERENCES public.loan_agreements(id) ON DELETE CASCADE,
    frequency TEXT NOT NULL
        CHECK (frequency IN ('daily', 'monthly', 'annual', 'fixed', 'interest_free')),
    calculation_method TEXT NOT NULL
        CHECK (calculation_method IN ('reducing_balance', 'original_principal', 'fixed_amount')),
    -- Rate stored in basis points of 1% (e.g., 2.50% = 250; 100% = 10000) for exact integer math
    rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (rate_bps >= 0),
    fixed_interest_paise BIGINT NOT NULL DEFAULT 0 CHECK (fixed_interest_paise >= 0),
    monthly_billing_rule TEXT NOT NULL DEFAULT 'anniversary'
        CHECK (monthly_billing_rule IN ('calendar_month', 'anniversary', 'prorated', 'full_month')),
    annual_day_count INTEGER NOT NULL DEFAULT 365 CHECK (annual_day_count IN (360, 365, 366)),
    interest_start_date DATE NOT NULL,
    stop_interest_on_zero_principal BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. INTEREST ACCRUALS (Auditable accrued interest periods, waivers, adjustments)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.interest_accruals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    loan_agreement_id UUID NOT NULL REFERENCES public.loan_agreements(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    principal_base_paise BIGINT NOT NULL CHECK (principal_base_paise >= 0),
    accrued_paise BIGINT NOT NULL,
    entry_type TEXT NOT NULL DEFAULT 'accrual'
        CHECK (entry_type IN ('accrual', 'waiver', 'correction')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_accrual_dates CHECK (period_end >= period_start)
);

CREATE UNIQUE INDEX idx_interest_accruals_unique_period
    ON public.interest_accruals(loan_agreement_id, period_start, period_end)
    WHERE entry_type = 'accrual';

CREATE INDEX idx_interest_accruals_loan ON public.interest_accruals(owner_id, loan_agreement_id);

-- ============================================================================
-- 8. TRANSACTIONS (Authoritative financial events)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL,
    transaction_date TIMESTAMPTZ NOT NULL,
    category TEXT NOT NULL CHECK (category IN (
        'money_borrowed',
        'money_lent',
        'borrowed_principal_repaid',
        'lent_principal_collected',
        'interest_paid',
        'interest_received',
        'combined_repayment',
        'combined_collection',
        'personal_capital_contribution',
        'personal_withdrawal',
        'account_transfer',
        'financial_adjustment',
        'interest_waiver',
        'lending_expense',
        'principal_loss',
        'transaction_reversal'
    )),
    person_id UUID REFERENCES public.people(id) ON DELETE RESTRICT,
    loan_agreement_id UUID REFERENCES public.loan_agreements(id) ON DELETE RESTRICT,
    account_id UUID REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
    to_account_id UUID REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
    total_amount_paise BIGINT NOT NULL CHECK (total_amount_paise > 0),
    principal_component_paise BIGINT NOT NULL DEFAULT 0 CHECK (principal_component_paise >= 0),
    interest_component_paise BIGINT NOT NULL DEFAULT 0 CHECK (interest_component_paise >= 0),
    payment_method TEXT NOT NULL DEFAULT 'bank_transfer'
        CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'cheque', 'wallet', 'internal', 'other')),
    reference_number TEXT,
    notes TEXT,
    reversed_transaction_id UUID REFERENCES public.transactions(id) ON DELETE RESTRICT,
    is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_id, idempotency_key)
);

CREATE INDEX idx_transactions_owner_date ON public.transactions(owner_id, transaction_date DESC);
CREATE INDEX idx_transactions_person ON public.transactions(owner_id, person_id);
CREATE INDEX idx_transactions_loan ON public.transactions(owner_id, loan_agreement_id);
CREATE INDEX idx_transactions_account ON public.transactions(owner_id, account_id);

-- ============================================================================
-- 9. PAYMENT ALLOCATIONS (Links payments to loans with principal/interest split)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payment_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
    loan_agreement_id UUID NOT NULL REFERENCES public.loan_agreements(id) ON DELETE RESTRICT,
    allocation_mode TEXT NOT NULL DEFAULT 'interest_first'
        CHECK (allocation_mode IN ('interest_first', 'principal_first', 'manual')),
    principal_paise BIGINT NOT NULL DEFAULT 0 CHECK (principal_paise >= 0),
    interest_paise BIGINT NOT NULL DEFAULT 0 CHECK (interest_paise >= 0),
    total_paise BIGINT NOT NULL CHECK (total_paise > 0 AND total_paise = principal_paise + interest_paise),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payment_allocations_loan ON public.payment_allocations(owner_id, loan_agreement_id);

-- ============================================================================
-- 10. LEDGER ACCOUNTS (Double-entry chart of accounts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    account_class TEXT NOT NULL CHECK (account_class IN ('asset', 'liability', 'equity', 'income', 'expense')),
    financial_account_id UUID REFERENCES public.financial_accounts(id) ON DELETE SET NULL,
    is_system BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_id, code)
);

-- ============================================================================
-- 11. LEDGER ENTRIES (Balanced double-entry lines)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
    ledger_account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
    debit_paise BIGINT NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
    credit_paise BIGINT NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
    entry_date TIMESTAMPTZ NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_debit_or_credit CHECK (
        (debit_paise > 0 AND credit_paise = 0) OR (credit_paise > 0 AND debit_paise = 0)
    )
);

CREATE INDEX idx_ledger_entries_tx ON public.ledger_entries(transaction_id);
CREATE INDEX idx_ledger_entries_account ON public.ledger_entries(owner_id, ledger_account_id);

-- ============================================================================
-- 12. FUNDING ALLOCATIONS (Money Rotation — informational source-to-destination links)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.funding_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    lending_loan_id UUID NOT NULL REFERENCES public.loan_agreements(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL CHECK (source_type IN ('borrowing_loan', 'own_cash', 'reinvested_collection')),
    source_loan_id UUID REFERENCES public.loan_agreements(id) ON DELETE RESTRICT,
    allocated_paise BIGINT NOT NULL CHECK (allocated_paise > 0),
    recovered_paise BIGINT NOT NULL DEFAULT 0 CHECK (recovered_paise >= 0),
    repaid_to_source_paise BIGINT NOT NULL DEFAULT 0 CHECK (repaid_to_source_paise >= 0),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_funding_allocations_lending ON public.funding_allocations(owner_id, lending_loan_id);
CREATE INDEX idx_funding_allocations_source ON public.funding_allocations(owner_id, source_loan_id);

-- ============================================================================
-- 13. REPAYMENT REQUESTS (Emergency / On-Demand Repayment Requests)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.repayment_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
    loan_agreement_id UUID NOT NULL REFERENCES public.loan_agreements(id) ON DELETE RESTRICT,
    requested_paise BIGINT NOT NULL CHECK (requested_paise > 0),
    principal_component_paise BIGINT NOT NULL DEFAULT 0 CHECK (principal_component_paise >= 0),
    interest_component_paise BIGINT NOT NULL DEFAULT 0 CHECK (interest_component_paise >= 0),
    paid_paise BIGINT NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
    request_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_payment_date DATE NOT NULL,
    priority TEXT NOT NULL DEFAULT 'high' CHECK (priority IN ('critical', 'high', 'medium', 'low')),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'partially_paid', 'scheduled', 'completed', 'cancelled', 'overdue')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_repayment_requests_owner_status ON public.repayment_requests(owner_id, status, expected_payment_date);

-- ============================================================================
-- 14. INSTALLMENT SCHEDULES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.installment_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    loan_agreement_id UUID NOT NULL REFERENCES public.loan_agreements(id) ON DELETE CASCADE,
    installment_number INTEGER NOT NULL CHECK (installment_number > 0),
    due_date DATE NOT NULL,
    principal_due_paise BIGINT NOT NULL DEFAULT 0 CHECK (principal_due_paise >= 0),
    interest_due_paise BIGINT NOT NULL DEFAULT 0 CHECK (interest_due_paise >= 0),
    paid_paise BIGINT NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'partially_paid', 'paid', 'overdue')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (loan_agreement_id, installment_number)
);

CREATE INDEX idx_installments_due ON public.installment_schedules(owner_id, due_date, status);

-- ============================================================================
-- 15. REMINDERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    loan_agreement_id UUID REFERENCES public.loan_agreements(id) ON DELETE CASCADE,
    repayment_request_id UUID REFERENCES public.repayment_requests(id) ON DELETE CASCADE,
    due_date DATE NOT NULL,
    remind_at TIMESTAMPTZ NOT NULL,
    days_before INTEGER NOT NULL DEFAULT 0,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reminders_owner_due ON public.reminders(owner_id, is_completed, remind_at);

-- ============================================================================
-- 16. NOTIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reminder_id UUID REFERENCES public.reminders(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
    action_url TEXT,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_owner_unread ON public.notifications(owner_id, is_read, created_at DESC);

-- ============================================================================
-- 17. FINANCIAL ADJUSTMENTS (Reconciliation & Auditable Corrections)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.financial_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    account_id UUID REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
    loan_agreement_id UUID REFERENCES public.loan_agreements(id) ON DELETE RESTRICT,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE RESTRICT,
    adjustment_type TEXT NOT NULL
        CHECK (adjustment_type IN ('cash_reconciliation', 'interest_correction', 'principal_writeoff', 'other')),
    expected_paise BIGINT NOT NULL DEFAULT 0,
    actual_paise BIGINT NOT NULL DEFAULT 0,
    difference_paise BIGINT NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 18. ATTACHMENTS (Private Supabase Storage references)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    loan_agreement_id UUID REFERENCES public.loan_agreements(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
    mime_type TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 19. AUDIT LOGS (Immutable security & financial audit trail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_owner_created ON public.audit_logs(owner_id, created_at DESC);

-- ============================================================================
-- UPDATED_AT TRIGGER HELPER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOR tbl IN SELECT unnest(ARRAY[
        'profiles', 'application_settings', 'people', 'financial_accounts',
        'loan_agreements', 'interest_terms', 'transactions', 'funding_allocations',
        'repayment_requests', 'installment_schedules', 'reminders'
    ])
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;
             CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I
             FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
            tbl, tbl, tbl, tbl
        );
    END LOOP;
END;
$$;

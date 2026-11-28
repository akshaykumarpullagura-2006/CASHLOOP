-- CashLoop Database Functions, Views & Atomic Ledger Helpers

-- ============================================================================
-- 1. SEED DEFAULT LEDGER ACCOUNTS & SETTINGS FOR OWNER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.initialize_owner_ledger(p_owner_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.application_settings (owner_id)
    VALUES (p_owner_id)
    ON CONFLICT (owner_id) DO NOTHING;

    INSERT INTO public.ledger_accounts (owner_id, code, name, account_class, is_system)
    VALUES
        (p_owner_id, '1000', 'Cash & Bank Pool', 'asset', TRUE),
        (p_owner_id, '1200', 'Loans Receivable (Principal)', 'asset', TRUE),
        (p_owner_id, '1210', 'Accrued Interest Receivable', 'asset', TRUE),
        (p_owner_id, '2000', 'Loans Payable (Principal)', 'liability', TRUE),
        (p_owner_id, '2010', 'Accrued Interest Payable', 'liability', TRUE),
        (p_owner_id, '3000', 'Owner Capital', 'equity', TRUE),
        (p_owner_id, '4000', 'Interest Income', 'income', TRUE),
        (p_owner_id, '5000', 'Interest Expense', 'expense', TRUE),
        (p_owner_id, '5100', 'Lending Expenses', 'expense', TRUE),
        (p_owner_id, '5200', 'Principal Losses & Write-offs', 'expense', TRUE)
    ON CONFLICT (owner_id, code) DO NOTHING;
END;
$$;

-- ============================================================================
-- 2. AUTHORITATIVE ACCOUNT BALANCE VIEW (Derived from opening balance + transactions)
-- ============================================================================
CREATE OR REPLACE VIEW public.v_account_balances AS
SELECT
    fa.id,
    fa.owner_id,
    fa.name,
    fa.account_type,
    fa.linked_bank_account_id,
    fa.include_in_total_cash,
    fa.opening_balance_paise,
    fa.is_active,
    fa.opening_balance_paise
    + COALESCE((
        SELECT SUM(
            CASE
                WHEN t.is_reversed THEN 0
                WHEN t.account_id = fa.id AND t.category IN (
                    'money_borrowed',
                    'lent_principal_collected',
                    'interest_received',
                    'personal_capital_contribution'
                ) THEN t.total_amount_paise
                WHEN t.account_id = fa.id AND t.category = 'combined_collection'
                    THEN t.total_amount_paise
                WHEN t.to_account_id = fa.id AND t.category = 'account_transfer'
                    THEN t.total_amount_paise
                WHEN t.account_id = fa.id AND t.category IN (
                    'money_lent',
                    'borrowed_principal_repaid',
                    'interest_paid',
                    'combined_repayment',
                    'personal_withdrawal',
                    'lending_expense',
                    'account_transfer'
                ) THEN -t.total_amount_paise
                ELSE 0
            END
        )
        FROM public.transactions t
        WHERE t.owner_id = fa.owner_id
          AND (t.account_id = fa.id OR t.to_account_id = fa.id)
    ), 0)
    + COALESCE((
        SELECT SUM(adj.difference_paise)
        FROM public.financial_adjustments adj
        WHERE adj.owner_id = fa.owner_id
          AND adj.account_id = fa.id
          AND adj.adjustment_type = 'cash_reconciliation'
    ), 0) AS current_balance_paise
FROM public.financial_accounts fa;

-- ============================================================================
-- 3. AUTHORITATIVE LOAN BALANCES VIEW
-- ============================================================================
CREATE OR REPLACE VIEW public.v_loan_balances AS
SELECT
    la.id,
    la.owner_id,
    la.agreement_code,
    la.direction,
    la.person_id,
    la.principal_paise AS original_principal_paise,
    la.agreement_date,
    la.repayment_type,
    la.due_date,
    la.status,
    COALESCE((
        SELECT SUM(pa.principal_paise)
        FROM public.payment_allocations pa
        JOIN public.transactions t ON t.id = pa.transaction_id
        WHERE pa.loan_agreement_id = la.id
          AND t.is_reversed = FALSE
    ), 0) AS principal_paid_paise,
    la.principal_paise - COALESCE((
        SELECT SUM(pa.principal_paise)
        FROM public.payment_allocations pa
        JOIN public.transactions t ON t.id = pa.transaction_id
        WHERE pa.loan_agreement_id = la.id
          AND t.is_reversed = FALSE
    ), 0) AS remaining_principal_paise,
    COALESCE((
        SELECT SUM(ia.accrued_paise)
        FROM public.interest_accruals ia
        WHERE ia.loan_agreement_id = la.id
    ), 0) AS total_accrued_interest_paise,
    COALESCE((
        SELECT SUM(pa.interest_paise)
        FROM public.payment_allocations pa
        JOIN public.transactions t ON t.id = pa.transaction_id
        WHERE pa.loan_agreement_id = la.id
          AND t.is_reversed = FALSE
    ), 0) AS interest_paid_paise
FROM public.loan_agreements la;

-- ============================================================================
-- 4. PREVENT DELETING PEOPLE WITH TRANSACTIONS OR LOANS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prevent_person_delete_with_records()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.loan_agreements WHERE person_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.transactions WHERE person_id = OLD.id) THEN
        RAISE EXCEPTION 'Cannot permanently delete a person with existing loan agreements or transactions. Archive them instead.';
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_person_delete ON public.people;
CREATE TRIGGER trg_prevent_person_delete
    BEFORE DELETE ON public.people
    FOR EACH ROW EXECUTE FUNCTION public.prevent_person_delete_with_records();

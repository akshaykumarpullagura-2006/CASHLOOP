-- CashLoop V2.0 Incremental Migration
-- Adds optional transaction-level money source tracking without modifying existing records.

ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS source_loan_id UUID REFERENCES public.loan_agreements(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS source_label TEXT;

CREATE INDEX IF NOT EXISTS idx_transactions_source_loan
    ON public.transactions(owner_id, source_loan_id)
    WHERE source_loan_id IS NOT NULL;

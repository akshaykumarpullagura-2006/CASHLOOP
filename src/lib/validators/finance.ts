import { z } from 'zod';

export const personSchema = z.object({
  full_name: z.string().trim().min(1, 'Full name is required').max(120),
  phone: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  relationship_category: z.enum(['friend', 'family', 'colleague', 'business', 'other']).default('friend'),
});

export const financialAccountSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required').max(100),
  account_type: z.enum(['cash_in_hand', 'bank_account', 'upi_linked', 'digital_wallet', 'other']),
  linked_bank_account_id: z.string().uuid().optional().nullable(),
  include_in_total_cash: z.boolean().default(true),
  opening_balance_rupees: z.coerce.number().min(0, 'Opening balance cannot be negative'),
  opening_balance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date'),
  institution_name: z.string().trim().max(100).optional().nullable(),
  account_number_last4: z.string().trim().max(4).optional().nullable(),
  upi_id: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const loanAgreementSchema = z.object({
  direction: z.enum(['borrowing', 'lending']),
  person_id: z.string().uuid('Select a person'),
  principal_rupees: z.coerce.number().positive('Principal must be greater than zero'),
  agreement_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date'),
  repayment_type: z.enum(['fixed_date', 'on_demand', 'installment']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  interest_payment_schedule: z
    .enum(['daily', 'weekly', 'monthly', 'at_maturity', 'on_demand', 'none'])
    .default('monthly'),
  account_id: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.string().uuid().optional()
  ),
  payment_method: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'wallet', 'other']),
  reference_number: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  // Interest terms
  interest_frequency: z.enum(['daily', 'monthly', 'annual', 'fixed', 'interest_free']),
  interest_calculation_method: z.enum(['reducing_balance', 'original_principal', 'fixed_amount']),
  interest_rate_percent: z.coerce.number().min(0, 'Interest rate cannot be negative').max(500),
  fixed_interest_rupees: z.coerce.number().min(0).default(0),
  monthly_billing_rule: z
    .enum(['calendar_month', 'anniversary', 'prorated', 'full_month'])
    .default('anniversary'),
  annual_day_count: z.coerce.number().refine((v) => v === 360 || v === 365 || v === 366).default(365),
  // Optional funding allocations (for lending)
  funding_sources: z
    .array(
      z.object({
        source_type: z.enum(['borrowing_loan', 'own_cash', 'reinvested_collection']),
        source_loan_id: z.string().uuid().optional().nullable(),
        allocated_rupees: z.coerce.number().positive(),
        notes: z.string().optional().nullable(),
      })
    )
    .optional(),
  idempotency_key: z.string().min(8).max(120).optional(),
});

export const loanPaymentSchema = z.object({
  loan_agreement_id: z.string().uuid(),
  account_id: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.string().uuid().optional()
  ),
  total_amount_rupees: z.coerce.number().positive('Payment amount must be positive'),
  allocation_mode: z.enum(['interest_first', 'principal_first', 'manual']),
  principal_component_rupees: z.coerce.number().min(0).optional(),
  interest_component_rupees: z.coerce.number().min(0).optional(),
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_method: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'wallet', 'other']),
  reference_number: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  idempotency_key: z.string().min(8).max(120).optional(),
});

export const repaymentRequestSchema = z.object({
  person_id: z.string().uuid(),
  loan_agreement_id: z.string().uuid(),
  requested_rupees: z.coerce.number().positive(),
  principal_component_rupees: z.coerce.number().min(0).default(0),
  interest_component_rupees: z.coerce.number().min(0).default(0),
  request_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expected_payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  priority: z.enum(['critical', 'high', 'medium', 'low']).default('high'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const accountTransferSchema = z.object({
  from_account_id: z.string().uuid(),
  to_account_id: z.string().uuid(),
  amount_rupees: z.coerce.number().positive(),
  transfer_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(500).optional().nullable(),
  idempotency_key: z.string().min(8).max(120).optional(),
}).refine((d) => d.from_account_id !== d.to_account_id, {
  message: 'Source and destination accounts must be different',
  path: ['to_account_id'],
});

export const cashReconciliationSchema = z.object({
  account_id: z.string().uuid(),
  actual_balance_rupees: z.coerce.number().min(0),
  reason: z.string().trim().min(3, 'Reconciliation reason is required').max(500),
});

export const reminderSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).optional().nullable(),
  loan_agreement_id: z.string().uuid().optional().nullable(),
  repayment_request_id: z.string().uuid().optional().nullable(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days_before: z.coerce.number().int().min(0).max(90).default(0),
});

export const settingsSchema = z.object({
  currency: z.string().default('INR'),
  timezone: z.string().default('Asia/Kolkata'),
  date_format: z.string().default('DD/MM/YYYY'),
  default_interest_frequency: z.enum(['daily', 'monthly', 'annual', 'fixed', 'interest_free']),
  default_interest_method: z.enum(['reducing_balance', 'original_principal', 'fixed_amount']),
  default_monthly_billing_rule: z.enum(['calendar_month', 'anniversary', 'prorated', 'full_month']),
  default_payment_allocation: z.enum(['interest_first', 'principal_first', 'manual']),
  minimum_cash_reserve_rupees: z.coerce.number().min(0),
  safety_margin_percent: z.coerce.number().int().min(0).max(100),
  theme: z.enum(['light', 'dark', 'system']),
  reminder_days_before: z.array(z.number().int().min(0).max(90)).default([0, 1, 3, 7]),
  email_notifications_enabled: z.boolean().default(false),
  push_notifications_enabled: z.boolean().default(false),
});

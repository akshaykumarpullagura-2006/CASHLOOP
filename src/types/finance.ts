export type LoanDirection = 'borrowing' | 'lending';
export type RepaymentType = 'fixed_date' | 'on_demand' | 'installment';
export type LoanStatus = 'active' | 'partially_settled' | 'closed' | 'overdue' | 'defaulted' | 'cancelled';

export type InterestFrequency = 'daily' | 'monthly' | 'annual' | 'fixed' | 'interest_free';
export type InterestCalculationMethod = 'reducing_balance' | 'original_principal' | 'fixed_amount';
export type MonthlyBillingRule = 'calendar_month' | 'anniversary' | 'prorated' | 'full_month';
export type PaymentAllocationMode = 'interest_first' | 'principal_first' | 'manual';

export type AccountType = 'cash_in_hand' | 'bank_account' | 'upi_linked' | 'digital_wallet' | 'other';
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'wallet' | 'internal' | 'other';

export type TransactionCategory =
  | 'money_borrowed'
  | 'money_lent'
  | 'borrowed_principal_repaid'
  | 'lent_principal_collected'
  | 'interest_paid'
  | 'interest_received'
  | 'combined_repayment'
  | 'combined_collection'
  | 'personal_capital_contribution'
  | 'personal_withdrawal'
  | 'account_transfer'
  | 'financial_adjustment'
  | 'interest_waiver'
  | 'lending_expense'
  | 'principal_loss'
  | 'transaction_reversal';

export type RelationshipCategory = 'friend' | 'family' | 'colleague' | 'business' | 'other';
export type PersonStatus = 'active' | 'archived';

export type RepaymentRequestStatus =
  | 'pending'
  | 'partially_paid'
  | 'scheduled'
  | 'completed'
  | 'cancelled'
  | 'overdue';

export type RequestPriority = 'critical' | 'high' | 'medium' | 'low';

export interface Person {
  id: string;
  owner_id: string;
  person_code: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  address: string | null;
  notes: string | null;
  relationship_category: RelationshipCategory;
  status: PersonStatus;
  created_at: string;
  updated_at: string;
}

export interface FinancialAccount {
  id: string;
  owner_id: string;
  name: string;
  account_type: AccountType;
  linked_bank_account_id: string | null;
  include_in_total_cash: boolean;
  opening_balance_paise: number;
  opening_balance_date: string;
  institution_name: string | null;
  account_number_last4: string | null;
  upi_id: string | null;
  notes: string | null;
  is_active: boolean;
  current_balance_paise?: number;
  created_at: string;
  updated_at: string;
}

export interface InterestTerms {
  id: string;
  owner_id: string;
  loan_agreement_id: string;
  frequency: InterestFrequency;
  calculation_method: InterestCalculationMethod;
  rate_bps: number; // 1% = 100 bps, e.g. 2.5% = 250
  fixed_interest_paise: number;
  monthly_billing_rule: MonthlyBillingRule;
  annual_day_count: 360 | 365 | 366;
  interest_start_date: string; // YYYY-MM-DD
  stop_interest_on_zero_principal: boolean;
}

export interface LoanAgreement {
  id: string;
  owner_id: string;
  agreement_code: string;
  direction: LoanDirection;
  person_id: string;
  principal_paise: number;
  agreement_date: string; // YYYY-MM-DD
  repayment_type: RepaymentType;
  due_date: string | null;
  interest_payment_schedule: 'daily' | 'weekly' | 'monthly' | 'at_maturity' | 'on_demand' | 'none';
  preferred_account_id: string | null;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  status: LoanStatus;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  interest_terms?: InterestTerms;
  person?: Person;
}

export interface Transaction {
  id: string;
  owner_id: string;
  idempotency_key: string;
  transaction_date: string;
  category: TransactionCategory;
  person_id: string | null;
  loan_agreement_id: string | null;
  account_id: string | null;
  to_account_id: string | null;
  total_amount_paise: number;
  principal_component_paise: number;
  interest_component_paise: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  reversed_transaction_id: string | null;
  is_reversed: boolean;
  source_loan_id?: string | null;
  source_label?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentAllocation {
  id: string;
  owner_id: string;
  transaction_id: string;
  loan_agreement_id: string;
  allocation_mode: PaymentAllocationMode;
  principal_paise: number;
  interest_paise: number;
  total_paise: number;
  created_at: string;
}

export interface FundingAllocation {
  id: string;
  owner_id: string;
  lending_loan_id: string;
  source_type: 'borrowing_loan' | 'own_cash' | 'reinvested_collection';
  source_loan_id: string | null;
  allocated_paise: number;
  recovered_paise: number;
  repaid_to_source_paise: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RepaymentRequest {
  id: string;
  owner_id: string;
  person_id: string;
  loan_agreement_id: string;
  requested_paise: number;
  principal_component_paise: number;
  interest_component_paise: number;
  paid_paise: number;
  request_date: string;
  expected_payment_date: string;
  priority: RequestPriority;
  status: RepaymentRequestStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface InstallmentSchedule {
  id: string;
  owner_id: string;
  loan_agreement_id: string;
  installment_number: number;
  due_date: string;
  principal_due_paise: number;
  interest_due_paise: number;
  paid_paise: number;
  status: 'pending' | 'partially_paid' | 'paid' | 'overdue';
}

export interface Reminder {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  loan_agreement_id: string | null;
  repayment_request_id: string | null;
  due_date: string;
  remind_at: string;
  days_before: number;
  is_custom: boolean;
  is_completed: boolean;
}

export interface Notification {
  id: string;
  owner_id: string;
  reminder_id: string | null;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface FinancialAdjustment {
  id: string;
  owner_id: string;
  account_id: string | null;
  loan_agreement_id: string | null;
  transaction_id: string | null;
  adjustment_type: 'cash_reconciliation' | 'interest_correction' | 'principal_writeoff' | 'other';
  expected_paise: number;
  actual_paise: number;
  difference_paise: number;
  reason: string;
  created_at: string;
}

export interface ApplicationSettings {
  id: string;
  owner_id: string;
  currency: string;
  timezone: string;
  date_format: string;
  number_format: string;
  default_interest_frequency: InterestFrequency;
  default_interest_method: InterestCalculationMethod;
  default_monthly_billing_rule: MonthlyBillingRule;
  default_payment_allocation: PaymentAllocationMode;
  minimum_cash_reserve_paise: number;
  safety_margin_percent: number;
  theme: 'light' | 'dark' | 'system';
  reminder_days_before: number[];
  email_notifications_enabled: boolean;
  push_notifications_enabled: boolean;
}

# CashLoop — System Architecture & Financial Specification

**Tagline:** Track. Manage. Control Your Cash Flow.

## 1. System Overview

CashLoop is a single-owner private personal financial management web application built with Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui, Recharts, and Supabase (PostgreSQL + Auth + Storage).

All monetary amounts are stored and computed in **integer paise** (`1 INR = 100 paise`) using `bigint` in PostgreSQL and safe integer arithmetic in TypeScript. No floating-point arithmetic is used in financial calculations.

## 2. Folder Structure

```text
src/
├── app/
│   ├── (auth)/login/              # Single-owner login page (no public registration)
│   ├── (dashboard)/               # Authenticated app shell (sidebar + mobile bottom nav)
│   │   ├── page.tsx               # Dashboard
│   │   ├── people/                # People directory & [id] profile
│   │   ├── borrowings/            # Borrowings list, create & [id] detail
│   │   ├── lendings/              # Lendings list, create & [id] detail
│   │   ├── transactions/          # Full transaction ledger & filters
│   │   ├── money-rotation/        # Source-to-destination flow & funding links
│   │   ├── repayment-requests/    # Emergency repayment request management
│   │   ├── interest/              # Interest accruals, waivers & breakdown
│   │   ├── cash-flow/             # Cash accounts, transfers, projections & reconciliation
│   │   ├── calendar/              # Financial calendar (day/week/month/agenda)
│   │   ├── reports/               # 15 downloadable reports (PDF/Excel/CSV)
│   │   ├── reminders/             # Reminder rules & in-app notifications
│   │   └── settings/              # Owner settings, reserve, backup & restore
│   └── api/                       # Server-side API Route Handlers
├── components/
│   ├── ui/                        # Reusable UI primitives (shadcn-style)
│   ├── layout/                    # AppShell, Sidebar, MobileNav, ThemeToggle
│   ├── charts/                    # Recharts financial visualizations
│   └── forms/                     # React Hook Form + Zod financial forms
├── lib/
│   ├── finance/                   # Centralized financial & interest engine (pure TS)
│   │   ├── money.ts               # Paise formatting (INR/en-IN), rounding, safe math
│   │   ├── interest.ts            # Daily, monthly, annual, reducing, original, fixed
│   │   ├── allocations.ts         # Payment allocation (interest-first, principal-first, manual)
│   │   ├── cashflow.ts            # Account balances, 7/15/30/60/90-day projections
│   │   ├── risk.ts                # Liquidity, reserve, concentration & warning engine
│   │   └── profit.ts              # Realized vs expected profit & net financial position
│   ├── supabase/                  # Server, client, proxy & admin clients
│   ├── validators/                # Zod schemas for all financial entities
│   ├── exports/                   # PDF, Excel, CSV, and JSON backup generators
│   └── date.ts                    # Asia/Kolkata date helpers & DD/MM/YYYY formatting
└── types/                         # Shared TypeScript interfaces & DB types
supabase/
└── migrations/                    # SQL migrations, RLS policies & atomic RPCs
tests/                             # Vitest unit & integration test suites
```

## 3. Database Entity Relationship Diagram

```mermaid
erDiagram
    profiles ||--o{ people : owns
    profiles ||--o{ financial_accounts : owns
    profiles ||--o{ loan_agreements : owns
    profiles ||--o{ transactions : owns
    profiles ||--o{ application_settings : configures

    people ||--o{ loan_agreements : "party to"
    people ||--o{ repayment_requests : "requests"
    people ||--o{ transactions : "involved in"

    loan_agreements ||--|| interest_terms : "governed by"
    loan_agreements ||--o{ interest_accruals : accrues
    loan_agreements ||--o{ installment_schedules : schedules
    loan_agreements ||--o{ payment_allocations : receives
    loan_agreements ||--o{ repayment_requests : triggers
    loan_agreements ||--o{ funding_allocations : "source/target"

    financial_accounts ||--o{ transactions : "debited/credited"
    financial_accounts ||--o{ financial_adjustments : reconciles

    transactions ||--o{ ledger_entries : "double-entry"
    transactions ||--o{ payment_allocations : allocates
    transactions ||--o{ attachments : attaches
    ledger_accounts ||--o{ ledger_entries : posts

    loan_agreements ||--o{ reminders : triggers
    reminders ||--o{ notifications : generates
    profiles ||--o{ audit_logs : records
```

## 4. Core Financial & Accounting Rules

1. **Integer Paise Precision**: Every monetary column in PostgreSQL is `BIGINT` (paise). Division uses `Math.round` (half-up) only at the final paise output step.
2. **Double-Entry Ledger**: Every financial transaction creates balanced `ledger_entries` (`SUM(debit_paise) = SUM(credit_paise)`).
3. **Immutable Records**: Transactions are never silently deleted or overwritten. Corrections use `financial_adjustments` or reversal transactions (`reversed_transaction_id`).
4. **Principal vs Profit Separation**:
   - Borrowing principal and principal repayments are **never** classified as income or expense.
   - Lending principal is **never** classified as an expense.
   - `Realized Interest Profit = Interest Received - Interest Paid - Recorded Lending Expenses`.
   - `Net Financial Position = Available Cash + Outstanding Receivable Principal + Accrued Collectible Interest - Outstanding Payable Principal - Accrued Payable Interest`.
5. **Interest Engine Rules**:
   - **Daily Simple**: `round(principal * rate_bps * days / (10000 * 1))` (where rate is stored in basis points or percentage * 10000 for exactness).
   - **Monthly Simple**: Supports Calendar-month, Anniversary-based, Prorated partial-month (`days / daysInMonth`), and Full-month billing.
   - **Annual Simple**: `round(principal * annual_rate * days / (100 * annual_day_count))` (365, 366, or 360).
   - **Reducing Balance vs Original Principal**: Reducing balance recalculates future interest on `remaining_principal` after each principal repayment while preserving already-accrued interest.
   - **No Automatic Compounding**: Unpaid interest is never auto-capitalized into principal.
6. **Available Cash & Transfers**:
   - `Available Cash = Opening Balance + Actual Inflows - Actual Outflows`.
   - Transfers between owned accounts (`account_transfer`) leave total available cash unchanged.
   - UPI accounts linked to a bank account (`linked_bank_account_id`) are flagged so they are not double-counted.

## 5. Identified Financial Edge Cases

- Month-end dates (Jan 31 → Feb 28/29 → Mar 31) in anniversary-based monthly billing.
- Leap years (366 days vs 365 days) in daily/annual interest.
- Zero-interest (`0%`) and fixed-interest loans.
- Multiple partial payments on the same date.
- Backdated transactions (recomputing interest timeline accurately).
- Principal repayment attempting to exceed remaining principal (rejected by validation & DB check).
- Lending disbursement exceeding available cash (rejected; warns if below configured minimum cash reserve).
- Duplicate form submissions (protected by `idempotency_key` unique constraint).
- A single person acting simultaneously as both lender and borrower across multiple independent loan agreements.

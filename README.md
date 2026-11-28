# CashLoop — Track. Manage. Control Your Cash Flow.

CashLoop is a private, single-owner personal financial management web application built for managing personal borrowing, lending, interest calculations, partial repayments, money rotation, cash flow projections, financial risk, and profit tracking.

## Technology Stack

- **Frontend:** Next.js 16 (App Router, TypeScript), Tailwind CSS v4, Lucide React, Recharts
- **Forms & Validation:** React Hook Form + Zod
- **Backend & Database:** Next.js Route Handlers + PostgreSQL via Supabase (`@supabase/ssr`)
- **Authentication:** Single-owner Supabase Auth (public registration disabled)
- **Exports:** PDF (`jspdf` + `jspdf-autotable`), Excel (`exceljs`), CSV, and versioned JSON Backup
- **Testing:** Vitest

## Setup & Deployment

### 1. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase credentials and owner identity:

```bash
cp .env.example .env.local
```

Required variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only, never exposed to client)
- `OWNER_EMAIL` and/or `OWNER_USER_ID`

### 2. Apply Database Migrations

Run the SQL migrations in `supabase/migrations/` in order inside your Supabase SQL Editor or via Supabase CLI:
1. `0001_initial_schema.sql` — Creates all 19 normalized tables with integer-paise `BIGINT` columns and check constraints.
2. `0002_rls_policies.sql` — Enables Row Level Security (`owner_id = auth.uid() AND is_cashloop_owner()`) and private attachment storage.
3. `0003_functions_and_rpcs.sql` — Creates authoritative balance views (`v_account_balances`, `v_loan_balances`), ledger initialization RPC, and delete-protection triggers.

### 3. Disable Public Registration in Supabase

In your Supabase Dashboard → **Authentication → Providers → Email**, disable **Allow new users to sign up** after creating your single owner account.

### 4. Run Locally & Verify

```bash
npm install
npm test
npm run build
npm run dev
```

### 5. Deploy to Vercel

1. Push repository to GitHub/GitLab.
2. Import project in Vercel and add all environment variables from `.env.example`.
3. Deploy. Install as a PWA on desktop, Android Chrome, or iOS Safari ("Add to Home Screen").

## Backup & Restoration

- **Manual JSON Export:** Settings → *Download Full JSON Backup* (`/api/backup/export`) exports all tables with balance checksums.
- **Validation:** Settings → *Validate Backup JSON* (`/api/backup/import`) verifies schema version and duplicate `idempotency_key` integrity.
- **Automated Snapshots:** Point-in-time recovery and daily automated database backups require a paid Supabase plan.

## Financial Formulas

- **Available Cash:** `Opening Balance + Actual Inflows − Actual Outflows + Cash Reconciliations` (UPI accounts linked to a bank account are excluded from total cash to prevent double counting).
- **Daily Simple Interest:** `round(Outstanding Principal × Daily Rate ÷ 100 × Days)`
- **Monthly Simple Interest:** Supports Calendar-month, Anniversary, Prorated partial-month, and Full-month billing.
- **Annual Simple Interest:** `round(Outstanding Principal × Annual Rate ÷ 100 × Days ÷ Agreed Day Count)`
- **Realized Interest Profit:** `Interest Received − Interest Paid − Lending Expenses`
- **Net Financial Position:** `Available Cash + Receivable Principal + Accrued Collectible Interest − Payable Principal − Accrued Payable Interest`

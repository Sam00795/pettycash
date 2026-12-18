-- Daily Wallet (Petty Cash Management) - Initial Schema & RLS Migration
-- Run this in Supabase SQL Editor (Project -> SQL Editor -> New query)

-- 1. Profiles (extends auth.users; no public sign-up)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('owner', 'staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. Accounts (Cash, Slice, Razorpay Clearing, etc.)
create table if not exists public.accounts (
  id text primary key,
  name text not null unique,
  type text not null check (type in ('cash', 'bank', 'clearing')),
  currency text not null default 'INR',
  is_active boolean not null default true,
  allow_negative boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Categories (Income & Expense)
create table if not exists public.categories (
  id text primary key,
  name text not null,
  kind text not null check (kind in ('income', 'expense')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  unique (name, kind)
);

-- 4. Ledger Transactions (append-only; money stored as BIGINT integer paise)
create table if not exists public.ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_type text not null check (
    transaction_type in ('income', 'expense', 'transfer', 'opening_balance', 'reversal')
  ),
  amount_paise bigint not null check (amount_paise > 0),
  category_id text references public.categories(id) on delete restrict,
  from_account_id text references public.accounts(id) on delete restrict,
  to_account_id text references public.accounts(id) on delete restrict,
  description text not null,
  counterparty text,
  reference text,
  transaction_date date not null,
  notes text,
  attachment_url text,
  reversal_of_id uuid references public.ledger_transactions(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint chk_transfer_diff_accounts check (
    transaction_type <> 'transfer' or (
      from_account_id is not null and to_account_id is not null and from_account_id <> to_account_id
    )
  ),
  constraint chk_income_fields check (
    transaction_type <> 'income' or (to_account_id is not null and category_id is not null)
  ),
  constraint chk_expense_fields check (
    transaction_type <> 'expense' or (from_account_id is not null and category_id is not null)
  ),
  constraint chk_opening_fields check (
    transaction_type <> 'opening_balance' or (to_account_id is not null)
  ),
  constraint chk_reversal_link check (
    transaction_type <> 'reversal' or (reversal_of_id is not null)
  )
);

create index if not exists idx_ledger_date on public.ledger_transactions (transaction_date desc);
create index if not exists idx_ledger_type on public.ledger_transactions (transaction_type);
create index if not exists idx_ledger_from on public.ledger_transactions (from_account_id);
create index if not exists idx_ledger_to on public.ledger_transactions (to_account_id);

-- 5. Audit Events
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references public.ledger_transactions(id) on delete restrict,
  event_type text not null,
  reason text,
  actor_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

-- Helper functions for RLS
create or replace function public.is_active_member()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and is_active = true
  );
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and is_active = true and role = 'owner'
  );
$$;

-- Enable Row Level Security on every table
alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.ledger_transactions enable row level security;
alter table public.audit_events enable row level security;

-- Profiles policies
create policy "Members can read profiles"
  on public.profiles for select
  using (public.is_active_member());

create policy "Owner manages profiles"
  on public.profiles for all
  using (public.is_owner())
  with check (public.is_owner());

-- Accounts policies
create policy "Members read accounts"
  on public.accounts for select
  using (public.is_active_member());

create policy "Owner manages accounts"
  on public.accounts for all
  using (public.is_owner())
  with check (public.is_owner());

-- Categories policies
create policy "Members read categories"
  on public.categories for select
  using (public.is_active_member());

create policy "Owner manages categories"
  on public.categories for all
  using (public.is_owner())
  with check (public.is_owner());

-- Ledger Transactions policies (append-only; no silent update/delete)
create policy "Members read ledger"
  on public.ledger_transactions for select
  using (public.is_active_member());

create policy "Staff & Owner can insert non-reversal/non-opening entries"
  on public.ledger_transactions for insert
  with check (
    public.is_active_member()
    and created_by = auth.uid()
    and (
      public.is_owner()
      or transaction_type in ('income', 'expense', 'transfer')
    )
  );

-- Audit Events policies
create policy "Members read audit events"
  on public.audit_events for select
  using (public.is_active_member());

create policy "Members insert own audit events"
  on public.audit_events for insert
  with check (public.is_active_member() and actor_id = auth.uid());

-- Seed default accounts (no guessed opening balances)
insert into public.accounts (id, name, type, currency, is_active, allow_negative)
values
  ('acc_cash', 'Cash', 'cash', 'INR', true, false),
  ('acc_slice', 'Slice', 'bank', 'INR', true, false)
on conflict (id) do nothing;

-- Seed default categories
insert into public.categories (id, name, kind, is_active, sort_order)
values
  ('cat_inc_order', 'Order collection', 'income', true, 1),
  ('cat_inc_razorpay', 'Razorpay settlement', 'income', true, 2),
  ('cat_inc_other', 'Other income', 'income', true, 3),
  ('cat_exp_gemini', 'Gemini / Frames', 'expense', true, 1),
  ('cat_exp_books', 'Books / Printing', 'expense', true, 2),
  ('cat_exp_courier', 'Courier / India Post', 'expense', true, 3),
  ('cat_exp_travel', 'Transport / Travel', 'expense', true, 4),
  ('cat_exp_petrol', 'Petrol', 'expense', true, 5),
  ('cat_exp_office', 'Office / DIY props', 'expense', true, 6),
  ('cat_exp_rnd', 'R&D / 3D printing', 'expense', true, 7),
  ('cat_exp_food', 'Food / Tea', 'expense', true, 8),
  ('cat_exp_elec', 'Electrical / Maintenance', 'expense', true, 9),
  ('cat_exp_ads', 'Advertising / Marketing', 'expense', true, 10),
  ('cat_exp_sw', 'Software / Subscriptions', 'expense', true, 11),
  ('cat_exp_ro', 'RO / Equipment', 'expense', true, 12),
  ('cat_exp_other', 'Other expense', 'expense', true, 13)
on conflict (id) do nothing;

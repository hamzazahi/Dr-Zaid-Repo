-- ── 0015 Expense detail: what the money was for, and who it went to ─────────
--
-- The Expenses ledger recorded a category, a free-text vendor, an amount and a
-- date. The clinic actually spends money in four distinct shapes, and each one
-- carries detail the flat ledger could not hold:
--
--   Daily     - small running costs (chai, khana). The clinic wants its OWN
--               names for these, not a fixed list somebody else chose.
--   Payroll   - the assistants, paid by name.
--   Vendor    - the dental labs and medical suppliers (Hamid Lab, Shafqat Lab,
--               CDS and so on), picked from a list rather than retyped, so the
--               spend per lab actually adds up instead of splitting across
--               three spellings of the same name.
--   Supplies  - dental supplies bought against a supplier's bill, which has a
--               BILL NUMBER and a BILL DATE separate from the day it was paid.
--
-- Two changes carry all four:
--
--   1. `expenses` gains `kind`, `bill_no` and `bill_date`. Existing rows keep
--      working: kind defaults to 'General', the two bill columns stay null.
--   2. `expense_options` holds the clinic's own pick-lists - one row per name
--      per kind. Adding "Chai" or a new lab is a row here, not a code change.
--
-- The seeded names come from the clinic's own list. Any of them can be renamed
-- or removed from the Expenses page; they are a starting point, not a fixed
-- set.
--
-- Safe to run more than once.

-- ── 1. Expense detail columns ───────────────────────────────────────────────
alter table expenses add column if not exists kind      text not null default 'General';
alter table expenses add column if not exists bill_no   text;
alter table expenses add column if not exists bill_date date;

-- Added separately so re-running the migration does not fail on the constraint.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'expenses_kind_check'
  ) then
    alter table expenses add constraint expenses_kind_check
      check (kind in ('General', 'Daily', 'Payroll', 'Vendor', 'Supplies'));
  end if;
end $$;

create index if not exists expenses_kind_idx on expenses (kind);

-- ── 2. The clinic's own pick-lists ──────────────────────────────────────────
create table if not exists expense_options (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('Daily', 'Payroll', 'Vendor', 'Supplies')),
  name       text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  unique (kind, name)
);
create index if not exists expense_options_kind_idx on expense_options (kind);

-- ── Row-level security ──────────────────────────────────────────────────────
-- Expenses are doctor-only (0002). What the clinic pays its labs and staff is
-- the owner's business, so the lists that name them are doctor-only too.
alter table expense_options enable row level security;

drop policy if exists "doctor_all_expense_options" on expense_options;
create policy "doctor_all_expense_options" on expense_options for all
  using (auth_role() = 'doctor') with check (auth_role() = 'doctor');

-- ── Live sync, matching how the other tables are published (0003 / 0004) ────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table expense_options;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ── 3. The clinic's starting lists ──────────────────────────────────────────
-- `on conflict do nothing` means re-running this adds nothing, and a name the
-- clinic has since deleted does not come back.
insert into expense_options (kind, name) values
  ('Daily',    'Chai'),
  ('Daily',    'Khana'),
  ('Daily',    'Travel / Fuel'),
  ('Daily',    'Cleaning'),
  ('Daily',    'Stationery'),
  ('Vendor',   'Dental Lab'),
  ('Vendor',   'Hamid Lab'),
  ('Vendor',   'Art & Difl Metal'),
  ('Vendor',   'Shafqat Lab'),
  ('Vendor',   'CDS'),
  ('Supplies', 'Dental Supplies')
on conflict (kind, name) do nothing;

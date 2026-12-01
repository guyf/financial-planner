-- Money is whole pence. Dates are YYYY-MM-DD, times are ISO 8601 in UTC, booleans are 0 or 1.

-- Kinds of spending. Budgets belong to them.
create table category_types (
  code text primary key,
  label text not null,
  is_capital integer not null default 0 check (is_capital in (0, 1)),
  budgeted integer not null default 1 check (budgeted in (0, 1)),
  monthly_budget_pence integer not null default 0,
  sort_order integer not null default 0
) strict;

create table categories (
  id text primary key,
  type_code text not null references category_types (code),
  label text not null,
  sort_order integer not null default 0,
  exclude_from_totals integer not null default 0 check (exclude_from_totals in (0, 1)),
  -- What the app relies on a category for. Labels can be renamed freely.
  role text check (role in ('uncategorised', 'income')),
  -- Set when payments in this category are the tax paid for a UK tax year, e.g. '2030/31'.
  tax_year text,
  created_at text not null,
  unique (type_code, label)
) strict;
create unique index categories_role on categories (type_code, role) where role is not null;

create table bank_accounts (
  id text primary key,
  label text not null unique,
  display_name text not null,
  type_code text references category_types (code),
  provider_account_id text unique,
  iban text,
  currency text not null default 'GBP',
  -- Accounts with an opening balance show a running balance.
  opening_balance_pence integer,
  is_cash_reserve integer not null default 0 check (is_cash_reserve in (0, 1)),
  last_synced_at text,
  created_at text not null
) strict;

create table transactions (
  id text primary key,
  account_id text not null references bank_accounts (id) on delete cascade,
  provider_tx_id text not null,
  booking_date text not null check (booking_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  booking_datetime text,
  value_date text,
  amount_pence integer not null, -- negative is money out
  currency text not null default 'GBP',
  creditor_name text,
  remittance_info text,
  merchant_name text,
  category_id text references categories (id),
  category_confirmed integer not null default 0 check (category_confirmed in (0, 1)),
  llm_suggestions text check (llm_suggestions is null or json_valid(llm_suggestions)),
  llm_confidence real,
  needs_review integer not null default 0 check (needs_review in (0, 1)),
  is_internal_transfer integer not null default 0 check (is_internal_transfer in (0, 1)),
  -- A split keeps the original bank row and adds one row per part.
  -- Spending counts the parts. Balances count the original.
  is_split_parent integer not null default 0 check (is_split_parent in (0, 1)),
  split_from_id text references transactions (id) on delete set null,
  raw_payload text not null check (json_valid(raw_payload)),
  created_at text not null,
  updated_at text not null,
  unique (account_id, provider_tx_id)
) strict;
create index transactions_booking_date on transactions (booking_date desc, booking_datetime desc);
create index transactions_account on transactions (account_id, booking_date);
create index transactions_category on transactions (category_id, booking_date);
create index transactions_merchant on transactions (merchant_name);
create index transactions_split_from on transactions (split_from_id);
create index transactions_needs_review on transactions (booking_date) where needs_review = 1;

create view transactions_monthly as
select substr(t.booking_date, 1, 7) as month,
       a.label as account_label,
       t.category_id as category_id,
       c.label as category_label,
       c.type_code as category_type,
       coalesce(c.exclude_from_totals, 0) as exclude_from_totals,
       count(*) as tx_count,
       sum(case when t.amount_pence < 0 then -t.amount_pence else 0 end) as debits_pence,
       sum(case when t.amount_pence > 0 then t.amount_pence else 0 end) as credits_pence
from transactions t
join bank_accounts a on a.id = t.account_id
left join categories c on c.id = t.category_id
where t.is_internal_transfer = 0 and t.is_split_parent = 0
group by 1, 2, 3, 4, 5, 6;

-- Fixed rules applied before any other categorisation, lowest priority number first.
create table categorisation_rules (
  id text primary key,
  match_text text not null,
  category_id text not null references categories (id) on delete cascade,
  priority integer not null default 0
) strict;

create table merchant_mappings (
  id text primary key,
  merchant_name text not null unique,
  category_id text not null references categories (id),
  confidence real,
  source text not null check (source in ('user', 'llm')),
  use_count integer not null default 0,
  created_at text not null,
  updated_at text not null
) strict;

create table category_examples (
  id text primary key,
  merchant_name text,
  remittance_info text,
  amount_range text,
  category_id text not null references categories (id),
  source text not null,
  created_at text not null
) strict;
create index category_examples_recent on category_examples (source, created_at);

create table amazon_shipments (
  id text primary key,
  order_id text not null,
  ship_date text not null,
  amount_pence integer not null,
  items text not null check (json_valid(items)),
  source text,
  created_at text not null,
  unique (order_id, ship_date, amount_pence)
) strict;
create index amazon_shipments_ship_date on amazon_shipments (ship_date);

create table sync_runs (
  id text primary key,
  account_id text references bank_accounts (id) on delete set null,
  started_at text not null,
  finished_at text,
  status text not null check (status in ('running', 'success', 'partial', 'error')),
  transactions_fetched integer,
  transactions_new integer,
  error_message text
) strict;
create index sync_runs_started on sync_runs (started_at desc);

create table investment_accounts (
  id text primary key, -- the provider's account number
  name text not null,
  manager text not null,
  -- Stated here, never guessed from the name. Null until someone sets it.
  wrapper text check (wrapper in ('isa', 'sipp', 'gia', 'bond', 'jisa')),
  sort_order integer not null default 0
) strict;

create table investment_snapshots (
  id text primary key,
  account_id text not null references investment_accounts (id),
  quarter_end text not null,
  opening_value_pence integer not null,
  closing_value_pence integer not null,
  net_contributions_pence integer not null,
  realised_gains_pence integer not null,
  unrealised_gains_pence integer not null,
  income_received_pence integer not null,
  fees_pence integer not null,
  twr_pct real not null,
  created_at text not null,
  unique (account_id, quarter_end)
) strict;

create table investment_tax_entries (
  id text primary key,
  tax_year text not null,
  person text not null,
  cgt_paid_pence integer not null,
  income_tax_paid_pence integer not null,
  created_at text not null,
  updated_at text not null,
  unique (tax_year, person)
) strict;

create table planning_events (
  id text primary key,
  year integer not null,
  description text not null,
  amount_pence integer not null, -- positive is money in
  category_id text references categories (id) on delete set null,
  created_at text not null
) strict;
create index planning_events_year on planning_events (year);

-- Long free text, such as a planning report given to the assistant.
create table documents (
  name text primary key,
  content text not null,
  updated_at text not null
) strict;

-- A sign-in at a bank. One can cover several accounts.
create table bank_connections (
  id text primary key,
  -- Access and refresh tokens, encrypted with a key that is not in the database.
  tokens text not null,
  consented_at text not null,
  created_at text not null,
  updated_at text not null
) strict;

alter table bank_accounts add column connection_id text references bank_connections (id) on delete set null;

-- A bank sign-in that has been started and not yet completed. Each works once.
create table oauth_states (
  state text primary key,
  expires_at text not null
) strict;

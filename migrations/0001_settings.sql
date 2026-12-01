-- App settings as validated JSON values.
create table settings (
  key text primary key,
  value text not null check (json_valid(value)),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

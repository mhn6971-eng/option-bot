-- Live Iran TSE market snapshots synced from Iran PC relay to Supabase cloud
create table if not exists public.option_bot_market_snapshots (
  channel text primary key check (channel ~ '^[a-z0-9_-]{1,40}$'),
  payload jsonb not null,
  source text not null default 'tse-relay',
  captured_at bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.option_bot_market_snapshots enable row level security;
revoke all on public.option_bot_market_snapshots from public, anon, authenticated;
grant select, insert, update on public.option_bot_market_snapshots to service_role;

-- A dedicated application database. No anonymous or browser-table privileges.
create table if not exists public.option_bot_ledgers (
  account text primary key check (account ~ '^[A-Za-z0-9_-]{1,60}$'),
  revision bigint not null default 0 check (revision >= 0),
  data jsonb, updated_at timestamptz not null default now()
);
create table if not exists public.option_bot_backups (
  account text not null, revision bigint not null, data jsonb not null,
  preserved_at timestamptz not null default now(), primary key(account,revision)
);
alter table public.option_bot_ledgers enable row level security;
alter table public.option_bot_backups enable row level security;
revoke all on public.option_bot_ledgers, public.option_bot_backups from public, anon, authenticated;
grant select on public.option_bot_ledgers to service_role;

create or replace function public.option_bot_apply(p_account text,p_base bigint,p_data jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog as $$
declare
  prior public.option_bot_ledgers%rowtype;
begin
  if p_base is null or p_base < 0 or p_data is null or jsonb_typeof(p_data)<>'object' or
     p_data->>'version' is distinct from '1' or octet_length(p_data::text) > 5000000 then
    raise exception 'invalid document';
  end if;
  insert into public.option_bot_ledgers (account) values(p_account) on conflict do nothing;
  select * into strict prior from public.option_bot_ledgers where account=p_account for update;
  if prior.revision <> p_base then return -1; end if;
  if prior.data is not null then
    insert into public.option_bot_backups (account, revision, data) values(p_account,prior.revision,prior.data);
  end if;
  update public.option_bot_ledgers set data=p_data, revision=prior.revision+1, updated_at=now() where account=p_account;
  return prior.revision+1;
end;
$$;
revoke all on function public.option_bot_apply(text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.option_bot_apply(text,bigint,jsonb) to service_role;

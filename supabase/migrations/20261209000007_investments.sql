-- AO FINANCE · migração 7 — investimentos (cadastro, acesso e RLS)
--
-- Mesmo modelo das carteiras: privado = só o titular; compartilhado = linhas em investment_members.
-- Visibilidade e permissões reutilizam os tipos `wallet_visibility` e `wallet_permission`.
-- O administrador do núcleo NÃO tem acesso automático.

create table public.investments (
  id                  uuid primary key default gen_random_uuid(),
  family_id           uuid not null references public.families (id) on delete cascade,
  name                text not null check (char_length(btrim(name)) between 1 and 80),
  ticker              text check (ticker is null or ticker ~ '^[A-Z0-9][A-Z0-9._-]{0,19}$'),
  category            public.investment_category not null,
  institution         text check (institution is null or char_length(btrim(institution)) between 1 and 80),
  visibility          public.wallet_visibility not null,
  owner_id            uuid references public.profiles (id),
  holder_id           uuid, -- rótulo de titular (integrante do núcleo); em privado, o próprio dono
  valuation_mode      public.investment_valuation_mode not null,
  contracted_rate_pct numeric(9, 4) check (contracted_rate_pct is null or contracted_rate_pct between 0 and 1000),
  index_kind          public.investment_index_kind,
  maturity_on         date,
  notes               text check (notes is null or char_length(notes) <= 1000),
  created_by          uuid not null references public.profiles (id),
  archived_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (id, family_id),
  foreign key (family_id, holder_id) references public.family_members (family_id, user_id),
  check ((visibility = 'private') = (owner_id is not null)),
  check (visibility = 'shared' or holder_id is null or holder_id = owner_id),
  -- taxa, indexador e vencimento só fazem sentido em renda fixa
  check (category in ('cdb_rdb', 'lci_lca', 'treasury')
         or (contracted_rate_pct is null and index_kind is null and maturity_on is null)),
  -- ativos negociados precisam de código
  check (category not in ('stock', 'fii', 'etf', 'crypto') or ticker is not null),
  -- CDB/LCI/LCA são controlados por valor, nunca por cotas
  check (category not in ('cdb_rdb', 'lci_lca') or valuation_mode = 'total_value')
);

create index investments_family_idx on public.investments (family_id);
create index investments_owner_idx on public.investments (owner_id) where owner_id is not null;
create index investments_ticker_idx on public.investments (ticker) where ticker is not null and archived_at is null;
create unique index investments_unique_name on public.investments (
  family_id,
  coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(btrim(name))
) where archived_at is null;

create trigger investments_updated_at before update on public.investments
  for each row execute function private.set_updated_at();

create table public.investment_members (
  investment_id uuid not null,
  family_id     uuid not null,
  user_id       uuid not null,
  permission    public.wallet_permission not null default 'view',
  created_at    timestamptz not null default now(),
  primary key (investment_id, user_id),
  foreign key (investment_id, family_id) references public.investments (id, family_id) on delete cascade,
  foreign key (family_id, user_id) references public.family_members (family_id, user_id) on delete cascade
);

create function private.ensure_investment_is_shared()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.investments i where i.id = new.investment_id and i.visibility = 'shared'
  ) then
    raise exception 'investment_not_shared' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger investment_members_only_shared
  before insert or update on public.investment_members
  for each row execute function private.ensure_investment_is_shared();

-- Nível de acesso: 0 nenhum · 1 ver · 2 editar · 3 gerenciar
create function private.investment_access_level(p_investment_id uuid)
returns smallint
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when i.visibility = 'private' then
        case when i.owner_id = (select auth.uid()) then 3 else 0 end
      else coalesce((
        select case im.permission when 'view' then 1 when 'edit' then 2 when 'manage' then 3 end
        from public.investment_members im
        where im.investment_id = i.id and im.user_id = (select auth.uid())
      ), 0)
    end
    from public.investments i
    where i.id = p_investment_id
  ), 0)::smallint;
$$;

revoke execute on function private.ensure_investment_is_shared() from public, anon, authenticated;
revoke execute on function private.investment_access_level(uuid) from public, anon;
grant execute on function private.investment_access_level(uuid) to authenticated;

alter table public.investments enable row level security;
alter table public.investment_members enable row level security;

revoke all on public.investments, public.investment_members from anon, authenticated;
grant select on public.investments, public.investment_members to authenticated;

create policy investments_select on public.investments for select to authenticated
  using (private.investment_access_level(id) >= 1);

create policy investment_members_select on public.investment_members for select to authenticated
  using (private.investment_access_level(investment_id) >= 1);

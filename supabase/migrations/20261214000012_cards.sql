-- AO FINANCE · migração 12 — cartões de crédito (cadastro, acesso e RLS)
--
-- Mesmo modelo das carteiras e dos investimentos: privado = só o titular; compartilhado = linhas em
-- card_members (view/edit/manage). O administrador do núcleo NÃO tem acesso automático.
-- Nenhum valor (fatura, limite disponível) é gravado aqui: tudo é derivado (migração 14).

create table public.cards (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null references public.families (id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 60),
  label             text check (label is null or char_length(btrim(label)) between 1 and 40), -- bandeira/apelido
  closing_day       smallint not null check (closing_day between 1 and 31),
  due_day           smallint not null check (due_day between 1 and 31),
  limit_cents       bigint check (limit_cents is null or (limit_cents >= 0 and limit_cents <= 999999999999)),
  visibility        public.wallet_visibility not null,
  owner_id          uuid references public.profiles (id), -- preenchido só em cartões privados
  default_wallet_id uuid,                                  -- carteira sugerida para pagar a fatura
  client_request_id uuid,
  created_by        uuid not null references public.profiles (id),
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, family_id),
  foreign key (default_wallet_id, family_id) references public.wallets (id, family_id),
  check ((visibility = 'private') = (owner_id is not null)),
  -- fechamento e vencimento em dias diferentes; se os dois caem no mesmo mês (vencimento depois do
  -- fechamento), o fechamento precisa ser até o dia 27: em fevereiro os dois virariam o dia 28.
  constraint cards_valid_cycle check (closing_day <> due_day and not (due_day > closing_day and closing_day > 27))
);

create index cards_family_idx on public.cards (family_id);
create index cards_owner_idx on public.cards (owner_id) where owner_id is not null;
create unique index cards_unique_name on public.cards (
  family_id,
  coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(btrim(name))
) where archived_at is null;
create unique index cards_request_idx on public.cards (created_by, client_request_id) where client_request_id is not null;

create trigger cards_updated_at before update on public.cards
  for each row execute function private.set_updated_at();

create table public.card_members (
  card_id    uuid not null,
  family_id  uuid not null,
  user_id    uuid not null,
  permission public.wallet_permission not null default 'view',
  created_at timestamptz not null default now(),
  primary key (card_id, user_id),
  foreign key (card_id, family_id) references public.cards (id, family_id) on delete cascade,
  foreign key (family_id, user_id) references public.family_members (family_id, user_id) on delete cascade
);

create function private.ensure_card_is_shared()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.cards c where c.id = new.card_id and c.visibility = 'shared') then
    raise exception 'card_not_shared' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger card_members_only_shared
  before insert or update on public.card_members
  for each row execute function private.ensure_card_is_shared();

-- Nível de acesso: 0 nenhum · 1 ver · 2 editar · 3 gerenciar
create function private.card_access_level(p_card_id uuid)
returns smallint
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when c.visibility = 'private' then
        case when c.owner_id = (select auth.uid()) then 3 else 0 end
      else coalesce((
        select case cm.permission when 'view' then 1 when 'edit' then 2 when 'manage' then 3 end
        from public.card_members cm
        where cm.card_id = c.id and cm.user_id = (select auth.uid())
      ), 0)
    end
    from public.cards c
    where c.id = p_card_id
  ), 0)::smallint;
$$;

revoke execute on function private.ensure_card_is_shared() from public, anon, authenticated;
revoke execute on function private.card_access_level(uuid) from public, anon;
grant execute on function private.card_access_level(uuid) to authenticated;

alter table public.cards enable row level security;
alter table public.card_members enable row level security;

revoke all on public.cards, public.card_members from anon, authenticated;
grant select on public.cards, public.card_members to authenticated;

create policy cards_select on public.cards for select to authenticated
  using (private.card_access_level(id) >= 1);

create policy card_members_select on public.card_members for select to authenticated
  using (private.card_access_level(card_id) >= 1);

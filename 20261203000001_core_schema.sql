-- AO FINANCE · migração 1 — esquema principal
-- Regras de ouro: valores em centavos (bigint), um núcleo familiar por pessoa,
-- carteiras privadas pertencem a um único dono, saldo nunca é gravado (sempre derivado).

create schema if not exists private;

create type public.family_role as enum ('admin', 'member');
create type public.wallet_kind as enum ('bank_account', 'meal_voucher', 'cash', 'other');
create type public.wallet_visibility as enum ('private', 'shared');
create type public.wallet_permission as enum ('view', 'edit', 'manage');
create type public.transaction_kind as enum ('income', 'expense', 'transfer_in', 'transfer_out');

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Perfis -----------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Núcleos familiares -----------------------------------------------------
create table public.families (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.family_members (
  family_id                 uuid not null references public.families (id) on delete cascade,
  user_id                   uuid not null references public.profiles (id) on delete cascade,
  role                      public.family_role not null default 'member',
  can_create_shared_wallets boolean not null default false,
  joined_at                 timestamptz not null default now(),
  primary key (family_id, user_id),
  unique (user_id) -- um núcleo familiar por pessoa (regra da etapa 1)
);

-- exatamente um administrador principal por núcleo
create unique index family_members_one_admin on public.family_members (family_id) where role = 'admin';

create table public.family_invites (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  code        text not null unique,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references public.profiles (id),
  accepted_at timestamptz,
  check ((accepted_by is null) = (accepted_at is null))
);

-- Carteiras --------------------------------------------------------------
create table public.wallets (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  kind        public.wallet_kind not null default 'bank_account',
  visibility  public.wallet_visibility not null,
  owner_id    uuid references public.profiles (id), -- preenchido só em carteiras privadas
  created_by  uuid not null references public.profiles (id),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, family_id),
  check ((visibility = 'private') = (owner_id is not null))
);

create index wallets_family_idx on public.wallets (family_id);
create index wallets_owner_idx on public.wallets (owner_id) where owner_id is not null;
create unique index wallets_unique_name on public.wallets (
  family_id,
  coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(btrim(name))
) where archived_at is null;

create table public.wallet_members (
  wallet_id  uuid not null,
  family_id  uuid not null,
  user_id    uuid not null,
  permission public.wallet_permission not null default 'view',
  created_at timestamptz not null default now(),
  primary key (wallet_id, user_id),
  foreign key (wallet_id, family_id) references public.wallets (id, family_id) on delete cascade,
  foreign key (family_id, user_id) references public.family_members (family_id, user_id) on delete cascade
);

create function private.ensure_wallet_is_shared()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.wallets w where w.id = new.wallet_id and w.visibility = 'shared'
  ) then
    raise exception 'wallet_not_shared' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger wallet_members_only_shared
  before insert or update on public.wallet_members
  for each row execute function private.ensure_wallet_is_shared();

-- Categorias e movimentações ---------------------------------------------
create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  kind       text not null check (kind in ('income', 'expense')),
  created_at timestamptz not null default now(),
  unique (id, family_id)
);

create unique index categories_unique_name on public.categories (family_id, kind, lower(btrim(name)));

create table public.transactions (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null,
  wallet_id         uuid not null,
  kind              public.transaction_kind not null,
  amount_cents      bigint not null check (amount_cents > 0),
  description       text not null check (char_length(btrim(description)) between 1 and 200),
  note              text check (note is null or char_length(note) <= 1000),
  category_id       uuid,
  occurred_on       date not null,
  transfer_group_id uuid,
  created_by        uuid not null references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  foreign key (wallet_id, family_id) references public.wallets (id, family_id),
  foreign key (category_id, family_id) references public.categories (id, family_id),
  check ((kind in ('transfer_in', 'transfer_out')) = (transfer_group_id is not null))
);

create index transactions_wallet_date_idx on public.transactions (wallet_id, occurred_on desc) where deleted_at is null;
create index transactions_family_idx on public.transactions (family_id);

-- updated_at automático
create trigger profiles_updated_at     before update on public.profiles     for each row execute function private.set_updated_at();
create trigger families_updated_at     before update on public.families     for each row execute function private.set_updated_at();
create trigger wallets_updated_at      before update on public.wallets      for each row execute function private.set_updated_at();
create trigger transactions_updated_at before update on public.transactions for each row execute function private.set_updated_at();

-- Perfil criado automaticamente no cadastro -------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
        nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), ''),
        'Usuário'
      ),
      80
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

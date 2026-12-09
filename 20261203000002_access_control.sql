-- AO FINANCE · migração 2 — controle de acesso (funções auxiliares, RLS e privilégios)
--
-- Modelo de acesso:
--  * Leitura passa por RLS; escrita sensível passa por funções RPC (migração 3).
--  * O administrador principal gerencia o núcleo, mas NÃO enxerga carteiras privadas
--    de ninguém, nem carteiras compartilhadas das quais não participa.
--  * Nível de acesso a uma carteira: 0 nenhum · 1 ver · 2 editar · 3 gerenciar.

create function private.is_family_member(p_family_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = p_family_id and fm.user_id = (select auth.uid())
  );
$$;

create function private.is_family_admin(p_family_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = p_family_id and fm.user_id = (select auth.uid()) and fm.role = 'admin'
  );
$$;

create function private.shares_family_with(p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members me
    join public.family_members other on other.family_id = me.family_id
    where me.user_id = (select auth.uid()) and other.user_id = p_user_id
  );
$$;

create function private.wallet_access_level(p_wallet_id uuid)
returns smallint
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when w.visibility = 'private' then
        case when w.owner_id = (select auth.uid()) then 3 else 0 end
      else coalesce((
        select case wm.permission when 'view' then 1 when 'edit' then 2 when 'manage' then 3 end
        from public.wallet_members wm
        where wm.wallet_id = w.id and wm.user_id = (select auth.uid())
      ), 0)
    end
    from public.wallets w
    where w.id = p_wallet_id
  ), 0)::smallint;
$$;

-- Funções privadas: ninguém executa por padrão; só as auxiliares de RLS são liberadas.
revoke all on schema private from public, anon;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function
  private.is_family_member(uuid),
  private.is_family_admin(uuid),
  private.shares_family_with(uuid),
  private.wallet_access_level(uuid)
to authenticated;

-- RLS ligada em todas as tabelas -------------------------------------------
alter table public.profiles       enable row level security;
alter table public.families       enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.wallets        enable row level security;
alter table public.wallet_members enable row level security;
alter table public.categories     enable row level security;
alter table public.transactions   enable row level security;

-- Privilégios mínimos: anônimo não acessa nada; autenticado só o necessário.
revoke all on
  public.profiles, public.families, public.family_members, public.family_invites,
  public.wallets, public.wallet_members, public.categories, public.transactions
from anon, authenticated;

grant select on
  public.profiles, public.families, public.family_members, public.family_invites,
  public.wallets, public.wallet_members, public.categories, public.transactions
to authenticated;

grant update (display_name)              on public.profiles       to authenticated;
grant update (name)                      on public.families       to authenticated;
grant update (can_create_shared_wallets) on public.family_members to authenticated;

-- Políticas ----------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_family_with(id));

create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy families_select on public.families for select to authenticated
  using (private.is_family_member(id));

create policy families_update_admin on public.families for update to authenticated
  using (private.is_family_admin(id)) with check (private.is_family_admin(id));

create policy family_members_select on public.family_members for select to authenticated
  using (private.is_family_member(family_id));

create policy family_members_update_admin on public.family_members for update to authenticated
  using (private.is_family_admin(family_id)) with check (private.is_family_admin(family_id));

create policy family_invites_select_admin on public.family_invites for select to authenticated
  using (private.is_family_admin(family_id));

create policy wallets_select on public.wallets for select to authenticated
  using (private.wallet_access_level(id) >= 1);

create policy wallet_members_select on public.wallet_members for select to authenticated
  using (private.wallet_access_level(wallet_id) >= 1);

create policy categories_select on public.categories for select to authenticated
  using (private.is_family_member(family_id));

create policy transactions_select on public.transactions for select to authenticated
  using (deleted_at is null and private.wallet_access_level(wallet_id) >= 1);

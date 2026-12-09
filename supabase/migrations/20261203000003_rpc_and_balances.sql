-- AO FINANCE · migração 3 — operações (RPC) e saldos
-- Toda escrita sensível acontece em funções com validação no servidor.
-- As mensagens de erro são códigos estáveis que o frontend traduz.

create function public.create_family(p_name text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_family_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if exists (select 1 from public.family_members where user_id = v_uid) then
    raise exception 'already_in_family' using errcode = 'P0001';
  end if;

  insert into public.families (name, created_by) values (btrim(p_name), v_uid)
  returning id into v_family_id;

  insert into public.family_members (family_id, user_id, role)
  values (v_family_id, v_uid, 'admin');

  insert into public.wallets (family_id, name, kind, visibility, owner_id, created_by)
  values (v_family_id, 'Conta principal', 'bank_account', 'private', v_uid, v_uid);

  return v_family_id;
end;
$$;

create function public.create_wallet(
  p_family_id uuid,
  p_name text,
  p_kind public.wallet_kind,
  p_visibility public.wallet_visibility
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_wallet_id uuid;
  v_member public.family_members;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  select * into v_member from public.family_members
  where family_id = p_family_id and user_id = v_uid;
  if not found then raise exception 'not_family_member' using errcode = 'P0001'; end if;

  if p_visibility = 'shared'
     and not (v_member.role = 'admin' or v_member.can_create_shared_wallets) then
    raise exception 'cannot_create_shared_wallet' using errcode = 'P0001';
  end if;

  insert into public.wallets (family_id, name, kind, visibility, owner_id, created_by)
  values (
    p_family_id, btrim(p_name), p_kind, p_visibility,
    case when p_visibility = 'private' then v_uid end,
    v_uid
  )
  returning id into v_wallet_id;

  if p_visibility = 'shared' then
    insert into public.wallet_members (wallet_id, family_id, user_id, permission)
    values (v_wallet_id, p_family_id, v_uid, 'manage');
  end if;

  return v_wallet_id;
exception
  when unique_violation then
    raise exception 'wallet_name_taken' using errcode = 'P0001';
end;
$$;

create function public.create_family_invite(p_family_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if not private.is_family_admin(p_family_id) then
    raise exception 'not_family_admin' using errcode = 'P0001';
  end if;

  insert into public.family_invites (family_id, code, created_by) values (p_family_id, v_code, v_uid);
  return v_code;
end;
$$;

create function public.accept_family_invite(p_code text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite public.family_invites;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if exists (select 1 from public.family_members where user_id = v_uid) then
    raise exception 'already_in_family' using errcode = 'P0001';
  end if;

  select * into v_invite from public.family_invites
  where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
    and accepted_at is null and expires_at > now()
  for update;
  -- mesmo erro para inexistente, expirado ou já usado: não revela qual é o caso
  if not found then raise exception 'invalid_invite' using errcode = 'P0001'; end if;

  insert into public.family_members (family_id, user_id, role)
  values (v_invite.family_id, v_uid, 'member');

  update public.family_invites set accepted_by = v_uid, accepted_at = now() where id = v_invite.id;

  insert into public.wallets (family_id, name, kind, visibility, owner_id, created_by)
  values (v_invite.family_id, 'Conta principal', 'bank_account', 'private', v_uid, v_uid);

  return v_invite.family_id;
end;
$$;

revoke execute on function
  public.create_family(text),
  public.create_wallet(uuid, text, public.wallet_kind, public.wallet_visibility),
  public.create_family_invite(uuid),
  public.accept_family_invite(text)
from public, anon;

grant execute on function
  public.create_family(text),
  public.create_wallet(uuid, text, public.wallet_kind, public.wallet_visibility),
  public.create_family_invite(uuid),
  public.accept_family_invite(text)
to authenticated;

-- Saldos: sempre derivados das movimentações (nunca gravados).
-- security_invoker => a view respeita a RLS de quem consulta.
create view public.wallet_balances with (security_invoker = true) as
select
  w.id as wallet_id,
  w.family_id,
  coalesce(sum(
    case when t.kind in ('income', 'transfer_in') then t.amount_cents else -t.amount_cents end
  ), 0)::bigint as balance_cents
from public.wallets w
left join public.transactions t on t.wallet_id = w.id and t.deleted_at is null
group by w.id, w.family_id;

revoke all on public.wallet_balances from anon, authenticated;
grant select on public.wallet_balances to authenticated;

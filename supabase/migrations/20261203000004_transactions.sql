-- AO FINANCE · migração 4 — lançamentos, transferências, auditoria e categorias padrão
--
-- Toda escrita em `transactions` acontece nestas funções, de forma atômica e validada no servidor.
-- O cliente continua sem INSERT/UPDATE/DELETE direto na tabela.

-- Idempotência: reenviar o mesmo pedido (duplo toque, queda de rede) nunca duplica o lançamento.
alter table public.transactions add column client_request_id uuid;
create unique index transactions_client_request_idx
  on public.transactions (created_by, client_request_id) where client_request_id is not null;
alter table public.transactions
  add constraint transactions_amount_max check (amount_cents <= 999999999999);

-- Auditoria: cada criação, edição e exclusão deixa um registro com o antes e o depois.
create table public.transaction_events (
  id             bigint generated always as identity primary key,
  transaction_id uuid not null references public.transactions (id),
  wallet_id      uuid not null,
  family_id      uuid not null,
  actor_id       uuid not null references public.profiles (id),
  action         text not null check (action in ('create', 'update', 'delete')),
  before         jsonb,
  after          jsonb,
  created_at     timestamptz not null default now()
);
create index transaction_events_tx_idx on public.transaction_events (transaction_id);

alter table public.transaction_events enable row level security;
revoke all on public.transaction_events from anon, authenticated;
grant select on public.transaction_events to authenticated;
create policy transaction_events_select on public.transaction_events for select to authenticated
  using (private.wallet_access_level(wallet_id) >= 1);

-- Categorias padrão (dados de referência; cada núcleo pode ter as suas no futuro).
create function private.seed_default_categories(p_family_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.categories (family_id, name, kind)
  select p_family_id, c.name, c.kind
  from (values
    ('Alimentação', 'expense'), ('Moradia', 'expense'), ('Transporte', 'expense'),
    ('Saúde', 'expense'), ('Educação', 'expense'), ('Lazer', 'expense'),
    ('Contas e serviços', 'expense'), ('Outros', 'expense'),
    ('Salário', 'income'), ('Outras receitas', 'income')
  ) as c(name, kind)
  on conflict do nothing;
$$;
revoke execute on function private.seed_default_categories(uuid) from public, anon, authenticated;

-- Núcleos que já existem (criados na etapa 1) também recebem as categorias.
select private.seed_default_categories(id) from public.families;

-- create_family passa a semear as categorias (mesmo corpo da migração 3 + 1 linha).
create or replace function public.create_family(p_name text)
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

  perform private.seed_default_categories(v_family_id);

  return v_family_id;
end;
$$;

-- Validação compartilhada (valor, data, texto) ------------------------------------------
create function private.validate_money_text_date(
  p_amount_cents bigint, p_description text, p_note text, p_occurred_on date
) returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if p_amount_cents is null or p_amount_cents < 1 or p_amount_cents > 999999999999 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 1 and 200 then
    raise exception 'invalid_description' using errcode = 'P0001';
  end if;
  if p_note is not null and char_length(p_note) > 1000 then
    raise exception 'invalid_note' using errcode = 'P0001';
  end if;
  if p_occurred_on is null or p_occurred_on < date '2000-01-01'
     or p_occurred_on > (current_date + interval '5 years')::date then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;
end;
$$;
revoke execute on function private.validate_money_text_date(bigint, text, text, date) from public, anon, authenticated;

-- Receita ou despesa ----------------------------------------------------------------------
create function public.create_transaction(
  p_wallet_id uuid,
  p_kind public.transaction_kind,
  p_amount_cents bigint,
  p_description text,
  p_occurred_on date,
  p_category_id uuid default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_wallet public.wallets;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if p_kind not in ('income', 'expense') then raise exception 'invalid_kind' using errcode = 'P0001'; end if;
  perform private.validate_money_text_date(p_amount_cents, p_description, p_note, p_occurred_on);

  select * into v_wallet from public.wallets where id = p_wallet_id and archived_at is null;
  if not found or private.wallet_access_level(p_wallet_id) < 2 then
    raise exception 'no_wallet_access' using errcode = 'P0001';
  end if;

  if p_category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = p_category_id and c.family_id = v_wallet.family_id and c.kind = p_kind::text
  ) then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;

  insert into public.transactions (
    family_id, wallet_id, kind, amount_cents, description, note, category_id,
    occurred_on, created_by, client_request_id
  ) values (
    v_wallet.family_id, p_wallet_id, p_kind, p_amount_cents, btrim(p_description), nullif(btrim(p_note), ''),
    p_category_id, p_occurred_on, v_uid, p_client_request_id
  )
  on conflict (created_by, client_request_id) where client_request_id is not null do nothing
  returning id into v_id;

  if v_id is null then -- mesmo pedido já processado: devolve o lançamento original
    select id into v_id from public.transactions
    where created_by = v_uid and client_request_id = p_client_request_id;
    return v_id;
  end if;

  insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, after)
  select t.id, t.wallet_id, t.family_id, v_uid, 'create', to_jsonb(t) from public.transactions t where t.id = v_id;

  return v_id;
end;
$$;

-- Editar valor, descrição, data, categoria e observação (carteira e tipo não mudam) ----------
create function public.update_transaction(
  p_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_occurred_on date,
  p_category_id uuid default null,
  p_note text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.transactions;
  v_new public.transactions;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  select * into v_old from public.transactions where id = p_id and deleted_at is null for update;
  -- mesmo erro para "não existe" e "sem acesso": não revela lançamentos alheios
  if not found or private.wallet_access_level(v_old.wallet_id) < 2 then
    raise exception 'transaction_not_found' using errcode = 'P0001';
  end if;
  if v_old.kind in ('transfer_in', 'transfer_out') then
    raise exception 'transfer_not_editable' using errcode = 'P0001';
  end if;

  perform private.validate_money_text_date(p_amount_cents, p_description, p_note, p_occurred_on);

  if p_category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = p_category_id and c.family_id = v_old.family_id and c.kind = v_old.kind::text
  ) then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;

  update public.transactions
  set amount_cents = p_amount_cents, description = btrim(p_description),
      note = nullif(btrim(p_note), ''), category_id = p_category_id, occurred_on = p_occurred_on
  where id = p_id
  returning * into v_new;

  insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, before, after)
  values (p_id, v_new.wallet_id, v_new.family_id, v_uid, 'update', to_jsonb(v_old), to_jsonb(v_new));
end;
$$;

-- Excluir (lógico). Transferência exclui as duas pontas juntas. ------------------------------
create function public.delete_transaction(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tx public.transactions;
  v_row public.transactions;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  select * into v_tx from public.transactions where id = p_id and deleted_at is null for update;
  if not found or private.wallet_access_level(v_tx.wallet_id) < 2 then
    raise exception 'transaction_not_found' using errcode = 'P0001';
  end if;

  if v_tx.transfer_group_id is not null and exists (
    select 1 from public.transactions t
    where t.transfer_group_id = v_tx.transfer_group_id and t.deleted_at is null
      and private.wallet_access_level(t.wallet_id) < 2
  ) then
    raise exception 'no_wallet_access' using errcode = 'P0001';
  end if;

  for v_row in
    update public.transactions t set deleted_at = now()
    where t.deleted_at is null
      and (t.id = p_id or (v_tx.transfer_group_id is not null and t.transfer_group_id = v_tx.transfer_group_id))
    returning t.*
  loop
    insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, before, after)
    values (v_row.id, v_row.wallet_id, v_row.family_id, v_uid, 'delete', to_jsonb(v_row) - 'deleted_at', to_jsonb(v_row));
  end loop;
end;
$$;

-- Transferência entre carteiras (duas pontas no mesmo instante, ou nenhuma) ------------------
create function public.create_transfer(
  p_from_wallet_id uuid,
  p_to_wallet_id uuid,
  p_amount_cents bigint,
  p_occurred_on date,
  p_note text default null,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_from public.wallets;
  v_to public.wallets;
  v_group uuid := gen_random_uuid();
  v_out_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  perform private.validate_money_text_date(p_amount_cents, 'transferência', p_note, p_occurred_on);
  if p_from_wallet_id = p_to_wallet_id then raise exception 'same_wallet' using errcode = 'P0001'; end if;

  select * into v_from from public.wallets where id = p_from_wallet_id and archived_at is null;
  if not found or private.wallet_access_level(p_from_wallet_id) < 2 then
    raise exception 'no_wallet_access' using errcode = 'P0001';
  end if;
  select * into v_to from public.wallets where id = p_to_wallet_id and archived_at is null;
  if not found or private.wallet_access_level(p_to_wallet_id) < 2 then
    raise exception 'no_wallet_access' using errcode = 'P0001';
  end if;

  -- o vale-alimentação é independente: não entra nem sai dinheiro dele por transferência
  if v_from.kind = 'meal_voucher' or v_to.kind = 'meal_voucher' then
    raise exception 'voucher_transfer_not_allowed' using errcode = 'P0001';
  end if;

  insert into public.transactions (
    family_id, wallet_id, kind, amount_cents, description, note, occurred_on,
    transfer_group_id, created_by, client_request_id
  ) values (
    v_from.family_id, v_from.id, 'transfer_out', p_amount_cents, 'Transferência para ' || v_to.name,
    nullif(btrim(p_note), ''), p_occurred_on, v_group, v_uid, p_client_request_id
  )
  on conflict (created_by, client_request_id) where client_request_id is not null do nothing
  returning id into v_out_id;

  if v_out_id is null then -- mesmo pedido já processado
    select transfer_group_id into v_group from public.transactions
    where created_by = v_uid and client_request_id = p_client_request_id;
    return v_group;
  end if;

  insert into public.transactions (
    family_id, wallet_id, kind, amount_cents, description, note, occurred_on, transfer_group_id, created_by
  ) values (
    v_to.family_id, v_to.id, 'transfer_in', p_amount_cents, 'Transferência de ' || v_from.name,
    nullif(btrim(p_note), ''), p_occurred_on, v_group, v_uid
  );

  insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, after)
  select t.id, t.wallet_id, t.family_id, v_uid, 'create', to_jsonb(t)
  from public.transactions t where t.transfer_group_id = v_group;

  return v_group;
end;
$$;

revoke execute on function
  public.create_transaction(uuid, public.transaction_kind, bigint, text, date, uuid, text, uuid),
  public.update_transaction(uuid, bigint, text, date, uuid, text),
  public.delete_transaction(uuid),
  public.create_transfer(uuid, uuid, bigint, date, text, uuid)
from public, anon;

grant execute on function
  public.create_transaction(uuid, public.transaction_kind, bigint, text, date, uuid, text, uuid),
  public.update_transaction(uuid, bigint, text, date, uuid, text),
  public.delete_transaction(uuid),
  public.create_transfer(uuid, uuid, bigint, date, text, uuid)
to authenticated;

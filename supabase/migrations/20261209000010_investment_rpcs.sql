-- AO FINANCE · migração 10 — operações de investimento (RPC), integração com carteiras e travas
--
-- Toda escrita acontece aqui, de forma atômica e validada no servidor.
-- Um movimento COM carteira de liquidação cria o lançamento bancário na mesma transação:
--   compra/aporte  → investment_out  (não é despesa)
--   venda/resgate/amortização → investment_in (não é receita)
--   proventos      → income, categoria "Rendimentos de investimentos" (é renda)
-- Códigos de erro estáveis (mensagem = código) são traduzidos pelo front.

-- Categoria padrão para proventos recebidos ----------------------------------------------
create or replace function private.seed_default_categories(p_family_id uuid)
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
    ('Salário', 'income'), ('Outras receitas', 'income'),
    ('Rendimentos de investimentos', 'income')
  ) as c(name, kind)
  on conflict do nothing;
$$;
revoke execute on function private.seed_default_categories(uuid) from public, anon, authenticated;
select private.seed_default_categories(id) from public.families;

-- Saldo: investment_in é ENTRADA de dinheiro na carteira (sem isto seria subtraído) -----------
create or replace view public.wallet_balances with (security_invoker = true) as
select
  w.id as wallet_id,
  w.family_id,
  coalesce(sum(
    case when t.occurred_on <= (now() at time zone f.timezone)::date then
      case when t.kind in ('income', 'transfer_in', 'investment_in') then t.amount_cents else -t.amount_cents end
    end
  ), 0)::bigint as balance_cents,
  coalesce(sum(
    case when t.occurred_on > (now() at time zone f.timezone)::date then
      case when t.kind in ('income', 'transfer_in', 'investment_in') then t.amount_cents else -t.amount_cents end
    end
  ), 0)::bigint as scheduled_cents
from public.wallets w
join public.families f on f.id = w.family_id
left join public.transactions t on t.wallet_id = w.id and t.deleted_at is null
group by w.id, w.family_id, f.timezone;

-- Trava: o lançamento bancário de um movimento só muda pelo próprio movimento -----------------
create function private.guard_linked_transactions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.investment_internal', true) = 'on' then return new; end if;
  if exists (
    select 1 from public.investment_movements mv
    where mv.wallet_transaction_id = old.id and mv.deleted_at is null
  ) then
    raise exception 'linked_to_investment' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function private.guard_linked_transactions() from public, anon, authenticated;
create trigger transactions_linked_guard before update on public.transactions
  for each row execute function private.guard_linked_transactions();

-- Validação de um movimento (regras por modo de controle e por tipo) ----------------------------
create function private.validate_movement(
  p_mode public.investment_valuation_mode,
  p_kind public.investment_movement_kind,
  p_quantity numeric,
  p_fees bigint,
  p_tax bigint
) returns void
language plpgsql immutable
set search_path = ''
as $$
declare
  v_moves_position boolean := p_kind in ('buy', 'sell', 'contribution', 'redemption');
  v_is_income boolean := p_kind in ('dividend', 'jcp', 'fii_yield', 'fixed_income_interest');
begin
  if v_moves_position and p_mode = 'unit_price' and p_quantity is null then
    raise exception 'quantity_required' using errcode = 'P0001';
  end if;
  if p_quantity is not null and (not v_moves_position or p_mode = 'total_value') then
    raise exception 'quantity_not_allowed' using errcode = 'P0001';
  end if;
  if p_quantity is not null and (p_quantity <= 0 or p_quantity >= 1e16) then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;
  if coalesce(p_fees, 0) < 0 or coalesce(p_fees, 0) > 999999999999 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if coalesce(p_tax, 0) < 0 or (coalesce(p_tax, 0) > 0 and not v_is_income) then
    raise exception 'invalid_tax' using errcode = 'P0001';
  end if;
end;
$$;
revoke execute on function private.validate_movement(public.investment_valuation_mode, public.investment_movement_kind, numeric, bigint, bigint) from public, anon, authenticated;

-- Cadastro -------------------------------------------------------------------------------------
create function public.create_investment(
  p_name text,
  p_category public.investment_category,
  p_visibility public.wallet_visibility,
  p_valuation_mode public.investment_valuation_mode default null,
  p_ticker text default null,
  p_institution text default null,
  p_holder_id uuid default null,
  p_contracted_rate_pct numeric default null,
  p_index_kind public.investment_index_kind default null,
  p_maturity_on date default null,
  p_notes text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_member public.family_members;
  v_id uuid;
  v_mode public.investment_valuation_mode;
  v_ticker text := nullif(upper(btrim(coalesce(p_ticker, ''))), '');
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_member from public.family_members where user_id = v_uid;
  if not found then raise exception 'not_family_member' using errcode = 'P0001'; end if;

  if p_visibility = 'shared' and not (v_member.role = 'admin' or v_member.can_create_shared_wallets) then
    raise exception 'cannot_create_shared_investment' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_ticker is not null and v_ticker !~ '^[A-Z0-9][A-Z0-9._-]{0,19}$' then
    raise exception 'invalid_ticker' using errcode = 'P0001';
  end if;
  if p_holder_id is not null and p_visibility = 'shared' and not exists (
    select 1 from public.family_members fm where fm.family_id = v_member.family_id and fm.user_id = p_holder_id
  ) then
    raise exception 'invalid_holder' using errcode = 'P0001';
  end if;

  v_mode := coalesce(
    p_valuation_mode,
    (case when p_category in ('stock', 'fii', 'etf', 'crypto') then 'unit_price' else 'total_value' end)::public.investment_valuation_mode
  );

  insert into public.investments (
    family_id, name, ticker, category, institution, visibility, owner_id, holder_id, valuation_mode,
    contracted_rate_pct, index_kind, maturity_on, notes, created_by
  ) values (
    v_member.family_id, btrim(p_name), v_ticker, p_category, nullif(btrim(p_institution), ''), p_visibility,
    case when p_visibility = 'private' then v_uid end,
    case when p_visibility = 'shared' then p_holder_id end,
    v_mode, p_contracted_rate_pct, p_index_kind, p_maturity_on, nullif(btrim(p_notes), ''), v_uid
  ) returning id into v_id;

  if p_visibility = 'shared' then
    insert into public.investment_members (investment_id, family_id, user_id, permission)
    values (v_id, v_member.family_id, v_uid, 'manage');
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'investment_name_taken' using errcode = 'P0001';
  when check_violation then raise exception 'invalid_investment' using errcode = 'P0001';
end;
$$;

create function public.update_investment(
  p_id uuid,
  p_name text,
  p_ticker text default null,
  p_institution text default null,
  p_holder_id uuid default null,
  p_contracted_rate_pct numeric default null,
  p_index_kind public.investment_index_kind default null,
  p_maturity_on date default null,
  p_notes text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.investments;
  v_level smallint;
  v_ticker text := nullif(upper(btrim(coalesce(p_ticker, ''))), '');
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_inv from public.investments where id = p_id for update;
  v_level := private.investment_access_level(p_id);
  if not found or v_level = 0 then raise exception 'investment_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_investment_access' using errcode = 'P0001'; end if;
  if v_inv.archived_at is not null then raise exception 'investment_archived' using errcode = 'P0001'; end if;

  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_ticker is not null and v_ticker !~ '^[A-Z0-9][A-Z0-9._-]{0,19}$' then
    raise exception 'invalid_ticker' using errcode = 'P0001';
  end if;
  if p_holder_id is not null and v_inv.visibility = 'shared' and not exists (
    select 1 from public.family_members fm where fm.family_id = v_inv.family_id and fm.user_id = p_holder_id
  ) then
    raise exception 'invalid_holder' using errcode = 'P0001';
  end if;

  -- categoria, visibilidade e modo de controle não mudam: os movimentos dependem deles
  update public.investments set
    name = btrim(p_name), ticker = v_ticker, institution = nullif(btrim(p_institution), ''),
    holder_id = case when v_inv.visibility = 'shared' then p_holder_id end,
    contracted_rate_pct = p_contracted_rate_pct, index_kind = p_index_kind, maturity_on = p_maturity_on,
    notes = nullif(btrim(p_notes), '')
  where id = p_id;
exception
  when unique_violation then raise exception 'investment_name_taken' using errcode = 'P0001';
  when check_violation then raise exception 'invalid_investment' using errcode = 'P0001';
end;
$$;

create function public.archive_investment(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_level smallint := private.investment_access_level(p_id);
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'investment_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_investment_access' using errcode = 'P0001'; end if;
  update public.investments set archived_at = coalesce(archived_at, now()) where id = p_id;
end;
$$;

-- Participantes de investimentos compartilhados ------------------------------------------------
create function public.set_investment_member(
  p_investment_id uuid, p_user_id uuid, p_permission public.wallet_permission
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.investments;
  v_level smallint := private.investment_access_level(p_investment_id);
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'investment_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_investment_access' using errcode = 'P0001'; end if;
  select * into v_inv from public.investments where id = p_investment_id;
  if v_inv.visibility <> 'shared' then raise exception 'investment_not_shared' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.family_members fm where fm.family_id = v_inv.family_id and fm.user_id = p_user_id) then
    raise exception 'not_family_member' using errcode = 'P0001';
  end if;
  if p_user_id = v_uid and p_permission <> 'manage' and not exists (
    select 1 from public.investment_members im
    where im.investment_id = p_investment_id and im.permission = 'manage' and im.user_id <> v_uid
  ) then
    raise exception 'cannot_remove_last_manager' using errcode = 'P0001';
  end if;

  insert into public.investment_members (investment_id, family_id, user_id, permission)
  values (p_investment_id, v_inv.family_id, p_user_id, p_permission)
  on conflict (investment_id, user_id) do update set permission = excluded.permission;
end;
$$;

create function public.remove_investment_member(p_investment_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_level smallint := private.investment_access_level(p_investment_id);
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'investment_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_investment_access' using errcode = 'P0001'; end if;
  if not exists (
    select 1 from public.investment_members im
    where im.investment_id = p_investment_id and im.permission = 'manage' and im.user_id <> p_user_id
  ) and exists (
    select 1 from public.investment_members im
    where im.investment_id = p_investment_id and im.user_id = p_user_id and im.permission = 'manage'
  ) then
    raise exception 'cannot_remove_last_manager' using errcode = 'P0001';
  end if;
  delete from public.investment_members where investment_id = p_investment_id and user_id = p_user_id;
end;
$$;

-- Movimentos -------------------------------------------------------------------------------------
create function public.record_investment_movement(
  p_investment_id uuid,
  p_kind public.investment_movement_kind,
  p_occurred_on date,
  p_amount_cents bigint,
  p_quantity numeric default null,
  p_fees_cents bigint default 0,
  p_tax_withheld_cents bigint default 0,
  p_wallet_id uuid default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.investments;
  v_level smallint := private.investment_access_level(p_investment_id);
  v_wallet public.wallets;
  v_id uuid;
  v_tx_id uuid;
  v_tx_kind public.transaction_kind;
  v_cat uuid;
  v_label text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'investment_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_investment_access' using errcode = 'P0001'; end if;

  -- mesmo pedido já processado: devolve o original (e não cria nada de novo)
  if p_client_request_id is not null then
    select id into v_id from public.investment_movements
    where created_by = v_uid and client_request_id = p_client_request_id;
    if found then return v_id; end if;
  end if;

  select * into v_inv from public.investments where id = p_investment_id;
  if v_inv.archived_at is not null then raise exception 'investment_archived' using errcode = 'P0001'; end if;

  perform private.validate_money_text_date(p_amount_cents, v_inv.name, p_note, p_occurred_on);
  perform private.validate_movement(v_inv.valuation_mode, p_kind, p_quantity, p_fees_cents, p_tax_withheld_cents);

  if p_wallet_id is not null then
    select * into v_wallet from public.wallets where id = p_wallet_id and archived_at is null;
    if not found or v_wallet.family_id <> v_inv.family_id or private.wallet_access_level(p_wallet_id) < 2 then
      raise exception 'no_wallet_access' using errcode = 'P0001';
    end if;
    if v_wallet.kind = 'meal_voucher' then
      raise exception 'voucher_not_allowed_for_investments' using errcode = 'P0001';
    end if;

    v_tx_kind := case
      when p_kind in ('buy', 'contribution') then 'investment_out'
      when p_kind in ('sell', 'redemption', 'amortization') then 'investment_in'
      else 'income' end;
    v_label := case p_kind
      when 'buy' then 'Compra de ' when 'contribution' then 'Aporte em '
      when 'sell' then 'Venda de ' when 'redemption' then 'Resgate de '
      when 'amortization' then 'Amortização de ' when 'dividend' then 'Dividendos de '
      when 'jcp' then 'JCP de ' when 'fii_yield' then 'Rendimento de '
      else 'Juros de ' end;
    if v_tx_kind = 'income' then
      select c.id into v_cat from public.categories c
      where c.family_id = v_inv.family_id and c.kind = 'income' and lower(c.name) = 'rendimentos de investimentos';
    end if;

    insert into public.transactions (
      family_id, wallet_id, kind, amount_cents, description, category_id, occurred_on, created_by
    ) values (
      v_inv.family_id, p_wallet_id, v_tx_kind, p_amount_cents, left(v_label || v_inv.name, 200), v_cat, p_occurred_on, v_uid
    ) returning id into v_tx_id;
  end if;

  insert into public.investment_movements (
    investment_id, family_id, kind, occurred_on, quantity, amount_cents, fees_cents, tax_withheld_cents,
    wallet_id, wallet_transaction_id, note, client_request_id, created_by
  ) values (
    p_investment_id, v_inv.family_id, p_kind, p_occurred_on, p_quantity, p_amount_cents,
    coalesce(p_fees_cents, 0), coalesce(p_tax_withheld_cents, 0),
    p_wallet_id, v_tx_id, nullif(btrim(p_note), ''), p_client_request_id, v_uid
  )
  on conflict (created_by, client_request_id) where client_request_id is not null do nothing
  returning id into v_id;

  if v_id is null then -- corrida entre dois envios iguais: desfaz o lançamento bancário órfão
    perform set_config('app.investment_internal', 'on', true);
    update public.transactions set deleted_at = now() where id = v_tx_id;
    select id into v_id from public.investment_movements
    where created_by = v_uid and client_request_id = p_client_request_id;
    return v_id;
  end if;

  -- estado impossível (ex.: vender mais do que se tem em alguma data) desfaz tudo
  perform 1 from private.replay_position(p_investment_id, null, true);

  insert into public.investment_movement_events (movement_id, investment_id, family_id, actor_id, action, after)
  select m.id, m.investment_id, m.family_id, v_uid, 'create', to_jsonb(m)
  from public.investment_movements m where m.id = v_id;
  if v_tx_id is not null then
    insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, after)
    select t.id, t.wallet_id, t.family_id, v_uid, 'create', to_jsonb(t) from public.transactions t where t.id = v_tx_id;
  end if;
  return v_id;
end;
$$;

create function public.update_investment_movement(
  p_id uuid,
  p_occurred_on date,
  p_amount_cents bigint,
  p_quantity numeric default null,
  p_fees_cents bigint default 0,
  p_tax_withheld_cents bigint default 0,
  p_note text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.investment_movements;
  v_new public.investment_movements;
  v_inv public.investments;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.investment_movements where id = p_id and deleted_at is null for update;
  if not found or private.investment_access_level(v_old.investment_id) = 0 then
    raise exception 'movement_not_found' using errcode = 'P0001';
  end if;
  if private.investment_access_level(v_old.investment_id) < 2 then
    raise exception 'no_investment_access' using errcode = 'P0001';
  end if;
  select * into v_inv from public.investments where id = v_old.investment_id;
  if v_inv.archived_at is not null then raise exception 'investment_archived' using errcode = 'P0001'; end if;

  perform private.validate_money_text_date(p_amount_cents, v_inv.name, p_note, p_occurred_on);
  perform private.validate_movement(v_inv.valuation_mode, v_old.kind, p_quantity, p_fees_cents, p_tax_withheld_cents);

  update public.investment_movements set
    occurred_on = p_occurred_on, amount_cents = p_amount_cents, quantity = p_quantity,
    fees_cents = coalesce(p_fees_cents, 0), tax_withheld_cents = coalesce(p_tax_withheld_cents, 0),
    note = nullif(btrim(p_note), '')
  where id = p_id
  returning * into v_new;

  if v_old.wallet_transaction_id is not null then
    perform set_config('app.investment_internal', 'on', true);
    update public.transactions set amount_cents = p_amount_cents, occurred_on = p_occurred_on
    where id = v_old.wallet_transaction_id;
  end if;

  perform 1 from private.replay_position(v_old.investment_id, null, true);

  insert into public.investment_movement_events (movement_id, investment_id, family_id, actor_id, action, before, after)
  values (p_id, v_new.investment_id, v_new.family_id, v_uid, 'update', to_jsonb(v_old), to_jsonb(v_new));
end;
$$;

create function public.delete_investment_movement(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.investment_movements;
  v_new public.investment_movements;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.investment_movements where id = p_id and deleted_at is null for update;
  if not found or private.investment_access_level(v_old.investment_id) = 0 then
    raise exception 'movement_not_found' using errcode = 'P0001';
  end if;
  if private.investment_access_level(v_old.investment_id) < 2 then
    raise exception 'no_investment_access' using errcode = 'P0001';
  end if;

  update public.investment_movements set deleted_at = now() where id = p_id returning * into v_new;

  if v_old.wallet_transaction_id is not null then
    perform set_config('app.investment_internal', 'on', true);
    update public.transactions set deleted_at = now() where id = v_old.wallet_transaction_id and deleted_at is null;
    insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, before, after)
    select t.id, t.wallet_id, t.family_id, v_uid, 'delete', to_jsonb(t) - 'deleted_at', to_jsonb(t)
    from public.transactions t where t.id = v_old.wallet_transaction_id;
  end if;

  -- apagar uma compra da qual uma venda posterior depende é recusado
  perform 1 from private.replay_position(v_old.investment_id, null, true);

  insert into public.investment_movement_events (movement_id, investment_id, family_id, actor_id, action, before, after)
  values (p_id, v_old.investment_id, v_old.family_id, v_uid, 'delete', to_jsonb(v_old), to_jsonb(v_new));
end;
$$;

-- Avaliações ---------------------------------------------------------------------------------------
create function public.record_investment_valuation(
  p_investment_id uuid,
  p_as_of date,
  p_unit_price_cents numeric default null,
  p_total_value_cents bigint default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.investments;
  v_level smallint := private.investment_access_level(p_investment_id);
  v_today date;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'investment_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_investment_access' using errcode = 'P0001'; end if;
  select * into v_inv from public.investments where id = p_investment_id;
  if v_inv.archived_at is not null then raise exception 'investment_archived' using errcode = 'P0001'; end if;

  select (now() at time zone f.timezone)::date into v_today from public.families f where f.id = v_inv.family_id;
  if p_as_of is null or p_as_of < date '2000-01-01' or p_as_of > v_today then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;
  if v_inv.valuation_mode = 'unit_price' then
    if p_unit_price_cents is null or p_unit_price_cents <= 0 or p_total_value_cents is not null then
      raise exception 'invalid_valuation' using errcode = 'P0001';
    end if;
  elsif p_total_value_cents is null or p_total_value_cents < 0 or p_total_value_cents > 999999999999
        or p_unit_price_cents is not null then
    raise exception 'invalid_valuation' using errcode = 'P0001';
  end if;

  insert into public.investment_valuations (
    investment_id, family_id, as_of, unit_price_cents, total_value_cents, source, created_by
  ) values (
    p_investment_id, v_inv.family_id, p_as_of, p_unit_price_cents, p_total_value_cents, 'manual', v_uid
  )
  on conflict (investment_id, as_of) do update
    set unit_price_cents = excluded.unit_price_cents, total_value_cents = excluded.total_value_cents, source = 'manual'
  returning id into v_id;
  return v_id;
end;
$$;

create function public.delete_investment_valuation(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_val public.investment_valuations;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_val from public.investment_valuations where id = p_id for update;
  if not found or private.investment_access_level(v_val.investment_id) = 0 then
    raise exception 'valuation_not_found' using errcode = 'P0001';
  end if;
  if private.investment_access_level(v_val.investment_id) < 2 then
    raise exception 'no_investment_access' using errcode = 'P0001';
  end if;
  delete from public.investment_valuations where id = p_id;
end;
$$;

revoke execute on function
  public.create_investment(text, public.investment_category, public.wallet_visibility, public.investment_valuation_mode, text, text, uuid, numeric, public.investment_index_kind, date, text),
  public.update_investment(uuid, text, text, text, uuid, numeric, public.investment_index_kind, date, text),
  public.archive_investment(uuid),
  public.set_investment_member(uuid, uuid, public.wallet_permission),
  public.remove_investment_member(uuid, uuid),
  public.record_investment_movement(uuid, public.investment_movement_kind, date, bigint, numeric, bigint, bigint, uuid, text, uuid),
  public.update_investment_movement(uuid, date, bigint, numeric, bigint, bigint, text),
  public.delete_investment_movement(uuid),
  public.record_investment_valuation(uuid, date, numeric, bigint),
  public.delete_investment_valuation(uuid)
from public, anon;

grant execute on function
  public.create_investment(text, public.investment_category, public.wallet_visibility, public.investment_valuation_mode, text, text, uuid, numeric, public.investment_index_kind, date, text),
  public.update_investment(uuid, text, text, text, uuid, numeric, public.investment_index_kind, date, text),
  public.archive_investment(uuid),
  public.set_investment_member(uuid, uuid, public.wallet_permission),
  public.remove_investment_member(uuid, uuid),
  public.record_investment_movement(uuid, public.investment_movement_kind, date, bigint, numeric, bigint, bigint, uuid, text, uuid),
  public.update_investment_movement(uuid, date, bigint, numeric, bigint, bigint, text),
  public.delete_investment_movement(uuid),
  public.record_investment_valuation(uuid, date, numeric, bigint),
  public.delete_investment_valuation(uuid)
to authenticated;

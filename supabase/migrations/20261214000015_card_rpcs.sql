-- AO FINANCE · migração 15 — operações do cartão (RPC), pagamento de fatura e travas
--
-- Toda escrita acontece aqui, de forma atômica e validada no servidor. Códigos de erro estáveis.
--  * Compra/estorno: gera as parcelas e as faturas que faltarem. Parcela NÃO mexe em saldo de carteira.
--  * Pagar fatura: cria um lançamento `card_payment` (sai da carteira; neutro no orçamento) na mesma
--    transação. O lançamento fica travado contra edição direta (`linked_to_card_payment`).
--  * Fatura com pagamento trava valor/data/parcelas das compras nela (`card_invoice_locked`).
--  * Nenhuma fatura pode ficar com pago > total (`card_invoice_overpaid`).
--  * Vale-alimentação nunca paga fatura.

-- Auxiliares -------------------------------------------------------------------------------------
create function private.card_log(
  p_card_id uuid, p_family_id uuid, p_entity text, p_entity_id uuid, p_action text, p_before jsonb, p_after jsonb
) returns void
language sql security definer
set search_path = ''
as $$
  insert into public.card_events (card_id, family_id, entity, entity_id, actor_id, action, before, after)
  values (p_card_id, p_family_id, p_entity, p_entity_id, (select auth.uid()), p_action, p_before, p_after);
$$;

-- Carteira que pode pagar fatura: do mesmo núcleo, ativa, com acesso de edição e que não seja vale.
create function private.card_check_payment_wallet(p_wallet_id uuid, p_family_id uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_wallet public.wallets;
begin
  select * into v_wallet from public.wallets where id = p_wallet_id and archived_at is null;
  if not found or v_wallet.family_id <> p_family_id or private.wallet_access_level(p_wallet_id) < 2 then
    raise exception 'no_wallet_access' using errcode = 'P0001';
  end if;
  if v_wallet.kind = 'meal_voucher' then
    raise exception 'voucher_not_allowed_for_card_payment' using errcode = 'P0001';
  end if;
end;
$$;

create function private.card_validate_days(p_closing_day integer, p_due_day integer)
returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if p_closing_day is null or p_due_day is null
     or p_closing_day not between 1 and 31 or p_due_day not between 1 and 31
     or p_closing_day = p_due_day
     or (p_due_day > p_closing_day and p_closing_day > 27) then
    raise exception 'card_invalid_cycle' using errcode = 'P0001';
  end if;
end;
$$;

create function private.card_validate_purchase(
  p_kind public.card_purchase_kind, p_description text, p_note text, p_purchased_on date,
  p_total_cents bigint, p_count integer, p_today date
) returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if p_total_cents is null or p_total_cents < 1 or p_total_cents > 999999999999 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if p_count is null or p_count not between 1 and 60 or (p_kind = 'refund' and p_count <> 1) then
    raise exception 'invalid_installments' using errcode = 'P0001';
  end if;
  if p_total_cents < p_count then
    raise exception 'installment_too_small' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 1 and 200 then
    raise exception 'invalid_description' using errcode = 'P0001';
  end if;
  if p_note is not null and char_length(p_note) > 1000 then
    raise exception 'invalid_note' using errcode = 'P0001';
  end if;
  if p_purchased_on is null or p_purchased_on < date '2000-01-01' or p_purchased_on > p_today then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;
end;
$$;

-- Mês da 1ª fatura: o sugerido pela data, ou o escolhido (de 1 mês antes a 2 meses depois do sugerido).
create function private.card_resolve_first_month(p_card public.cards, p_purchased_on date, p_requested date)
returns date
language plpgsql immutable
set search_path = ''
as $$
declare
  v_suggested date := private.card_first_invoice_month(p_card.closing_day, p_card.due_day, p_purchased_on);
  v_month date := date_trunc('month', p_requested)::date;
begin
  if p_requested is null then return v_suggested; end if;
  if v_month < (v_suggested - interval '1 month')::date or v_month > (v_suggested + interval '2 months')::date then
    raise exception 'invalid_first_invoice_month' using errcode = 'P0001';
  end if;
  return v_month;
end;
$$;

-- Cabeçalho da fatura do mês (criado sob demanda; as datas ficam "fotografadas").
create function private.ensure_card_invoice(p_card public.cards, p_month date)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_dates record;
  v_id uuid;
begin
  select id into v_id from public.card_invoices where card_id = p_card.id and reference_month = v_month;
  if found then return v_id; end if;
  v_dates := private.card_cycle_dates(p_card.closing_day, p_card.due_day, v_month);
  insert into public.card_invoices (card_id, family_id, reference_month, closing_on, due_on)
  values (p_card.id, p_card.family_id, v_month, v_dates.closing_on, v_dates.due_on)
  on conflict (card_id, reference_month) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.card_invoices where card_id = p_card.id and reference_month = v_month;
  end if;
  return v_id;
end;
$$;

create function private.card_generate_installments(p_purchase_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_p public.card_purchases;
  v_card public.cards;
  s record;
begin
  select * into v_p from public.card_purchases where id = p_purchase_id;
  select * into v_card from public.cards where id = v_p.card_id;
  for s in select * from private.split_installments(v_p.total_cents, v_p.installments_count) loop
    insert into public.card_installments (purchase_id, card_id, invoice_id, number, amount_cents)
    values (
      v_p.id, v_p.card_id,
      private.ensure_card_invoice(v_card, (v_p.first_invoice_month + make_interval(months => s.number - 1))::date),
      s.number, s.amount_cents
    );
  end loop;
end;
$$;

create function private.card_invoice_total(p_invoice_id uuid)
returns bigint
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(case when cp.kind = 'refund' then -ci.amount_cents else ci.amount_cents end), 0)::bigint
  from public.card_installments ci
  join public.card_purchases cp on cp.id = ci.purchase_id and cp.deleted_at is null
  where ci.invoice_id = p_invoice_id and ci.deleted_at is null;
$$;

create function private.card_invoice_paid(p_invoice_id uuid)
returns bigint
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(amount_cents), 0)::bigint
  from public.card_invoice_payments where invoice_id = p_invoice_id and deleted_at is null;
$$;

-- Nenhuma fatura do cartão pode ter pago mais do que o total (fatura com saldo credor e sem pagamento é válida).
create function private.card_assert_not_overpaid(p_card_id uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.card_invoices i
    where i.card_id = p_card_id and private.card_invoice_paid(i.id) > greatest(private.card_invoice_total(i.id), 0)
  ) then
    raise exception 'card_invoice_overpaid' using errcode = 'P0001';
  end if;
end;
$$;

-- A compra tem parcela ativa em fatura com pagamento ativo?
create function private.card_purchase_locked(p_purchase_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.card_installments ci
    join public.card_invoice_payments pm on pm.invoice_id = ci.invoice_id and pm.deleted_at is null
    where ci.purchase_id = p_purchase_id and ci.deleted_at is null
  );
$$;

create function private.card_purchase_snapshot(p_purchase_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(p) || jsonb_build_object('installments', coalesce((
    select jsonb_agg(jsonb_build_object('number', ci.number, 'amount_cents', ci.amount_cents, 'invoice_id', ci.invoice_id) order by ci.number)
    from public.card_installments ci where ci.purchase_id = p.id and ci.deleted_at is null
  ), '[]'::jsonb))
  from public.card_purchases p where p.id = p_purchase_id;
$$;

-- Trava: o lançamento bancário de um pagamento só muda pelo próprio pagamento ---------------------
create function private.guard_card_payment_transactions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.card_internal', true) = 'on' then return new; end if;
  if exists (
    select 1 from public.card_invoice_payments pm
    where pm.wallet_transaction_id = old.id and pm.deleted_at is null
  ) then
    raise exception 'linked_to_card_payment' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger transactions_card_payment_guard before update on public.transactions
  for each row execute function private.guard_card_payment_transactions();

-- Cartões ------------------------------------------------------------------------------------------
create function public.create_card(
  p_name text,
  p_closing_day integer,
  p_due_day integer,
  p_visibility public.wallet_visibility,
  p_label text default null,
  p_limit_cents bigint default null,
  p_default_wallet_id uuid default null,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_member public.family_members;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_member from public.family_members where user_id = v_uid;
  if not found then raise exception 'not_family_member' using errcode = 'P0001'; end if;

  if p_client_request_id is not null then
    select id into v_id from public.cards where created_by = v_uid and client_request_id = p_client_request_id;
    if found then return v_id; end if;
  end if;

  if p_visibility = 'shared' and not (v_member.role = 'admin' or v_member.can_create_shared_wallets) then
    raise exception 'cannot_create_shared_card' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_label is not null and char_length(btrim(p_label)) > 40 then
    raise exception 'invalid_label' using errcode = 'P0001';
  end if;
  perform private.card_validate_days(p_closing_day, p_due_day);
  if p_limit_cents is not null and (p_limit_cents < 0 or p_limit_cents > 999999999999) then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if p_default_wallet_id is not null then
    perform private.card_check_payment_wallet(p_default_wallet_id, v_member.family_id);
  end if;

  insert into public.cards (
    family_id, name, label, closing_day, due_day, limit_cents, visibility, owner_id, default_wallet_id,
    client_request_id, created_by
  ) values (
    v_member.family_id, btrim(p_name), nullif(btrim(p_label), ''), p_closing_day, p_due_day, p_limit_cents,
    p_visibility, case when p_visibility = 'private' then v_uid end, p_default_wallet_id, p_client_request_id, v_uid
  ) returning id into v_id;

  if p_visibility = 'shared' then
    insert into public.card_members (card_id, family_id, user_id, permission)
    values (v_id, v_member.family_id, v_uid, 'manage');
  end if;

  perform private.card_log(v_id, v_member.family_id, 'card', v_id, 'create', null,
    (select to_jsonb(c) from public.cards c where c.id = v_id));
  return v_id;
exception
  when unique_violation then raise exception 'card_name_taken' using errcode = 'P0001';
end;
$$;

create function public.update_card(
  p_id uuid,
  p_name text,
  p_closing_day integer,
  p_due_day integer,
  p_label text default null,
  p_limit_cents bigint default null,
  p_default_wallet_id uuid default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.cards;
  v_new public.cards;
  v_level smallint;
  v_today date;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.cards where id = p_id for update;
  v_level := private.card_access_level(p_id);
  if not found or v_level = 0 then raise exception 'card_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  if v_old.archived_at is not null then raise exception 'card_archived' using errcode = 'P0001'; end if;

  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_label is not null and char_length(btrim(p_label)) > 40 then
    raise exception 'invalid_label' using errcode = 'P0001';
  end if;
  perform private.card_validate_days(p_closing_day, p_due_day);
  if p_limit_cents is not null and (p_limit_cents < 0 or p_limit_cents > 999999999999) then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if p_default_wallet_id is not null and p_default_wallet_id is distinct from v_old.default_wallet_id then
    perform private.card_check_payment_wallet(p_default_wallet_id, v_old.family_id);
  end if;

  update public.cards set
    name = btrim(p_name), label = nullif(btrim(p_label), ''), closing_day = p_closing_day, due_day = p_due_day,
    limit_cents = p_limit_cents, default_wallet_id = p_default_wallet_id
  where id = p_id
  returning * into v_new;

  -- novos dias valem para compras novas e para faturas ainda abertas e sem pagamento;
  -- faturas fechadas ou com pagamento mantêm as datas que tinham
  if v_new.closing_day <> v_old.closing_day or v_new.due_day <> v_old.due_day then
    v_today := private.family_today(v_old.family_id);
    update public.card_invoices i set
      closing_on = (private.card_cycle_dates(v_new.closing_day, v_new.due_day, i.reference_month)).closing_on,
      due_on = (private.card_cycle_dates(v_new.closing_day, v_new.due_day, i.reference_month)).due_on
    where i.card_id = p_id and v_today < i.closing_on
      and not exists (select 1 from public.card_invoice_payments pm where pm.invoice_id = i.id and pm.deleted_at is null);
  end if;

  perform private.card_log(p_id, v_old.family_id, 'card', p_id, 'update', to_jsonb(v_old), to_jsonb(v_new));
exception
  when unique_violation then raise exception 'card_name_taken' using errcode = 'P0001';
end;
$$;

create function public.archive_card(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_level smallint := private.card_access_level(p_id);
  v_old public.cards;
  v_new public.cards;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'card_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  select * into v_old from public.cards where id = p_id for update;
  if v_old.archived_at is not null then return; end if;
  update public.cards set archived_at = now() where id = p_id returning * into v_new;
  perform private.card_log(p_id, v_old.family_id, 'card', p_id, 'archive', to_jsonb(v_old), to_jsonb(v_new));
end;
$$;

-- Participantes de cartões compartilhados -------------------------------------------------------------
create function public.set_card_member(p_card_id uuid, p_user_id uuid, p_permission public.wallet_permission)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_card public.cards;
  v_level smallint := private.card_access_level(p_card_id);
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'card_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  select * into v_card from public.cards where id = p_card_id;
  if v_card.visibility <> 'shared' then raise exception 'card_not_shared' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.family_members fm where fm.family_id = v_card.family_id and fm.user_id = p_user_id) then
    raise exception 'not_family_member' using errcode = 'P0001';
  end if;
  if p_user_id = v_uid and p_permission <> 'manage' and not exists (
    select 1 from public.card_members cm
    where cm.card_id = p_card_id and cm.permission = 'manage' and cm.user_id <> v_uid
  ) then
    raise exception 'cannot_remove_last_manager' using errcode = 'P0001';
  end if;

  insert into public.card_members (card_id, family_id, user_id, permission)
  values (p_card_id, v_card.family_id, p_user_id, p_permission)
  on conflict (card_id, user_id) do update set permission = excluded.permission;
end;
$$;

create function public.remove_card_member(p_card_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_level smallint := private.card_access_level(p_card_id);
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'card_not_found' using errcode = 'P0001'; end if;
  if v_level < 3 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  if not exists (
    select 1 from public.card_members cm
    where cm.card_id = p_card_id and cm.permission = 'manage' and cm.user_id <> p_user_id
  ) and exists (
    select 1 from public.card_members cm
    where cm.card_id = p_card_id and cm.user_id = p_user_id and cm.permission = 'manage'
  ) then
    raise exception 'cannot_remove_last_manager' using errcode = 'P0001';
  end if;
  delete from public.card_members where card_id = p_card_id and user_id = p_user_id;
end;
$$;

-- Prévia (somente leitura): parcelas, valores e faturas que uma compra geraria ----------------------
create function public.preview_card_purchase(
  p_card_id uuid,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments_count integer default 1,
  p_first_invoice_month date default null,
  p_kind public.card_purchase_kind default 'purchase'
)
returns table (number integer, amount_cents bigint, reference_month date, closing_on date, due_on date)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_card public.cards;
  v_first date;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_card from public.cards where id = p_card_id;
  if not found or private.card_access_level(p_card_id) = 0 then
    raise exception 'card_not_found' using errcode = 'P0001';
  end if;
  perform private.card_validate_purchase(p_kind, 'prévia', null, p_purchased_on, p_total_cents, p_installments_count,
    private.family_today(v_card.family_id));
  v_first := private.card_resolve_first_month(v_card, p_purchased_on, p_first_invoice_month);

  return query
  select s.number, s.amount_cents, m.month,
         coalesce(inv.closing_on, d.closing_on), coalesce(inv.due_on, d.due_on)
  from private.split_installments(p_total_cents, p_installments_count) s
  cross join lateral (select (v_first + make_interval(months => s.number - 1))::date as month) m
  cross join lateral private.card_cycle_dates(v_card.closing_day, v_card.due_day, m.month) d
  left join public.card_invoices inv on inv.card_id = v_card.id and inv.reference_month = m.month
  order by s.number;
end;
$$;

-- Compras e estornos ---------------------------------------------------------------------------------
create function public.create_card_purchase(
  p_card_id uuid,
  p_description text,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments_count integer default 1,
  p_category_id uuid default null,
  p_kind public.card_purchase_kind default 'purchase',
  p_first_invoice_month date default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_level smallint := private.card_access_level(p_card_id);
  v_card public.cards;
  v_first date;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if v_level = 0 then raise exception 'card_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_card_access' using errcode = 'P0001'; end if;

  -- mesmo pedido já processado (duplo clique, queda de rede): devolve o original
  if p_client_request_id is not null then
    select id into v_id from public.card_purchases where created_by = v_uid and client_request_id = p_client_request_id;
    if found then return v_id; end if;
  end if;

  select * into v_card from public.cards where id = p_card_id for update;
  if v_card.archived_at is not null then raise exception 'card_archived' using errcode = 'P0001'; end if;

  perform private.card_validate_purchase(coalesce(p_kind, 'purchase'), p_description, p_note, p_purchased_on,
    p_total_cents, p_installments_count, private.family_today(v_card.family_id));
  if p_category_id is not null and not exists (
    select 1 from public.categories c where c.id = p_category_id and c.family_id = v_card.family_id and c.kind = 'expense'
  ) then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;
  v_first := private.card_resolve_first_month(v_card, p_purchased_on, p_first_invoice_month);

  insert into public.card_purchases (
    card_id, family_id, kind, description, category_id, purchased_on, total_cents, installments_count,
    first_invoice_month, note, client_request_id, created_by
  ) values (
    p_card_id, v_card.family_id, coalesce(p_kind, 'purchase'), btrim(p_description), p_category_id, p_purchased_on,
    p_total_cents, p_installments_count, v_first, nullif(btrim(p_note), ''), p_client_request_id, v_uid
  )
  on conflict (created_by, client_request_id) where client_request_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.card_purchases where created_by = v_uid and client_request_id = p_client_request_id;
    return v_id;
  end if;

  perform private.card_generate_installments(v_id);
  perform private.card_assert_not_overpaid(p_card_id);
  perform private.card_log(p_card_id, v_card.family_id, 'purchase', v_id, 'create', null, private.card_purchase_snapshot(v_id));
  return v_id;
end;
$$;

-- Editar: descrição, categoria e observação sempre; valor, data, parcelas e 1ª fatura só se nenhuma
-- parcela estiver em fatura com pagamento (senão card_invoice_locked).
create function public.update_card_purchase(
  p_id uuid,
  p_description text,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments_count integer,
  p_category_id uuid default null,
  p_first_invoice_month date default null,
  p_note text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.card_purchases;
  v_card public.cards;
  v_level smallint;
  v_first date;
  v_before jsonb;
  v_structural boolean;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.card_purchases where id = p_id and deleted_at is null for update;
  if not found then raise exception 'card_purchase_not_found' using errcode = 'P0001'; end if;
  v_level := private.card_access_level(v_old.card_id);
  if v_level = 0 then raise exception 'card_purchase_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_card_access' using errcode = 'P0001'; end if;

  select * into v_card from public.cards where id = v_old.card_id for update;
  if v_card.archived_at is not null then raise exception 'card_archived' using errcode = 'P0001'; end if;

  perform private.card_validate_purchase(v_old.kind, p_description, p_note, p_purchased_on, p_total_cents,
    p_installments_count, private.family_today(v_card.family_id));
  if p_category_id is not null and not exists (
    select 1 from public.categories c where c.id = p_category_id and c.family_id = v_card.family_id and c.kind = 'expense'
  ) then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;
  v_first := private.card_resolve_first_month(v_card, p_purchased_on, p_first_invoice_month);

  v_structural := p_total_cents <> v_old.total_cents or p_installments_count <> v_old.installments_count
    or p_purchased_on <> v_old.purchased_on or v_first <> v_old.first_invoice_month;
  if v_structural and private.card_purchase_locked(p_id) then
    raise exception 'card_invoice_locked' using errcode = 'P0001';
  end if;
  if v_structural and v_old.canceled_at is not null then
    raise exception 'card_purchase_canceled' using errcode = 'P0001';
  end if;

  v_before := private.card_purchase_snapshot(p_id);
  update public.card_purchases set
    description = btrim(p_description), category_id = p_category_id, note = nullif(btrim(p_note), ''),
    purchased_on = p_purchased_on, total_cents = p_total_cents, installments_count = p_installments_count,
    first_invoice_month = v_first
  where id = p_id;

  if v_structural then
    update public.card_installments set deleted_at = now() where purchase_id = p_id and deleted_at is null;
    perform private.card_generate_installments(p_id);
    perform private.card_assert_not_overpaid(v_card.id);
  end if;

  perform private.card_log(v_card.id, v_card.family_id, 'purchase', p_id, 'update', v_before, private.card_purchase_snapshot(p_id));
end;
$$;

create function public.delete_card_purchase(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.card_purchases;
  v_level smallint;
  v_before jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.card_purchases where id = p_id and deleted_at is null for update;
  if not found then raise exception 'card_purchase_not_found' using errcode = 'P0001'; end if;
  v_level := private.card_access_level(v_old.card_id);
  if v_level = 0 then raise exception 'card_purchase_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  if private.card_purchase_locked(p_id) then raise exception 'card_invoice_locked' using errcode = 'P0001'; end if;

  v_before := private.card_purchase_snapshot(p_id);
  update public.card_installments set deleted_at = now() where purchase_id = p_id and deleted_at is null;
  update public.card_purchases set deleted_at = now() where id = p_id;
  -- excluir um estorno pode deixar uma fatura com pago > total
  perform private.card_assert_not_overpaid(v_old.card_id);
  perform private.card_log(v_old.card_id, v_old.family_id, 'purchase', p_id, 'delete', v_before,
    (select to_jsonb(p) from public.card_purchases p where p.id = p_id));
end;
$$;

-- Cancelar parcelas restantes: exclui as parcelas em faturas SEM pagamento; as travadas ficam.
create function public.cancel_card_purchase_remaining(p_id uuid)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.card_purchases;
  v_level smallint;
  v_before jsonb;
  v_count integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.card_purchases where id = p_id and deleted_at is null for update;
  if not found then raise exception 'card_purchase_not_found' using errcode = 'P0001'; end if;
  v_level := private.card_access_level(v_old.card_id);
  if v_level = 0 then raise exception 'card_purchase_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_card_access' using errcode = 'P0001'; end if;

  v_before := private.card_purchase_snapshot(p_id);
  update public.card_installments ci set deleted_at = now()
  where ci.purchase_id = p_id and ci.deleted_at is null
    and not exists (select 1 from public.card_invoice_payments pm where pm.invoice_id = ci.invoice_id and pm.deleted_at is null);
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'nothing_to_cancel' using errcode = 'P0001'; end if;

  update public.card_purchases set canceled_at = now() where id = p_id;
  perform private.card_log(v_old.card_id, v_old.family_id, 'purchase', p_id, 'cancel', v_before, private.card_purchase_snapshot(p_id));
  return v_count;
end;
$$;

-- Pagamento de fatura -----------------------------------------------------------------------------------
create function public.pay_card_invoice(
  p_invoice_id uuid,
  p_amount_cents bigint,
  p_paid_on date,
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
  v_inv public.card_invoices;
  v_card public.cards;
  v_level smallint;
  v_total bigint;
  v_paid bigint;
  v_tx_id uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;

  -- mesmo pedido já processado (duplo clique): devolve o pagamento original, sem novo lançamento
  if p_client_request_id is not null then
    select id into v_id from public.card_invoice_payments where created_by = v_uid and client_request_id = p_client_request_id;
    if found then return v_id; end if;
  end if;

  -- trava a fatura: dois pagamentos simultâneos não passam do total
  select * into v_inv from public.card_invoices where id = p_invoice_id for update;
  if not found then raise exception 'card_invoice_not_found' using errcode = 'P0001'; end if;
  v_level := private.card_access_level(v_inv.card_id);
  if v_level = 0 then raise exception 'card_invoice_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  select * into v_card from public.cards where id = v_inv.card_id;

  if p_amount_cents is null or p_amount_cents < 1 or p_amount_cents > 999999999999 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if p_paid_on is null or p_paid_on < date '2000-01-01' or p_paid_on > private.family_today(v_card.family_id) then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;
  if p_note is not null and char_length(p_note) > 1000 then
    raise exception 'invalid_note' using errcode = 'P0001';
  end if;

  v_total := private.card_invoice_total(p_invoice_id);
  v_paid := private.card_invoice_paid(p_invoice_id);
  if v_total <= 0 then raise exception 'card_invoice_not_payable' using errcode = 'P0001'; end if;
  if p_amount_cents > v_total - v_paid then
    raise exception 'payment_exceeds_invoice' using errcode = 'P0001';
  end if;

  if p_wallet_id is not null then
    perform private.card_check_payment_wallet(p_wallet_id, v_card.family_id);
    insert into public.transactions (family_id, wallet_id, kind, amount_cents, description, note, occurred_on, created_by)
    values (
      v_card.family_id, p_wallet_id, 'card_payment', p_amount_cents,
      left('Pagamento da fatura ' || v_card.name || ' ' || to_char(v_inv.reference_month, 'MM/YYYY'), 200),
      nullif(btrim(p_note), ''), p_paid_on, v_uid
    ) returning id into v_tx_id;
  end if;

  insert into public.card_invoice_payments (
    invoice_id, card_id, family_id, wallet_id, wallet_transaction_id, amount_cents, paid_on, note, client_request_id, created_by
  ) values (
    p_invoice_id, v_inv.card_id, v_card.family_id, p_wallet_id, v_tx_id, p_amount_cents, p_paid_on,
    nullif(btrim(p_note), ''), p_client_request_id, v_uid
  )
  on conflict (created_by, client_request_id) where client_request_id is not null do nothing
  returning id into v_id;

  if v_id is null then -- corrida entre dois envios iguais: desfaz o lançamento órfão
    if v_tx_id is not null then
      perform set_config('app.card_internal', 'on', true);
      update public.transactions set deleted_at = now() where id = v_tx_id;
    end if;
    select id into v_id from public.card_invoice_payments where created_by = v_uid and client_request_id = p_client_request_id;
    return v_id;
  end if;

  if v_tx_id is not null then
    insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, after)
    select t.id, t.wallet_id, t.family_id, v_uid, 'create', to_jsonb(t) from public.transactions t where t.id = v_tx_id;
  end if;
  perform private.card_log(v_inv.card_id, v_card.family_id, 'payment', v_id, 'create', null,
    (select to_jsonb(pm) from public.card_invoice_payments pm where pm.id = v_id));
  return v_id;
end;
$$;

-- Estornar pagamento: exclui (logicamente) o pagamento e o lançamento bancário juntos.
create function public.delete_card_invoice_payment(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.card_invoice_payments;
  v_new public.card_invoice_payments;
  v_level smallint;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_old from public.card_invoice_payments where id = p_id and deleted_at is null for update;
  if not found then raise exception 'card_payment_not_found' using errcode = 'P0001'; end if;
  v_level := private.card_access_level(v_old.card_id);
  if v_level = 0 then raise exception 'card_payment_not_found' using errcode = 'P0001'; end if;
  if v_level < 2 then raise exception 'no_card_access' using errcode = 'P0001'; end if;
  if v_old.wallet_id is not null and private.wallet_access_level(v_old.wallet_id) < 2 then
    raise exception 'no_wallet_access' using errcode = 'P0001';
  end if;

  update public.card_invoice_payments set deleted_at = now() where id = p_id returning * into v_new;

  if v_old.wallet_transaction_id is not null then
    perform set_config('app.card_internal', 'on', true);
    update public.transactions set deleted_at = now() where id = v_old.wallet_transaction_id and deleted_at is null;
    insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action, before, after)
    select t.id, t.wallet_id, t.family_id, v_uid, 'delete', to_jsonb(t) - 'deleted_at', to_jsonb(t)
    from public.transactions t where t.id = v_old.wallet_transaction_id;
  end if;

  perform private.card_log(v_old.card_id, v_old.family_id, 'payment', p_id, 'delete', to_jsonb(v_old), to_jsonb(v_new));
end;
$$;

-- Privilégios --------------------------------------------------------------------------------------------
revoke execute on function
  private.card_log(uuid, uuid, text, uuid, text, jsonb, jsonb),
  private.card_check_payment_wallet(uuid, uuid),
  private.card_validate_days(integer, integer),
  private.card_validate_purchase(public.card_purchase_kind, text, text, date, bigint, integer, date),
  private.card_resolve_first_month(public.cards, date, date),
  private.ensure_card_invoice(public.cards, date),
  private.card_generate_installments(uuid),
  private.card_invoice_total(uuid),
  private.card_invoice_paid(uuid),
  private.card_assert_not_overpaid(uuid),
  private.card_purchase_locked(uuid),
  private.card_purchase_snapshot(uuid),
  private.guard_card_payment_transactions()
from public, anon, authenticated;

revoke execute on function
  public.create_card(text, integer, integer, public.wallet_visibility, text, bigint, uuid, uuid),
  public.update_card(uuid, text, integer, integer, text, bigint, uuid),
  public.archive_card(uuid),
  public.set_card_member(uuid, uuid, public.wallet_permission),
  public.remove_card_member(uuid, uuid),
  public.preview_card_purchase(uuid, date, bigint, integer, date, public.card_purchase_kind),
  public.create_card_purchase(uuid, text, date, bigint, integer, uuid, public.card_purchase_kind, date, text, uuid),
  public.update_card_purchase(uuid, text, date, bigint, integer, uuid, date, text),
  public.delete_card_purchase(uuid),
  public.cancel_card_purchase_remaining(uuid),
  public.pay_card_invoice(uuid, bigint, date, uuid, text, uuid),
  public.delete_card_invoice_payment(uuid)
from public, anon;

grant execute on function
  public.create_card(text, integer, integer, public.wallet_visibility, text, bigint, uuid, uuid),
  public.update_card(uuid, text, integer, integer, text, bigint, uuid),
  public.archive_card(uuid),
  public.set_card_member(uuid, uuid, public.wallet_permission),
  public.remove_card_member(uuid, uuid),
  public.preview_card_purchase(uuid, date, bigint, integer, date, public.card_purchase_kind),
  public.create_card_purchase(uuid, text, date, bigint, integer, uuid, public.card_purchase_kind, date, text, uuid),
  public.update_card_purchase(uuid, text, date, bigint, integer, uuid, date, text),
  public.delete_card_purchase(uuid),
  public.cancel_card_purchase_remaining(uuid),
  public.pay_card_invoice(uuid, bigint, date, uuid, text, uuid),
  public.delete_card_invoice_payment(uuid)
to authenticated;

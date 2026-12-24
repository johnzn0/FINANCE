-- AO FINANCE · migração 17 — categorias: lista padrão ampliada e categorias próprias
--
-- Nenhum lançamento ou compra é alterado: eles apontam para a categoria pelo id, que não muda.
-- Só o NOME de duas padrão muda, para não criar duplicatas:
--   "Outras receitas" → "Outros"      "Rendimentos de investimentos" → "Rendimentos"
-- Categorias nunca são apagadas; arquivar tira a categoria das opções e mantém o histórico.

-- Colunas ---------------------------------------------------------------------------------------------
--  system_key  identifica as padrão (não muda ao renomear; semear de novo não duplica)
--  created_by  quem criou (nulo nas padrão)
alter table public.categories
  add column icon              text not null default 'tag'
    constraint categories_icon_format check (icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(icon) <= 40),
  add column color             text not null default 'slate'
    constraint categories_color_known check (color in ('blue', 'cyan', 'indigo', 'violet', 'pink', 'amber', 'brown', 'slate')),
  add column system_key        text,
  add column archived_at       timestamptz,
  add column created_by        uuid references public.profiles (id),
  add column client_request_id uuid,
  add column updated_at        timestamptz not null default now();

create unique index categories_system_key on public.categories (family_id, system_key) where system_key is not null;
create unique index categories_request on public.categories (created_by, client_request_id) where client_request_id is not null;
create index transactions_category_idx on public.transactions (category_id) where category_id is not null;
create index card_purchases_category_idx on public.card_purchases (category_id) where category_id is not null;
create trigger categories_updated_at before update on public.categories for each row execute function private.set_updated_at();

-- Auditoria -------------------------------------------------------------------------------------------
create table public.category_events (
  id          bigint generated always as identity primary key,
  category_id uuid not null,
  family_id   uuid not null references public.families (id) on delete cascade,
  actor_id    uuid references public.profiles (id), -- nulo = migração
  action      text not null check (action in ('create', 'update', 'archive', 'restore')),
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now(),
  foreign key (category_id, family_id) references public.categories (id, family_id) on delete cascade
);
create index category_events_category_idx on public.category_events (category_id);
create index category_events_family_idx on public.category_events (family_id);
alter table public.category_events enable row level security;
revoke all on public.category_events from anon, authenticated;
grant select on public.category_events to authenticated;
create policy category_events_select on public.category_events for select to authenticated
  using (private.is_family_member(family_id));

-- Categorias que já existem ---------------------------------------------------------------------------
-- Renomeia as duas equivalentes (só se o núcleo ainda não tiver o nome novo) e registra na auditoria.
with renames (old_name, new_name) as (
  values ('outras receitas', 'Outros'), ('rendimentos de investimentos', 'Rendimentos')
), old_rows as (
  select c.id, c.family_id, c.name as old_name, r.new_name
  from public.categories c join renames r on lower(btrim(c.name)) = r.old_name
  where c.kind = 'income' and not exists (
    select 1 from public.categories x
    where x.family_id = c.family_id and x.kind = 'income' and lower(btrim(x.name)) = lower(r.new_name)
  )
), renamed as (
  update public.categories c set name = o.new_name from old_rows o where c.id = o.id
  returning c.id, c.family_id, o.old_name, c.name as new_name
)
insert into public.category_events (category_id, family_id, action, before, after)
select id, family_id, 'update', jsonb_build_object('name', old_name), jsonb_build_object('name', new_name) from renamed;

-- Marca as padrão já existentes e dá ícone e cor a elas.
update public.categories c
set system_key = d.system_key, icon = d.icon, color = d.color
from (values
  ('Mercado', 'expense', 'expense.mercado', 'shopping-cart', 'amber'),
  ('Alimentação fora', 'expense', 'expense.alimentacao_fora', 'utensils', 'brown'),
  ('Delivery', 'expense', 'expense.delivery', 'bike', 'pink'),
  ('Transporte', 'expense', 'expense.transporte', 'bus', 'blue'),
  ('Combustível', 'expense', 'expense.combustivel', 'fuel', 'slate'),
  ('Moradia', 'expense', 'expense.moradia', 'house', 'indigo'),
  ('Água e luz', 'expense', 'expense.agua_e_luz', 'zap', 'amber'),
  ('Internet e telefone', 'expense', 'expense.internet_e_telefone', 'wifi', 'cyan'),
  ('Saúde', 'expense', 'expense.saude', 'heart-pulse', 'pink'),
  ('Farmácia', 'expense', 'expense.farmacia', 'pill', 'violet'),
  ('Educação', 'expense', 'expense.educacao', 'graduation-cap', 'blue'),
  ('Lazer', 'expense', 'expense.lazer', 'gamepad-2', 'violet'),
  ('Assinaturas', 'expense', 'expense.assinaturas', 'tv', 'indigo'),
  ('Vestuário', 'expense', 'expense.vestuario', 'shirt', 'cyan'),
  ('Cuidados pessoais', 'expense', 'expense.cuidados_pessoais', 'sparkles', 'pink'),
  ('Pets', 'expense', 'expense.pets', 'paw-print', 'brown'),
  ('Presentes', 'expense', 'expense.presentes', 'gift', 'violet'),
  ('Viagem', 'expense', 'expense.viagem', 'plane', 'cyan'),
  ('Impostos e taxas', 'expense', 'expense.impostos_e_taxas', 'landmark', 'slate'),
  ('Dívidas e juros', 'expense', 'expense.dividas_e_juros', 'percent', 'brown'),
  ('Outros', 'expense', 'expense.outros', 'ellipsis', 'slate'),
  ('Salário', 'income', 'income.salario', 'briefcase', 'blue'),
  ('13º e férias', 'income', 'income.decimo_terceiro_e_ferias', 'calendar-check', 'cyan'),
  ('Renda extra', 'income', 'income.renda_extra', 'coins', 'amber'),
  ('Freelance', 'income', 'income.freelance', 'laptop', 'indigo'),
  ('Reembolso', 'income', 'income.reembolso', 'rotate-ccw', 'brown'),
  ('Vendas', 'income', 'income.vendas', 'store', 'violet'),
  ('Rendimentos', 'income', 'income.rendimentos', 'trending-up', 'cyan'),
  ('Presentes', 'income', 'income.presentes', 'gift', 'pink'),
  ('Outros', 'income', 'income.outros', 'ellipsis', 'slate'),
  ('Alimentação', 'expense', 'expense.alimentacao', 'utensils', 'amber'),
  ('Contas e serviços', 'expense', 'expense.contas_e_servicos', 'receipt', 'slate')
) as d(name, kind, system_key, icon, color)
where c.kind = d.kind and lower(btrim(c.name)) = lower(d.name);

-- Lista padrão ------------------------------------------------------------------------------------------
create or replace function private.seed_default_categories(p_family_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.categories (family_id, name, kind, system_key, icon, color)
  select p_family_id, d.name, d.kind, d.system_key, d.icon, d.color
  from (values
    ('Mercado', 'expense', 'expense.mercado', 'shopping-cart', 'amber'),
    ('Alimentação fora', 'expense', 'expense.alimentacao_fora', 'utensils', 'brown'),
    ('Delivery', 'expense', 'expense.delivery', 'bike', 'pink'),
    ('Transporte', 'expense', 'expense.transporte', 'bus', 'blue'),
    ('Combustível', 'expense', 'expense.combustivel', 'fuel', 'slate'),
    ('Moradia', 'expense', 'expense.moradia', 'house', 'indigo'),
    ('Água e luz', 'expense', 'expense.agua_e_luz', 'zap', 'amber'),
    ('Internet e telefone', 'expense', 'expense.internet_e_telefone', 'wifi', 'cyan'),
    ('Saúde', 'expense', 'expense.saude', 'heart-pulse', 'pink'),
    ('Farmácia', 'expense', 'expense.farmacia', 'pill', 'violet'),
    ('Educação', 'expense', 'expense.educacao', 'graduation-cap', 'blue'),
    ('Lazer', 'expense', 'expense.lazer', 'gamepad-2', 'violet'),
    ('Assinaturas', 'expense', 'expense.assinaturas', 'tv', 'indigo'),
    ('Vestuário', 'expense', 'expense.vestuario', 'shirt', 'cyan'),
    ('Cuidados pessoais', 'expense', 'expense.cuidados_pessoais', 'sparkles', 'pink'),
    ('Pets', 'expense', 'expense.pets', 'paw-print', 'brown'),
    ('Presentes', 'expense', 'expense.presentes', 'gift', 'violet'),
    ('Viagem', 'expense', 'expense.viagem', 'plane', 'cyan'),
    ('Impostos e taxas', 'expense', 'expense.impostos_e_taxas', 'landmark', 'slate'),
    ('Dívidas e juros', 'expense', 'expense.dividas_e_juros', 'percent', 'brown'),
    ('Outros', 'expense', 'expense.outros', 'ellipsis', 'slate'),
    ('Salário', 'income', 'income.salario', 'briefcase', 'blue'),
    ('13º e férias', 'income', 'income.decimo_terceiro_e_ferias', 'calendar-check', 'cyan'),
    ('Renda extra', 'income', 'income.renda_extra', 'coins', 'amber'),
    ('Freelance', 'income', 'income.freelance', 'laptop', 'indigo'),
    ('Reembolso', 'income', 'income.reembolso', 'rotate-ccw', 'brown'),
    ('Vendas', 'income', 'income.vendas', 'store', 'violet'),
    ('Rendimentos', 'income', 'income.rendimentos', 'trending-up', 'cyan'),
    ('Presentes', 'income', 'income.presentes', 'gift', 'pink'),
    ('Outros', 'income', 'income.outros', 'ellipsis', 'slate')
  ) as d(name, kind, system_key, icon, color)
  on conflict do nothing; -- já existe pelo nome ou pela chave: fica a que está lá
$$;
revoke execute on function private.seed_default_categories(uuid) from public, anon, authenticated;
select private.seed_default_categories(id) from public.families;

-- Categoria arquivada não entra em nada novo ------------------------------------------------------------
-- Um gatilho só, para lançamentos e compras no cartão. Quem já usa a categoria pode ser editado sem trocá-la.
create function private.guard_archived_category()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.category_id is null or (tg_op = 'UPDATE' and new.category_id is not distinct from old.category_id) then
    return new;
  end if;
  if exists (select 1 from public.categories c where c.id = new.category_id and c.archived_at is not null) then
    raise exception 'category_archived' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger transactions_category_active before insert or update of category_id on public.transactions
  for each row execute function private.guard_archived_category();
create trigger card_purchases_category_active before insert or update of category_id on public.card_purchases
  for each row execute function private.guard_archived_category();

-- Validação e acesso --------------------------------------------------------------------------------------
create function private.validate_category(p_name text, p_kind text, p_icon text, p_color text)
returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 40 then
    raise exception 'category_name_invalid' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('income', 'expense') then
    raise exception 'category_kind_invalid' using errcode = 'P0001';
  end if;
  if p_icon is null or p_icon !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_icon) > 40 then
    raise exception 'category_icon_invalid' using errcode = 'P0001';
  end if;
  if p_color is null or p_color not in ('blue', 'cyan', 'indigo', 'violet', 'pink', 'amber', 'brown', 'slate') then
    raise exception 'category_color_invalid' using errcode = 'P0001';
  end if;
end;
$$;

-- Trava a linha e confere quem pode mexer: administrador, ou quem criou (as padrão, só o administrador).
-- Mesmo erro para "não existe" e "é de outro núcleo".
create function private.lock_editable_category(p_id uuid)
returns public.categories
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cat public.categories;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select * into v_cat from public.categories where id = p_id for update;
  if not found or not private.is_family_member(v_cat.family_id) then
    raise exception 'category_not_found' using errcode = 'P0001';
  end if;
  if not private.is_family_admin(v_cat.family_id) and v_cat.created_by is distinct from v_uid then
    raise exception 'no_category_access' using errcode = 'P0001';
  end if;
  return v_cat;
end;
$$;

-- Nome já usado no mesmo tipo: a mensagem muda se a outra estiver arquivada (é só restaurar).
create function private.assert_category_name_free(p_family_id uuid, p_kind text, p_name text, p_except uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_other public.categories;
begin
  select * into v_other from public.categories c
  where c.family_id = p_family_id and c.kind = p_kind and lower(btrim(c.name)) = lower(btrim(p_name))
    and c.id is distinct from p_except;
  if not found then return; end if;
  if v_other.archived_at is not null then raise exception 'category_exists_archived' using errcode = 'P0001'; end if;
  raise exception 'category_name_taken' using errcode = 'P0001';
end;
$$;

-- RPCs ----------------------------------------------------------------------------------------------------
create function public.create_category(
  p_name text, p_kind text, p_icon text, p_color text, p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  select family_id into v_family from public.family_members where user_id = v_uid;
  if not found then raise exception 'not_family_member' using errcode = 'P0001'; end if;

  -- mesmo pedido já processado (duplo clique, queda de rede): devolve a original
  if p_client_request_id is not null then
    select id into v_id from public.categories where created_by = v_uid and client_request_id = p_client_request_id;
    if found then return v_id; end if;
  end if;

  perform private.validate_category(p_name, p_kind, p_icon, p_color);
  perform private.assert_category_name_free(v_family, p_kind, p_name, null);

  insert into public.categories (family_id, name, kind, icon, color, created_by, client_request_id)
  values (v_family, btrim(p_name), p_kind, p_icon, p_color, v_uid, p_client_request_id)
  returning id into v_id;

  insert into public.category_events (category_id, family_id, actor_id, action, after)
  select c.id, c.family_id, v_uid, 'create', to_jsonb(c) from public.categories c where c.id = v_id;
  return v_id;
exception
  when unique_violation then -- corrida entre dois envios
    select id into v_id from public.categories where created_by = v_uid and client_request_id = p_client_request_id;
    if found then return v_id; end if;
    raise exception 'category_name_taken' using errcode = 'P0001';
end;
$$;

create function public.update_category(p_id uuid, p_name text, p_kind text, p_icon text, p_color text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.categories := private.lock_editable_category(p_id);
  v_new public.categories;
begin
  perform private.validate_category(p_name, p_kind, p_icon, p_color);
  if p_kind <> v_old.kind and (
    v_old.system_key is not null
    or exists (select 1 from public.transactions t where t.category_id = p_id)
    or exists (select 1 from public.card_purchases p where p.category_id = p_id)
  ) then
    raise exception 'category_kind_locked' using errcode = 'P0001';
  end if;
  perform private.assert_category_name_free(v_old.family_id, p_kind, p_name, p_id);

  update public.categories set name = btrim(p_name), kind = p_kind, icon = p_icon, color = p_color
  where id = p_id returning * into v_new;

  insert into public.category_events (category_id, family_id, actor_id, action, before, after)
  values (p_id, v_new.family_id, (select auth.uid()), 'update', to_jsonb(v_old), to_jsonb(v_new));
exception
  when unique_violation then raise exception 'category_name_taken' using errcode = 'P0001';
end;
$$;

create function public.set_category_archived(p_id uuid, p_archived boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.categories := private.lock_editable_category(p_id);
  v_new public.categories;
begin
  if coalesce(p_archived, true) = (v_old.archived_at is not null) then return; end if; -- já está assim
  -- os proventos de investimentos são lançados nesta categoria
  if coalesce(p_archived, true) and v_old.system_key = 'income.rendimentos' then
    raise exception 'category_in_system_use' using errcode = 'P0001';
  end if;
  update public.categories set archived_at = case when coalesce(p_archived, true) then now() end
  where id = p_id returning * into v_new;

  insert into public.category_events (category_id, family_id, actor_id, action, before, after)
  values (p_id, v_new.family_id, (select auth.uid()), case when v_new.archived_at is null then 'restore' else 'archive' end,
    to_jsonb(v_old), to_jsonb(v_new));
end;
$$;

revoke execute on function
  private.guard_archived_category(),
  private.validate_category(text, text, text, text),
  private.lock_editable_category(uuid),
  private.assert_category_name_free(uuid, text, text, uuid)
from public, anon, authenticated;
revoke execute on function
  public.create_category(text, text, text, text, uuid),
  public.update_category(uuid, text, text, text, text),
  public.set_category_archived(uuid, boolean)
from public, anon;
grant execute on function
  public.create_category(text, text, text, text, uuid),
  public.update_category(uuid, text, text, text, text),
  public.set_category_archived(uuid, boolean)
to authenticated;

-- Proventos de investimentos: a categoria passa a ser achada pela chave, não pelo nome (que agora pode mudar).
-- Mesmo corpo da migração 10; só a busca da categoria muda. Os privilégios da função são mantidos.
create or replace function public.record_investment_movement(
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
      where c.family_id = v_inv.family_id and c.system_key = 'income.rendimentos';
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

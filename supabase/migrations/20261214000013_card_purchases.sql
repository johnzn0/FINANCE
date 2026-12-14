-- AO FINANCE · migração 13 — faturas, compras, parcelas, pagamentos e auditoria do cartão
--
-- Regras de data (docs/cartoes/etapa-1-analise-e-plano.md §4):
--  * "Mês da fatura" = mês do VENCIMENTO. A fatura de março vence em março.
--  * Dia maior que o mês vira o último dia do mês (31 → 28/29 em fevereiro).
--  * Fechamento cai no mesmo mês do vencimento quando due_day > closing_day; senão, no mês anterior.
--  * Compra em `d` vai para a primeira fatura com d < fechamento (compra NO dia do fechamento → próxima).
-- Nada de total é gravado: card_invoices guarda só o cabeçalho (datas "fotografadas");
-- total, pago e status são derivados (migração 14).

-- Funções de data (puras) ---------------------------------------------------------------------
create function private.clamp_day(p_month date, p_day integer)
returns date
language sql immutable
set search_path = ''
as $$
  select date_trunc('month', p_month)::date + (least(
    p_day,
    extract(day from (date_trunc('month', p_month) + interval '1 month - 1 day'))::integer
  ) - 1);
$$;

create function private.card_cycle_dates(
  p_closing_day integer, p_due_day integer, p_month date,
  out closing_on date, out due_on date
)
language plpgsql immutable
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
begin
  due_on := private.clamp_day(v_month, p_due_day);
  closing_on := private.clamp_day(
    case when p_due_day > p_closing_day then v_month else (v_month - interval '1 month')::date end,
    p_closing_day
  );
end;
$$;

create function private.card_first_invoice_month(p_closing_day integer, p_due_day integer, p_date date)
returns date
language plpgsql immutable
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_date)::date;
begin
  if p_due_day < p_closing_day then v_month := (v_month + interval '1 month')::date; end if;
  if p_date >= (private.card_cycle_dates(p_closing_day, p_due_day, v_month)).closing_on then
    v_month := (v_month + interval '1 month')::date;
  end if;
  return v_month;
end;
$$;

-- Divide o total em n parcelas sem perder centavos: o resto vai para a 1ª parcela.
create function private.split_installments(p_total_cents bigint, p_count integer)
returns table (number integer, amount_cents bigint)
language sql immutable
set search_path = ''
as $$
  select k, (p_total_cents / p_count) + case when k = 1 then p_total_cents % p_count else 0 end
  from generate_series(1, p_count) as k;
$$;

-- Status derivado da fatura (ordem documentada no plano §4.3).
create function private.card_invoice_status(
  p_total_cents bigint, p_paid_cents bigint, p_closing_on date, p_due_on date, p_today date
)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_total_cents < 0 then 'credit'
    when p_total_cents = 0 then 'empty'
    when p_paid_cents >= p_total_cents then 'paid'
    when p_today < p_closing_on then 'open'
    when p_paid_cents > 0 then 'partially_paid'
    when p_today <= p_due_on then 'closed'
    else 'overdue'
  end;
$$;

-- "Hoje" no fuso do núcleo.
create function private.family_today(p_family_id uuid)
returns date
language sql stable security definer
set search_path = ''
as $$
  select (now() at time zone f.timezone)::date from public.families f where f.id = p_family_id;
$$;

-- Faturas (cabeçalho) --------------------------------------------------------------------------
create table public.card_invoices (
  id              uuid primary key default gen_random_uuid(),
  card_id         uuid not null,
  family_id       uuid not null,
  reference_month date not null check (reference_month = date_trunc('month', reference_month)::date),
  closing_on      date not null,
  due_on          date not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (card_id, reference_month),
  unique (id, card_id),
  foreign key (card_id, family_id) references public.cards (id, family_id),
  check (closing_on < due_on),
  check (date_trunc('month', due_on)::date = reference_month)
);
create index card_invoices_due_idx on public.card_invoices (card_id, due_on);
create trigger card_invoices_updated_at before update on public.card_invoices
  for each row execute function private.set_updated_at();

-- Compras e estornos ---------------------------------------------------------------------------
create table public.card_purchases (
  id                  uuid primary key default gen_random_uuid(),
  card_id             uuid not null,
  family_id           uuid not null,
  kind                public.card_purchase_kind not null default 'purchase',
  description         text not null check (char_length(btrim(description)) between 1 and 200),
  category_id         uuid,
  purchased_on        date not null check (purchased_on >= date '2000-01-01'),
  total_cents         bigint not null check (total_cents > 0 and total_cents <= 999999999999),
  installments_count  smallint not null check (installments_count between 1 and 60),
  first_invoice_month date not null check (first_invoice_month = date_trunc('month', first_invoice_month)::date),
  note                text check (note is null or char_length(note) <= 1000),
  client_request_id   uuid,
  created_by          uuid not null references public.profiles (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  canceled_at         timestamptz, -- "cancelar parcelas restantes" (as parcelas já pagas ficam)
  deleted_at          timestamptz,
  unique (id, card_id),
  foreign key (card_id, family_id) references public.cards (id, family_id),
  foreign key (category_id, family_id) references public.categories (id, family_id),
  check (total_cents >= installments_count), -- nenhuma parcela de 0 centavo
  check (kind = 'purchase' or installments_count = 1) -- estorno é sempre de uma vez
);
create unique index card_purchases_request_idx
  on public.card_purchases (created_by, client_request_id) where client_request_id is not null;
create index card_purchases_card_idx on public.card_purchases (card_id) where deleted_at is null;
create trigger card_purchases_updated_at before update on public.card_purchases
  for each row execute function private.set_updated_at();

-- Parcelas (geradas só pelas RPCs; nunca pelo cliente) -------------------------------------------
create table public.card_installments (
  id           uuid primary key default gen_random_uuid(),
  purchase_id  uuid not null,
  card_id      uuid not null,
  invoice_id   uuid not null,
  number       smallint not null check (number between 1 and 60),
  amount_cents bigint not null check (amount_cents > 0), -- sempre positivo; o sinal vem do tipo da compra
  created_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  foreign key (purchase_id, card_id) references public.card_purchases (id, card_id),
  foreign key (invoice_id, card_id) references public.card_invoices (id, card_id)
);
create unique index card_installments_number_idx on public.card_installments (purchase_id, number) where deleted_at is null;
create index card_installments_invoice_idx on public.card_installments (invoice_id) where deleted_at is null;

-- Pagamentos de fatura -----------------------------------------------------------------------------
create table public.card_invoice_payments (
  id                    uuid primary key default gen_random_uuid(),
  invoice_id            uuid not null,
  card_id               uuid not null,
  family_id             uuid not null,
  wallet_id             uuid,
  wallet_transaction_id uuid unique references public.transactions (id),
  amount_cents          bigint not null check (amount_cents > 0 and amount_cents <= 999999999999),
  paid_on               date not null check (paid_on >= date '2000-01-01'),
  note                  text check (note is null or char_length(note) <= 1000),
  client_request_id     uuid,
  created_by            uuid not null references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,
  foreign key (invoice_id, card_id) references public.card_invoices (id, card_id),
  foreign key (card_id, family_id) references public.cards (id, family_id),
  foreign key (wallet_id, family_id) references public.wallets (id, family_id),
  -- carteira e o lançamento bancário gerado andam juntos (sem carteira = pago fora do app)
  check ((wallet_id is null) = (wallet_transaction_id is null))
);
create unique index card_invoice_payments_request_idx
  on public.card_invoice_payments (created_by, client_request_id) where client_request_id is not null;
create index card_invoice_payments_invoice_idx on public.card_invoice_payments (invoice_id) where deleted_at is null;
create trigger card_invoice_payments_updated_at before update on public.card_invoice_payments
  for each row execute function private.set_updated_at();

-- Auditoria (cartão, compra e pagamento; antes/depois) ---------------------------------------------
create table public.card_events (
  id         bigint generated always as identity primary key,
  card_id    uuid not null references public.cards (id),
  family_id  uuid not null,
  entity     text not null check (entity in ('card', 'purchase', 'payment')),
  entity_id  uuid not null,
  actor_id   uuid not null references public.profiles (id),
  action     text not null check (action in ('create', 'update', 'delete', 'archive', 'cancel')),
  before     jsonb,
  after      jsonb,
  created_at timestamptz not null default now()
);
create index card_events_entity_idx on public.card_events (entity_id);

-- Privilégios e RLS --------------------------------------------------------------------------------
revoke execute on function
  private.clamp_day(date, integer),
  private.card_cycle_dates(integer, integer, date),
  private.card_first_invoice_month(integer, integer, date),
  private.split_installments(bigint, integer),
  private.card_invoice_status(bigint, bigint, date, date, date),
  private.family_today(uuid)
from public, anon, authenticated;
-- o status é usado pela view (security_invoker), então quem consulta precisa poder executá-lo
grant execute on function private.card_invoice_status(bigint, bigint, date, date, date) to authenticated;

alter table public.card_invoices enable row level security;
alter table public.card_purchases enable row level security;
alter table public.card_installments enable row level security;
alter table public.card_invoice_payments enable row level security;
alter table public.card_events enable row level security;

revoke all on public.card_invoices, public.card_purchases, public.card_installments,
  public.card_invoice_payments, public.card_events from anon, authenticated;
grant select on public.card_invoices, public.card_purchases, public.card_installments,
  public.card_invoice_payments, public.card_events to authenticated;

create policy card_invoices_select on public.card_invoices for select to authenticated
  using (private.card_access_level(card_id) >= 1);
create policy card_purchases_select on public.card_purchases for select to authenticated
  using (deleted_at is null and private.card_access_level(card_id) >= 1);
create policy card_installments_select on public.card_installments for select to authenticated
  using (deleted_at is null and private.card_access_level(card_id) >= 1);
create policy card_invoice_payments_select on public.card_invoice_payments for select to authenticated
  using (deleted_at is null and private.card_access_level(card_id) >= 1);
create policy card_events_select on public.card_events for select to authenticated
  using (private.card_access_level(card_id) >= 1);

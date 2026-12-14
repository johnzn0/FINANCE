-- AO FINANCE · migração 8 — movimentações de investimento, auditoria e posições
--
-- Os movimentos são o livro-razão. Quantidade, custo, resultado e proventos são SEMPRE derivados
-- deles (função de replay + view); nada disso é gravado.
-- Convenção de valor: amount_cents = dinheiro efetivamente movimentado
--   compra/aporte: total pago (já com taxas) · venda/resgate: total recebido (já líquido de taxas)
--   proventos: valor LÍQUIDO recebido (tax_withheld_cents é só informativo).

create table public.investment_movements (
  id                    uuid primary key default gen_random_uuid(),
  investment_id         uuid not null,
  family_id             uuid not null,
  kind                  public.investment_movement_kind not null,
  occurred_on           date not null check (occurred_on >= date '2000-01-01'),
  quantity              numeric(24, 8) check (quantity is null or quantity > 0),
  amount_cents          bigint not null check (amount_cents > 0 and amount_cents <= 999999999999),
  fees_cents            bigint not null default 0 check (fees_cents >= 0 and fees_cents <= 999999999999),
  tax_withheld_cents    bigint not null default 0 check (tax_withheld_cents >= 0 and tax_withheld_cents <= 999999999999),
  wallet_id             uuid,
  wallet_transaction_id uuid unique references public.transactions (id),
  origin                text not null default 'manual' check (origin in ('manual', 'income_event', 'import')),
  note                  text check (note is null or char_length(note) <= 1000),
  client_request_id     uuid,
  created_by            uuid not null references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,
  foreign key (investment_id, family_id) references public.investments (id, family_id),
  foreign key (wallet_id, family_id) references public.wallets (id, family_id),
  -- carteira de liquidação e o lançamento bancário gerado andam juntos
  check ((wallet_id is null) = (wallet_transaction_id is null)),
  -- proventos e amortização não mexem na quantidade
  check (kind in ('buy', 'sell', 'contribution', 'redemption') or quantity is null),
  -- IR retido só existe em proventos
  check (kind in ('dividend', 'jcp', 'fii_yield', 'fixed_income_interest') or tax_withheld_cents = 0)
);

create unique index investment_movements_request_idx
  on public.investment_movements (created_by, client_request_id) where client_request_id is not null;
create index investment_movements_timeline_idx
  on public.investment_movements (investment_id, occurred_on, created_at) where deleted_at is null;

create trigger investment_movements_updated_at before update on public.investment_movements
  for each row execute function private.set_updated_at();

create table public.investment_movement_events (
  id            bigint generated always as identity primary key,
  movement_id   uuid not null references public.investment_movements (id),
  investment_id uuid not null,
  family_id     uuid not null,
  actor_id      uuid not null references public.profiles (id),
  action        text not null check (action in ('create', 'update', 'delete')),
  before        jsonb,
  after         jsonb,
  created_at    timestamptz not null default now()
);
create index investment_movement_events_idx on public.investment_movement_events (movement_id);

alter table public.investment_movements enable row level security;
alter table public.investment_movement_events enable row level security;
revoke all on public.investment_movements, public.investment_movement_events from anon, authenticated;
grant select on public.investment_movements, public.investment_movement_events to authenticated;

create policy investment_movements_select on public.investment_movements for select to authenticated
  using (deleted_at is null and private.investment_access_level(investment_id) >= 1);
create policy investment_movement_events_select on public.investment_movement_events for select to authenticated
  using (private.investment_access_level(investment_id) >= 1);

-- Replay: percorre os movimentos em ordem e calcula a posição (preço médio ponderado).
--  * ativo por quantidade (movimento com quantity): baixa de custo proporcional, arredondada ao centavo
--  * ativo por valor (sem quantity): o resgate devolve capital primeiro; só o excedente é resultado
--  * amortização devolve capital (reduz o custo) e NÃO é rendimento
--  * proventos entram só em income_received_cents
-- p_strict = true recusa estados impossíveis (vender mais do que se tem) e é usado pelas escritas.
create function private.replay_position(
  p_investment_id uuid,
  p_as_of date default null,
  p_strict boolean default false
)
returns table (
  quantity numeric,
  cost_basis_cents bigint,
  capital_in_cents bigint,
  capital_out_cents bigint,
  amortization_cents bigint,
  realized_result_cents bigint,
  income_received_cents bigint,
  movements_count integer
)
language plpgsql stable
set search_path = ''
as $$
declare
  m record;
  v_qty numeric := 0;
  v_basis bigint := 0;
  v_in bigint := 0;
  v_out bigint := 0;
  v_amort bigint := 0;
  v_realized bigint := 0;
  v_income bigint := 0;
  v_count integer := 0;
  v_removed bigint;
  v_q numeric;
begin
  for m in
    select mv.kind, mv.amount_cents, mv.quantity
    from public.investment_movements mv
    where mv.investment_id = p_investment_id
      and mv.deleted_at is null
      and (p_as_of is null or mv.occurred_on <= p_as_of)
    order by mv.occurred_on, mv.created_at, mv.id
  loop
    v_count := v_count + 1;
    if m.kind in ('buy', 'contribution') then
      v_qty := v_qty + coalesce(m.quantity, 0);
      v_basis := v_basis + m.amount_cents;
      v_in := v_in + m.amount_cents;
    elsif m.kind in ('sell', 'redemption') then
      v_out := v_out + m.amount_cents;
      if m.quantity is not null then
        if m.quantity > v_qty then
          if p_strict then raise exception 'insufficient_quantity' using errcode = 'P0001'; end if;
          v_q := v_qty;
        else
          v_q := m.quantity;
        end if;
        v_removed := case when v_qty > 0 then round(v_basis::numeric * v_q / v_qty)::bigint else 0 end;
        v_qty := v_qty - v_q;
      else
        v_removed := least(v_basis, m.amount_cents);
      end if;
      v_realized := v_realized + (m.amount_cents - v_removed);
      v_basis := v_basis - v_removed;
    elsif m.kind = 'amortization' then
      v_out := v_out + m.amount_cents;
      v_amort := v_amort + m.amount_cents;
      v_removed := least(v_basis, m.amount_cents);
      v_basis := v_basis - v_removed;
      v_realized := v_realized + (m.amount_cents - v_removed);
    else
      v_income := v_income + m.amount_cents;
    end if;
  end loop;

  return query select v_qty, v_basis, v_in, v_out, v_amort, v_realized, v_income, v_count;
end;
$$;

revoke execute on function private.replay_position(uuid, date, boolean) from public, anon;
grant execute on function private.replay_position(uuid, date, boolean) to authenticated;

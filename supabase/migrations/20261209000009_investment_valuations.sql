-- AO FINANCE · migração 9 — avaliações (valor de mercado informado) e a view de posições

create table public.investment_valuations (
  id                uuid primary key default gen_random_uuid(),
  investment_id     uuid not null,
  family_id         uuid not null,
  as_of             date not null check (as_of >= date '2000-01-01'),
  unit_price_cents  numeric(24, 8) check (unit_price_cents is null or unit_price_cents > 0),
  total_value_cents bigint check (total_value_cents is null or (total_value_cents >= 0 and total_value_cents <= 999999999999)),
  source            text not null default 'manual' check (source in ('manual', 'provider', 'import')),
  created_by        uuid not null references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (investment_id, family_id) references public.investments (id, family_id),
  unique (investment_id, as_of),
  -- exatamente um dos dois
  check ((unit_price_cents is not null) <> (total_value_cents is not null))
);

create trigger investment_valuations_updated_at before update on public.investment_valuations
  for each row execute function private.set_updated_at();

alter table public.investment_valuations enable row level security;
revoke all on public.investment_valuations from anon, authenticated;
grant select on public.investment_valuations to authenticated;
create policy investment_valuations_select on public.investment_valuations for select to authenticated
  using (private.investment_access_level(investment_id) >= 1);

-- Posição atual (até "hoje" no fuso do núcleo) com valor de mercado.
--  * unit_price: quantidade atual × último preço informado
--  * total_value: último valor informado + aportes − devoluções feitos DEPOIS da data da avaliação
--  * sem avaliação: market_value_cents é nulo (o app avisa; não inventa preço)
create view public.investment_positions with (security_invoker = true) as
select
  i.id as investment_id,
  i.family_id,
  i.category,
  i.valuation_mode,
  p.quantity,
  p.cost_basis_cents,
  p.capital_in_cents,
  p.capital_out_cents,
  p.amortization_cents,
  p.realized_result_cents,
  p.income_received_cents,
  p.movements_count,
  case when p.quantity > 0 then p.cost_basis_cents::numeric / p.quantity end as avg_price_cents,
  v.as_of as valuation_as_of,
  case
    when v.as_of is null then null
    when i.valuation_mode = 'unit_price' then round(p.quantity * v.unit_price_cents)::bigint
    else v.total_value_cents + coalesce(flows.net_cents, 0)
  end as market_value_cents
from public.investments i
join public.families f on f.id = i.family_id
cross join lateral private.replay_position(i.id, (now() at time zone f.timezone)::date, false) p
left join lateral (
  select x.as_of, x.unit_price_cents, x.total_value_cents
  from public.investment_valuations x
  where x.investment_id = i.id and x.as_of <= (now() at time zone f.timezone)::date
  order by x.as_of desc
  limit 1
) v on true
left join lateral (
  select sum(case
           when mv.kind in ('buy', 'contribution') then mv.amount_cents
           when mv.kind in ('sell', 'redemption', 'amortization') then -mv.amount_cents
           else 0 end)::bigint as net_cents
  from public.investment_movements mv
  where mv.investment_id = i.id and mv.deleted_at is null
    and mv.occurred_on > v.as_of
    and mv.occurred_on <= (now() at time zone f.timezone)::date
) flows on true;

revoke all on public.investment_positions from anon, authenticated;
grant select on public.investment_positions to authenticated;

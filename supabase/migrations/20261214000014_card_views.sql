-- AO FINANCE · migração 14 — visões derivadas do cartão (nada aqui é gravado)
--
-- Todas com security_invoker: respeitam a RLS de quem consulta (o administrador não vê cartão privado
-- de ninguém por nenhuma delas). "Hoje" é a data no fuso do núcleo, como em wallet_balances.
-- IMPORTANTE: parcelas NÃO tocam wallet_balances (não estão em `transactions`). Só o pagamento da
-- fatura (`card_payment`) sai da carteira, e a regra existente de wallet_balances já o subtrai.

-- Fatura: total, pago, em aberto e status -----------------------------------------------------------
create view public.card_invoice_summaries with (security_invoker = true) as
select
  i.id as invoice_id,
  i.card_id,
  i.family_id,
  i.reference_month,
  i.closing_on,
  i.due_on,
  coalesce(t.total, 0)::bigint as total_cents,
  coalesce(t.charges, 0)::bigint as charges_cents,
  coalesce(t.credits, 0)::bigint as credits_cents,
  coalesce(p.paid, 0)::bigint as paid_cents,
  greatest(coalesce(t.total, 0) - coalesce(p.paid, 0), 0)::bigint as due_cents,
  private.card_invoice_status(coalesce(t.total, 0)::bigint, coalesce(p.paid, 0)::bigint, i.closing_on, i.due_on, x.today) as status,
  (x.today > i.due_on and coalesce(p.paid, 0) < coalesce(t.total, 0)) as is_overdue,
  coalesce(t.n, 0)::integer as installments_count
from public.card_invoices i
join public.families f on f.id = i.family_id
cross join lateral (select (now() at time zone f.timezone)::date as today) x
left join lateral (
  select
    sum(case when cp.kind = 'refund' then -ci.amount_cents else ci.amount_cents end) as total,
    sum(case when cp.kind = 'purchase' then ci.amount_cents else 0 end) as charges,
    sum(case when cp.kind = 'refund' then ci.amount_cents else 0 end) as credits,
    count(*) as n
  from public.card_installments ci
  join public.card_purchases cp on cp.id = ci.purchase_id and cp.deleted_at is null
  where ci.invoice_id = i.id and ci.deleted_at is null
) t on true
left join lateral (
  select sum(pm.amount_cents) as paid
  from public.card_invoice_payments pm
  where pm.invoice_id = i.id and pm.deleted_at is null
) p on true;

-- Cartão: dívida em aberto, limite disponível, fatura aberta e próximo vencimento --------------------
--  outstanding = todas as parcelas ativas (compras − estornos) − todos os pagamentos ativos
--  available   = limite − outstanding (nulo sem limite; pode ser negativo: compra acima do limite é aceita)
--  open_month  = mês da fatura que está aberta hoje (existindo parcelas nela ou não)
create view public.card_summaries with (security_invoker = true) as
select
  c.id as card_id,
  c.family_id,
  c.limit_cents,
  (coalesce(t.total, 0) - coalesce(p.paid, 0))::bigint as outstanding_cents,
  case when c.limit_cents is null then null
       else (c.limit_cents - (coalesce(t.total, 0) - coalesce(p.paid, 0)))::bigint end as available_cents,
  x.open_month,
  od.closing_on as open_closing_on,
  od.due_on as open_due_on,
  coalesce(cur.total_cents, 0)::bigint as open_total_cents,
  cur.invoice_id as open_invoice_id,
  nxt.invoice_id as next_due_invoice_id,
  nxt.reference_month as next_due_month,
  nxt.due_on as next_due_on,
  nxt.due_cents as next_due_cents,
  nxt.status as next_due_status
from public.cards c
join public.families f on f.id = c.family_id
cross join lateral (
  select private.card_first_invoice_month(c.closing_day, c.due_day, (now() at time zone f.timezone)::date) as open_month
) x
cross join lateral private.card_cycle_dates(c.closing_day, c.due_day, x.open_month) od
left join lateral (
  select sum(case when cp.kind = 'refund' then -ci.amount_cents else ci.amount_cents end) as total
  from public.card_installments ci
  join public.card_purchases cp on cp.id = ci.purchase_id and cp.deleted_at is null
  where ci.card_id = c.id and ci.deleted_at is null
) t on true
left join lateral (
  select sum(pm.amount_cents) as paid
  from public.card_invoice_payments pm
  where pm.card_id = c.id and pm.deleted_at is null
) p on true
left join lateral (
  select s.invoice_id, s.total_cents
  from public.card_invoice_summaries s
  where s.card_id = c.id and s.reference_month = x.open_month
) cur on true
left join lateral (
  select s.invoice_id, s.reference_month, s.due_on, s.due_cents, s.status
  from public.card_invoice_summaries s
  where s.card_id = c.id and s.due_cents > 0
  order by s.due_on
  limit 1
) nxt on true;

-- Despesas do cartão para o Histórico e o painel ------------------------------------------------------
-- Uma linha por parcela ativa, datada no VENCIMENTO da fatura (a despesa conta no mês da fatura).
create view public.card_expense_entries with (security_invoker = true) as
select
  ci.id as entry_id,
  ci.purchase_id,
  cp.card_id,
  cp.family_id,
  cp.kind,
  cp.description,
  cp.category_id,
  cp.purchased_on,
  cp.note,
  ci.number as installment_number,
  cp.installments_count,
  ci.amount_cents,
  inv.id as invoice_id,
  inv.reference_month,
  inv.due_on as entry_on
from public.card_installments ci
join public.card_purchases cp on cp.id = ci.purchase_id and cp.deleted_at is null
join public.card_invoices inv on inv.id = ci.invoice_id
where ci.deleted_at is null;

revoke all on public.card_invoice_summaries, public.card_summaries, public.card_expense_entries from anon, authenticated;
grant select on public.card_invoice_summaries, public.card_summaries, public.card_expense_entries to authenticated;

-- card_summaries usa as funções de data na própria view
grant execute on function
  private.card_first_invoice_month(integer, integer, date),
  private.card_cycle_dates(integer, integer, date),
  private.clamp_day(date, integer)
to authenticated;

-- AO FINANCE · migração 5 — saldo só até "hoje" (fuso do núcleo) e valores agendados à parte
--
-- Antes: qualquer lançamento entrava no saldo, mesmo com data futura.
-- Agora: `balance_cents` soma só o que já aconteceu; `scheduled_cents` guarda o que ainda vai acontecer.
-- "Hoje" é a data atual no fuso do núcleo familiar (padrão: America/Sao_Paulo).

alter table public.families add column timezone text not null default 'America/Sao_Paulo';
comment on column public.families.timezone is
  'Fuso horário IANA usado para decidir o que é "hoje". Não é editável pelo cliente (sem UPDATE concedido).';

create or replace view public.wallet_balances with (security_invoker = true) as
select
  w.id as wallet_id,
  w.family_id,
  coalesce(sum(
    case when t.occurred_on <= (now() at time zone f.timezone)::date then
      case when t.kind in ('income', 'transfer_in') then t.amount_cents else -t.amount_cents end
    end
  ), 0)::bigint as balance_cents,
  coalesce(sum(
    case when t.occurred_on > (now() at time zone f.timezone)::date then
      case when t.kind in ('income', 'transfer_in') then t.amount_cents else -t.amount_cents end
    end
  ), 0)::bigint as scheduled_cents
from public.wallets w
join public.families f on f.id = w.family_id
left join public.transactions t on t.wallet_id = w.id and t.deleted_at is null
group by w.id, w.family_id, f.timezone;

-- AO FINANCE · migração 16 — vincular à conta os cartões que não tinham nenhuma
--
-- O Histórico de uma conta mostra as compras dos cartões vinculados a ela (cards.default_wallet_id).
-- Cartões cadastrados quando o vínculo era só uma sugestão ficaram sem conta. Aqui eles são ligados à
-- conta bancária do próprio dono, SÓ quando não há dúvida: cartão privado e dono com exatamente uma
-- conta bancária privada ativa. Os demais continuam sem vínculo e o app pede para escolher.
--
-- Muda apenas o cadastro do cartão. Lançamentos, compras, parcelas, pagamentos e saldos não são tocados.
-- Pode rodar de novo sem efeito. Para desfazer: Cartões → Editar → escolher outra conta.
with only_account as (
  select w.owner_id, w.family_id, (array_agg(w.id))[1] as wallet_id
  from public.wallets w
  where w.kind = 'bank_account' and w.visibility = 'private' and w.archived_at is null
  group by w.owner_id, w.family_id
  having count(*) = 1
), linked as (
  update public.cards c
  set default_wallet_id = a.wallet_id
  from only_account a
  where c.default_wallet_id is null and c.visibility = 'private'
    and c.owner_id = a.owner_id and c.family_id = a.family_id
  returning c.*
)
-- Auditoria: em nome do dono do cartão, com a origem marcada (a migração não tem usuário próprio).
insert into public.card_events (card_id, family_id, entity, entity_id, actor_id, action, before, after)
select l.id, l.family_id, 'card', l.id, l.owner_id, 'update',
  jsonb_build_object('default_wallet_id', null),
  jsonb_build_object('default_wallet_id', l.default_wallet_id, 'source', 'migration_0016')
from linked l;

-- AO FINANCE · migração 11 — tipos do módulo de cartão de crédito
--
-- Fica sozinha de propósito: o Postgres não permite USAR um valor de enum no mesmo bloco
-- transacional em que ele é criado com ALTER TYPE ... ADD VALUE (mesmo motivo da migração 6).

-- Pagamento de fatura: dinheiro que SAI da carteira para quitar o cartão.
-- Não é despesa (as despesas já contaram parcela a parcela no mês da fatura): é neutro no orçamento.
alter type public.transaction_kind add value if not exists 'card_payment';

-- purchase: compra (à vista ou parcelada) · refund: estorno/crédito que reduz a fatura
create type public.card_purchase_kind as enum ('purchase', 'refund');

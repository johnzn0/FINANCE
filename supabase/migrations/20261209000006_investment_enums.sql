-- AO FINANCE · migração 6 — tipos do módulo de investimentos
--
-- Fica sozinha de propósito: o Postgres não permite USAR um valor de enum no mesmo bloco
-- transacional em que ele é criado com ALTER TYPE ... ADD VALUE.

-- Dinheiro que sai da carteira para investir / volta de resgate, venda ou amortização.
-- Não são receita nem despesa de consumo.
alter type public.transaction_kind add value if not exists 'investment_out';
alter type public.transaction_kind add value if not exists 'investment_in';

create type public.investment_category as enum
  ('stock', 'fii', 'etf', 'cdb_rdb', 'lci_lca', 'treasury', 'fund', 'crypto', 'other');

create type public.investment_index_kind as enum ('prefixed', 'cdi', 'ipca', 'selic', 'other');

-- unit_price: controle por quantidade × preço unitário (ações, FIIs, ETFs, cripto, cotas)
-- total_value: controle por valor total informado (CDB, LCI/LCA, Tesouro, fundos por valor)
create type public.investment_valuation_mode as enum ('unit_price', 'total_value');

create type public.investment_movement_kind as enum (
  'contribution', 'buy', 'redemption', 'sell',
  'dividend', 'jcp', 'fii_yield', 'fixed_income_interest', 'amortization'
);

# Histórico do cartão e categorias — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** mostrar as compras do cartão na conta que paga a fatura e ampliar as categorias com cadastro próprio.

**Architecture:** o vínculo é derivado de `cards.default_wallet_id` no front (quem vê a parcela vê o cartão). Categorias
ganham colunas e RPCs; um gatilho único barra categoria arquivada em `transactions` e `card_purchases`.

**Tech Stack:** React 19, TanStack Query, Zod 4, Supabase/Postgres (PGlite nos testes), Vitest, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-24-historico-cartao-e-categorias-design.md`

## Global Constraints

- Centavos inteiros; saldos e totais derivados; RLS em tudo; `anon` sem privilégios.
- Escrita só por RPC `security definer` com `set search_path = ''`; helpers em `private`.
- Mesmo erro para "não existe" e "sem acesso"; idempotência por `client_request_id`; auditoria.
- Só `api.ts` fala com o Supabase. Zod via `parseForm`. Erros com códigos estáveis em `errors.ts`.
- Nenhuma migração já aplicada é editada. Verde e vermelho só para dinheiro.

## Review Focus

- Cartão compartilhado ligado a conta que a pessoa não vê: editar o cartão não pode apagar o vínculo (Task 2).
- Conta sem cartão, com filtro ativo: não mostra compra nem aviso de outro cartão (Task 2).
- Provento de investimento depois de renomear "Rendimentos" (Task 3).
- Nome igual ao de categoria arquivada: mensagem manda restaurar (Task 3).
- Editar lançamento cuja categoria foi arquivada: mantém a categoria (Tasks 3 e 4).

### Task 1: migração 0016 (vínculo)
**Files:** `supabase/migrations/20261224000016_card_wallet_link.sql`, `supabase/tests/card_wallet_link.test.ts`
- [ ] Teste: banco na 0015 com cartão privado sem conta (1 conta → vincula; 2 contas → não; compartilhado → não; já
  vinculado → não muda), auditoria gravada, saldos, lançamentos e parcelas idênticos antes e depois.
- [ ] Ver falhar, escrever a migração, ver passar, commit.

### Task 2: histórico, painel e cadastro do cartão
**Files:** `src/features/transactions/{HistoryPage,entries}.ts(x)`, `src/features/cards/{CardEntryRow,CardForm,CardDetailPage,UpcomingNotice,api,hooks}`, `src/features/dashboard/DashboardPage.tsx`
**Produces:** `mergeEntries(txs, cardEntries): Item[]`; `useUpcomingCardPurchases(month)`; `UpcomingNotice`.
- [ ] Testes: duas contas, dois cartões vinculados e um sem vínculo; cada filtro mostra só o seu; total por conta;
  pagamento não soma; painel lista parcela; formulário exige conta e preserva vínculo invisível.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 3: migração 0017 (categorias)
**Files:** `supabase/migrations/20261224000017_categories.sql`, `supabase/tests/categories.test.ts`
**Produces:** `create_category(p_name, p_kind, p_icon, p_color, p_client_request_id) → uuid`,
`update_category(p_id, p_name, p_kind, p_icon, p_color)`, `set_category_archived(p_id, p_archived)`.
Erros: `category_not_found`, `no_category_access`, `category_name_taken`, `category_exists_archived`,
`category_kind_locked`, `category_archived`, `category_in_system_use`, `category_{name,kind,icon,color}_invalid`.
- [ ] Testes de sementes, permissões, idempotência, uso, arquivamento, RLS, proventos e atualização de banco existente.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 4: interface de categorias
**Files:** `src/features/categories/*`, formulários de lançamento e compra, filtro do histórico, `index.css`, rotas, Conta
- [ ] Testes de unidade (opções, formulário, filtro) e implementação, commit.

### Task 5: E2E, documentação e PR
- [ ] E2E com axe nos três temas, desktop e celular; docs; `typecheck`, `test`, `build`, `test:e2e`; PR.

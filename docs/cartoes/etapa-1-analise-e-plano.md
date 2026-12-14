# Módulo de Cartão de Crédito · Etapa 1: análise e plano

Estado: **análise concluída, nenhum código do módulo foi escrito.** Este documento é a base para a Etapa 2 (banco).
Data da análise: 14/12/2026. Linha de base do projeto: `typecheck` limpo · **207 testes verdes** (21 arquivos: banco + interface) · `build` OK.

Lido antes de planejar: `README.md`, `docs/investimentos/` (plano e relatórios das Etapas 2 e 3), as migrações `0001`–`0010`, `supabase/tests/helpers.ts`, e no front `features/transactions/{api,labels,HistoryPage}`, `features/dashboard/DashboardPage`, `types/domain.ts`, `app/routes.tsx`.

---

## 1. Decisões que preciso de você antes da Etapa 2

As quatro decisões do pedido (despesa por parcela no mês da fatura, pagamento neutro `card_payment`, acesso igual ao das carteiras, vale proibido) já estão adotadas e não aparecem aqui. Abaixo só o que ficou em aberto. Cada item tem recomendação; se você responder "siga as recomendações", eu sigo.

| # | Decisão | Recomendação | Por quê |
|---|---|---|---|
| C1 | **Qual é o "mês da fatura"?** | **O mês do vencimento.** "Fatura de março" = a que vence em março (mesmo que feche em fevereiro). A parcela conta como despesa nesse mês e aparece no histórico **na data de vencimento**. | É como os bancos brasileiros nomeiam a fatura e é o mês em que o dinheiro realmente sai. Usar o mês do fechamento faria a despesa "andar" de mês conforme o dia de fechamento. |
| C2 | **Compra feita no próprio dia do fechamento.** | Vai para a **fatura seguinte** (compra ≥ data de fechamento → próxima). O mês da primeira fatura continua editável na compra. | É a regra mais comum ("melhor dia de compra" = dia do fechamento). Onde o banco fizer diferente, a pessoa corrige na própria compra. |
| C3 | **Editar/excluir compra cuja fatura já tem pagamento.** | **Recusar** mudanças de valor, data, nº de parcelas e mês da 1ª fatura (`card_invoice_locked`). Descrição, categoria e observação continuam editáveis. Para desfazer: **estornar o pagamento** (apaga o lançamento bancário junto) ou **lançar um estorno/crédito** numa fatura aberta. | Uma fatura paga não muda "sozinha". O histórico de pagamento continua batendo com o que foi pago. |
| C4 | **Cancelar uma compra parcelada no meio** (ex.: 10×, 3 já pagas). | Ação "**Cancelar parcelas restantes**": exclui só as parcelas em faturas **sem pagamento**; as travadas ficam. Se o banco devolveu algo, lança-se um estorno. | É o que o banco faz na prática. Sem isso, a regra C3 impediria qualquer cancelamento. |
| C5 | **Fatura com total negativo** (estorno maior que as compras do mês). | Mostrar como **"saldo credor"** (status `credit`), sem pagamento possível. **Não** transportar o crédito automaticamente para a fatura seguinte nesta versão; a pessoa escolhe o mês do estorno. | Transporte automático exige cálculo encadeado mês a mês e tem regras diferentes por banco. Fica documentado como limite. |
| C6 | **Compra acima do limite.** | **Aceitar e avisar** (limite disponível negativo, em vermelho). Não bloquear. | O app registra o que aconteceu; o banco pode ter liberado limite extra. Bloquear impediria registrar uma compra real. |
| C7 | **Data do pagamento no futuro (agendar).** | **Não** nesta versão: `paid_on` ≤ hoje (fuso do núcleo). | Um pagamento agendado marcaria a fatura como paga antes do dinheiro sair. Agendamento pode vir depois com status próprio. |
| C8 | **Pagar sem carteira** (pagou fora do app). | **Permitido**: marca o pagamento, não cria lançamento, não mexe em saldo. A tela deixa isso explícito. | Igual aos investimentos (carteira de liquidação opcional). Sem isso, quem não controla a conta no app nunca "fecharia" a fatura. |
| C9 | **Antecipar parcelas.** | **Fora desta entrega.** Avaliado em §9.4; dá para fazer depois sem migrar dados. | Antecipação com desconto depende do banco; sem desconto é só mover parcelas, mas complica a trava C3 e a tela. |
| C10 | **Dias 29–31.** | Dia de fechamento/vencimento maior que o mês vira **o último dia do mês** (fevereiro: 28/29). Configuração **recusada** quando vencimento e fechamento caem no mesmo mês e o fechamento é depois do dia 27 (`card_invalid_cycle`), porque em fevereiro os dois cairiam no mesmo dia. | Evita fatura que fecha e vence no mesmo dia. Exemplos testáveis em §4.2. |

---

## 2. Análise da arquitetura atual

### 2.1 Padrões que o módulo segue (já existem e estão testados)

- **Front:** `src/features/<área>/{api.ts → hooks.ts → páginas}`; só `api.ts` fala com o Supabase; Zod em `lib/schemas.ts` via `parseForm`; erros do banco são códigos estáveis traduzidos em `lib/errors.ts`; janelas com `Sheet`; dinheiro com `MoneyField`/`formatCents`; datas `AAAA-MM-DD` (`lib/dates.ts`); `client_request_id` gerado por abertura da janela (duplo toque não duplica).
- **Banco:** leitura por RLS; escrita só por RPC `security definer` com `set search_path = ''`; auxiliares em `private`; `revoke ... from public, anon` + `grant ... to authenticated` por função; `authenticated` só com `SELECT`; `anon` sem nada.
- **Acesso:** escala 0/1/2/3 (nenhum/ver/editar/gerenciar) em `private.wallet_access_level` e `private.investment_access_level`; privado = só o dono; compartilhado = tabela `*_members`; administrador **sem** acesso automático; criar compartilhado exige `role = admin` ou `can_create_shared_wallets`.
- **Integridade:** saldos derivados (views `security_invoker`); `unique (created_by, client_request_id)`; exclusão lógica (`deleted_at`/`archived_at`); auditoria com antes/depois; "não existe" e "sem acesso" devolvem o mesmo erro.
- **Integração com carteira (modelo investimentos):** a RPC cria o lançamento bancário na mesma transação; o lançamento fica travado contra edição direta por um gatilho (`linked_to_investment`), liberado só por `set_config('app.investment_internal','on', true)` dentro da RPC.
- **Testes de banco:** PGlite + `supabase-shim.sql` + migrações reais; `createDb`, `as(uid)`, `asAnon`, `admin`, usuários `ana` (admin), `beto` (integrante), `caio` (outro núcleo), `dani` (sem núcleo).

### 2.2 Pontos de contato com o que existe

**Banco**

| Onde | O que muda | Risco se esquecer |
|---|---|---|
| `transaction_kind` (enum) | Novo valor `card_payment`. | `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação: **migração própria** (como a `0006`). |
| `wallet_balances` (migração 10) | **Nenhuma mudança de código**: a regra é "entradas listadas somam, o resto subtrai", e `card_payment` não é entrada, então já subtrai. Parcelas não estão em `transactions`, então não entram no saldo. | Alguém incluir `card_payment` na lista de entradas no futuro. **Teste explícito** garante o sinal. |
| `update_transaction` / `delete_transaction` | Continuam iguais. Um **gatilho novo** recusa mudar lançamento vinculado a pagamento de fatura (`linked_to_card_payment`), no mesmo modelo de `guard_linked_transactions`. | Excluir o lançamento pelo Histórico deixaria a fatura "paga" sem saída de caixa. |
| `create_transaction` | Nada: já aceita só `income`/`expense`. | — |

**Front** (tudo que depende do tipo de lançamento ou soma despesas)

| Arquivo | Mudança |
|---|---|
| `types/domain.ts` | `TransactionKind` ganha `card_payment`; tipos `Card`, `CardInvoice`, `CardPurchase`, `CardInstallment`, `CardExpenseEntry`. `kindText` é um `Record` exaustivo: o compilador acusa qualquer lugar esquecido. |
| `features/transactions/labels.ts` | `isCardPayment`; `isNeutral` passa a incluir `card_payment`; `kindText.card_payment = 'Pagamento de fatura'`. |
| `features/transactions/HistoryPage.tsx` | Junta lançamentos + parcelas do mês; filtro "Cartão"; totais de despesa incluem parcelas; pagamento aparece como neutro. |
| `features/transactions/EditTransactionSheet.tsx` / `TransactionRow.tsx` | Pagamento de fatura somente leitura com explicação e atalho para a fatura (igual ao aporte). |
| `features/dashboard/DashboardPage.tsx` | Despesas do mês incluem parcelas; bloco "Cartões" com fatura aberta e próximo vencimento. |
| `app/routes.tsx`, `components/layout/AppShell.tsx` | Rotas `/cartoes` e `/cartoes/:id`; item na navegação (ver §8). |
| `lib/errors.ts`, `lib/schemas.ts` | Códigos e esquemas novos. |

### 2.3 Achados que mudam o plano

1. **Não existe infraestrutura de E2E nem axe no projeto** (nenhum Playwright, nenhum `axe` no código). A Etapa 4 pede "E2E com axe": precisa instalar `@playwright/test` + `@axe-core/playwright`. **Não há Supabase real neste ambiente**, então o E2E vai rodar o app com as respostas do Supabase interceptadas pelo Playwright (fixtures de teste, nunca dentro do app). Ver risco R1.
2. **"Relatórios" hoje = painel + totais do Histórico.** Não há tela de relatório por categoria. A regra "parcela conta no mês da fatura" vale nesses dois lugares e na view do banco que eles consomem; uma tela de relatório futura usa a mesma view.
3. **O plano de investimentos reservou `0011`/`0012` para a Etapa 5 dele** (proventos automáticos), que ainda não foi feita. Pela regra "próximos números livres", o cartão usa `0011`–`0015` e os proventos passam a `0016+`. Atualizo o README/plano de investimentos na Etapa 4.
4. **O histórico filtra por `occurred_on`.** Parcelas não têm `occurred_on` de lançamento; elas aparecem pela **data de vencimento da fatura** (C1), que está sempre dentro do mês da fatura.

---

## 3. Modelo de dados

Convenções: centavos `bigint` (> 0, ≤ 999.999.999.999 como nas demais tabelas); datas `date` sem fuso; RLS em tudo; exclusão lógica.

### 3.1 O que muda em relação à sugestão

| Sugestão | Proposta | Justificativa |
|---|---|---|
| Fatura só como visão derivada | **Tabela `card_invoices` só com o cabeçalho** (cartão, mês de referência, data de fechamento, data de vencimento) + **view** com total, pago e status. | (a) Pagamento precisa de uma chave estrangeira estável; (b) `select ... for update` na linha da fatura serializa dois pagamentos simultâneos (sem isso, dois cliques em aparelhos diferentes poderiam pagar acima do total); (c) as datas ficam "fotografadas": mudar o dia de vencimento do cartão não reescreve faturas já fechadas. **Nenhum total é gravado**; continua derivado. |
| `card_purchases` só compra | Coluna `kind` = `purchase` \| `refund` (estorno/crédito). | Estorno é uma linha que **reduz** a fatura e a despesa daquela categoria no mês. Mesma tabela, mesma tela, mesma auditoria. |
| Parcela aponta para "mês da fatura" | Parcela aponta para **`invoice_id`**. | A trava C3 vira uma junção simples, e o mês sai da fatura. |
| Auditoria (não detalhada) | **Uma tabela `card_events`** com `entity` (`card`/`purchase`/`payment`). | Mesmo formato antes/depois de `transaction_events`; uma tabela basta porque a RLS é a mesma para as três entidades (acesso ao cartão). |

### 3.2 Tabelas

**`cards`**
`id`, `family_id`, `name` (1–60), `label` (bandeira/apelido, opcional, 1–40), `closing_day` (1–31), `due_day` (1–31, ≠ `closing_day`), `limit_cents` (opcional, ≥ 0), `visibility` (`wallet_visibility`), `owner_id` (só se privado), `default_wallet_id` (opcional), `created_by`, `archived_at`, `client_request_id`, timestamps.
`CHECK`: privado ⇔ `owner_id`; ciclo válido (C10). Único: nome por dono/núcleo entre não arquivados (igual a `wallets_unique_name`). FK `(default_wallet_id, family_id) → wallets`.

**`card_members`**: `card_id`, `family_id`, `user_id`, `permission` (`wallet_permission`); gatilho "só em cartão compartilhado". Cópia de `wallet_members`/`investment_members`.

**`card_invoices`** (cabeçalho, sem valores)
`id`, `card_id`, `family_id`, `reference_month` (sempre dia 1), `closing_on`, `due_on`, `created_at`. Único `(card_id, reference_month)`. `CHECK closing_on < due_on` e `due_on` dentro de `reference_month`.
Criada sob demanda por `private.ensure_card_invoice(card, mês)` quando a primeira parcela cai nela.

**`card_purchases`**
`id`, `card_id`, `family_id`, `kind` (`purchase`/`refund`), `description` (1–200), `category_id` (despesa do núcleo, opcional), `purchased_on`, `total_cents`, `installments_count` (1–60; estorno sempre 1), `first_invoice_month`, `note`, `client_request_id`, `created_by`, `deleted_at`, timestamps. `CHECK total_cents >= installments_count` (nenhuma parcela de 0 centavo).

**`card_installments`**
`id`, `purchase_id`, `card_id`, `family_id`, `invoice_id`, `number` (1..n), `amount_cents` (> 0, sempre positivo; o sinal vem de `kind`), `deleted_at`. Único `(purchase_id, number)` entre ativas. Escritas **só** pelas RPCs de compra.

**`card_invoice_payments`**
`id`, `invoice_id`, `card_id`, `family_id`, `wallet_id` (opcional, C8), `wallet_transaction_id` (único; `(wallet_id is null) = (wallet_transaction_id is null)`), `amount_cents`, `paid_on`, `note`, `client_request_id`, `created_by`, `deleted_at`, timestamps.

**`card_events`** (auditoria): `id`, `card_id`, `family_id`, `entity`, `entity_id`, `actor_id`, `action` (`create`/`update`/`delete`/`archive`), `before`, `after`, `created_at`.

### 3.3 Views (`security_invoker`, só `SELECT` para `authenticated`)

- **`card_invoice_summaries`**: por fatura: `total_cents` (compras − estornos das parcelas ativas), `paid_cents`, `due_cents = max(total − pago, 0)`, `status`, `is_overdue`, contagem de parcelas.
- **`card_summaries`**: por cartão: `outstanding_cents` (todas as parcelas ativas − todos os pagamentos ativos), `available_cents = limit − outstanding` (nulo sem limite), fatura atual (aberta) e próxima fatura a vencer não quitada.
- **`card_expense_entries`**: o que o Histórico e o painel consomem: uma linha por parcela ativa com `entry_on = due_on` da fatura, `amount_cents` positivo, `kind` (`purchase`/`refund`), descrição, categoria, `number/count`, `purchased_on`, `card_id`. Filtrável por mês com índice em `card_invoices (card_id, due_on)`.

### 3.4 Divisão em parcelas (sem perder centavos)

`base = total div n`, `resto = total mod n`. **A 1ª parcela recebe `base + resto`**, as demais `base`. Ex.: R$ 100,00 em 3× → 33,34 + 33,33 + 33,33. A soma é sempre exatamente o total (teste com totais primos, n = 1, n = 60, total = n).
A parcela `k` cai na fatura `first_invoice_month + (k − 1) meses`.

---

## 4. Regras de fatura e datas

### 4.1 Ciclo

Para o mês de referência `M` (mês do vencimento, C1):
- `due_on(M)` = dia `due_day` de `M`, limitado ao último dia do mês.
- `closing_on(M)` = dia `closing_day` limitado ao último dia, **em `M` se `due_day > closing_day`**, **em `M − 1` se `due_day < closing_day`**.
- Uma compra em `d` cai na **primeira fatura `M` com `d < closing_on(M)`** (C2). Cálculo: candidato `M0` = mês de `d` (se `due_day > closing_day`) ou mês de `d` + 1 (caso contrário); se `d ≥ closing_on(M0)`, então `M0 + 1`.
- O mês da 1ª fatura sugerido pode ser trocado pela pessoa (até 1 mês antes e 2 depois do sugerido, para evitar erros grosseiros).
- "Hoje" é sempre `(now() at time zone families.timezone)::date`, como em `wallet_balances`.

### 4.2 Exemplos que viram teste

| Fecha | Vence | Compra | Fatura (mês do vencimento) | Fechamento | Vencimento |
|---|---|---|---|---|---|
| 25 | 5 | 10/01/2027 | fev/2027 | 25/01 | 05/02 |
| 25 | 5 | 25/01/2027 (dia do fechamento) | mar/2027 | 25/02 | 05/03 |
| 5 | 15 | 04/03/2027 | mar/2027 | 05/03 | 15/03 |
| 5 | 15 | 05/03/2027 | abr/2027 | 05/04 | 15/04 |
| 31 | 10 | 28/02/2027 (fevereiro de 28 dias) | abr/2027 | 31/03 | 10/04 |
| 31 | 10 | 27/02/2027 | mar/2027 | 28/02 | 10/03 |
| 30 | 8 | 29/02/2028 (bissexto) | abr/2028 | 30/03 | 08/04 |
| 20 | 31 | 10/02/2027 | fev/2027 | 20/02 | 28/02 |
| 28 | 31 | — | **recusado** (C10: em fevereiro fecharia e venceria no dia 28) | | |
| 25 | 5 | 10/12/2026, 3× | jan, fev, mar/2027 (virada de ano) | | |

### 4.3 Status da fatura (derivado, nunca gravado)

Com `total`, `pago` e `hoje`:

1. `total ≤ 0` → `credit` (se `< 0`) ou `empty` (se `= 0`, ex.: tudo cancelado).
2. `pago ≥ total` → `paid`.
3. `hoje < closing_on` → `open` (pode já ter pagamento antecipado; o valor pago aparece).
4. `pago > 0` → `partially_paid`.
5. `hoje ≤ due_on` → `closed`.
6. senão → `overdue`.

Mais `is_overdue = hoje > due_on and pago < total`, para mostrar "parcialmente paga · vencida".

### 4.4 Mudar o dia de fechamento/vencimento do cartão

Afeta **novas** compras. Faturas já existentes **sem pagamento e ainda abertas** têm as datas recalculadas; fechadas ou com pagamento mantêm as datas fotografadas. As parcelas não mudam de fatura. Testado.

---

## 5. Regras de escrita (RPCs)

Todas `security definer`, `set search_path = ''`, `revoke from public, anon`, `grant to authenticated`, erros com código estável, idempotência por `client_request_id` nas criações.

| RPC | Acesso | Regras principais |
|---|---|---|
| `create_card(name, label, closing_day, due_day, limit_cents, visibility, default_wallet_id, client_request_id)` | integrante; compartilhado exige admin ou `can_create_shared_wallets` | Ciclo válido (C10); carteira padrão: acesso ≥ editar e **não** é vale (`voucher_not_allowed_for_card_payment`). Compartilhado: criador entra como `manage`. |
| `update_card(id, …)` | gerenciar (3) | Visibilidade não muda. Datas: §4.4. |
| `archive_card(id)` | gerenciar | Sem compras novas; faturas continuam visíveis e pagáveis. |
| `set_card_member` / `remove_card_member` | gerenciar | Cópia das regras de investimento, inclusive `cannot_remove_last_manager`. |
| `preview_card_purchase(card_id, purchased_on, total_cents, installments_count, first_invoice_month)` | ver (1) | **Somente leitura**: devolve as parcelas (nº, valor, mês, vencimento) que seriam criadas. A tela usa isso para a prévia, então a regra existe **num lugar só** (o banco). |
| `create_card_purchase(card_id, kind, description, category_id, purchased_on, total_cents, installments_count, first_invoice_month, note, client_request_id)` | editar (2) | Cartão não arquivado; categoria de despesa do núcleo; `purchased_on` ≤ hoje; estorno = 1 parcela; cria faturas que faltarem e as parcelas, atômico. |
| `update_card_purchase(id, …)` | editar | Descrição/categoria/observação: sempre. Valor/data/parcelas/1ª fatura: recusado se **alguma parcela atual** está em fatura com pagamento ativo (C3); senão as parcelas antigas são excluídas logicamente e as novas, geradas. |
| `delete_card_purchase(id)` | editar | Recusado se houver parcela travada (C3). |
| `cancel_card_purchase_remaining(id)` | editar | C4: exclui só parcelas destravadas. |
| `pay_card_invoice(invoice_id, wallet_id, amount_cents, paid_on, note, client_request_id)` | editar no cartão **e** editar na carteira (se houver) | `for update` na fatura; valor > 0 e ≤ `due_cents` (`payment_exceeds_invoice`); status não pode ser `credit`/`empty`; `paid_on` ≤ hoje (C7) e ≥ data de criação razoável; vale recusado; carteira do mesmo núcleo. Cria o lançamento `card_payment` ("Pagamento da fatura <cartão> <mês>") na mesma transação. |
| `delete_card_invoice_payment(id)` ("estornar pagamento") | editar no cartão e na carteira | Exclui logicamente o pagamento **e** o lançamento bancário juntos (liberação interna `app.card_internal`). |

**Mesmo erro para "não existe" e "sem acesso":** `card_not_found`, `card_purchase_not_found`, `card_invoice_not_found`, `card_payment_not_found` quando o nível é 0. Para quem enxerga mas não pode alterar: `no_card_access` (igual a `no_investment_access`).

**Gatilho de trava:** `private.guard_card_payment_transactions()` em `before update on transactions`: se o lançamento é `wallet_transaction_id` de pagamento ativo e `app.card_internal` não está ligado, `linked_to_card_payment`. Como `update_transaction`/`delete_transaction` só fazem `UPDATE`, ambos ficam cobertos.

---

## 6. Acesso (RLS) e privacidade

| Quem | Cartão privado | Cartão compartilhado |
|---|---|---|
| Titular | tudo | conforme `card_members` |
| Administrador do núcleo | **nada** (não lista, não vê fatura, parcelas nem pagamentos) | só com linha em `card_members` |
| `view` | — | vê cartão, faturas, compras, parcelas, pagamentos |
| `edit` | — | + lança/edita/exclui compras, paga e estorna pagamento (com acesso de edição à carteira) |
| `manage` | — | + edita/arquiva o cartão e gerencia participantes |
| Outro núcleo / sem núcleo / `anon` | nada | nada |

- `private.card_access_level(id)` com a escala 0–3; todas as tabelas e views do cartão filtram por ela (views herdam via `security_invoker`).
- **Separação cartão × carteira:** quem vê o cartão compartilhado vê **que** houve pagamento (valor, data); o **lançamento** do pagamento só aparece para quem vê a carteira. O `wallet_id` do pagamento é visível como identificador, mas o nome/saldo da carteira privada continua protegido pela RLS de `wallets`. Testado.
- O vale-alimentação nunca paga fatura (nem como carteira padrão).

---

## 7. Impacto em saldos, histórico e relatórios

| Evento | Saldo da carteira | Despesa do mês (por categoria) | Histórico |
|---|---|---|---|
| Compra 3× de R$ 300 em jan (fatura fev, mar, abr) | **não muda** | +R$ 100 em fev, mar e abr | 3 linhas "Cartão · 1/3, 2/3, 3/3", cada uma no vencimento da sua fatura |
| Estorno de R$ 50 na fatura de mar | não muda | −R$ 50 em mar (mesma categoria escolhida) | linha "Estorno · Cartão" negativa |
| Pagamento da fatura de fev (R$ 100, carteira Conta) | **−R$ 100** | **nada** (neutro, como `investment_out`) | linha "Pagamento de fatura" neutra |
| Estornar o pagamento | volta +R$ 100 | nada | a linha some (exclusão lógica) |

- `wallet_balances`: sem alteração de SQL; o pagamento (`card_payment`) subtrai pela regra existente. Testes: parcela não muda saldo; pagamento subtrai; estornar pagamento devolve; pagamento com data de hoje no fuso do núcleo entra no saldo e não no `scheduled_cents`.
- O consolidado do painel continua somando só carteiras. A dívida do cartão aparece no bloco de cartões, não no saldo.
- Totais de receita/despesa no front passam a ser `expense (transactions) + parcelas − estornos (card_expense_entries)` do mês. `card_payment` entra em `isNeutral` e **nunca** em despesa. Teste de unidade da soma para garantir que não duplica.

---

## 8. Interface (Etapa 3, resumo)

- **Navegação:** "Cartões" na lateral (desktop). No celular a barra já tem 4 abas + botão central; proposta: **"Cartões" entra no menu do avatar** (onde já estão Família e Conta) e ganha atalho no painel. Se preferir na barra, "Investimentos" teria de ir para o menu. (Decisão de layout; sigo a proposta se você não disser nada.)
- **Telas:** lista de cartões (fatura atual, próximo vencimento, limite disponível); cadastro/edição; **nova compra** com valor total, nº de parcelas e **prévia das parcelas e meses vinda do banco** antes de salvar; tela do cartão com faturas por mês; detalhe da fatura (parcelas, estornos, pagamentos, status); **"Pagar fatura"** (carteira, data, valor sugerido = valor em aberto, confirmação); estornar pagamento; participantes.
- **Histórico:** parcelas com selo "Cartão" e "2/10"; pagamento como "Pagamento de fatura" somente leitura com atalho para a fatura.
- **Painel:** "Fatura aberta" e "Próximo vencimento" só quando há dados; sem cartão, um estado vazio com atalho para cadastrar.
- Sem botões sem função; quem só vê não vê ações; erros em português; axe sem violações.

---

## 9. Riscos e limites

1. **R1 · E2E sem Supabase real.** Não há projeto Supabase acessível daqui. O E2E (Playwright + axe) vai rodar com respostas do Supabase interceptadas no teste. Ele valida fluxo de tela e acessibilidade; **as regras financeiras são validadas nos testes PGlite**. Antes de produção, rode as migrações num Supabase de verdade.
2. **R2 · Concorrência de pagamento.** Coberta com `for update` na fatura + idempotência. PGlite é monousuário: o teste cobre o reenvio com a mesma chave, não duas conexões reais simultâneas.
3. **R3 · Regras de banco variam** (dia do fechamento, centavos na 1ª ou última parcela, transporte de crédito). Mitigação: 1ª fatura editável, regras documentadas, C5 como limite conhecido.
4. **R4 · Saldo credor não é transportado** (C5).
5. **R5 · Histórico carrega até 1.000 lançamentos por mês**; as parcelas entram com limite próprio e o mesmo aviso.
6. **R6 · Tipo novo `card_payment`** exige que toda a UI que lista lançamentos o trate; `kindText` exaustivo faz o compilador apontar.
7. **R7 · Mudança de dias do cartão** (§4.4) pode deixar uma fatura antiga com datas diferentes da regra atual. Intencional (fotografia).
8. **R8 · Antecipação de parcelas** (C9): pode entrar depois como RPC que move parcelas destravadas para a fatura aberta, sem desconto. Não exige migração de dados.

---

## 10. Plano de migrações

Nomes no padrão atual. Cada arquivo roda sozinho e em ordem; nenhuma migração aplicada é editada.

| Arquivo | Conteúdo |
|---|---|
| `20261214000011_card_enums.sql` | `ALTER TYPE transaction_kind ADD VALUE 'card_payment'` (sozinho, pela restrição do Postgres) + enum `card_purchase_kind`. |
| `20261214000012_cards.sql` | `cards`, `card_members`, `private.card_access_level`, gatilho "só compartilhado", RLS, privilégios. |
| `20261214000013_card_purchases.sql` | `card_invoices`, `card_purchases`, `card_installments`, `card_invoice_payments`, `card_events`, funções de data (`private.card_cycle_dates`, `private.card_first_invoice_month`, `private.ensure_card_invoice`, `private.split_installments`), RLS. |
| `20261214000014_card_views.sql` | `card_invoice_summaries`, `card_summaries`, `card_expense_entries`, índices de mês. |
| `20261214000015_card_rpcs.sql` | RPCs da §5 + gatilho `guard_card_payment_transactions`. |

## 11. Plano de testes

**Banco (PGlite, novo `supabase/tests/cards.test.ts`):**

| Tema | Casos |
|---|---|
| Datas | Toda a tabela §4.2; fuso: às 01h00 UTC de 1º/fev ainda é 31/jan (22h00) para um núcleo em `America/Sao_Paulo`, então "hoje", o status da fatura e o limite de `purchased_on`/`paid_on` usam 31/jan; o mesmo instante num núcleo em fuso UTC já é 1º/fev; `purchased_on` futuro recusado. |
| Parcelas | Soma exata; resto na 1ª; n = 1; n = 60; total < n recusado; virada de ano. |
| Fatura | Status `open/closed/partially_paid/paid/overdue/credit/empty` com "hoje" controlado; estorno reduz total; compra após o fechamento cai na seguinte. |
| Pagamento | Parcial; total; acima do aberto recusado; em `credit` recusado; sem carteira (sem lançamento); vale recusado; carteira de outro núcleo/sem acesso recusada; `paid_on` futuro recusado; estornar pagamento devolve saldo. |
| Saldo | Parcela **não** muda `wallet_balances`; pagamento subtrai; estorno devolve; `card_payment` não aparece como despesa. |
| Edição/exclusão | Livre sem pagamento; valores travados com pagamento (C3) mas descrição/categoria livres; cancelar restantes (C4); mudar dias do cartão (§4.4). |
| Trava | `update_transaction`/`delete_transaction` no lançamento do pagamento → `linked_to_card_payment`. |
| Idempotência | Mesmo `client_request_id` em cartão, compra e pagamento devolve o original e não duplica parcelas/lançamentos (duplo clique). |
| Auditoria | `card_events` com antes/depois para criar, editar, excluir, pagar e estornar. |
| Acesso | Matriz §6 completa; administrador não vê privado; outro núcleo; `anon` sem privilégio em tabelas, views e RPCs; funções `private` não executáveis. |
| Regressão | Todos os 207 testes atuais seguem verdes; atualização de banco antigo (aplicar 0001–0010, gravar dados, aplicar 0011–0015, saldos iguais). |

**Unidade/interface (Vitest):** esquemas Zod (valor, parcelas, dias), rótulos (`card_payment` neutro), soma de despesas do mês sem duplicar, linha do histórico de parcela/estorno/pagamento, formulário de compra com prévia, `Pagar fatura` (valor sugerido, recusas traduzidas), estados vazios.

**E2E (Etapa 4):** Playwright + `@axe-core/playwright`: cadastrar cartão → compra 3× com prévia → ver fatura → pagar → ver no histórico; axe em cada tela.

Ao fim de cada etapa: `npm run typecheck`, `npm test`, `npm run build`, com o resultado real no relatório.

## 12. Próxima etapa

**Etapa 2: banco** (migrações `0011`–`0015`, `cards.test.ts`, atualização do README). Aguardo sua resposta sobre C1–C10 (ou "siga as recomendações") e sobre o lugar de "Cartões" na navegação do celular (§8).

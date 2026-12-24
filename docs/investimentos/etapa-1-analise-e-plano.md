# Módulo de Investimentos · Etapa 1: análise e plano

Estado: **análise concluída, nenhum código do módulo foi escrito.** Este documento é a base para a Etapa 2 (banco).
Data da análise: 09/12/2026. Linha de base do projeto: `typecheck` limpo · 87 testes verdes (50 banco, 37 interface) · build OK.

---

## 1. Decisões que preciso de você antes da Etapa 2

Cada item tem uma recomendação. Se você responder "siga as recomendações", eu sigo.

| # | Decisão | Recomendação | Por quê |
|---|---|---|---|
| D1 | **Corrigir antes o saldo com datas futuras?** Hoje a view `wallet_balances` soma qualquer lançamento, mesmo com data futura. | **Sim.** Migração prévia: saldo só até "hoje" no fuso do núcleo, com `scheduled_cents` à parte. | Aportes, resgates e proventos têm data futura por natureza (pagamento agendado). Sem isso, um provento previsto para daqui a 30 dias já entraria no saldo. |
| D2 | **Como o aporte aparece na carteira bancária?** | **Dois tipos novos de lançamento:** `investment_out` (dinheiro sai para investir) e `investment_in` (volta de resgate/venda/amortização). | Já são ignorados nos totais de receita/despesa (o app soma por tipo explícito). Reutilizar "transferência" misturaria significados e a exclusão apagaria só uma ponta. |
| D3 | **Proventos recebidos contam como receita do mês?** | **Sim**, como `income` na carteira escolhida, categoria nova "Rendimentos de investimentos". Resgate, venda e amortização **não** contam (são devolução de dinheiro). | Dividendo é renda de verdade; resgate não é. É o que o §7 do seu pedido descreve. Pode ser desligado por movimento. |
| D4 | **Carteira de liquidação.** | **Opcional por movimento.** Sem carteira, o investimento muda e nenhum saldo do app é tocado (ex.: dinheiro que já estava na corretora). Vale-alimentação é **proibido** como origem/destino. | Mantém o vale intacto, como pedido. |
| D5 | **Titular.** | Privado: o titular é o dono. Compartilhado: acesso por permissão (`view`/`edit`/`manage`), igual às carteiras; "titular" é só um rótulo (um integrante do núcleo). | Reaproveita o modelo de acesso já testado. |
| D6 | **Navegação no celular.** A barra inferior já tem 4 abas + botão central. | "Investimentos" entra na barra; **Família passa para o menu do avatar** (junto com Conta). No desktop só soma um item. | Seis posições não cabem em 390 px. Nada some, só muda de lugar. |
| D7 | **Fonte de proventos.** | **Dados B3** com chave gratuita guardada só no servidor, atrás de uma camada de provedores (ver §7). **Leia o alerta sobre os termos de uso no §7.** | É a única fonte gratuita que achei com data-com e data de pagamento. |
| D8 | **Impostos.** | O módulo **não calcula imposto**. Mostra o valor bruto anunciado e deixa você informar o valor líquido recebido (e o IR retido). | As regras mudam e dependem da situação de cada pessoa. |

---

## 2. Análise da arquitetura atual

### 2.1 Padrões que o módulo vai seguir (já existem e estão testados)

- **Front:** `src/features/<área>/{api.ts → hooks.ts → páginas}`. Só `api.ts` fala com o Supabase; erros do banco são códigos estáveis traduzidos em `lib/errors.ts`; formulários validados com Zod em `lib/schemas.ts` via `parseForm`; janelas com `Sheet`; valores em centavos com `MoneyField`/`formatCents`; datas "AAAA-MM-DD" (`lib/dates.ts`).
- **Banco:** leitura por RLS; **escrita só por RPC** `security definer` com `set search_path = ''`; funções auxiliares em `private` (sem acesso pela API); `revoke ... from public, anon` + `grant ... to authenticated` em cada função; `anon` sem nenhum privilégio; `authenticated` só com `SELECT` (e `UPDATE` de colunas específicas).
- **Acesso:** `private.wallet_access_level()` devolve 0/1/2/3 (nenhum/ver/editar/gerenciar); privada = só o dono; compartilhada = linhas em `wallet_members`; o administrador **não** tem acesso automático.
- **Integridade:** saldo derivado (nunca gravado); idempotência por `client_request_id` único por `created_by`; exclusão lógica; auditoria em `transaction_events`; erros iguais para "não existe" e "sem acesso".
- **Testes de banco:** PGlite com `supabase-shim.sql` + as migrações reais; helpers `createDb`, `as(uid)`, `asAnon`, `admin`.

### 2.2 Pontos de contato com o código existente (o que o módulo precisa alterar)

**Banco**

| Onde | O que muda | Risco se esquecer |
|---|---|---|
| `wallet_balances` (migração 3) | A regra de sinal é `kind in ('income','transfer_in') → +, senão −`. | **`investment_in` seria subtraído do saldo em silêncio.** Precisa entrar na lista de entradas. |
| `transactions.kind` (enum) | Novos valores `investment_out` / `investment_in`. | `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação que o cria: **vai em migração própria**. |
| `update_transaction` / `delete_transaction` (migração 4) | Só bloqueiam `transfer_in/out`. | Alguém poderia editar/excluir o lançamento bancário de um aporte e deixar o investimento desencontrado. Passam a recusar lançamentos ligados a um movimento (`linked_to_investment`). |
| `create_family` / categorias | Nova categoria padrão "Rendimentos de investimentos". | Migração semeia para núcleos existentes (como na migração 4). |

**Front** (todas as dependências do tipo de lançamento, levantadas por busca no código)

`types/domain.ts`, `features/transactions/{labels,TransactionRow,HistoryPage,EditTransactionSheet,api}.ts(x)` (rótulos, sinal, filtro de tipo, bloqueio de edição), `features/dashboard/DashboardPage.tsx` (separar "caixa" de "patrimônio investido"), `components/layout/AppShell.tsx` (navegação), `app/routes.tsx`, `lib/errors.ts`, `lib/schemas.ts`.
O saldo de carteira é consumido em 6 arquivos; a view mantém as mesmas colunas, então nenhum quebra.

### 2.3 Achados que mudam o plano

1. **Saldo com data futura** (já listado no diagnóstico anterior como risco 2): vira pré-requisito (D1).
2. **Termos de uso do Dados B3** limitam o uso a "uso próprio" (§7). Isso afeta a arquitetura e o futuro do produto.
3. **brapi** tem dividendos só em plano pago (§7). Fica como adaptador futuro, não como fonte inicial.
4. **Nada disso foi validado num Supabase real**; os testes continuam em Postgres embarcado. O mesmo vale para o novo módulo.
5. **Não consegui chamar a API do Dados B3 daqui** (o ambiente bloqueia o domínio). O formato dos campos vem da documentação oficial; antes de dar a Etapa 5 por pronta, o adaptador precisa ser rodado contra respostas reais.

---

## 3. Modelo de dados

Convenções: valores em **centavos `bigint`**; quantidades em **`numeric(24,8)`** (cobre cripto e cotas fracionárias); preço unitário em **centavos `numeric(24,8)`** (nunca `float`); datas sem fuso (`date`); toda tabela com RLS.

### Tabelas pedidas

**`investments`**: o ativo/posição.
`id`, `family_id`, `name` (1–80), `ticker` (opcional, maiúsculas), `category` (`stock | fii | etf | cdb_rdb | lci_lca | treasury | fund | crypto | other`), `institution` (opcional), `visibility` (`private | shared`), `owner_id` (só se privado), `holder_id` (rótulo de titular), `valuation_mode` (`unit_price | total_value`), `contracted_rate_pct`, `index_kind` (`prefixed | cdi | ipca | selic | other`), `maturity_on`, `notes`, `created_by`, `archived_at`, `created_at`, `updated_at`.
Regras (`CHECK`): taxa, indexador e vencimento só existem em renda fixa (`cdb_rdb`, `lci_lca`, `treasury`); privado ⇔ `owner_id` preenchido; ticker obrigatório só em `stock/fii/etf/crypto`. Índices únicos: nome por dono/núcleo (sem arquivados).
Acesso compartilhado: tabela auxiliar **`investment_members`** (`investment_id`, `family_id`, `user_id`, `permission`), igual a `wallet_members`.

**`investment_movements`**: o livro-razão do investimento.
`id`, `investment_id`, `family_id`, `kind` (`contribution | buy | redemption | sell | dividend | jcp | fii_yield | fixed_income_interest | amortization`), `occurred_on`, `quantity` (opcional; obrigatório em compra/venda de ativo com quantidade), `amount_cents` (> 0; valor líquido em dinheiro), `fees_cents` (informativo, já dentro do valor), `tax_withheld_cents` (IR retido em proventos), `wallet_id` (carteira de liquidação, opcional), `wallet_transaction_id` (lançamento bancário gerado, único), `income_event_id` (único: um evento vira no máximo um recebimento), `origin` (`manual | income_event | import`), `note`, `client_request_id`, `created_by`, `deleted_at`, timestamps.
Proteção contra duplicidade: `unique (created_by, client_request_id)` + `unique (wallet_transaction_id)` + `unique (income_event_id)`.
Auditoria: **`investment_movement_events`** (antes/depois de criar, editar e excluir), no mesmo padrão de `transaction_events`.

**`investment_valuations`**: valor de mercado informado.
`investment_id`, `as_of`, `unit_price_cents` **ou** `total_value_cents` (conforme `valuation_mode`), `source` (`manual | provider | import`), `created_by`. Único por (`investment_id`, `as_of`).

**`investment_income_events`**: proventos (anunciado → previsto → recebido).
`investment_id`, `announcement_id` (opcional), `income_type` (`dividend | jcp | fii_yield | interest | amortization | other`), **`status`** (`announced | forecast | received | dismissed`), `per_unit_amount`, `record_on` (data-com), `payment_on`, `quantity_at_record`, `expected_gross_cents`, `received_cents`, `tax_withheld_cents`, `received_on`, `movement_id` (único), `confirmed_by/at`, `origin` (`provider | manual`), `source_ref`.
Dedupe: `unique (investment_id, source_ref)` para eventos de provedor; chave natural para os manuais.

**`investment_sync_logs`**: cada rodada de sincronização.
`provider`, `started_at`, `finished_at`, `status` (`success | partial | failed | rate_limited`), contadores (`tickers_requested/ok`, `events_seen/new`), `http_status`, `error_code`, `error_message` (curta, sem dado sensível), `quota_remaining`. Escrita só pelo servidor; leitura liberada (não tem dado de usuário) para mostrar "última atualização".

### Tabela extra (proposta)

**`market_income_announcements`**: o provento **anunciado**, que é um fato do mercado (não de uma pessoa).
`provider`, `ticker`, `income_type`, `per_unit_amount`, `record_on`, `payment_on`, `approved_on`, `share_class`, `source_ref` (único por provedor), `first_seen_at`, `last_seen_at`.
Por que existir: o servidor consulta cada ticker **uma vez** e o banco deriva o "previsto" de cada pessoa a partir da posição dela. Assim o job de sincronização **nunca precisa de acesso aos investimentos privados de ninguém**. (Sem ela, o servidor teria de usar `service_role` para escrever em dados privados de usuários.)

---

## 4. Regras financeiras

Todas calculadas **no banco**, a partir dos movimentos (nada é gravado como saldo). O front só soma e exibe.

- **Método de custo:** preço médio ponderado. Compra: `quantidade += q`, `custo += valor`. Venda de `q`: `custo_baixado = round(custo × q / quantidade)`; `resultado_realizado += valor_recebido − custo_baixado`; reduz custo e quantidade. Arredondamento ao centavo, meio para cima, a cada baixa.
- **Ativos sem quantidade** (CDB, LCI/LCA, fundos por valor): resgate devolve **capital primeiro**; só o excedente vira resultado realizado.
- **Capital aportado** = soma de `contribution + buy`. **Capital devolvido** = `redemption + sell + amortization`. **Aportes nunca são lucro.**
- **Amortização** é devolução de capital: reduz o custo, **não** entra em rendimentos.
- **Valor de mercado** = quantidade × último preço unitário (ou último valor total informado). Sem avaliação, usa o custo e **avisa** que não há preço.
- **Resultado não realizado** = valor de mercado − custo restante. **Valorização ≠ dinheiro recebido:** são linhas separadas.
- **Proventos recebidos** = soma de `dividend, jcp, fii_yield, fixed_income_interest` (líquido do IR retido). **Anunciados** = eventos `announced/forecast`. **Previstos** = `forecast`.
- **Rendimentos acumulados** = realizado + não realizado + proventos recebidos.
- **Rentabilidade acumulada (simples)** = `(valor de mercado + capital devolvido + proventos recebidos − capital aportado) / capital aportado`. Por ativo e por categoria usa a mesma fórmula. Não é TWR nem TIR; fica registrado como limitação.
- **Quantidade na data-com:** posição ao fim do dia da data-com (movimentos com `occurred_on ≤ data_com`).
- **Números:** nada de `float` no banco. No front, quantidades trafegam como texto e são tratadas por um auxiliar de decimais com `BigInt` (8 casas).

---

## 5. Integração com carteiras (aporte não é despesa)

Tudo numa **única RPC atômica**: o movimento e o lançamento bancário nascem juntos ou não nascem.

| Movimento | Efeito na carteira escolhida | Entra em receita/despesa do mês? |
|---|---|---|
| `buy`, `contribution` | `investment_out` (sai dinheiro) | **Não** |
| `sell`, `redemption`, `amortization` | `investment_in` (entra dinheiro) | **Não** |
| `dividend`, `jcp`, `fii_yield`, `fixed_income_interest` | `income`, categoria "Rendimentos de investimentos", valor líquido | **Sim** (D3) |

- Sem carteira de liquidação: nenhum lançamento bancário é criado.
- Vale-alimentação como origem/destino: recusado (`voucher_not_allowed_for_investments`).
- O lançamento bancário gerado **não é editável nem excluível pelo Histórico**; editar/excluir o movimento atualiza os dois lados juntos.
- Investimentos **não entram** no "saldo consolidado" das carteiras; o painel mostra **caixa** e **patrimônio investido** em linhas separadas, e um total patrimonial só como soma de visualização.

## 6. Acesso (RLS)

| Quem | Privado | Compartilhado |
|---|---|---|
| Titular | tudo | conforme `investment_members` |
| Administrador do núcleo | **nada** | só se tiver linha em `investment_members` |
| Integrante com `view` | n/a | lê |
| `edit` | n/a | lança movimentos e avaliações |
| `manage` | n/a | edita o ativo e gerencia participantes |

- Função `private.investment_access_level(id)` com a mesma escala 0–3 das carteiras.
- **Patrimônio individual** = meus investimentos privados. **Patrimônio familiar consolidado** = tudo que eu posso ver (meus privados + compartilhados em que participo). O consolidado **nunca** inclui o que o usuário não enxerga, inclusive para o administrador.
- Escrita só por RPC; `authenticated` com `SELECT`. `anon` sem nada. Erros iguais para "não existe" e "sem acesso".

---

## 7. Dividendos automáticos

### 7.1 Avaliação das fontes

**Dados B3** (documentação lida em 09/12/2026)
- **Dividendos de ações:** `GET /empresas/{TICKER}/dividendos`, aberto. Por provento: tipo (ex.: JCP), valor **por ação, bruto**, `data_com`, `data_pagamento`, `data_aprovacao`, parcela. Traz resumo anual e a **restituição de capital em campo separado**, o que combina com a regra de amortização.
- **FIIs:** `GET /fiis/{TICKER}` traz `proventos_recentes` (tipo, valor por cota, `data_com`, `data_pagamento`).
- **ETFs** exigem chave. **Tesouro Direto** (taxas e preços do Tesouro Nacional) e **fundos** (cota da CVM) também têm endpoints, úteis para avaliações futuras.
- **Limites:** sem chave, 60 consultas/hora e 150/dia **por endereço IP**; chave grátis, 200/dia; Pro, 10.000/dia (R$ 49,90/mês). Estourou: HTTP 429 com `Retry-After`.
- **Consequência de arquitetura:** a sincronização roda no servidor (Edge Function) **com chave gratuita**, porque o IP de saída do servidor é compartilhado e o limite por IP seria dividido com terceiros. Uma consulta por ticker, no máximo 1–2 rodadas por dia.
- **Não confirma pagamento.** Só anuncia. Portanto "recebido" depende **sempre** de confirmação do usuário.
- **Atribuição:** a API devolve uma frase de citação; a tela deve exibir "Fonte: Dados B3".

> **⚠ Alerta de termos de uso.** Os termos do Dados B3 (06/11/2026) dizem que os planos grátis e Pro são **para uso próprio** e **não incluem** "oferecer uma API ou uma base a terceiros, nem montar um produto ou serviço sobre eles"; isso exige o Plano Empresarial, com contrato. Os dados de preço/provento são da B3, e redistribuição ou uso comercial dependem de licença dela.
> Para **uso pessoal/familiar, numa instalação sua**, isso parece compatível. Para um **produto aberto a outras famílias**, **não** é. Não sou advogado: antes de qualquer lançamento público, confirme com contato@dadosb3.com ou troque de fonte. A camada de provedores existe justamente para essa troca.

**brapi**
- O FAQ da própria brapi lista **dividendos fora do plano gratuito** (entram no Startup, R$ 119,99/mês).
- As páginas da brapi **divergem** sobre a cota gratuita (15.000 vs 1.000 requisições/mês). Confirme em brapi.dev/pricing.
- Conclusão: não atende "sem depender de API paga" para dividendos. Fica como adaptador futuro opcional.

### 7.2 Camada de provedores

```
ProvedorDeProventos (interface)
  ├─ buscar(ticker, categoria) → ProventoBruto[]      // só rede + mapeamento
  ├─ limites() → { consultas_por_dia, ... }
  └─ nome / versão / atribuição

Adaptadores: dadosb3 (primeiro) · brapi (futuro) · manual (sempre disponível)
```

Mapeamento de tipo (a validar contra respostas reais na Etapa 5): `JCP → jcp`; dividendo → `dividend`; rendimento de FII → `fii_yield`; restituição de capital → `amortization` (**nunca** rendimento); qualquer tipo desconhecido → `other` e marcado para revisão manual. **Nunca adivinhar.**

### 7.3 Estados e fluxo

```
provedor ─► market_income_announcements   (ANUNCIADO: fato do mercado, 1× por ticker)
                    │  banco cruza com a posição do usuário na data-com
                    ▼
        investment_income_events  status=forecast   (PREVISTO = quantidade × valor por unidade, bruto)
                    │  pagamento chega? ⇒ continua "pendente de confirmação"
                    ▼  só o usuário confirma (valor líquido, data, carteira opcional)
        status=received  ──► cria o movimento (e o lançamento bancário, se houver carteira)
```

- **Nunca** vira "recebido" por a data de pagamento ter passado; vira "pendente de confirmação" (derivado, não gravado).
- Confirmar duas vezes não duplica (`unique (movement_id)` + chave de idempotência).
- Se a posição mudar depois (compra retroativa), o previsto é **recalculado**, e um evento já `received` **nunca** é alterado.
- Sync: Edge Function agendada (cron) **com chave só no servidor**; para cada ticker em carteira (posição aberta ou compra recente), uma consulta; respeita `Retry-After`; **fonte fora do ar ⇒ mantém os dados anteriores** e a tela mostra "última atualização em ..." a partir de `investment_sync_logs`; sem chamadas repetidas desnecessárias.

---

## 8. Plano de migrations

Nomes seguem o padrão atual. Cada arquivo roda sozinho e em ordem.

| Arquivo | Conteúdo | Etapa |
|---|---|---|
| `…0005_balances_as_of_today.sql` | `families.timezone`, `wallet_balances` com corte em "hoje" e `scheduled_cents` (D1) | 2 |
| `…0006_investment_enums.sql` | enums de investimento + `ADD VALUE` em `transaction_kind` (sozinho, por restrição do Postgres) | 2 |
| `…0007_investments.sql` | `investments`, `investment_members`, funções de acesso, RLS | 2 |
| `…0008_investment_movements.sql` | `investment_movements`, auditoria, view de posições (`security_invoker`), RLS | 2 |
| `…0009_investment_valuations.sql` | `investment_valuations`, RLS | 2 |
| `…0010_investment_rpcs.sql` | RPCs de investimento/movimento/avaliação, atualização de `wallet_balances` (`investment_in`), travas em `update/delete_transaction`, categoria padrão | 2 |
| `…0011_investment_income_events.sql` | `market_income_announcements`, `investment_income_events`, RPCs de previsão/confirmação | 5 |
| `…0012_investment_sync_logs.sql` | `investment_sync_logs`, funções restritas ao servidor | 5 |

> **Atualização (módulo de cartão):** os números `0011`–`0015` foram usados pelas migrações do cartão de crédito (`docs/cartoes/`). Estas duas migrações de investimentos, quando forem feitas, usam os próximos números livres (a partir de `0018`; `0016` e `0017` foram usados por cartões e categorias), na mesma ordem.

Sem `service_role` no front. A chave do provedor vive só como segredo da Edge Function.

---

## 9. Código novo e alterado (previsão)

**Novos:** `src/features/investments/{api.ts, hooks.ts, InvestmentsPage.tsx, InvestmentForm.tsx, InvestmentCard.tsx, InvestmentHistory.tsx, InvestmentChart.tsx, DividendsCalendar.tsx}` + `MovementSheet`, `ValuationSheet`, `lib/decimal.ts` (decimais com BigInt), `supabase/functions/sync-income/` (provedores, mapeamento, handler, `index.ts`).
**Alterados:** `app/routes.tsx`, `components/layout/AppShell.tsx`, `features/dashboard/DashboardPage.tsx`, `features/transactions/{labels,TransactionRow,HistoryPage,EditTransactionSheet}`, `lib/{errors,schemas}.ts`, `types/domain.ts`, `README.md`.

## 10. Plano de testes (do §11 do pedido)

| Exigido | Onde | Como |
|---|---|---|
| Cadastro, edição, exclusão | banco + Zod | RPCs e regras por categoria (campos que não fazem sentido) |
| Aportes e resgates | banco | movimento + lançamento bancário atômicos; reversão |
| Quantidade e preço médio | banco | compras e vendas em ordens variadas, retroativas, frações |
| Cálculo de proventos | banco | previsto por posição na data-com; JCP bruto/líquido |
| Eventos duplicados | banco | `source_ref`, `client_request_id`, confirmar 2× |
| Anunciado × previsto × recebido | banco | máquina de estados; pagamento vencido ≠ recebido |
| Permissões individuais e compartilhadas | banco | matriz da §6, incluindo administrador |
| RLS | banco | leitura/escrita entre núcleos, `anon`, funções `private` |
| Integração com carteiras | banco | `investment_out/in`, `income`, vale recusado, saldo e totais do mês |
| Patrimônio consolidado | banco + unidade | individual × familiar, sem vazar privado |
| Provedor | unidade | mapeamento com **respostas de exemplo montadas a partir da documentação** (marcadas como tal), 429, queda e dado antigo |

Ao fim de cada etapa: `npm run typecheck`, `npm test`, `npm run build`. **Os 87 testes atuais não podem quebrar.**

## 11. O que **não** vai ser simulado

- Chamadas reais ao Dados B3 (não alcançável daqui): o adaptador será testado com fixtures documentadas e precisa de um teste real no seu ambiente.
- Nenhum preço ou provento de exemplo aparece no app como se fosse real.
- Sem Supabase real: migrações e RLS continuam validadas em Postgres embarcado.

## 12. Riscos

1. **Termos do Dados B3** (§7): decisão de produto, não técnica.
2. **Eventos corporativos** (desdobramento, bonificação, grupamento) alteram quantidade e preço sem fluxo de dinheiro. Ficam fora do escopo inicial; um tipo de **ajuste manual** pode ser acrescentado.
3. **Rentabilidade simples** não corrige o tempo dos aportes (não é TIR).
4. **Datas e fuso:** previsto depende de `occurred_on` ser a data da **negociação**.
5. **Escala do banco:** posições calculadas no banco por ativo são adequadas para dezenas de ativos por família; revisar se crescer.
6. **Tipos novos de lançamento** exigem atualizar toda a UI que lista lançamentos (§2.2).

## 13. Próxima etapa

**Etapa 2: estrutura do banco, segurança e regras financeiras** (migrações 0005–0010, testes de banco, atualização do README). Depende das decisões D1–D8.

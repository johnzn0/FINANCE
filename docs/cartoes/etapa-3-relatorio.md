# Cartão de crédito — Etapa 3 (interface): relatório

## O que a pessoa vê

| Tela | Rota | Conteúdo |
|---|---|---|
| Cartões | `/cartoes` | Lista com fatura aberta, próximo vencimento e limite disponível; total em aberto; mostrar arquivados; *Novo cartão*; estado vazio real. |
| Cartão | `/cartoes/:id` | Ciclo (fecha/vence), fatura aberta, próximo vencimento, em aberto com parcelas futuras, limite disponível (aviso se passou); *Nova compra*, *Editar*, *Participantes* (só compartilhado e com permissão de gerenciar), *Arquivar* com confirmação; faturas por mês com status. |
| Fatura | `/cartoes/:id/faturas/AAAA-MM` | Status, datas, compras / estornos / pago / a pagar; lista de parcelas (abre a compra para editar); pagamentos com *Estornar* (confirmação); *Pagar fatura*; *Nova compra*. |
| Nova compra / editar | folha | Tipo (compra ou estorno), descrição, valor total, parcelas (1–60), data (até hoje), primeira fatura (automática ou −1…+2 meses), categoria, observação. **Prévia das parcelas e dos meses vinda do banco** (`preview_card_purchase`) antes de salvar. Se alguma parcela está em fatura com pagamento, valor/data/parcelas ficam travados e aparece *Cancelar parcelas restantes*; sem pagamento, *Excluir compra*. |
| Pagar fatura | folha | Valor (padrão: o que falta), carteira (padrão do cartão; nunca vale-alimentação nem carteira sem permissão; ou "Nenhuma (paguei fora do app)"), data (até hoje), observação. Dois passos: *Continuar* → resumo → *Confirmar pagamento*. |

Integrações:

- **Histórico**: parcelas do mês entram como despesa na data de vencimento da fatura, com "Categoria · Cartão · n/N · nome do cartão" (estorno com +). Clicar abre a fatura. Filtro de tipo *Cartão*; filtro de carteira esconde as parcelas (não são de carteira) — **mudou depois**: elas aparecem na conta que paga a fatura, ver [README](README.md). O pagamento aparece como "Pagamento de fatura" (neutro, cor de transferência), só leitura, com explicação de como estornar.
- **Totais do mês** (Histórico e Painel) usam `monthTotals`: despesas de carteira + parcelas de cartão (estorno subtrai); `card_payment` não entra — a mesma compra nunca conta duas vezes.
- **Painel**: despesas incluem o cartão ("R$ X no cartão"); bloco *Cartões* com fatura aberta e próximo vencimento de cada cartão ativo, vindos de `card_summaries`; sem cartão, só um link para cadastrar.
- **Navegação**: "Cartões" no menu lateral; no celular, no menu do avatar (a barra inferior não mudou).

Nenhum saldo é calculado no navegador: totais de fatura, status, limite e próximo vencimento vêm das views. Só `src/features/cards/api.ts` fala com o Supabase.

## Arquivos

Criados: `src/features/cards/{api.ts, hooks.ts, labels.ts, CardsPage.tsx, CardItem.tsx, CardForm.tsx, CardDetailPage.tsx, CardParticipantsSheet.tsx, InvoicePage.tsx, PurchaseSheet.tsx, PayInvoiceSheet.tsx, StatusBadge.tsx, CardEntryRow.tsx}`, `src/features/transactions/totals.ts`; testes `src/features/cards/{labels,PayInvoiceSheet,PurchaseSheet}.test.*`, `src/features/transactions/{totals,HistoryPage}.test.*`, `src/lib/cardSchemas.test.ts`.

Modificados: `src/types/domain.ts`, `src/lib/{errors,schemas}.ts`, `src/features/transactions/{labels.ts, labels.test.ts, HistoryPage.tsx, EditTransactionSheet.tsx}`, `src/features/dashboard/DashboardPage.tsx`, `src/app/routes.tsx`, `src/components/layout/{AppShell,AccountMenu}.tsx`, `AccountMenu.test.tsx`, `README.md`.

Migrações: nenhuma nova nesta etapa.

## Verificação

- `npm run typecheck`: sem erros.
- `npm test`: 28 arquivos, **282 testes passando** (eram 257; +25 de interface). Banco continua 141/141.
- `npm run build`: ok. O aviso "chunk maior que 500 kB" **já existia** antes (707 kB → 759 kB; +12 kB gzip).

## Limites e pendências (Etapa 4)

- Não há ainda teste de ponta a ponta nem verificação com axe: a infraestrutura (Playwright + @axe-core/playwright, com o Supabase interceptado) entra na Etapa 4. As telas seguem os padrões acessíveis já usados (rótulos, `aria-live` na prévia, foco nas folhas nativas), mas isso ainda não foi medido.
- As telas não foram vistas num navegador contra um Supabase real nesta etapa.
- O Histórico busca até 1000 parcelas por mês (`CARD_MONTH_LIMIT`), com aviso se chegar ao limite.

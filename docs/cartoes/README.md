# Módulo de cartão de crédito

Guia do módulo como ficou. O histórico das decisões está nos relatórios de cada etapa:
[plano](etapa-1-analise-e-plano.md) · [banco](etapa-2-relatorio.md) · [interface](etapa-3-relatorio.md) · [testes, segurança e docs](etapa-4-relatorio.md).

## Regras de negócio

| Regra | Como funciona |
|---|---|
| Fatura | Identificada pelo **mês do vencimento** (fatura de janeiro = vence em janeiro). Só o cabeçalho (datas) é gravado; total, pago, a pagar e status são **derivados** (`card_invoice_summaries`). |
| Ciclo | Dia de fechamento e de vencimento (1–31; dia que não existe no mês vira o último dia). Dias diferentes; vencendo no mesmo mês, o fechamento vai até o dia 27. |
| Em qual fatura cai | Compra **antes** do dia de fechamento entra na fatura que fecha nesse dia; **no** dia do fechamento ou depois, na seguinte. Dá para escolher outra 1ª fatura (de um mês antes a dois depois da sugerida). |
| Parcelas | 1 a 60; valor em centavos dividido igualmente, **o centavo que sobra vai para a 1ª parcela**. Cada parcela cai num mês seguido. |
| Despesa | Cada parcela é **despesa no mês da sua fatura** (categoria da compra), na data de vencimento. A compra inteira **não** é despesa na data da compra. |
| Saldo da carteira | Compra no cartão **não mexe** em saldo. Só **Pagar fatura** tira dinheiro da carteira. |
| Pagar fatura | Cria um lançamento `card_payment` ("Pagamento de fatura") na carteira escolhida: reduz o saldo e é **neutro** no orçamento (não conta como despesa de novo). Pode ser parcial; nunca acima do que falta. Vale-alimentação **não** paga fatura. Sem carteira, a fatura fica paga sem mexer em saldo. Data até hoje. |
| Estorno (crédito) | Lançamento do tipo estorno, sempre de uma vez: reduz a fatura e a despesa da categoria no mês. Fatura com mais crédito que compras fica com status *saldo credor*. |
| Status | *Saldo credor* (total < 0), *Sem valor* (0), *Paga*, *Aberta* (antes do fechamento), *Parcialmente paga*, *Fechada* (até o vencimento), *Vencida*. "Hoje" é a data no fuso da família. |
| Trava | Se alguma parcela de uma compra está em fatura **com pagamento**, valor/data/parcelas dela não mudam (descrição, categoria e observação sim). Para corrigir: estornar o pagamento, lançar um estorno ou **cancelar as parcelas restantes** (remove as que estão em faturas sem pagamento). |
| Conta que paga a fatura | Cada cartão aponta para uma conta (`default_wallet_id`). As compras dele aparecem no Histórico **dessa conta** e na visão geral, como despesa no mês da fatura, sem mexer no saldo. Contas sem cartão não mostram compras. Cartão sem conta só aparece em "Todas as carteiras", e o Histórico avisa e oferece o vínculo. |
| Limite | Opcional; disponível = limite − tudo que está em aberto (inclusive parcelas futuras). Compra acima do limite é aceita, com aviso. |
| Arquivar | Impede compras novas; faturas continuam visíveis e pagáveis. |

## Acesso

Igual a carteiras e investimentos: cartão **privado** (só o dono) ou **compartilhado** com permissão por pessoa — *Só ver* (`view`), *Pode lançar e pagar* (`edit`), *Gerencia* (`manage`). O administrador do núcleo **não** tem acesso automático a cartões privados de outras pessoas. Para pagar com uma carteira, a pessoa também precisa poder lançar nela. "Não existe" e "sem acesso" dão o mesmo erro.

## Onde está cada coisa

| Camada | Arquivos |
|---|---|
| Banco | `supabase/migrations/20261214000011`…`15` (enums, cartões, compras/parcelas/faturas/pagamentos/auditoria, views, RPCs) |
| Testes do banco | `supabase/tests/cards.test.ts` (Postgres real via PGlite: datas, parcelas, status, saldos, pagamentos, travas, idempotência, auditoria, privacidade, fuso, atualização de banco existente) |
| Acesso a dados | `src/features/cards/api.ts` (o único que fala com o Supabase) → `hooks.ts` → telas |
| Telas | `CardsPage`, `CardDetailPage`, `InvoicePage`, `PurchaseSheet`, `PayInvoiceSheet`, `CardForm`, `CardParticipantsSheet` |
| Integração | Histórico (`HistoryPage`, `CardEntryRow`), Painel (`DashboardPage`), totais do mês (`transactions/totals.ts`) |
| Erros | Códigos estáveis do banco traduzidos em `src/lib/errors.ts` |
| E2E | `e2e/cartoes.spec.ts`, `e2e/historico-categorias.spec.ts` + `e2e/fake-supabase.ts` (`npm run test:e2e`) |

## RPCs (todas `security definer`, `search_path = ''`, só para `authenticated`)

`create_card`, `update_card`, `archive_card`, `set_card_member`, `remove_card_member`, `preview_card_purchase` (só calcula), `create_card_purchase`, `update_card_purchase`, `delete_card_purchase`, `cancel_card_purchase_remaining`, `pay_card_invoice`, `delete_card_invoice_payment`. Escritas que criam algo aceitam `client_request_id` (repetir o envio não duplica). Toda alteração fica em `card_events` com antes/depois.

## Como aplicar num banco existente

Rode `0011` a `0015` em ordem. Saldos e lançamentos existentes não mudam (há teste que sobe um banco com `0001`–`0010`, aplica as novas e compara). `0011` precisa rodar sozinha antes das outras (o `ADD VALUE` do enum não pode ser usado na mesma transação). Depois rode `0016`, que liga os cartões privados sem conta à única conta bancária privada ativa do dono (`supabase/tests/card_wallet_link.test.ts`), e `0017` (categorias).

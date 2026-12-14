# Módulo de Cartão de Crédito · Etapa 2: banco, segurança e regras

Decisões adotadas: recomendações C1–C10 do plano (`etapa-1-analise-e-plano.md`). Ainda não há tela de cartão.

## Migrações
| Arquivo | Conteúdo |
|---|---|
| `20261214000011_card_enums.sql` | `transaction_kind` ganha `card_payment` (sozinho, por restrição do Postgres); enum `card_purchase_kind` (`purchase`/`refund`). |
| `20261214000012_cards.sql` | `cards`, `card_members`, `private.card_access_level` (0–3), RLS e privilégios. |
| `20261214000013_card_purchases.sql` | `card_invoices` (só cabeçalho e datas), `card_purchases`, `card_installments`, `card_invoice_payments`, `card_events` (auditoria); funções de data (`clamp_day`, `card_cycle_dates`, `card_first_invoice_month`), divisão em parcelas e status. |
| `20261214000014_card_views.sql` | `card_invoice_summaries` (total, pago, em aberto, status), `card_summaries` (dívida, limite disponível, fatura aberta, próximo vencimento), `card_expense_entries` (parcelas para Histórico/painel, datadas no vencimento). Todas `security_invoker`. |
| `20261214000015_card_rpcs.sql` | 12 RPCs + gatilho `linked_to_card_payment`. |

**RPCs:** `create_card`, `update_card`, `archive_card`, `set_card_member`, `remove_card_member`, `preview_card_purchase` (só leitura), `create_card_purchase`, `update_card_purchase`, `delete_card_purchase`, `cancel_card_purchase_remaining`, `pay_card_invoice`, `delete_card_invoice_payment` (estornar pagamento).

## Saldo
`wallet_balances` **não foi alterada**: parcelas não estão em `transactions`, então não mexem em saldo; o pagamento (`card_payment`) não está na lista de entradas e por isso é subtraído. Os dois lados têm teste.

## Onde o resultado difere do plano
- **Invariante "pago ≤ total"** em toda escrita de compra (`card_invoice_overpaid`): impede, por exemplo, lançar um estorno numa fatura já quitada. Fatura com saldo credor e sem pagamento é válida.
- **Compra cancelada** (`cancel_card_purchase_remaining`) ganha `canceled_at`: depois disso valor/data/parcelas não mudam mais (`card_purchase_canceled`), senão estornar o pagamento e editar "ressuscitaria" parcelas canceladas.
- **Estornar pagamento** exige acesso de edição também à carteira do pagamento (quem só vê o cartão compartilhado não mexe no saldo de uma carteira privada alheia).
- Código `installment_too_small` para total menor que o nº de parcelas.

## Testes (`supabase/tests/cards.test.ts`, 50 casos)
Tabela de datas do plano (fechamento no dia, 29–31, fevereiro, bissexto, virada de ano), ciclo inválido, todos os status, divisão de centavos (totais "difíceis", 1×, 60×), prévia = criação e sem gravar, 1ª fatura editável, parcela não mexe em saldo, pagamento subtrai e não agenda, estorno e saldo credor, fatura aberta/próximo vencimento, limite (inclusive acima do limite), pagamento parcial/total/acima, data futura, sem carteira, vale e carteira alheia recusados, duplo clique, trava do lançamento, estornar pagamento, edição livre × travada, cancelar restantes, estorno que sobrepagaria, mudança de dias, cartão arquivado, idempotência, auditoria, privacidade (administrador, outro núcleo, sem núcleo, anônimo, funções privadas, escrita direta), matriz view/edit/manage, último gerente, fuso do núcleo e atualização de um banco existente.

## Resultado
`npm run typecheck` OK · `npm test` **257/257** (22 arquivos; eram 207) · `npm run build` OK.

## Limites
- Validado em PGlite (monousuário): a trava `for update` contra dois pagamentos simultâneos não é exercitada com duas conexões reais.
- O teste de "mudar os dias do cartão" na fatura aberta depende da data do dia (verifica só quando a regra se aplica).

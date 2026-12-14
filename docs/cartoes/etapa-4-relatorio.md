# Cartão de crédito — Etapa 4 (testes finais, segurança, documentação): relatório

## Testes de ponta a ponta com axe

Infra nova: `@playwright/test` 1.63.0 + `@axe-core/playwright` (`playwright-core` fixado em 1.63.0 via `overrides`, para não haver duas versões). Comando: `npm run test:e2e`.

O app real roda no Vite e no Chromium (perfis **desktop** e **celular**, fuso `America/Sao_Paulo`, data fixa 14/12/2026). As chamadas ao Supabase são interceptadas no navegador por `e2e/fake-supabase.ts`, um estado em memória que imita as views só no necessário para as telas. A URL e a chave usadas são falsas; nenhuma chave real é usada. RPC fora do fake responde com erro, para o teste falhar em vez de passar calado. **O que o E2E não cobre:** RLS, RPCs e views reais — isso está nos 141 testes do banco (Postgres real via PGlite).

| Cenário (desktop e celular) | Verifica |
|---|---|
| Sem cartão → cadastrar | estado vazio real; vale-alimentação fora da carteira padrão; `create_card` com `client_request_id`; tela do cartão sem compras |
| Compra parcelada | prévia com 3 parcelas e meses (jan–mar/2027), centavo extra na 1ª (333,35 / 333,33); nenhum lançamento de carteira criado; fatura de janeiro atualizada |
| Pagar fatura | vale-alimentação não aparece; carteira padrão do cartão; confirmação em dois passos; `pay_card_invoice` com os valores certos; fatura passa a *Paga*; no Histórico a parcela aparece como "Cartão" e o pagamento como "Pagamento de fatura", e as despesas não contam o pagamento |
| Painel | fatura aberta e próximo vencimento (vencida) vindos do resumo; "R$ 300,00 no cartão" nas despesas |
| Navegação | "Cartões" no menu lateral (desktop) e no menu do avatar (celular) |
| Erro do servidor | `card_name_taken` aparece em português |
| Editar compra pela fatura | folha de edição com prévia de 10 parcelas e *Excluir compra* |

**axe (WCAG 2.0/2.1 A e AA)** roda em cada tela e folha acima: lista de cartões (vazia), cadastro, tela do cartão, nova compra com prévia, fatura, pagar fatura (formulário e confirmação), Histórico, Painel, erro e edição. Resultado final: **sem violações**.

O axe achou dois problemas reais no meu código, corrigidos:
1. `label-content-name-mismatch` — as linhas de compra na fatura tinham `aria-label` diferente do texto visível. Removido; o nome vem do conteúdo.
2. `scrollable-region-focusable` — a prévia com muitas parcelas rola, mas não recebia foco pelo teclado. Agora é focável e tem nome (o título da prévia).

## Revisão de segurança

| Item | Situação |
|---|---|
| RLS | Ativa nas 7 tabelas novas (`cards`, `card_members`, `card_invoices`, `card_purchases`, `card_installments`, `card_invoice_payments`, `card_events`). |
| Views | As 3 views são `security_invoker = true` (respeitam a RLS de quem consulta). |
| Escritas | Só por 12 RPCs `security definer` com `search_path = ''`; `authenticated` só tem `select` nas tabelas/views. Nenhuma política de insert/update/delete. |
| anon | `revoke all` em tabelas e views; `execute` das RPCs revogado de `public`/`anon` e concedido só a `authenticated`; testado (anon não lê nem chama). |
| Helpers | Todos em `private`; `execute` revogado, exceto `card_access_level` e `card_invoice_status`, que as políticas/views precisam. |
| Privacidade | Admin sem acesso automático a cartão privado; mesmo erro para "não existe" e "sem acesso"; matriz de permissões testada. |
| Saldo | Parcela não entra em `wallet_balances`; `card_payment` subtrai; lançamento do pagamento é protegido por gatilho (não dá para editar/excluir pela tela de lançamentos). |
| Frontend | Nenhuma `service_role` nem chave secreta no código (busca feita); só `api.ts` fala com o Supabase. |
| Dependências | `npm audit`: 4 avisos **moderados**, os mesmos de antes desta etapa, em ferramentas de build (`glob`/`minimatch` via `vite-plugin-pwa`/`workbox-build`); não vão para o navegador. A correção sugerida rebaixa o `vite-plugin-pwa` (mudança incompatível), então não apliquei. |

## Documentação

- `docs/cartoes/README.md`: guia do módulo (regras, acesso, onde está cada coisa, RPCs, como aplicar).
- `README.md`: seção do cartão atualizada (não está mais "em andamento") e comando `npm run test:e2e`.
- `docs/investimentos/`: anotado que as migrações de proventos, antes previstas como `0011`/`0012`, passam a usar números a partir de `0016`.

## Resultados (rodados nesta etapa)

- `npm run typecheck` (agora inclui `e2e/`): sem erros.
- `npm test`: 28 arquivos, **282 testes passando** (141 de unidade/interface + 141 de banco).
- `npm run build`: ok. Aviso de bundle > 500 kB já existia antes do módulo.
- `npm run test:e2e`: **14 passando** (7 cenários × desktop e celular), sem violações do axe.

## Limites conhecidos

- O E2E usa um Supabase falso. As telas ainda não foram vistas contra um projeto Supabase de verdade; antes de usar, aplique as migrações `0011`–`0015` num projeto de teste e faça um teste manual.
- O axe pega uma parte dos problemas de acessibilidade (não substitui teste com leitor de tela).
- Só as telas do cartão e as tocadas por ele (Painel, Histórico) passaram pelo axe; as outras telas do app não fizeram parte desta revisão.

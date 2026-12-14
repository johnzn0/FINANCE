# Módulo de Investimentos · Etapa 3: cadastro e movimentações (interface)

Sem migração nova: a Etapa 3 só usa o que o banco da Etapa 2 já expõe.

## O que entrou
**Telas** (`src/features/investments/`): `InvestmentsPage` (lista + resumo), `InvestmentDetailPage` (posição, ações, movimentos), `InvestmentForm` (cadastro/edição), `MovementSheet` e `EditMovementSheet`, `ValuationSheet`, `ParticipantsSheet`, `InvestmentHistory`, `InvestmentCard`.
**Camadas:** `api.ts` (único ponto que fala com o Supabase) → `hooks.ts` (TanStack Query; todo movimento invalida investimentos, movimentos, carteiras e lançamentos, porque pode mexer em saldo) → telas.
**Biblioteca nova:** `lib/decimal.ts`, decimais exatos como `bigint × 1e8`. Vírgula decimal, ponto de milhar, no máximo 8 casas e 16 dígitos inteiros; entrada ambígua é recusada em vez de adivinhada.
**Navegação:** item "Investimentos" (barra inferior e lateral) e `AccountMenu` no avatar (Família e Conta no celular).

## Regras de negócio refletidas na interface
- Aporte/compra **não** é despesa e resgate/venda **não** é receita: a tela só diz isso; quem garante é o banco (tipos `investment_out`/`investment_in`).
- Amortização aparece como devolução de capital, nunca como rendimento. Aporte nunca entra como lucro.
- Valor de mercado vem só de avaliação informada pela pessoa; sem ela, "sem preço" e nenhum resultado calculado.
- Vale-alimentação nunca aparece como carteira de liquidação.
- Lançamentos de aporte/resgate (`investment_out`/`investment_in`) são somente leitura na tela de lançamentos, com explicação. O banco bloqueia a edição de qualquer lançamento vinculado a um movimento (`linked_to_investment`); a alteração se faz pelo movimento.
- Quem só pode ver não vê botões de ação; a decisão final continua no banco (RLS/RPC).
- Envio com chave de idempotência por abertura da janela: duplo toque não duplica.

## Problemas encontrados e corrigidos nesta etapa
1. **Venda herdava a carteira lembrada** (achado pelo E2E): creditaria uma conta sem a pessoa pedir. Agora só compra e aporte lembram; venda, resgate e proventos começam em "Não lançar em carteira". Coberto por teste.
2. **Rótulos da janela de participantes não ligados aos campos** (leitor de tela). Corrigido com `htmlFor`.
3. **"Investimentos" cortado na barra inferior** em celulares estreitos. Ajustada a grade e a fonte; conferido por medição em 320, 360 e 390 px (o axe não detecta isso).
4. Falso alarme do axe (contraste 4,13:1): era a animação de abertura da janela; o contraste real é 6,83:1. O E2E agora espera a animação terminar.

## Verificação
`npm run typecheck` sem erros · `npm test` **179 testes** (91 banco + 88 interface; eram 135) · `npm run build` ok · E2E de investimentos em Chromium (celular e desktop) com Supabase simulado: cadastro, compra com débito na carteira, venda parcial, venda acima do saldo recusada, avaliação, editar/excluir movimento com sincronia na carteira, renda fixa, investimento compartilhado com participantes, arquivar e menu do avatar · axe em 11 telas: 0 violações · sem erros de console.

## Limites conhecidos
- O E2E usa um Supabase **simulado** (a lógica de posição foi replicada no simulador). Quem valida o banco são os testes de banco (PGlite). Falta uma passada no projeto Supabase real.
- Arquivar não tem "desfazer" na interface (não há RPC de restauração).
- Se o investimento é criado mas a posição inicial falha, a pessoa é avisada e lança o movimento na página do investimento (não há rollback entre as duas chamadas).
- O pacote JS está em ~702 kB (aviso do Vite acima de 500 kB). Divisão por rota fica para a Etapa 6.
- Não há desdobramento/bonificação, TWR/TIR (o resultado é simples), gráficos nem visão consolidada: Etapas 4 e 5.

## Próxima etapa (4): painel, gráficos e histórico
Evolução patrimonial por mês (exige expor `private.replay_position(id, data)` por RPC), distribuição por categoria, cartões do painel (investido, aportes, rendimentos, retorno), visão individual × consolidada da família respeitando permissões (o administrador não enxerga investimentos privados de outros) e separação entre caixa e patrimônio investido no painel.

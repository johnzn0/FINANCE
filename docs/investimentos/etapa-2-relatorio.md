# Módulo de Investimentos · Etapa 2: banco, segurança e regras financeiras

## Decisões adotadas (recomendações D1–D8 do plano)
D1 saldo só até "hoje" (migração 0005) · D2 tipos `investment_out`/`investment_in` · D3 proventos recebidos viram receita ("Rendimentos de investimentos"), resgate/venda/amortização são neutros · D4 carteira de liquidação opcional, vale-alimentação proibido · D5 acesso igual ao das carteiras · D8 sem cálculo de imposto (IR retido é informativo). D6 (navegação) e D7 (fonte) ficam para as Etapas 4 e 5.

## Onde o resultado difere do plano
- **Modo de controle, não categoria, define se há quantidade.** `valuation_mode = unit_price` exige quantidade em compra/venda/aporte/resgate; `total_value` a proíbe. CDB e LCI/LCA são sempre `total_value`; fundos, Tesouro e "outros" podem usar qualquer um.
- **Participantes de investimento compartilhado** ganharam RPCs (`set_investment_member`, `remove_investment_member`), com proteção contra ficar sem gerente. Não estavam no plano.
- **Criar investimento compartilhado reutiliza `can_create_shared_wallets`** (mesma permissão individual das carteiras). Se quiser uma permissão separada, é uma coluna nova.
- **Avaliações gravadas pelo usuário têm origem `manual`.** `provider` fica reservado ao servidor (Etapa 5).
- **`income_event_id` em `investment_movements`** entra com a migração de proventos (Etapa 5; antes prevista como 0011, agora o próximo número livre, a partir de 0018, porque 0011–0017 foram usados por cartões e categorias), junto da tabela que ele referencia.
- Resgate de ativo **por valor** devolve capital primeiro; resgatar depois que o custo zerou é aceito (o excedente é resultado realizado), porque sem avaliação o banco não sabe o valor acumulado.

## Regras que viraram teste
Preço médio ponderado, venda parcial, fração de 8 casas, compra retroativa, venda acima do saldo (recusada em qualquer data), exclusão de compra com venda dependente (recusada), edição que invalida a posição (recusada e desfeita), renda fixa capital-primeiro, amortização, proventos sem efeito em custo/capital/resultado, valor de mercado por preço unitário e por valor total, aporte/resgate/provento com carteira (tipo, sinal do saldo, não contar como despesa/receita), movimento recusado sem lançamento bancário órfão, sincronia de editar/excluir entre movimento e lançamento bancário, idempotência, auditoria, privacidade (administrador, outro núcleo, anônimo), matriz view/edit/manage, participantes, fuso do núcleo e atualização de um banco antigo.

## Limites conhecidos
- Validado em Postgres embarcado (PGlite) com um *shim* do Supabase, não em um projeto Supabase real.
- No PGlite, `numeric` volta como texto; a API real devolve número. O front deve tratar quantidades como decimais exatos (Etapa 3).
- O painel de evolução patrimonial (série por mês) ainda não existe; a posição "em uma data passada" já é possível via `private.replay_position(id, data)` e será exposta por RPC na Etapa 4.

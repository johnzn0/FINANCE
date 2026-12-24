# Histórico do cartão por conta e categorias ampliadas — desenho

Status: aprovado em 24/12/2026 ("Seguir e vincular").

## Por quê

Quem filtra o histórico por uma conta precisa ver tudo o que aquela conta vai pagar, inclusive o cartão. E as
11 categorias atuais são poucas para classificar os gastos de uma família.

## Causa raiz do bug (evidência)

1. `HistoryPage.tsx` descartava **todo** item de cartão quando havia filtro de carteira (`if (walletId …) return []`),
   em qualquer conta. O teste `HistoryPage.test.tsx` fixava esse comportamento.
2. O vínculo cartão → conta (`cards.default_wallet_id`) era opcional e tratado como "só uma sugestão": nenhum cartão
   em produção tinha conta. Sem vínculo não há como saber a que conta a compra pertence.
3. O painel somava o cartão nas despesas, mas "Últimas movimentações" só listava lançamentos de carteira.

Descartados: RLS (cada pessoa lê todas as parcelas dos próprios cartões e nenhuma dos outros) e registros órfãos (zero).

## Metas

- Histórico de cada conta mostra as parcelas dos cartões vinculados a ela, no mês da fatura, com etiqueta "Cartão",
  nome do cartão e parcela. Conta sem cartão vinculado não mostra compra de outra.
- Painel lista as parcelas em "Últimas movimentações".
- Compra não muda saldo; pagamento da fatura muda o saldo e não conta como despesa.
- Cartão novo pede a conta; cartão sem conta avisa e leva a "Editar".
- O mês da compra avisa quantas compras entram nas próximas faturas.
- Categorias padrão ampliadas sem duplicar; categorias próprias com nome, tipo, ícone e cor; arquivar e restaurar.
- Categorias valem em lançamentos, compras no cartão e em um filtro do histórico.

## Fora do escopo

- Lançamentos, parcelas e pagamentos existentes não são alterados (inclusive pagamentos registrados sem conta).
- Apagar categorias. Só existe arquivar.

## Abordagens

**Vínculo da compra com a conta**
- *Escolhida:* derivar de `cards.default_wallet_id` na leitura. Nenhum registro antigo muda. Trocar a conta do cartão
  leva junto o histórico dele.
- *Descartada:* gravar a conta em cada compra. Congela o passado, mas exige alterar registros existentes.

**Categorias**
- *Escolhida:* ampliar `public.categories`. Os vínculos por id continuam válidos.
- *Descartada:* tabela global de padrões + ajustes por núcleo. Duas fontes para cada lista e migração dos vínculos.

## Regras de banco

- `0016`: vincula cartão **privado e sem conta** à conta bancária do dono, somente se ele tiver exatamente uma conta
  bancária privada ativa. Grava auditoria em `card_events`.
- `0017`: colunas `icon`, `color`, `system_key`, `archived_at`, `created_by`, `client_request_id`, `updated_at`;
  auditoria em `category_events`; RPCs `create_category`, `update_category`, `set_category_archived`.
- `system_key` identifica as padrão. Renomear não cria duplicata nem quebra os proventos dos investimentos, que antes
  procuravam a categoria pelo nome.
- "Outras receitas" → "Outros"; "Rendimentos de investimentos" → "Rendimentos". Mesmo id, só muda o nome.
- "Alimentação" e "Contas e serviços" continuam nos núcleos que já as têm. Núcleo novo recebe só a lista nova (30).
- Qualquer integrante cria. Edita e arquiva: quem criou ou o administrador; as padrão, só o administrador.
- Tipo só muda enquanto a categoria não foi usada (e nunca nas padrão).
- Categoria arquivada não entra em lançamento ou compra nova; quem já a usa pode ser editado sem trocá-la.
- "Rendimentos" não pode ser arquivada: o app a usa nos proventos.
- Nomes de categoria são visíveis para todo o núcleo (já era assim); a tela avisa.

## Interface

- Conta → Categorias (`/conta/categorias`): abas Despesas/Receitas, lista com ícone e cor, folha de criar/editar.
- 8 cores próprias por tema, sem verde nem vermelho (reservados ao dinheiro), contraste ≥ 3:1.
- Histórico: terceiro filtro, por categoria, com arquivadas em grupo separado e opção "Sem categoria".

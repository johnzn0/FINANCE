# AO Finance

Gestão financeira **familiar** com conversa natural como diferencial.

- **Etapa 1** (base): autenticação, núcleo familiar, carteiras, banco com RLS, interface e PWA.
- **Etapa 2** (esta versão): receitas, despesas e transferências, histórico mensal com filtros, edição e exclusão com saldos sempre recalculados, auditoria e categorias padrão.

> Não inclui ainda: chat, Claude API e WhatsApp. A arquitetura já está preparada para eles (ver "Preparação para integrações").

## Stack

React 19 · Vite · TypeScript (strict) · Tailwind CSS 4 · Supabase (PostgreSQL + Auth + RLS) · PWA (vite-plugin-pwa) · TanStack Query · React Router · Zod · Vitest

## Como rodar

```bash
npm install
cp .env.example .env.local      # preencha URL e chave pública do seu projeto Supabase
npm run dev
```

### Banco (Supabase)

Opção A — painel: abra **SQL Editor** e execute, nesta ordem, os arquivos de `supabase/migrations/` (`…0001` a `…0004`). Quem já aplicou as migrações da Etapa 1 roda apenas a `…0004`: ela preserva os dados existentes e cria as categorias padrão dos núcleos que já existem.

Opção B — CLI:

```bash
npx supabase init            # só na primeira vez (gera supabase/config.toml)
npx supabase link --project-ref SEU_REF
npx supabase db push
```

### Autenticação (Supabase → Authentication → URL Configuration)

- **Site URL**: a URL do app em produção (ex.: `https://seu-app.vercel.app`).
- **Redirect URLs**: inclua `http://localhost:5173/**` e a URL de produção. Sem isso, o link do e-mail de confirmação não volta para o app.
- A recuperação de senha volta para `/redefinir-senha`; ela já é coberta pelo `/**` acima (se você listar URLs exatas, inclua `https://seu-app/redefinir-senha`).
- Opcional: nas configurações de **Authentication** do Supabase dá para exigir senhas mais fortes e bloquear senhas vazadas; o app mostra a mensagem certa quando o Supabase recusa.

### Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | verifica tipos e gera o build de produção (com service worker) |
| `npm test` | 282 testes: unidade/interface (141) **e** banco (141: RLS, RPCs, saldos, auditoria, cartões) |
| `npm run test:db` | só os testes do banco |
| `npm run typecheck` | TypeScript (app, testes do banco e E2E) |
| `npm run test:e2e` | ponta a ponta no Chromium (desktop e celular) com axe, Supabase simulado no navegador; usa o Chromium já instalado ou `npx playwright install chromium` |

## Estrutura de pastas

```
src/
  app/            App, rotas, tela de "configuração pendente"
  components/
    ui/           Button, Field, Sheet (modal), Notice, Logo…  (sem regra de negócio)
    layout/       AppShell (navegação lateral no desktop, inferior no celular)
  features/       um diretório por capacidade do produto
    auth/         sessão, login, cadastro, recuperação de senha, guardas de rota
    families/     núcleo familiar, convites, permissões
    wallets/      carteiras e saldos
    transactions/ lançamentos, transferências, histórico, edição
    dashboard/    painel inicial
    account/      perfil e sair
    notifications/ sino, central de avisos e preferências
  lib/            supabase.ts (único cliente), env, money (centavos), schemas (Zod), errors
  types/          tipos de domínio
  styles/         tema (tokens Tailwind)
supabase/
  migrations/     esquema, controle de acesso (RLS) e RPCs — versionados
  tests/          testes do banco rodando as migrações reais em um Postgres embarcado
```

Cada `feature` tem `api.ts` (acesso ao Supabase) → `hooks.ts` (TanStack Query) → páginas. Componentes de página nunca falam com o Supabase diretamente.

## Modelo de acesso (o coração do produto)

- **Um núcleo por pessoa**; exatamente **um administrador principal** por núcleo (índice único parcial).
- **Carteira privada**: só o dono enxerga saldo e movimentações. **O administrador não tem acesso automático** — nem a privadas, nem a compartilhadas das quais não participa.
- **Carteira compartilhada**: acesso por `wallet_members` com nível `view` / `edit` / `manage`.
- **Permissões individuais**: `family_members.can_create_shared_wallets` (o administrador libera por integrante).
- **Vale-alimentação** é uma carteira (`kind = meal_voucher`) com saldo próprio; o consolidado do painel é só visualização.
- **Saldo nunca é gravado**: a view `wallet_balances` o deriva das movimentações (valores em `bigint` centavos, `amount_cents > 0`).

Segurança em camadas:

1. **RLS ligada em todas as tabelas**; `anon` não tem privilégio em nada.
2. **Leitura** pelas políticas; **escrita sensível apenas por RPCs** (`create_family`, `create_wallet`, `create_family_invite`, `accept_family_invite`, `create_transaction`, `update_transaction`, `delete_transaction`, `create_transfer`) com validação no servidor. O cliente não tem `INSERT/DELETE` nas tabelas sensíveis, e `UPDATE` só nas colunas necessárias.
3. Funções auxiliares de RLS ficam no schema `private` (não exposto pela API).
4. Convites: código aleatório de 12 caracteres, 7 dias de validade, uso único, erro idêntico para inexistente/expirado/usado.
5. Frontend usa apenas a chave pública. **Nunca** coloque a `service_role` no frontend.

## Lançamentos (Etapa 2)

- **Receita/despesa** (`create_transaction`), **edição** de valor, descrição, data, categoria e observação (`update_transaction`; carteira e tipo não mudam) e **exclusão lógica** (`delete_transaction`). O saldo é sempre recalculado a partir do que existe; nada é "corrigido" por soma/subtração em cima de um número gravado.
- **Corrigir nunca duplica**: editar altera o mesmo registro. Reenviar o mesmo pedido (duplo toque, queda de rede) também não duplica: cada envio leva uma chave de idempotência (`client_request_id`) e o banco devolve o lançamento original.
- **Transferência** entre carteiras suas (`create_transfer`): duas pontas criadas juntas ou nenhuma; excluir uma ponta exclui as duas. Não conta como receita nem despesa. **O vale-alimentação não participa de transferências**: ele é independente da conta.
- **Auditoria**: `transaction_events` guarda quem fez, o quê, e o antes/depois de cada criação, edição e exclusão (visível só para quem enxerga a carteira).
- **Privacidade**: lançar exige acesso de edição à carteira. O administrador não lê nem lança em carteiras privadas de ninguém.
- **Categorias padrão** (21 de despesa, 9 de receita) são criadas com o núcleo. Em **Conta → Categorias** dá para criar, editar (nome, tipo, ícone e cor) e arquivar; ver [Categorias](#categorias).
- **Botão +**: "Pago com" aceita conta, dinheiro, vale ou **cartão**. No cartão, pede as parcelas, diz em qual fatura a compra entra e grava com a mesma função da tela do cartão (`create_card_purchase`); estorno e troca da primeira fatura continuam lá. Os atalhos de categoria saem dos lançamentos deste mês e do anterior.
- **Nada se perde sem querer**: fechar uma janela com algo digitado (Fechar, Esc, tocar fora, voltar) pergunta antes de descartar.
- **Falha de rede**: os totais mostram "—" (nunca R$ 0,00) e um aviso único traz "Tentar de novo".
- Decisão em aberto: o saldo **pode ficar negativo** (aparece em vermelho). Se preferir bloquear para vale e dinheiro em espécie, é uma regra de poucas linhas nas funções do banco.

## Recuperação de senha

- **Entrar → "Esqueci minha senha"** (`/esqueci-senha`): pede o e-mail e chama `resetPasswordForEmail`. A resposta é **sempre a mesma** ("Se este e-mail tiver conta, enviamos um link…"), exista a conta ou não, para não revelar quem tem cadastro. Limite de envios do Supabase vira uma mensagem clara.
- **Link do e-mail → `/redefinir-senha`**: o Supabase cria uma sessão de recuperação e emite `PASSWORD_RECOVERY`. O formulário de nova senha só aparece com essa sessão; uma sessão comum ou um link vencido/já usado mostram "Link inválido ou expirado" com atalho para pedir outro.
- **Salvar** (`updateUser`): mesma regra de senha do cadastro (`newPassword` em `src/lib/schemas.ts`) e confirmação igual. Senha igual à anterior e senha fraca têm mensagens próprias. Ao concluir, a sessão de recuperação é encerrada e a pessoa vai para Entrar, onde vê "Senha alterada".
- As duas rotas ficam **fora dos guardas** (`PublicOnly`/`RequireAuth`): a sessão de recuperação não desvia a pessoa para o painel antes de trocar a senha.

## Módulo de Investimentos (em andamento)

Plano completo em `docs/investimentos/etapa-1-analise-e-plano.md`. Estado:

| Etapa | Conteúdo | Situação |
|---|---|---|
| 1 | Análise e plano | feita |
| 2 | Banco, segurança e regras financeiras (migrações 0005–0010) | **feita** |
| 3 | Cadastro e movimentações (interface) | **feita** |
| 4 | Painel, gráficos e histórico | próxima |
| 5 | Proventos automáticos e fontes externas (migrações 0011–0012) | pendente |
| 6 | Testes finais, revisão de segurança e documentação | pendente |

**O que a Etapa 2 entrega (somente banco; ainda não há tela de investimentos):**
- `investments`, `investment_members`, `investment_movements` (+ auditoria), `investment_valuations` e a view `investment_positions`, todas com RLS. Privado = só o titular; compartilhado = `view`/`edit`/`manage`; o administrador não tem acesso automático.
- 10 funções RPC: cadastro, edição, arquivamento, participantes, movimentos (criar/editar/excluir) e avaliações.
- Posição por **preço médio ponderado**, calculada no banco a partir dos movimentos (nada é gravado como saldo): quantidade, custo, capital aportado/devolvido, resultado realizado, proventos recebidos, valor de mercado. Amortização devolve capital e não é rendimento. Vender mais do que se tem, em qualquer data, é recusado.
- **Integração com carteiras:** movimento com carteira de liquidação cria o lançamento bancário na mesma transação. Aporte e compra → `investment_out`; resgate, venda e amortização → `investment_in` (ambos neutros no orçamento: não são despesa nem receita). Proventos → `income` na categoria "Rendimentos de investimentos". Vale-alimentação é recusado. O lançamento bancário só muda pelo movimento (`linked_to_investment`).
- **Saldo só até "hoje"** no fuso do núcleo (`America/Sao_Paulo` por padrão); lançamentos futuros aparecem como `scheduled_cents` e como "agendado" no histórico. Isso vale para todas as carteiras, não só para investimentos.

**O que a Etapa 3 entrega (interface; nenhuma migração nova):**
- **Investimentos** na navegação (celular e desktop), lista com valor investido (custo) e valor de mercado, e página de detalhe com quantidade, preço médio, resultado realizado e não realizado, proventos recebidos e total aportado.
- **Cadastro** por categoria (ação, FII, ETF, CDB/RDB, LCI/LCA, Tesouro, fundo, cripto, outro), com posição inicial opcional, privado ou compartilhado. Edição e arquivamento.
- **Movimentos:** compra, venda, aporte, resgate, dividendo, JCP, rendimento de FII, juros e amortização, conforme a categoria. Quantidade em decimal exato (até 8 casas, sem ponto flutuante); total = quantidade × preço com arredondamento ao centavo. Carteira de liquidação opcional; só compra e aporte lembram a última carteira usada.
- **Atualizar valor:** a avaliação é sempre informada pela pessoa (preço unitário ou valor total). Sem avaliação o app mostra "sem preço", não inventa.
- **Participantes** de investimento compartilhado (ver / editar / gerenciar), com as mesmas regras do banco.
- **Menu do avatar** (Família e Conta) no celular, para abrir espaço na barra inferior.
- Nada de dado fictício: telas vazias mostram estado vazio; os erros do banco viram mensagens em português.
- Ainda **não** existem: gráficos, visão consolidada da família, calendário e proventos automáticos (Etapas 4 e 5).

Para atualizar um banco que já está na Etapa 2 do app, rode as migrações `0005` a `0010`, em ordem. Elas preservam os dados e os saldos existentes (testado).

## Módulo de Cartão de Crédito

Guia completo em [`docs/cartoes/README.md`](docs/cartoes/README.md) (regras, acesso, RPCs, como aplicar); relatórios das etapas 1–4 na mesma pasta.

Telas: **Cartões** (`/cartoes`, no menu lateral e, no celular, no menu do avatar), **tela do cartão** (`/cartoes/:id`: fatura aberta, próximo vencimento, limite disponível, faturas por mês, participantes, arquivar) e **fatura** (`/cartoes/:id/faturas/AAAA-MM`: compras e parcelas, pagamentos, *Pagar fatura* com confirmação e *Estornar*). A nova compra mostra a prévia das parcelas e dos meses (calculada pelo banco) antes de salvar. No **Histórico**, as parcelas aparecem como despesa no vencimento da fatura, com a etiqueta "Cartão", o nome do cartão e a parcela (n/N), na visão geral e na **conta que paga a fatura** (filtros de carteira, tipo e categoria), e o pagamento aparece como "Pagamento de fatura" (neutro). O **Painel** soma as parcelas do mês às despesas e mostra, por cartão, a fatura aberta e o próximo vencimento.

- Cartão privado ou compartilhado (`view`/`edit`/`manage`), como carteiras e investimentos; o administrador não tem acesso automático.
- Compra parcelada: o resto dos centavos vai para a 1ª parcela; cada parcela conta como **despesa no mês da fatura** (mês do vencimento). A compra **não** mexe no saldo da carteira.
- Fatura derivada (total, pago, em aberto, status aberta/fechada/parcialmente paga/paga/vencida/saldo credor); só o cabeçalho com as datas é gravado.
- **Pagar fatura** cria um lançamento `card_payment` na carteira escolhida: reduz o saldo, mas é **neutro** no orçamento (não é despesa de novo). O vale-alimentação não paga fatura. Pagamento acima do valor em aberto é recusado; sem carteira, marca como pago sem mexer em saldo.
- Fatura com pagamento trava valor/data/parcelas das compras nela; para corrigir, estorne o pagamento ou lance um estorno.

Para atualizar um banco existente, rode as migrações `0011` a `0015`, em ordem (os saldos existentes não mudam; testado). Com isso, as migrações de proventos automáticos dos investimentos (antes previstas como `0011`/`0012`) passam a usar os próximos números livres.

## Categorias

Tela em **Conta → Categorias** (`/conta/categorias`). As categorias são do núcleo e valem para lançamentos, compras no cartão e filtro do histórico.

- Todos do núcleo veem os nomes e podem usar as categorias. Quem criou pode editar e arquivar a sua; o administrador, qualquer uma. Isso não dá acesso a nenhum lançamento: a privacidade continua sendo a da carteira.
- **Nada é apagado**: arquivar tira a categoria das opções novas (o banco também recusa) e mantém o histórico. Dá para restaurar.
- O tipo (despesa/receita) só muda enquanto a categoria não foi usada; nas padrão, é fixo. "Rendimentos" não pode ser arquivada, porque recebe os proventos dos investimentos.
- Alterações ficam em `category_events`.

Para atualizar um banco existente, rode `0016` e `0017`, em ordem, **antes** de publicar esta versão do app (a tela lê colunas novas):

- `0016` liga cada cartão privado sem conta à única conta bancária privada ativa do dono, com registro em `card_events`. Quem tem mais de uma conta escolhe no app.
- `0017` amplia a lista padrão. Os lançamentos não mudam; duas categorias só trocam de nome ("Outras receitas" → "Outros" e "Rendimentos de investimentos" → "Rendimentos"). "Alimentação" e "Contas e serviços" continuam em quem já tinha.

## Avisos

O **sino** (ao lado do avatar no celular, ao lado do logo no computador) mostra quantos avisos não foram lidos e leva a **Avisos** (`/avisos`). As escolhas ficam em **Conta → Notificações** (`/conta/notificacoes`).

| Aviso | Quando surge | Pode desligar |
|---|---|---|
| Fatura fechando | um dia antes de fechar | sim |
| Fatura vencendo | 1, 3 ou 5 dias antes (padrão: 3), depois de fechada, e no dia | sim |
| Fatura vencida | a partir de 1 dia e de 7 dias depois (até 30), se houver valor em aberto | sim |

- **Só recebe quem enxerga o cartão.** O administrador não recebe aviso de cartão privado de ninguém, e quem sai de um cartão compartilhado deixa de ver os avisos dele. Avisos e preferências são de cada pessoa: ninguém lê os de outra.
- **Nada de valor é gravado.** `notifications` guarda tipo, fatura e datas; nome do cartão, valor em aberto e situação vêm da view `notification_feed` (com `security_invoker`) na hora da leitura.
- **Não repete:** cada aviso é único por pessoa, fatura, tipo e data. Se o vencimento muda, o aviso antigo some e um novo pode surgir. Fatura paga sai da contagem.
- Os avisos são criados por `refresh_notifications`, chamada quando o app abre ou volta ao primeiro plano (no máximo a cada 5 minutos) e quando uma fatura muda. "Hoje" é a data no fuso do núcleo.
- Abrir a tela marca os avisos como lidos (`mark_notifications_read`).
- Ainda **não** existe envio para o celular com o app fechado.

Para atualizar um banco existente, rode `0018` **antes** de publicar esta versão do app. Ela só cria tabelas, uma view e funções novas; nada existente é alterado.

## PWA

Manifesto, ícones (incluindo *maskable*) e service worker com atualização automática. Só o "casco" do app é guardado offline; **dados financeiros nunca entram no cache**.

## Preparação para integrações (não implementadas)

- **Claude API**: entrará como função servidora (Supabase Edge Function ou rota serverless) que recebe a mensagem, **propõe uma ação** estruturada e chama as mesmas RPCs validadas do banco. A IA nunca grava direto no banco e a chave da Anthropic nunca vai ao navegador.
- **WhatsApp Cloud API**: webhook servidor (verificação de assinatura `X-Hub-Signature-256`) que associa o número ao usuário e reaproveita a mesma camada de ações.
- Pontos já prontos para isso: RPCs com erros estáveis e idempotentes (a IA propõe, a RPC valida e grava), `transactions` com categorias e exclusão lógica, e `transaction_events` como trilha de auditoria.

## Limites conhecidos da Etapa 1

- Os testes do banco rodam em PGlite (Postgres real compilado para WASM) com um *shim* que imita o schema `auth` e os papéis do Supabase. Eles não substituem uma checagem final no seu projeto Supabase de verdade.
- `src/types/domain.ts` é escrito à mão; quando o projeto estiver conectado, gere os tipos do banco com `supabase gen types`.
- Tentativas de convite não têm limite próprio além do rate limit do Supabase; adicionar contagem de falhas é tarefa da Etapa 2.
- Não há remoção de integrantes nem tela para adicionar integrantes a carteiras compartilhadas (o banco já suporta; falta a interface).
- O histórico carrega um mês por vez (até 1.000 lançamentos) e filtra no aparelho; avisa se o mês passar disso.
- Se um envio chegou ao servidor mas a resposta se perdeu, e a pessoa então muda o valor e reenvia, o app devolve o lançamento original (mesma chave). É raro e seguro contra duplicidade, mas vale conferir no histórico.

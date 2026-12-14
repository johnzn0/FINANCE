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
| `npm test` | 115 testes: unidade/interface **e** banco (RLS, RPCs, saldos, auditoria) |
| `npm run test:db` | só os testes do banco |
| `npm run typecheck` | TypeScript (app e testes do banco) |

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
- **Categorias padrão** (8 de despesa, 2 de receita) são criadas com o núcleo. Gerenciar categorias fica para a próxima etapa.
- Decisão em aberto: o saldo **pode ficar negativo** (aparece em vermelho). Se preferir bloquear para vale e dinheiro em espécie, é uma regra de poucas linhas nas funções do banco.

## Recuperação de senha

- **Entrar → "Esqueci minha senha"** (`/esqueci-senha`): pede o e-mail e chama `resetPasswordForEmail`. A resposta é **sempre a mesma** ("Se este e-mail tiver conta, enviamos um link…"), exista a conta ou não, para não revelar quem tem cadastro. Limite de envios do Supabase vira uma mensagem clara.
- **Link do e-mail → `/redefinir-senha`**: o Supabase cria uma sessão de recuperação e emite `PASSWORD_RECOVERY`. O formulário de nova senha só aparece com essa sessão; uma sessão comum ou um link vencido/já usado mostram "Link inválido ou expirado" com atalho para pedir outro.
- **Salvar** (`updateUser`): mesma regra de senha do cadastro (`newPassword` em `src/lib/schemas.ts`) e confirmação igual. Senha igual à anterior e senha fraca têm mensagens próprias. Ao concluir, a sessão de recuperação é encerrada e a pessoa vai para Entrar, onde vê "Senha alterada".
- As duas rotas ficam **fora dos guardas** (`PublicOnly`/`RequireAuth`): a sessão de recuperação não desvia a pessoa para o painel antes de trocar a senha.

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
- Não há remoção de integrantes, gerenciamento de categorias nem tela para adicionar integrantes a carteiras compartilhadas (o banco já suporta; falta a interface).
- O histórico carrega um mês por vez (até 1.000 lançamentos) e filtra no aparelho; avisa se o mês passar disso.
- Se um envio chegou ao servidor mas a resposta se perdeu, e a pessoa então muda o valor e reenvia, o app devolve o lançamento original (mesma chave). É raro e seguro contra duplicidade, mas vale conferir no histórico.

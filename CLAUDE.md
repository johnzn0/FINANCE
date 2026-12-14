# AO FINANCE

Plataforma de gestão financeira familiar: núcleos familiares, carteiras privadas e compartilhadas, lançamentos, investimentos. Interface em português do Brasil.

## Skills
Use as skills disponíveis sempre que o contexto combinar, e diga qual usou. Quando houver mais de uma opção razoável, ou a skill tiver efeito grande (varredura de segurança, deploy), pergunte antes em uma linha.

## Como trabalhar
- Módulo novo começa por análise e plano em `docs/<módulo>/etapa-1-...md`; código só depois da aprovação.
- Trabalhe em etapas. Ao fim de cada uma, apresente: arquivos criados, arquivos modificados, migrações, testes rodados, problemas encontrados, próxima etapa.
- Trabalhe em branch nova e abra Pull Request. A `main` recebe só por PR.
- Conclua somente com `npm run typecheck`, `npm test` e `npm run build` verdes; mostre a saída real e confira o código de saída, não só a última linha.
- Mostre os erros como são. Integração ainda não implementada fica descrita como pendente, nunca simulada.
- Teste existente que quebra significa trabalho não concluído.

## Dinheiro e datas
- Valores em centavos, inteiros. Quantidades em decimal exato: `bigint × 1e8` (`src/lib/decimal.ts`).
- Saldos e totais são derivados (views `security_invoker`), nunca gravados.
- Datas `AAAA-MM-DD`. "Hoje" vem do fuso do núcleo (`families.timezone`); lançamento futuro é "agendado" e fica fora do saldo.

## Segurança (vale para todo código novo)
- RLS em toda tabela. Escrita só por RPC `security definer` com `set search_path = ''`. Helpers no schema `private`. `anon` sem privilégio.
- Frontend usa apenas a chave pública. `service_role` e chaves de APIs externas ficam no servidor.
- O administrador do núcleo não acessa automaticamente carteiras, cartões ou investimentos privados de outros integrantes.
- "Não existe" e "sem acesso" devolvem o mesmo erro.
- A IA propõe; a RPC valida e grava. IA nunca grava direto no banco nem inventa movimentações ou valores.
- Idempotência por `client_request_id`, exclusão lógica e auditoria nas escritas.

## Estrutura do frontend
`src/features/<área>/api.ts` → `hooks.ts` → páginas. Só `api.ts` fala com o Supabase. Formulários validam com Zod via `parseForm`. Códigos de erro do banco são traduzidos em `src/lib/errors.ts`. Janelas usam `Sheet`; valores usam `MoneyField`.

## Banco
- Migração aplicada fica como está; mudança vira migração nova, em ordem.
- `ALTER TYPE ... ADD VALUE` vai em arquivo próprio.
- Testes de banco em `supabase/tests/` (PGlite com shim do Supabase). Lá `numeric` volta como texto; na API real volta número.

## Regras de produto
- Cada botão tem função e cada tela mostra dado real; estado vazio é estado vazio.
- O vale-alimentação é independente da conta principal e não entra em saldo consolidado nem em investimento ou fatura.
- Aporte não é despesa e resgate não é receita; amortização devolve capital e não é rendimento.
- Dividendo só vira "recebido" por confirmação da pessoa; a data de pagamento chegar não confirma.
- Acessibilidade: rótulos ligados aos campos (`htmlFor`), contraste mínimo 4,5:1, axe sem violações.

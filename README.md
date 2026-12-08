# Painel de receitas · Insightory.Lab

Painel privado para clientes, projetos, serviços, propostas, pagamentos e metas. Só entram admins.

## Pôr a funcionar (uma vez)

1. No Supabase, abrir o projeto **Website HS**.
2. **Authentication → Sign In / Providers**: desligar *Allow new users to sign up*.
3. **Authentication → Users → Add user**: criar a conta de cada admin (marcar *Auto confirm user*).
4. **SQL Editor**: colar o conteúdo de `sql/painel.sql` e carregar em **Run**. A conta `geral@insightorylab.com`, se existir, fica admin.
5. Para os outros admins, no mesmo SQL Editor:

```sql
insert into public.painel_admins (user_id, nome)
select id, 'Nome' from auth.users where email = 'email@exemplo.com' on conflict do nothing;
```

6. **Project Settings → API Keys**: copiar a chave pública (*publishable* ou *anon*) para `chave` em `js/config.js`. Nunca a *service_role*.

7. **Faturas** (para as poder anexar aos pagamentos): no SQL Editor, colar `sql/faturas.sql` e **Run**. Cria o depósito privado `painel-faturas` (PDF, PNG ou JPG, até 10 MB) e as colunas `fatura_ficheiro` e `fatura_nome` em `painel_pagamentos`. Só admins leem e enviam; o ficheiro abre por uma ligação que expira em 2 minutos. Sem este passo, o painel avisa "As faturas ainda não estão ativas".

8. **Custos** (páginas Custos e Análise): no SQL Editor, colar `sql/custos.sql` e **Run**. Sem este passo, o resto do painel funciona e a página Custos avisa que não está ativa.

Para retirar um admin: `delete from public.painel_admins where user_id = (select id from auth.users where email = '...');`

Palavra-passe esquecida: redefinir em Authentication → Users.

## Experimentar sem base de dados

```bash
python3 tests/servidor.py
```

Abrir `http://localhost:8123/?demo`. Os dados são inventados e não se guardam. Este modo só existe em localhost.

## Testes

```bash
node --test tests/logic.test.mjs
```

```bash
bash tests/rls.sh
```

O segundo precisa do Postgres instalado (Homebrew) e testa as regras de acesso num servidor temporário.

## Como funciona o dinheiro

- Os valores são sem IVA; o total com IVA aparece ao lado.
- Aceitar uma proposta cria os pagamentos. Alterar valores ou datas de uma proposta aceite refaz os que estão por receber.
- Uma mensalidade sem fim cria 12 meses e o painel vai acrescentando. Para a terminar, indicar *Fim da mensalidade* na proposta.
- As metas contam o que foi recebido, pela data de recebimento.
- O painel não emite faturas: guarda as que emites noutro programa. Cada pagamento tem uma coluna **Fatura** para anexar o PDF (ou imagem), abri-lo ou removê-lo. Um pagamento recebido sem fatura pede-a em destaque. Alterar uma proposta aceite não mexe nos pagamentos que já têm fatura.

## Análise

- Receita conta pela data em que foi recebida e custos pela data do custo, sem IVA.
- Os custos registam-se à mão; para entrarem no lucro de um cliente, associe-os ao cliente ou ao projeto.
- A previsão compara o que está agendado receber com a média dos custos dos 3 meses anteriores.

## Publicar

Os endereços não têm `#`: o GitHub Pages serve o `404.html`, que é uma cópia do `index.html` (ao mudar um, copiar para o outro; há um teste).

Ficheiros estáticos. O `index.html` tem `noindex`. A segurança está nas regras da base de dados (`sql/painel.sql`), não no código do navegador.

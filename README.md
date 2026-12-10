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

9. **Emails** (página Emails). São três coisas: a base de dados, a ligação à tua caixa Microsoft 365 e a função que envia.

   **a) Base de dados.** No SQL Editor, colar `sql/emails.sql` e **Run**. Sem este passo, o resto do painel funciona e a página Emails avisa que não está ativa.

   **b) Aplicação no Entra** (precisas de ser administrador do Microsoft 365; entra.microsoft.com):
   1. *Aplicações → Registos de aplicações → Novo registo.* Nome "Painel Insightory", só esta organização. Guarda o **ID da aplicação (cliente)** e o **ID do diretório (tenant)**.
   2. *Certificados e segredos → Novo segredo do cliente* (validade de 24 meses). Copia já o **Valor**: só aparece uma vez. **Marca no calendário a data de expiração**: quando expirar, os envios falham.
   3. **Não** adiciones nem consintas a permissão `Mail.Send` em *Permissões de API*. Uma permissão dada no Entra vale para todas as caixas da empresa e anula a restrição do passo seguinte (a Microsoft pede para remover as permissões a nível da organização quando se usa RBAC para aplicações).
   4. Em *Aplicações empresariais*, abre "Painel Insightory" e copia o **ID do objeto**. É diferente do ID do registo: a Microsoft avisa para não usar os IDs da página de registos.

   **c) Restringir à caixa geral@** ([documentação da Microsoft](https://learn.microsoft.com/en-gb/exchange/permissions-exo/application-rbac)). No PowerShell, com o módulo `ExchangeOnlineManagement` (`Install-Module ExchangeOnlineManagement`; no Mac, PowerShell instala-se com `brew install powershell`) e o papel *Organization Management*:

   ```powershell
   Connect-ExchangeOnline
   New-ServicePrincipal -AppId <ID da aplicação (cliente)> -ObjectId <ID do objeto da aplicação empresarial> -DisplayName "Painel Insightory"
   New-ManagementScope -Name "Caixa geral" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'geral@insightorylab.com'"
   New-ManagementRoleAssignment -App "Painel Insightory" -Role "Application Mail.Send" -CustomResourceScope "Caixa geral"
   ```

   Dois obstáculos que já apareceram: (1) se o `New-ManagementScope` pedir `Enable-OrganizationCustomization`, corre-se esse comando uma vez e repete-se; (2) se o `New-ManagementRoleAssignment` disser "não tem acesso", a conta ligada ao Exchange tem de ser administrador global **e ter caixa de correio** (uma conta só de administração, sem licença de email, não consegue fazer esta atribuição): liga com `Connect-ExchangeOnline -UserPrincipalName <essa conta>`.

   A documentação da Microsoft não traz um exemplo para uma só caixa: o filtro acima é nosso. Se o Exchange o recusar, usar `"Alias -eq 'geral'"`. **O que prova que ficou certo** é o teste seguinte, que tem de dar `InScope` verdadeiro para a geral@ e falso para qualquer outra caixa:

   ```powershell
   Test-ServicePrincipalAuthorization -Identity "Painel Insightory" -Resource geral@insightorylab.com | Format-Table
   Test-ServicePrincipalAuthorization -Identity "Painel Insightory" -Resource <outra caixa da empresa> | Format-Table
   ```

   As alterações de permissões podem demorar entre 30 minutos e 2 horas a aplicar-se (o teste não depende dessa espera).

   **d) A função.** No Supabase (projeto Website HS), *Edge Functions → Secrets*, criar os quatro segredos: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` e `MS_MAILBOX` (`geral@insightorylab.com`). Depois, num terminal, nesta pasta:

   ```bash
   supabase login
   supabase functions deploy enviar-email --project-ref lbqlekwqylwaasleedgj --no-verify-jwt
   ```

   O `--no-verify-jwt` é de propósito: a função verifica por si a sessão e se quem pede é admin.

   **e) Dados do remetente.** Em *Definições → Remetente dos emails*, preencher a designação legal e o NIF (obrigatórios: vão no rodapé de todos os emails) e, se quiseres, a morada, quem assina, o telefone e o site.

   **f) Prova final.** Em *Emails → Novo email*, escolher um contacto, escrever um assunto e um texto e carregar em **Enviar teste para mim**. Confirmar no Outlook (computador e telemóvel) que o email chegou, que o logótipo aparece e que ficou nos Itens Enviados da geral@.

   O painel guarda cada envio na ficha do cliente. "Enviado" quer dizer "entregue ao Outlook para envio": a Microsoft não confirma a entrega, e se o endereço não existir o aviso de devolução chega à caixa geral@. Um contacto marcado "Não contactar" nunca recebe emails.

Para retirar um admin: `delete from public.painel_admins where user_id = (select id from auth.users where email = '...');`

Palavra-passe esquecida: redefinir em Authentication → Users.

## Experimentar sem base de dados

```bash
python3 tests/servidor.py
```

Abrir `http://localhost:8123/?demo`. Os dados são inventados e não se guardam. Este modo só existe em localhost.

## Testes

```bash
node --test tests/*.test.mjs
```

```bash
bash tests/rls.sh
```

O segundo precisa do Postgres instalado (Homebrew) e testa as regras de acesso num servidor temporário. Os testes dos emails (render, Graph e fluxo da função) correm em Node com a Microsoft e a base de dados simuladas: o primeiro envio real só se pode provar no passo 9f.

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

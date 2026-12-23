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

10. **Mapa** (páginas Leads e Clientes): no SQL Editor, colar `sql/unidades.sql` e **Run**. Cria a coluna `tipologia` nos clientes e a tabela `painel_unidades` (morada, localização e características, uma linha por lead ou cliente). Sem este passo, as duas páginas funcionam só com a lista. Os registos carregam-se à parte (ver *Mapa*).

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

## Mapa

- É o mesmo mapa em Leads e Clientes. Cada página começa no seu tipo; o filtro *Todos / Leads / Clientes* muda a lista. No mapa, os clientes são pontos vermelhos e estão sempre à vista; com *Clientes*, as leads (a cinzento) saem. A região e a tipologia escolhidas passam de uma página para a outra.
- Carregar num distrito abre os concelhos; num concelho, as freguesias (na tabela) e os pontos, que abrem a ficha.
- **Taxa de conversão** = clientes ÷ (leads + clientes) da região. Contam como clientes os ativos e os inativos, porque já foram convertidos. Não muda com o filtro *Leads / Clientes*.
- Quem não tem morada conta em "Sem localização". Junta-se na ficha, em *Morada e características*: com o concelho já aparece no mapa; com coordenadas fica no sítio exato.
- `js/mapa-dados.js` é gerado a partir da CAOP 2025 (Direção-Geral do Território, CC BY 4.0) com `python3 ferramentas/mapa.py Continente.gpkg AcoresOcidental.gpkg AcoresCentralOriental.gpkg Madeira.gpkg`. As freguesias do formulário (`js/freguesias.js`) saem dos mesmos ficheiros, com `ferramentas/freguesias.py`.

**Carregar o registo de empreendimentos.** Os dados são do Turismo de Portugal (dados abertos, CC BY 4.0) e trazem contactos: **os ficheiros nunca podem entrar neste repositório, que é público.**

```bash
python3 ferramentas/unidades.py registo.xlsx /pasta/fora/do/repositorio Continente.gpkg
```

Confirma cada ponto contra o concelho da morada (os que caem fora ficam no centro da freguesia ou do concelho, marcados como aproximados) e escreve os ficheiros `carregar-NN.sql`, para correr por ordem depois de `sql/unidades.sql`. Repetir não duplica, porque cada unidade é reconhecida pelo número do RNET. Se uma unidade já tiver ficha no painel, `--ligar=RNET:id-do-cliente` junta-lhe os dados em vez de criar outra. As outras entram como leads, com a tipologia "Unidade Hoteleira". `bash tests/rls.sh /pasta/fora/do/repositorio` experimenta a carga num Postgres temporário.

Muitos contactos são de pessoas singulares. Só ficam marcadas como *Empresa* as entidades com forma jurídica no nome; nas outras, o painel avisa antes de enviar um email comercial.

## Publicar

Os endereços não têm `#`: o GitHub Pages serve o `404.html`, que é uma cópia do `index.html` (ao mudar um, copiar para o outro; há um teste).

Ficheiros estáticos. O `index.html` tem `noindex`. A segurança está nas regras da base de dados (`sql/painel.sql`), não no código do navegador.

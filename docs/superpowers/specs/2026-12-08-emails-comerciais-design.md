# Emails comerciais no painel

Desenho a aprovar em 2026-12-08. Acrescenta ao [painel](2026-12-07-painel-design.md) o que essa spec deixou fora: o envio de emails.

## Objetivo
Criar emails comerciais no painel, a partir dos contactos e das propostas já guardados, e enviá-los **com um clique** pela caixa `geral@insightorylab.com` (Microsoft 365), sem abrir o Outlook. Cada envio fica registado na ficha do cliente.

## Decisões já tomadas
- **Envio ao clicar.** Sem agendamento, sem sequências de follow-up, sem campanhas para vários contactos.
- **Conta:** Microsoft 365, com o utilizador como administrador do tenant.
- **Formato:** email desenhado em HTML, com a marca. Compensado com layout leve de uma coluna, texto real (não imagens), sem pixéis de rastreio e com linha de remoção.
- **Abordagem A:** o layout vive no servidor. O painel só edita o conteúdo; a função monta o HTML, resolve o destinatário e envia.
- **Dados do remetente são campos no painel** (Definições), não código. A função recusa enviar enquanto a designação e o NIF estiverem por preencher.

## Fora desta versão
Agendar envios, sequências e lembretes automáticos, campanhas em massa, ler a caixa de entrada ou detetar respostas, anexos, rastreio de aberturas e cliques, alternativa em texto simples (a Graph envia HTML ou texto, não os dois), editor visual do layout.

## Ecrãs

### Emails (novo item do menu, a seguir a Propostas)
- **Enviados:** tabela com data, destinatário (contacto e cliente), assunto e estado. Pesquisa e filtro por estado. Clicar numa linha mostra o que foi enviado (assunto, texto e botão) e o estado. Botão "Novo email".
- **Modelos:** lista com nome, assunto e corpo; criar, editar e apagar. Começa vazia (o painel não traz texto comercial). Do ecrã de envio guarda-se o texto atual como modelo.

### Novo email
Uma página: formulário e, ao lado (ecrã largo) ou por baixo (telemóvel), a pré-visualização.
1. **Para:** um contacto já guardado, agrupado por cliente. Contactos sem email ou com "não contactar" aparecem desativados, com o motivo. Não há campo de endereço livre.
2. **Proposta** (opcional): uma proposta desse cliente.
3. **Modelo** (opcional).
4. **Assunto**, **corpo** (parágrafos separados por linha em branco) e **botão** opcional (texto e endereço `https`).
5. **Variáveis.** Ao escolher contacto, proposta e modelo, os campos `{{contacto}}`, `{{cliente}}`, `{{proposta}}`, `{{valor}}` e `{{proximo_passo}}` passam a **texto real** no formulário, que o utilizador ainda edita. `{{contacto}}` é o nome guardado; `{{valor}}` escreve-se como "1 200,00 € + 150,00 €/mês + IVA" (o mesmo formato de euros do resto do painel, com espaço de não quebra como separador de milhares) (valores sem IVA, com a mensalidade só se existir); uma variável que não se consiga preencher fica visível e **impede o envio** (painel e função).
6. **Aviso de tipo.** Se o cliente do contacto não for do tipo "empresa" (pessoa singular ou por definir), o ecrã mostra um aviso a pedir que se confirme a base legal para o envio. É um aviso, não um bloqueio. Não é aconselhamento jurídico: em geral, o envio a pessoas singulares exige consentimento prévio e o envio a pessoas coletivas basta dar a opção de recusar.
7. **Enviar teste para mim:** manda o email para o email do admin com sessão iniciada. Não fica no histórico.
8. **Enviar:** pede confirmação ("Enviar a Nome <email> a partir de geral@insightorylab.com? Não se pode anular"). Se falhar, o texto fica intacto e o erro aparece em português. Uma chave única gerada no ecrã impede o envio duplicado por duplo clique.

### Ficha do cliente
- Painel **Emails** com o histórico dos contactos desse cliente.
- Campo novo **Tipo** (empresa, pessoa singular; por omissão por definir).
- Em cada contacto, um interruptor **Não contactar**.

### Definições: painel "Remetente dos emails"
Campos: **designação legal**, **NIF**, **morada**, **nome e cargo de quem assina**, **telefone**, **site** e **texto de remoção** (por omissão: «Se não quiser receber mais emails nossos, responda a esta mensagem com "remover".»). Nada vem preenchido. Designação e NIF são obrigatórios para enviar; os outros entram no email só se estiverem preenchidos. O endereço de envio **não** é um campo: é um segredo da função.

## Dados (`sql/emails.sql`, idempotente, colado no SQL Editor do Website HS)
- `painel_remetente`: uma só linha (`id boolean primary key default true check (id)`), com `designacao`, `nif`, `morada`, `assina_nome`, `assina_cargo`, `telefone`, `website`, `texto_remocao`, `atualizado_em`. Acesso: só admins (como as outras tabelas).
- `painel_modelos`: `id`, `nome`, `assunto`, `corpo`, `botao_texto`, `botao_url`, `criado_em`. Acesso: só admins.
- `painel_emails`: `id`, `chave uuid unique not null`, `cliente_id`, `contacto_id`, `proposta_id` (os três `on delete set null`), `para`, `para_nome`, `assunto`, `corpo`, `botao_texto`, `botao_url`, `estado` (`pendente`, `enviado`, `falhou`), `erro`, `enviado_por`, `criado_em`, `enviado_em`. Guarda cópia do endereço e do texto, por isso o histórico sobrevive a apagar o contacto. **Admins só têm `select`**; não há `insert`, `update` nem `delete` para o painel. Quem escreve é a função, com a chave de serviço.
- `painel_contactos.nao_contactar boolean not null default false`.
- `painel_clientes.entidade text check (entidade in ('empresa', 'individual'))`, nulo = por definir.

## Função `enviar-email` (Supabase Edge Function, projeto Website HS)
Código em `supabase/functions/enviar-email/` do repositório do painel: `index.ts` (cola Deno: pedido, variáveis de ambiente, Supabase), `handler.js` (o fluxo de cada pedido, com as dependências injetadas), `render.js` (HTML e validações), `graph.js` (token e `sendMail` da Microsoft), `bd.js` (acesso à base de dados) e `logo.js` (logótipo branco do painel em base64, gerado por `gerar-logo.py`). Tudo menos `index.ts` e `bd.js` é JavaScript puro, testado em Node com fakes.

**Pedido:** `{acao, contacto_id, proposta_id?, chave, assunto, corpo, botao_texto?, botao_url?}` com `acao` = `pre-visualizar`, `teste` ou `enviar`. A `chave` (uuid) só é obrigatória em `enviar`. CORS só para `https://painel.insightorylab.com` e `http://localhost:8123`.

**Em cada pedido:**
1. Exige sessão: a função verifica o token com `auth.getUser` e confirma `painel_is_admin()`. O `verify_jwt` do gateway fica desligado (`supabase/config.toml`) para o pedido de verificação CORS do navegador, que não leva sessão, ser sempre tratado pela função. As leituras (contacto, proposta, remetente) fazem-se **com a sessão de quem pediu**, para que as regras de acesso se apliquem.
2. Resolve o endereço pelo contacto. Recusa se faltar, se for inválido ou se `nao_contactar` for verdadeiro. Nunca aceita endereço nem HTML vindos do pedido.
3. Em `teste` e `enviar`, recusa se `designacao` ou `nif` do remetente estiverem vazios. Em `pre-visualizar` não recusa: mostra o rodapé com o que estiver preenchido e o painel avisa "Preenche a designação e o NIF em Definições para poder enviar".
4. Valida: assunto até 150 caracteres e sem quebras de linha; corpo até 5000; texto do botão até 40; endereço do botão `https` até 500; nenhum `{{...}}` por preencher.
5. Monta o HTML (ver abaixo).

**`pre-visualizar`:** devolve `{html, de}`: o HTML pronto, com o logótipo como `data:` URI para o browser o mostrar, e a caixa de envio (`de`) para o ecrã a mostrar na confirmação.
**`teste`:** envia ao email do admin que fez o pedido. Não regista nem conta para os limites.
**`enviar`:**
1. Limites: 10 envios na última hora e 30 nas últimas 24 horas (conta as linhas `pendente` e `enviado`); constantes no topo do ficheiro.
2. Insere a linha `pendente` com a `chave`. Chave repetida devolve o resultado da linha existente, sem reenviar.
3. Obtém o token (credenciais de cliente contra `login.microsoftonline.com/{tenant}/oauth2/v2.0/token`, âmbito `https://graph.microsoft.com/.default`), guardado em memória até perto de expirar.
4. `POST https://graph.microsoft.com/v1.0/users/{MS_MAILBOX}/sendMail` com `saveToSentItems: true`, o HTML e o logótipo como anexo em linha (`isInline`, `contentId`), para não depender de nada publicado.
5. Atualiza a linha para `enviado` (resposta 202) ou `falhou` com o erro.

A Graph responde 202 sem confirmar entrega. No ecrã, "Enviado" significa "entregue ao Outlook para envio"; devoluções chegam à caixa geral@. Uma linha `pendente` com mais de 2 minutos mostra-se como "Por confirmar", com a indicação de ver os Itens Enviados do Outlook.

**Segredos** (definidos pelo utilizador no Supabase): `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_MAILBOX`. `SUPABASE_URL`, a chave anónima e a de serviço já existem nas funções.

**Erros devolvidos em português:** remetente por preencher; contacto sem email ou bloqueado; limite atingido; variável por preencher; segredo da aplicação inválido ou expirado; aplicação sem permissão para a caixa; Microsoft indisponível ("tenta daqui a pouco"); mensagem recusada pela Microsoft (o código vai para `erro`).

## O email (HTML)
Uma coluna de 600 px, tabelas e estilos em linha (o Outlook ignora quase todo o resto). Faixa preta com o logótipo branco no topo (resiste a modos escuros); corpo branco com texto a 16 px e entrelinha 1,6; parágrafos a partir das linhas em branco, quebra simples como `<br>`; botão preto retangular, com texto branco, se existir; bloco de assinatura (nome, cargo, telefone, site) com o que estiver preenchido; rodapé pequeno com designação, NIF, morada e texto de remoção. Tipografia de sistema (Helvetica Neue, Arial), porque fontes web não funcionam no Outlook. Todo o texto do utilizador é escapado. Sem imagens remotas, sem pixel de rastreio, `color-scheme: light`.

## Pré-visualização isolada
O HTML de email precisa de estilos em linha, que a CSP do painel bloqueia (e um `iframe srcdoc` herdaria essa CSP). Por isso `previsao.html` é uma página própria, com a sua CSP (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'self'`), carregada num `iframe sandbox="allow-scripts"`. `js/previsao.js` recebe o HTML por `postMessage` (só do `window.parent`) e mostra-o. O resto do painel mantém a CSP atual.

## Microsoft 365 (feito pelo utilizador; guia no README)
1. Entra: registar uma aplicação (um só tenant), criar um segredo e guardar tenant, cliente e segredo.
2. **Não dar consentimento de administrador à permissão `Mail.Send` no Entra**: um consentimento sem âmbito dá acesso a todas as caixas.
3. Exchange Online PowerShell, [RBAC para aplicações](https://learn.microsoft.com/en-gb/graph/auth-limit-mailbox-access): apontador do serviço, âmbito que contém só a geral@ e atribuição da função `Application Mail.Send` a esse âmbito. Os comandos exatos entram no README a partir da documentação atual da Microsoft.
4. Verificar com `Test-ServicePrincipalAuthorization`: permitido para a geral@, negado para outra caixa. As alterações podem demorar até 30 minutos.
5. O segredo expira (até 24 meses): marcar a data. Depois de expirar, os envios falham com o erro "segredo expirado".

## Testes
- `tests/logic.test.mjs`: preencher variáveis (inclui o `{{valor}}` com e sem mensalidade e variável por preencher), estado do email (a enviar, por confirmar) e a conversão do texto em modelo.
- Testes novos em Node do `render.js`: escape de HTML, assunto com quebra de linha recusado, botão só `https`, rodapé presente, bloco opcional omitido, tamanhos.
- `tests/rls.sh`: admin lê `painel_emails` mas não escreve; anónimo e não admin sem acesso a nada; `painel_remetente` só tem uma linha; `nao_contactar` e `entidade` com os valores certos.
- Função com a Microsoft simulada (fetch falso): sucesso, 401, 403, 429, chave repetida, limites, contacto bloqueado, remetente por preencher.
- Em browser: pré-visualização isolada, ecrã de envio no telemóvel e em ecrã largo, confirmação e erros.
- **Não testável sem o utilizador:** o primeiro envio real. Precisa do registo no Entra, do deploy e dos segredos. "Enviar teste para mim" é a prova final.

## Passos do utilizador depois de construído
1. Colar `sql/emails.sql` no SQL Editor do Website HS.
2. Registar a aplicação no Entra e restringir à geral@ (README).
3. Definir os 4 segredos e fazer o deploy: `supabase functions deploy enviar-email --project-ref lbqlekwqylwaasleedgj --no-verify-jwt`.
4. Preencher o painel "Remetente dos emails" em Definições.
5. Fazer um "Enviar teste para mim" e conferir no Outlook (computador e telemóvel).
